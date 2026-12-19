/**
 * End-to-End-Test des Startup-Zeitplans gegen die lokale Replik.
 * Nachweis: CRUD/Persistenz, datasetless Jobs, allLogins-Expansion, serielle Ausführung,
 * erzwungenes autoSubmit=false, Interaktions-Timeouts und robustes Autostart-Verhalten im Stub.
 *
 * Bauen:
 *   npx esbuild scripts/test-scheduler.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-scheduler.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-scheduler.js
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { startReplicaServer } from './replica/server';
import type { Dataset, Flow, PublishRun, Site, Step } from '../src/shared/types';
import type * as ApiModule from '../src/main/api';
import type * as StartupModule from '../src/main/startupScheduler';
import type * as FlowRunnerModule from '../src/main/browser/flowRunner';
import type { RunCallbacks } from '../src/main/browser/flowRunner';
import type * as SessionModule from '../src/main/browser/sessionManager';
import type * as StorageModule from '../src/main/storage';
import type * as SettingsModule from '../src/main/server/settings';
import type * as AutostartModule from '../src/main/autostart';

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
function clickFlow(id: string, startUrl: string): Flow {
  const now = new Date().toISOString();
  const steps: Step[] = [{
    id: 'save',
    type: 'click',
    isSubmit: true,
    target: { strategies: [{ kind: 'css', value: '#save', score: 90 }], tagName: 'BUTTON' },
  }];
  return { id, name: 'Check-in-Klick', startUrl, steps, autoSubmit: true, createdAt: now, updatedAt: now };
}
function promptFlow(id: string, startUrl: string): Flow {
  const now = new Date().toISOString();
  const steps: Step[] = [{
    id: 'prompt-title',
    type: 'type',
    clearFirst: true,
    target: { strategies: [{ kind: 'css', value: '#title', score: 90 }], tagName: 'INPUT' },
    source: { kind: 'prompt', promptLabel: 'Titel eingeben' },
  }];
  return { id, name: 'Prompt-Test', startUrl, steps, autoSubmit: false, createdAt: now, updatedAt: now };
}
function runRecord(site: Site, flow: Flow, loginId: string, newId: () => string): PublishRun {
  return {
    id: newId(), datasetId: '', datasetTitle: '', siteId: site.id, siteName: site.name,
    flowId: flow.id, flowName: flow.name, loginId, status: 'running',
    startedAt: new Date().toISOString(), captured: {}, log: [],
  };
}

async function main(): Promise<void> {
  console.log('=== MultiPublish Startup-Scheduler-Test ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-scheduler-test-'));
  process.env.MF_TEST_USERDATA = path.join(root, 'userdata');
  process.env.MF_TEST_STARTUP_DELAY_MS = '300';
  process.env.MF_TEST_INTERACTION_TIMEOUT_MS = '300';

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
  const { apiImpl } = require('../src/main/api') as typeof ApiModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const startup = require('../src/main/startupScheduler') as typeof StartupModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { getAutostartStatus } = require('../src/main/autostart') as typeof AutostartModule;

  saveSettings({ ...loadSettings(), headless: true });
  const replica = await startReplicaServer(0);
  const now = new Date().toISOString();
  const flow = clickFlow(newId(), `${replica.url}/multi-login-test`);
  const prompt = promptFlow(newId(), `${replica.url}/multi-login-test`);
  const site: Site = {
    id: newId(), name: 'Scheduler-Replik', baseUrl: replica.url,
    loginUrl: `${replica.url}/whoami`, createdAt: now, flows: [flow, prompt],
  };
  storage.saveSite(site);
  const alice = storage.ensureDefaultLogin(site.id)!;
  alice.name = 'Alice';
  storage.saveLogin(alice);
  const bob = storage.saveLogin({ id: newId(), siteId: site.id, name: 'Bob', createdAt: now, isDefault: false });

  try {
    console.log('--- CRUD, Validierung und Persistenz ---');
    await expectRejects(() => apiImpl.createSchedulerJob({ siteId: site.id, flowId: flow.id, enabled: true }), 'Job ohne Login-Auswahl wird abgelehnt');
    await expectRejects(() => apiImpl.createSchedulerJob({ siteId: site.id, flowId: flow.id, loginId: alice.id, allLogins: true, enabled: true }), 'loginId und allLogins zusammen werden abgelehnt');
    await expectRejects(() => apiImpl.createSchedulerJob({ siteId: site.id, flowId: flow.id, loginId: alice.id, datasetId: 'fehlt', enabled: true }), 'unbekannter Datensatz wird abgelehnt');

    const job = await apiImpl.createSchedulerJob({ siteId: site.id, flowId: flow.id, allLogins: true, enabled: false });
    expect(!job.datasetId, 'datasetless Job wird akzeptiert');
    const renamed = await apiImpl.updateSchedulerJob({ ...job, enabled: true });
    expect(renamed.enabled, 'Job kann aktiviert werden');
    expect((await apiImpl.listSchedulerJobs()).length === 1, 'Job ist über die API sichtbar');
    const schedulerFile = path.join(storage.root, 'data', 'scheduler.json');
    expect(fs.existsSync(schedulerFile), 'scheduler.json wurde persistiert');
    expect(JSON.parse(fs.readFileSync(schedulerFile, 'utf-8'))[0].id === job.id, 'persistierte Job-ID stimmt');

    console.log('\n--- Autostart im Electron-Stub ---');
    // Linux ist seit der XDG-Autostart-Unterstützung ein vollwertiger Pfad —
    // die „nicht verfügbar"-Erwartung prüft deshalb eine unbekannte Plattform.
    // Die XDG-Datei-Logik selbst testet scripts/test-autostart.ts im Detail.
    const unsupported = getAutostartStatus({ getLoginItemSettings: () => ({ openAtLogin: false }), setLoginItemSettings: () => undefined }, 'darwin');
    expect(unsupported.available === false && unsupported.openAtLogin === false, 'Unbekannte Plattform meldet Autostart sauber als nicht verfügbar');
    const autoAfter = await apiImpl.setAutostartEnabled(true);
    expect(autoAfter.available === true && autoAfter.openAtLogin === true, 'Autostart-Aktivierung funktioniert im Windows-Stub');
    const auto = await apiImpl.getAutostartStatus();
    expect(auto.openAtLogin === true, 'Autostart-Status wird erneut gelesen');

    console.log('\n--- Login-Sessions vorbereiten ---');
    for (const [login, user] of [[alice, 'alice'], [bob, 'bob']] as const) {
      const page = await sessionManager.newPage(site.id, login.id);
      await page.goto(`${replica.url}/api/login?user=${user}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#whoami-user', { timeout: 5000 });
      expect(((await page.locator('#whoami-user').textContent()) ?? '').trim() === user, `${user}-Session ist vorbereitet`);
    }

    console.log('\n--- Startup-Ausführung ---');
    const events: string[] = [];
    let confirmCount = 0;
    // Die interaktiven Bestätigungen beantwortet der Test direkt mit 'click'.
    startup.setStartupRunExecutor(async (dataset, siteId, flowId, opts) => {
      events.push(`start:${opts?.loginId ?? '-'}`);
      const flowForRun = storage.getSite(siteId)?.flows.find((entry) => entry.id === flowId);
      if (!flowForRun) throw new Error(`Testflow nicht gefunden: ${flowId}`);
      const callbacks: RunCallbacks = {
        onUpdate: (run) => storage.saveRun(run),
        requestInput: async () => '',
        waitForUserConfirm: async () => {
          confirmCount++;
          return 'click';
        },
      };
      const result = await runFlow(dataset, siteId, flowForRun, opts ?? {}, callbacks);
      events.push(`end:${opts?.loginId ?? '-'}`);
      return result;
    });

    startup.scheduleStartupJobs(300);
    const deadline = Date.now() + 30_000;
    let runs: PublishRun[] = [];
    while (Date.now() < deadline) {
      runs = storage.listRuns().filter((run) => run.siteId === site.id && run.flowId === flow.id);
      if (runs.length >= 2 && runs.every((run) => run.status !== 'running' && run.status !== 'pending' && run.status !== 'waiting_user')) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }

    expect(runs.length === 2, `allLogins erzeugt zwei Startup-Runs (war: ${runs.length})`);
    const byLogin = new Map(runs.map((run) => [run.loginId, run]));
    const runAlice = byLogin.get(alice.id);
    const runBob = byLogin.get(bob.id);
    expect(!!runAlice && !!runBob, 'beide Logins erhalten eigene Runs');
    expect(runAlice?.status === 'success', `Alice-Startup-Run erfolgreich (${runAlice?.errorMessage ?? runAlice?.status ?? 'fehlt'})`);
    expect(runBob?.status === 'success', `Bob-Startup-Run erfolgreich (${runBob?.errorMessage ?? runBob?.status ?? 'fehlt'})`);
    expect((runAlice?.resultUrl ?? '').includes('/published/alice/'), `Alice-Ergebnis-URL stimmt (${runAlice?.resultUrl ?? '-'})`);
    expect((runBob?.resultUrl ?? '').includes('/published/bob/'), `Bob-Ergebnis-URL stimmt (${runBob?.resultUrl ?? '-'})`);
    expect(confirmCount === 2, `autoSubmit=false erzwingt zwei Bestätigungspausen (war: ${confirmCount})`);
    const serial = events.length === 4 && events[0].startsWith('start:') && events[1] === `end:${events[0].slice(6)}` && events[2].startsWith('start:') && events[3] === `end:${events[2].slice(6)}`;
    expect(serial, `Startup-Runs laufen seriell (${events.join(' | ') || 'keine Events'})`);

    console.log('\n--- Interaktions-Timeouts ---');
    const never = () => new Promise<never>(() => undefined);
    const timeoutCallbacks: RunCallbacks = {
      onUpdate: (run) => storage.saveRun(run),
      requestInput: never,
      waitForUserConfirm: never,
    };
    const emptyDataset: Dataset = {
      id: 'scheduler-no-dataset', title: '—', description: '', shortDescription: '', tags: [], files: [], customFields: {},
      createdAt: now, updatedAt: now,
    };
    const inputResult = await runFlow(emptyDataset, site.id, prompt, { loginId: alice.id, autoSubmit: false, interactionTimeoutMs: 300 }, timeoutCallbacks);
    expect(inputResult.status === 'error' && (inputResult.errorMessage ?? '').includes('Keine Antwort'), `Eingabe-Timeout greift (${inputResult.errorMessage ?? inputResult.status})`);

    const confirmResult = await runFlow(emptyDataset, site.id, flow, { loginId: alice.id, autoSubmit: false, interactionTimeoutMs: 300 }, timeoutCallbacks);
    expect(confirmResult.status === 'error' && (confirmResult.errorMessage ?? '').includes('Keine Antwort'), `Bestätigungs-Timeout greift (${confirmResult.errorMessage ?? confirmResult.status})`);

    console.log('\n--- Löschen ---');
    await apiImpl.deleteSchedulerJob(job.id);
    expect((await apiImpl.listSchedulerJobs()).length === 0, 'Job kann gelöscht werden');
  } finally {
    await sessionManager.closeAll().catch(() => undefined);
    await replica.close();
    fs.rmSync(root, { recursive: true, force: true });
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Scheduler-Test abgestürzt:', err);
  process.exit(1);
});
