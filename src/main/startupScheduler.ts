import type { Dataset, PublishRun, RunFlowOptions, SchedulerJob } from '@shared/types';
import { nextScheduledRunAt } from '@shared/scheduleUtils';
import { storage } from './storage';
import { listSchedulerJobs, markSchedulerJobTriggered } from './schedulerStore';
import { enqueuePublishTask, resolveLoginPlan, type PublishLoginOptions } from './server/publishService';

/**
 * Scheduler für automatische Abläufe. Die Datei enthält zwei eng verwandte
 * Teile:
 *
 * 1. Startup-Ausführung: Jobs mit schedule.type = 'startup' werden einmalig
 *    kurz nach dem App-Start eingeplant (bisheriges Verhalten).
 * 2. Timer-Engine: Jobs mit daily/weekly/interval werden über einen zentralen
 *    setTimeout auf die jeweils nächste Fälligkeit eingeplant. Nach jeder
 *    Ausführung und jeder Job-Änderung wird dieser eine Timer neu berechnet.
 *
 * Beide Wege nutzen dieselbe serielle Publish-Queue wie API-/MCP-Läufe und
 * denselben Interaktionsweg wie manuelle Läufe.
 *
 * Sicherheitsregel: Automatische Läufe setzen autoSubmit immer auf false. Ein
 * Schritt mit isSubmit erreicht deshalb niemals automatisch den finalen
 * Absende-Klick, sondern endet in der normalen Bestätigungspause.
 */

export const STARTUP_RUN_DELAY_MS = 10_000;

/**
 * Node verzögert Timer oberhalb des signed-32-bit-Bereichs auf 1 ms. Sehr
 * große Intervalle werden deshalb in sicheren Etappen neu geplant; fällig wird
 * ein Job erst, wenn die Due-Prüfung zuschlagt.
 */
const MAX_TIMER_DELAY_MS = 2_147_000_000;

/**
 * Timer sind keine Echtzeitgarantien. Die kleine Toleranz verhindert, dass ein
 * systembedingt minimal zu früh aufgeweckter Timer sofort wieder neu geplant
 * wird, ohne den Job auszulösen.
 */
const TIMER_DUE_TOLERANCE_MS = 250;

export type StartupRunExecutor = (
  dataset: Dataset | null,
  siteId: string,
  flowId: string,
  opts?: RunFlowOptions,
) => Promise<PublishRun>;

let startupRunExecutor: StartupRunExecutor | null = null;

/** Wird einmalig aus api.ts registriert, analog zum RunExecutor der Publish-API. */
export function setStartupRunExecutor(executor: StartupRunExecutor): void {
  startupRunExecutor = executor;
}

export interface StartupRunOptions {
  delayMs?: number;
  /** Nur für Tests/Diagnose kürzer einstellbar; Standard ist der normale Interaktions-Timeout */
  interactionTimeoutMs?: number;
}

export interface StartupRunSummary {
  jobsTotal: number;
  jobsEnabled: number;
  jobsSkipped: number;
  plannedRuns: number;
  errors: string[];
}

let startupTimer: NodeJS.Timeout | null = null;
let startupExecutionActive = false;

function datasetForJob(job: SchedulerJob): Dataset | null {
  if (!job.datasetId) return null;
  const dataset = storage.getDataset(job.datasetId);
  if (!dataset) throw new Error(`Eintrag des Zeitplan-Jobs nicht gefunden: ${job.datasetId}`);
  return dataset;
}

/** Validiert gelöschte/veränderte Referenzen und expandiert den Login wie in der Publish-Queue. */
function expandJobLogins(job: SchedulerJob): { id: string; name: string }[] {
  const site = storage.getSite(job.siteId);
  if (!site) throw new Error(`Seite des Zeitplan-Jobs nicht gefunden: ${job.siteId}`);
  const flow = site.flows.find((entry) => entry.id === job.flowId);
  if (!flow) throw new Error(`Ablauf des Zeitplan-Jobs nicht gefunden auf „${site.name}“: ${job.flowId}`);
  if (job.datasetId && !storage.getDataset(job.datasetId)) {
    throw new Error(`Eintrag des Zeitplan-Jobs nicht gefunden: ${job.datasetId}`);
  }

  const options: PublishLoginOptions = job.allLogins
    ? { allLogins: true }
    : job.loginId
      ? { loginIds: { [job.siteId]: job.loginId } }
      : {};
  return resolveLoginPlan(job.siteId, site.name, options);
}

