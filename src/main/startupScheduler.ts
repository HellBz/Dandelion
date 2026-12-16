import type { Dataset, PublishRun, RunFlowOptions, SchedulerJob } from '@shared/types';
import { storage } from './storage';
import { listSchedulerJobs } from './schedulerStore';
import { enqueuePublishTask, resolveLoginPlan, type PublishLoginOptions } from './server/publishService';

/**
 * Startup-Scheduler: führt aktivierte Zeitplan-Jobs einmalig nach dem
 * App-Start aus. Die Ausführung selbst geht über denselben seriellen
 * Publish-Queue-Mechanismus wie API-/MCP-Läufe und über denselben
 * Interaktionsweg wie manuelle Läufe.
 *
 * Sicherheitsregel: Startup-Läufe setzen autoSubmit immer auf false. Ein
 * Schritt mit isSubmit erreicht deshalb niemals automatisch den finalen
 * Absende-Klick, sondern endet in der normalen Bestätigungspause.
 */

export const STARTUP_RUN_DELAY_MS = 10_000;
export const STARTUP_EMPTY_DATASET_ID = 'scheduler-no-dataset';

export type StartupRunExecutor = (
  dataset: Dataset,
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

function emptyDataset(): Dataset {
  const now = new Date().toISOString();
  return {
    id: STARTUP_EMPTY_DATASET_ID,
    // Neutraler Platzhalter statt eines erfundenen Eintrags — der Verlauf
    // zeigt dadurch klar, dass der Ablauf bewusst ohne Eintragsdaten lief.
    title: '—',
    description: '',
    shortDescription: '',
    tags: [],
    files: [],
    customFields: {},
    createdAt: now,
    updatedAt: now,
  };
}

function datasetForJob(job: SchedulerJob): Dataset {
  if (!job.datasetId) return emptyDataset();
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

/**
 * Plant alle aktivierten Jobs in die serielle Publish-Queue und wartet, bis
 * die eingereihten Ausführungen abgeschlossen sind. Einzelne fehlerhafte oder
 * verwaiste Jobs werden übersprungen und stoppen weder App-Start noch Queue.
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
  const enabledJobs = jobs.filter((job) => job.enabled);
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

      for (const login of logins) {
        plannedRuns += 1;
        queued.push(enqueuePublishTask(`Startup-Lauf ${job.id}/${login.name}`, async () => {
          if (!startupRunExecutor) {
            throw new Error('Startup-Ausführung ist nicht initialisiert (setStartupRunExecutor)');
          }
          await startupRunExecutor(datasetForJob(job), job.siteId, job.flowId, {
            loginId: login.id,
            autoSubmit: false,
            interactionTimeoutMs: options.interactionTimeoutMs,
          });
        }));
      }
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
  console.log(`[startupScheduler] Aktivierte Zeitplan-Jobs werden in ${Math.round(delayMs / 1000)} Sekunden ausgeführt.`);
}

/** Nur für Tests: einen noch nicht ausgelösten Timer wieder entfernen. */
export function cancelScheduledStartupJobs(): void {
  if (!startupTimer) return;
  clearTimeout(startupTimer);
  startupTimer = null;
}
