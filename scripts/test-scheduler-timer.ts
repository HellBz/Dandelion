/**
 * End-to-End-Test der Timer-Engine für Zeitplan-Jobs gegen die lokale Replik.
 *
 * Nachweis:
 * - Alt-Jobs ohne schedule werden implizit als startup migriert
 * - produktive Intervall-Validierung (mindestens 5 Minuten über die API)
 * - technisch kurzes Intervall wird fällig und führt einen echten Replik-Lauf aus
 * - lastRunAt wird persistiert
 * - kein Doppel-Trigger, auch wenn der Job während des Laufs editiert wird
 * - nach einem simulierten Engine-Neustart wird korrekt neu geplant
 * - eine bereits vergangene Tageszeit wird nicht nachgeholt
 *
 * Bauen:
 *   npx esbuild scripts/test-scheduler-timer.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-scheduler-timer.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-scheduler-timer.js
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { startReplicaServer } from './replica/server';
import type { Flow, PublishRun, SchedulerSchedule, Site, Step } from '../src/shared/types';
import { nextScheduledRunAt, validateSchedulerSchedule } from '../src/shared/scheduleUtils';
import type * as ApiModule from '../src/main/api';
import type * as StartupModule from '../src/main/startupScheduler';
import type * as FlowRunnerModule from '../src/main/browser/flowRunner';
import type { RunCallbacks } from '../src/main/browser/flowRunner';
import type * as SessionModule from '../src/main/browser/sessionManager';
import type * as StorageModule from '../src/main/storage';
import type * as SettingsModule from '../src/main/server/settings';
import type * as SchedulerStoreModule from '../src/main/schedulerStore';

let passed = 0;
let failed = 0;
function expect(condition: boolean, name: string): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`);
  }
}
async function expectRejects(fn: () => Promise<unknown>, name: string): Promise<void> {
  try {
    await fn();
    expect(false, name);
  } catch {
    expect(true, name);
  }
}
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function waitFor(condition: () => boolean, timeoutMs: number, pollMs = 80): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return true;
    await sleep(pollMs);
  }
  return condition();
}
function clickFlow(id: string, startUrl: string, name: string): Flow {
  const now = new Date().toISOString();
  const steps: Step[] = [{
    id: 'save',
    type: 'click',
    isSubmit: true,
    target: { strategies: [{ kind: 'css', value: '#save', score: 90 }], tagName: 'BUTTON' },
  }];
  return { id, name, startUrl, steps, autoSubmit: true, createdAt: now, updatedAt: now };
}
function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

async function main(): Promise<void> {
  console.log('=== MultiPublish Timer-Scheduler-Test ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-scheduler-timer-test-'));
  process.env.MF_TEST_USERDATA = path.join(root, 'userdata');

  // Erst nach den Env-Vars laden: Storage und Scheduler hängen davon ab.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { storage, newId } = require('../src/main/storage') as typeof StorageModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { saveSettings, loadSettings } = require('../src/main/server/settings') as typeof SettingsModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { sessionManager } = require('../src/main/browser/sessionManager') as typeof SessionModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { runFlow } = require('../src/main/browser/flowRunner') as typeof FlowRunnerModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const schedulerStore = require('../src/main/schedulerStore') as typeof SchedulerStoreModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const startup = require('../src/main/startupScheduler') as typeof StartupModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { apiImpl } = require('../src/main/api') as typeof ApiModule;

  saveSettings({ ...loadSettings(), headless: true });
  const replica = await startReplicaServer(0);
  const now = new Date().toISOString();
  const flow = clickFlow(newId(), `${replica.url}/multi-login-test`, 'Intervall-Klick');
  const dailyFlow = clickFlow(newId(), `${replica.url}/multi-login-test`, 'Tageszeit-Klick');
  const site: Site = {
    id: newId(), name: 'Timer-Replik', baseUrl: replica.url,
    loginUrl: `${replica.url}/whoami`, createdAt: now, flows: [flow, dailyFlow],
  };
  storage.saveSite(site);
  const alice = storage.ensureDefaultLogin(site.id)!;
  alice.name = 'Alice';
  storage.saveLogin(alice);

  // Die Confirm-Bremse liegt absichtlich außerhalb des try-Blocks, damit das
  // finally sie bei jedem Fehlerpfad lösen kann und kein Lauf minutenlang hängt.
  let holdConfirm = true;
  const confirmWaiters: Array<() => void> = [];
  let confirmRequests = 0;
  const startsByFlow = new Map<string, number>();
  const endsByFlow = new Map<string, number>();
  const startedRuns: PublishRun[] = [];
  const releaseConfirm = () => {
    holdConfirm = false;
    while (confirmWaiters.length > 0) confirmWaiters.shift()?.();
  };

  try {
    console.log('--- Migration und Validierung ---');
    const schedulerFile = path.join(storage.root, 'data', 'scheduler.json');
    fs.writeFileSync(schedulerFile, JSON.stringify([{
      id: 'legacy-startup-job',
      siteId: site.id,
      flowId: flow.id,
      loginId: alice.id,
      enabled: false,
      createdAt: now,
      updatedAt: now,
    }], null, 2), 'utf-8');
    const legacy = schedulerStore.listSchedulerJobs().find((job) => job.id === 'legacy-startup-job');
    expect(legacy?.schedule.type === 'startup', 'Alt-Job ohne schedule wird implizit als startup migriert');

    expect(validateSchedulerSchedule({ type: 'interval', intervalMinutes: 1 }) === 'intervalTooSmall', 'geteilte Validierung erkennt zu kleine Intervalle');
    await expectRejects(
      () => apiImpl.createSchedulerJob({
        siteId: site.id,
        flowId: flow.id,
        loginId: alice.id,
        enabled: true,
        schedule: { type: 'interval', intervalMinutes: 1 },
      }),
      'API lehnt produktive Intervalle unter 5 Minuten ab',
    );
    await expectRejects(
      () => apiImpl.createSchedulerJob({
        siteId: site.id,
        flowId: flow.id,
        loginId: alice.id,
        enabled: true,
        schedule: { type: 'weekly', time: '25:99', weekdays: [] },
      }),
      'API lehnt ungültige Wochenzeitpläne ab',
    );
    await expectRejects(
      () => apiImpl.createSchedulerJob({
        siteId: site.id,
        flowId: flow.id,
        loginId: alice.id,
        enabled: true,
        // Laufzeit-Schutz der IPC/API-Grenze: TypeScript verhindert diesen
        // Wert im Renderer, ein externer Client kann ihn aber dennoch senden.
        schedule: { type: 'nightly' } as unknown as SchedulerSchedule,
      }),
      'API lehnt unbekannte Zeitplan-Typen ab statt sie zu startup zu machen',
    );
    await expectRejects(
      () => apiImpl.createSchedulerJob({
        siteId: site.id,
        flowId: flow.id,
        loginId: alice.id,
        enabled: true,
        schedule: { type: 'weekly', time: '09:00', weekdays: [1, 7] },
      }),
      'API lehnt ungültige Wochentagswerte ab statt sie still zu verwerfen',
    );

    // Die Uhrzeit-/Wochentag-Logik ist rein und wird hier mit festen lokalen
    // Zeitpunkten exakt geprüft. 17.12.2026 ist ein Donnerstag; getDay() wird
    // dennoch dynamisch verwendet, damit der Test kalenderunabhängig lesbar bleibt.
    const calendarFrom = new Date(2026, 11, 17, 10, 0, 0, 0);
    const sameWeekday = calendarFrom.getDay();
    expect(
      nextScheduledRunAt({ type: 'daily', time: '09:30' }, undefined, calendarFrom)?.getTime()
        === new Date(2026, 11, 18, 9, 30, 0, 0).getTime(),
      'Daily-Berechnung rollt vergangene Uhrzeit auf den nächsten Tag',
    );
    expect(
      nextScheduledRunAt({ type: 'weekly', time: '10:30', weekdays: [sameWeekday] }, undefined, calendarFrom)?.getTime()
        === new Date(2026, 11, 17, 10, 30, 0, 0).getTime(),
      'Weekly-Berechnung nutzt dieselbe Woche, wenn die Uhrzeit noch bevorsteht',
    );
    expect(
      nextScheduledRunAt({ type: 'weekly', time: '09:30', weekdays: [sameWeekday] }, undefined, calendarFrom)?.getTime()
        === new Date(2026, 11, 24, 9, 30, 0, 0).getTime(),
      'Weekly-Berechnung rollt vergangene Uhrzeit auf die nächste Woche',
    );
    expect(
      nextScheduledRunAt(
        { type: 'interval', intervalMinutes: 60 },
        new Date(2026, 11, 17, 8, 10, 0, 0).toISOString(),
        calendarFrom,
      )?.getTime() === new Date(2026, 11, 17, 10, 10, 0, 0).getTime(),
      'Intervall-Berechnung rollt verpasste Zwischenläufe nur bis zum nächsten Zukunftspunkt',
    );

    console.log('\n--- Login-Session vorbereiten ---');
    const page = await sessionManager.newPage(site.id, alice.id);
    await page.goto(`${replica.url}/api/login?user=alice`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#whoami-user', { timeout: 5000 });
    expect(((await page.locator('#whoami-user').textContent()) ?? '').trim() === 'alice', 'alice-Session ist vorbereitet');

    console.log('\n--- Kurzintervall: Auslösung, Editieren im Lauf, kein Doppel-Trigger ---');
    startup.setStartupRunExecutor(async (dataset, siteId, flowId, opts) => {
      startsByFlow.set(flowId, (startsByFlow.get(flowId) ?? 0) + 1);
      const flowForRun = storage.getSite(siteId)?.flows.find((entry) => entry.id === flowId);
      if (!flowForRun) throw new Error(`Testflow nicht gefunden: ${flowId}`);
      const callbacks: RunCallbacks = {
        onUpdate: (run) => {
          storage.saveRun(run);
          if (!startedRuns.some((entry) => entry.id === run.id)) startedRuns.push({ ...run });
        },
        requestInput: async () => '',
        waitForUserConfirm: async () => {
          confirmRequests++;
          if (holdConfirm) {
            await new Promise<void>((resolve) => confirmWaiters.push(resolve));
          }
          return 'click';
        },
      };
      try {
        return await runFlow(dataset, siteId, flowForRun, { ...(opts ?? {}), interactionTimeoutMs: 4_000 }, callbacks);
      } finally {
        endsByFlow.set(flowId, (endsByFlow.get(flowId) ?? 0) + 1);
      }
    });

    // Bewusst direkt im Store statt über die API: Die produktive Eingabevalidierung
    // verlangt >= 5 Minuten, während die Engine selbst positive Bruchteile für
    // technische Kurztests korrekt verarbeiten können soll (0,05 min = 3 s).
    const intervalJob = schedulerStore.insertSchedulerJob({
      siteId: site.id,
      flowId: flow.id,
      loginId: alice.id,
      enabled: true,
      schedule: { type: 'interval', intervalMinutes: 0.05 },
    });
    expect(intervalJob.schedule.intervalMinutes === 0.05, 'technisches Kurzintervall wurde gespeichert');

    startup.startTimedScheduler();
    const firstTrigger = await waitFor(() => !!schedulerStore.getSchedulerJob(intervalJob.id)?.lastRunAt, 10_000);
    expect(firstTrigger, 'Intervall-Job wird fällig und lastRunAt wird gesetzt');
    const firstRunStarted = await waitFor(() => (startsByFlow.get(flow.id) ?? 0) >= 1, 10_000);
    expect(firstRunStarted, 'ausgelöster Job erreicht die echte Replik-Ausführung');
    const confirmReached = await waitFor(() => confirmRequests >= 1, 10_000);
    expect(confirmReached, 'autoSubmit=false hält den Lauf in der Bestätigungspause');

    const beforeEdit = schedulerStore.getSchedulerJob(intervalJob.id);
    if (beforeEdit) {
      // Inhaltlich unverändert, aber updatedAt ändert sich — genau wie eine
      // echte Bearbeitung im Dialog. Danach explizit neu planen wie die API.
      schedulerStore.updateSchedulerJobRecord({ ...beforeEdit });
      startup.rescheduleTimedJobs();
    }
    await sleep(3_500);
    expect(
      (startsByFlow.get(flow.id) ?? 0) === 1,
      `kein Doppel-Trigger während des laufenden/editierten Jobs (Starts: ${startsByFlow.get(flow.id) ?? 0})`,
    );

    releaseConfirm();
    const secondStarted = await waitFor(() => (startsByFlow.get(flow.id) ?? 0) >= 2, 9_000);
    expect(secondStarted, 'Intervall wird nach Abschluss erneut geplant (kein Hängen nach Edit)');
    startup.stopTimedScheduler();
    const secondFinished = await waitFor(() => (endsByFlow.get(flow.id) ?? 0) >= 2, 10_000);
    expect(secondFinished, 'zweiter Intervall-Lauf läuft gegen die Replik zu Ende');
    expect(
      (startsByFlow.get(flow.id) ?? 0) === 2,
      `keine zusätzlichen Sofortläufe nach dem ersten Intervallpaar (Starts: ${startsByFlow.get(flow.id) ?? 0})`,
    );

    const successfulRuns = storage.listRuns().filter((run) => run.siteId === site.id && run.flowId === flow.id && run.status === 'success');
    expect(successfulRuns.length >= 2, `mindestens zwei erfolgreiche Replik-Läufe im Verlauf (war: ${successfulRuns.length})`);
    const lastRunAfterTwo = schedulerStore.getSchedulerJob(intervalJob.id)?.lastRunAt;
    expect(!!lastRunAfterTwo, 'lastRunAt bleibt nach den Läufen persistiert');

    console.log('\n--- Simulierter Engine-Neustart ---');
    // Ein volles Intervall im gestoppten Zustand vergehen lassen. Nach dem
    // Neustart darf höchstens der nächste Zukunftspunkt geplant werden — kein
    // Rückstau mehrerer verpasster Intervall-Läufe.
    await sleep(3_200);
    const startsBeforeRestart = startsByFlow.get(flow.id) ?? 0;
    startup.startTimedScheduler();
    const restartStarted = await waitFor(() => (startsByFlow.get(flow.id) ?? 0) === startsBeforeRestart + 1, 8_000);
    expect(restartStarted, 'Engine plant nach simuliertem Neustart wieder korrekt');
    startup.stopTimedScheduler();
    await waitFor(() => (endsByFlow.get(flow.id) ?? 0) >= startsBeforeRestart + 1, 10_000);
    expect(
      (startsByFlow.get(flow.id) ?? 0) <= startsBeforeRestart + 1,
      `kein Intervall-Rückstau nach Neustart (Starts vorher/nachher: ${startsBeforeRestart}/${startsByFlow.get(flow.id) ?? 0})`,
    );
    schedulerStore.deleteSchedulerJobRecord(intervalJob.id);
    startup.rescheduleTimedJobs();

    console.log('\n--- Vergangene Tageszeit wird nicht nachgeholt ---');
    // HH:MM der aktuellen Minute ist beim Engine-Start bereits um Sekunden/Ms
    // vorbei. Das simuliert denselben Fall wie eine verpasste Zeit von gestern:
    // Der Termin ist vergangen und wird nicht nachträglich ausgelöst.
    const localNow = new Date();
    const passedTime = `${pad2(localNow.getHours())}:${pad2(localNow.getMinutes())}`;
    await sleep(20);
    const dailyJob = schedulerStore.insertSchedulerJob({
      siteId: site.id,
      flowId: dailyFlow.id,
      loginId: alice.id,
      enabled: true,
      schedule: { type: 'daily', time: passedTime },
    });
    const dailyStartsBefore = startsByFlow.get(dailyFlow.id) ?? 0;
    startup.startTimedScheduler();
    await sleep(1_200);
    expect(
      (startsByFlow.get(dailyFlow.id) ?? 0) === dailyStartsBefore,
      'vergangene Tageszeit löst keinen Nachhol-Lauf aus',
    );
    expect(!schedulerStore.getSchedulerJob(dailyJob.id)?.lastRunAt, 'Nachhol-verhinderter Daily-Job bekommt kein lastRunAt');
    const nextDaily = nextScheduledRunAt(dailyJob.schedule, undefined, new Date(), dailyJob.updatedAt);
    expect(!!nextDaily && nextDaily.getTime() > Date.now(), 'nächste Tageszeit wird strikt in der Zukunft geplant');
    startup.stopTimedScheduler();

    console.log('\n--- Startup-Migration bleibt unverändert ---');
    const persisted = JSON.parse(fs.readFileSync(schedulerFile, 'utf-8')) as Array<{ id?: string; schedule?: { type?: string } }>;
    expect(
      persisted.find((job) => job.id === 'legacy-startup-job')?.schedule?.type === 'startup',
      'implizite Migration wird beim nächsten Schreiben ohne Datenverlust persistiert',
    );
  } finally {
    startup.stopTimedScheduler();
    releaseConfirm();
    await sessionManager.closeAll().catch(() => undefined);
    await replica.close();
    fs.rmSync(root, { recursive: true, force: true });
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Timer-Scheduler-Test abgestürzt:', err);
  process.exit(1);
});