/** Gemeinsames Einreihen aller Login-Ausprägungen eines Jobs in die serielle Queue. */
function enqueueJobRuns(
  job: SchedulerJob,
  logins: { id: string; name: string }[],
  labelPrefix: string,
  interactionTimeoutMs?: number,
): Promise<void>[] {
  return logins.map((login) => enqueuePublishTask(`${labelPrefix} ${job.id}/${login.name}`, async () => {
    if (!startupRunExecutor) {
      throw new Error('Zeitplan-Ausführung ist nicht initialisiert (setStartupRunExecutor)');
    }
    await startupRunExecutor(datasetForJob(job), job.siteId, job.flowId, {
      loginId: login.id,
      autoSubmit: false,
      interactionTimeoutMs,
    });
  }));
}

/**
 * Plant alle aktivierten Startup-Jobs in die serielle Publish-Queue und wartet,
 * bis die eingereihten Ausführungen abgeschlossen sind. Einzelne fehlerhafte
 * oder verwaiste Jobs werden übersprungen und stoppen weder App-Start noch Queue.
 */
export async function runStartupJobs(options: StartupRunOptions = {}): Promise<StartupRunSummary> {
  if (startupExecutionActive) {
    return {
      jobsTotal: 0,
      jobsEnabled: 0,
      jobsSkipped: 0,
      plannedRuns: 0,
      errors: ['Startup-Ausführung läuft bereits'],
    };
  }

  startupExecutionActive = true;
  const jobs = listSchedulerJobs();
  // Alt-Jobs werden bereits beim Laden auf schedule.type='startup' normalisiert.
  // Zeitgesteuerte Jobs gehören bewusst nicht in die Startup-Welle.
  const enabledJobs = jobs.filter((job) => job.enabled && job.schedule.type === 'startup');
  const errors: string[] = [];
  const queued: Promise<void>[] = [];
  let jobsSkipped = 0;
  let plannedRuns = 0;

  try {
    for (const job of enabledJobs) {
      let logins: { id: string; name: string }[];
      try {
        logins = expandJobLogins(job);
      } catch (err) {
        jobsSkipped += 1;
        const message = err instanceof Error ? err.message : String(err);
        errors.push(message);
        console.error(`[startupScheduler] Job ${job.id} übersprungen: ${message}`);
        continue;
      }

      plannedRuns += logins.length;
      queued.push(...enqueueJobRuns(job, logins, 'Startup-Lauf', options.interactionTimeoutMs));
    }

    await Promise.all(queued);
    if (plannedRuns > 0 || jobsSkipped > 0) {
      console.log(`[startupScheduler] Startup-Ausführung beendet: ${plannedRuns} Läufe eingeplant, ${jobsSkipped} Jobs übersprungen.`);
    }
    return {
      jobsTotal: jobs.length,
      jobsEnabled: enabledJobs.length,
      jobsSkipped,
      plannedRuns,
      errors,
    };
  } finally {
    startupExecutionActive = false;
  }
}

/**
 * Verzögerter Einstiegspunkt beim App-Start. Mehrfachaufrufe werden ignoriert,
 * damit z. B. ein späterer activate-Event keine zweite Startup-Welle auslöst.
 */
export function scheduleStartupJobs(delayMs: number = STARTUP_RUN_DELAY_MS): void {
  if (startupTimer) return;
  startupTimer = setTimeout(() => {
    startupTimer = null;
    void runStartupJobs().catch((err) => {
      console.error('[startupScheduler] Unerwarteter Fehler der Startup-Ausführung:', err);
    });
  }, delayMs);
  console.log(`[startupScheduler] Aktivierte Startup-Jobs werden in ${Math.round(delayMs / 1000)} Sekunden ausgeführt.`);
}

/** Nur für Tests: einen noch nicht ausgelösten Startup-Timer wieder entfernen. */
export function cancelScheduledStartupJobs(): void {
  if (!startupTimer) return;
  clearTimeout(startupTimer);
  startupTimer = null;
}

// ---------------------------------------------------------------------------
// Timer-Engine für daily/weekly/interval
// ---------------------------------------------------------------------------

let timedSchedulerRunning = false;
let timedSchedulerTimer: NodeJS.Timeout | null = null;
let timedSchedulerGeneration = 0;
const timedJobsInFlight = new Set<string>();

function clearTimedSchedulerTimer(): void {
  if (!timedSchedulerTimer) return;
  clearTimeout(timedSchedulerTimer);
  timedSchedulerTimer = null;
}

function nextRunForJob(job: SchedulerJob, from: Date): Date | null {
  if (job.schedule.type === 'startup') return null;
  // updatedAt ist der stabile Anker für das erste Intervall. Dadurch bleibt
  // die bereits geplante erste Fälligkeit auch dann reproduzierbar, wenn die
  // Engine nach einer Job-Änderung oder einem Prozess-Neustart neu rechnet.
  return nextScheduledRunAt(job.schedule, job.lastRunAt, from, job.updatedAt ?? job.createdAt);
}

/**
 * Berechnet aus dem aktuellen Persistenzstand die früheste zukünftige
 * Fälligkeit und installiert genau einen zentralen Timer. Jeder Aufruf ersetzt
 * den vorherigen Timer vollständig; die Generation verhindert zusätzlich, dass
 * ein bereits in der Eventloop wartender veralteter Callback noch auslöst.
 */
function planNextTimedRun(): void {
  clearTimedSchedulerTimer();
  const generation = ++timedSchedulerGeneration;
  if (!timedSchedulerRunning) return;

  const now = new Date();
  const plannedDueTimes = new Map<string, number>();
  let earliest: { job: SchedulerJob; dueAt: Date } | null = null;
  for (const job of listSchedulerJobs()) {
    if (!job.enabled || job.schedule.type === 'startup' || timedJobsInFlight.has(job.id)) continue;
    const dueAt = nextRunForJob(job, now);
    if (!dueAt) continue;
    plannedDueTimes.set(job.id, dueAt.getTime());
    if (!earliest || dueAt.getTime() < earliest.dueAt.getTime()) {
      earliest = { job, dueAt };
    }
  }
  if (!earliest) return;

  const delay = Math.min(
    MAX_TIMER_DELAY_MS,
    Math.max(0, earliest.dueAt.getTime() - now.getTime()),
  );
  timedSchedulerTimer = setTimeout(() => {
    timedSchedulerTimer = null;
    if (!timedSchedulerRunning || generation !== timedSchedulerGeneration) return;
    fireDueTimedJobs(plannedDueTimes);
    planNextTimedRun();
  }, delay);
}

/**
 * Löst alle zum aktuellen Zeitpunkt fälligen Jobs aus (mehrere können dieselbe
 * Minute treffen). Die Due-Zeiten kommen bewusst aus der Planungsrunde des
 * aktiven Timers. nextScheduledRunAt ist absichtlich eine strikte
 * Zukunftsfunktion; wenn sie im Timer-Callback erneut auf „jetzt“ angewendet
 * würde, würde sie den gerade erreichten Termin bereits als vergangen
 * interpretieren und auf den nächsten Rhythmus-Punkt rollen. Der eingefrorene
 * Plan verhindert diesen Off-by-one-Effekt. Beim App-Neustart gibt es keinen
 * eingefrorenen Plan — deshalb werden verpasste Termine weiterhin nicht
 * nachgeholt.
 */
function fireDueTimedJobs(plannedDueTimes: ReadonlyMap<string, number>): void {
  const nowWithTolerance = Date.now() + TIMER_DUE_TOLERANCE_MS;
  for (const job of listSchedulerJobs()) {
    if (!job.enabled || job.schedule.type === 'startup' || timedJobsInFlight.has(job.id)) continue;
    const plannedAt = plannedDueTimes.get(job.id);
    if (plannedAt === undefined || plannedAt > nowWithTolerance) continue;
    triggerTimedJob(job);
  }
}

async function executeTimedJob(job: SchedulerJob): Promise<void> {
  // lastRunAt wird bereits bei der Auslösung persistiert, nicht erst am Ende.
  // Dadurch kann derselbe Termin auch bei Editieren während des Laufs, einem
  // Fehler der Zielreferenzen oder einem App-Neustart nicht doppelt ausgelöst
  // werden.
  try {
    markSchedulerJobTriggered(job.id, new Date().toISOString());
  } catch (err) {
    console.error(`[startupScheduler] lastRunAt für Job ${job.id} konnte nicht gespeichert werden:`, err);
  }

  let logins: { id: string; name: string }[];
  try {
    logins = expandJobLogins(job);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[startupScheduler] Zeitplan-Job ${job.id} übersprungen: ${message}`);
    return;
  }

  const queued = enqueueJobRuns(job, logins, 'Zeitplan-Lauf');
  await Promise.all(queued);
  console.log(`[startupScheduler] Zeitplan-Job ${job.id} abgeschlossen (${logins.length} Lauf/Läufe).`);
}

function triggerTimedJob(job: SchedulerJob): void {
  if (timedJobsInFlight.has(job.id)) return;
  timedJobsInFlight.add(job.id);
  console.log(`[startupScheduler] Zeitplan-Job ${job.id} ist fällig und wird eingeplant.`);
  void executeTimedJob(job)
    .catch((err) => {
      // Einzelne Jobfehler dürfen die Timer-Engine niemals stoppen.
      console.error(`[startupScheduler] Unerwarteter Fehler in Zeitplan-Job ${job.id}:`, err);
    })
    .finally(() => {
      timedJobsInFlight.delete(job.id);
      rescheduleTimedJobs();
    });
}

/**
 * Löst einen Job sofort manuell aus — unabhängig von enabled und Termin,
 * damit Zeitpläne getestet werden können, ohne auf die Uhrzeit zu warten.
 * Nutzt denselben Ausführungspfad wie die Timer-Engine (serielle Queue,
 * gemeinsamer In-flight-Schutz), berührt aber lastRunAt nicht: Manuelle
 * Läufe beeinflussen den Zeitplan nicht. Validierungsfehler (fehlende
 * Seite/Ablauf/Eintrag, bereits laufend) werden synchron geworfen, damit
 * sie sofort in der UI erscheinen; die Läufe selbst gehen in die Queue.
 */
export function runSchedulerJobNow(jobId: string): void {
  const job = listSchedulerJobs().find((entry) => entry.id === jobId);
  if (!job) throw new Error(`Zeitplan-Job nicht gefunden: ${jobId}`);
  if (timedJobsInFlight.has(job.id)) {
    throw new Error('manualRunAlreadyRunning');
  }
  const logins = expandJobLogins(job);

  timedJobsInFlight.add(job.id);
  const queued = enqueueJobRuns(job, logins, 'Manueller Lauf');
  void Promise.all(queued)
    .catch((err) => {
      console.error(`[startupScheduler] Fehler im manuellen Lauf von Job ${job.id}:`, err);
    })
    .finally(() => {
      timedJobsInFlight.delete(job.id);
    });
}

/**
 * Startet die Timer-Engine. Die Funktion ist idempotent; ein erneuter Aufruf
 * plant lediglich auf Grundlage des aktuellen Jobbestands neu.
 */
export function startTimedScheduler(): void {
  if (timedSchedulerRunning) {
    rescheduleTimedJobs();
    return;
  }
  timedSchedulerRunning = true;
  console.log('[startupScheduler] Timer-Engine für Zeitplan-Jobs gestartet.');
  planNextTimedRun();
}

/** Stoppt zukünftige Timer. Bereits eingeplante/laufende Queue-Ausführungen werden nicht abgebrochen. */
export function stopTimedScheduler(): void {
  timedSchedulerRunning = false;
  timedSchedulerGeneration += 1;
  clearTimedSchedulerTimer();
}

/**
 * Muss nach create/update/delete von Jobs aufgerufen werden. Solange die Engine
 * nicht läuft (z. B. in kleinen Store-Tests), ist das bewusst ein No-op.
 */
export function rescheduleTimedJobs(): void {
  if (!timedSchedulerRunning) return;
  planNextTimedRun();
}
