import type { PublishRun, RunFlowOptions } from '@shared/types';
import { storage } from '../storage';

/**
 * Gemeinsame Veröffentlichungs-Logik für die lokale HTTP-API und den
 * MCP-Server. Beide Schnittstellen rufen ausschließlich diese Funktionen
 * auf, damit Verhalten und Validierung identisch bleiben.
 *
 * Die eigentliche Ausführung liegt bei apiImpl.runFlow — exakt dieselbe
 * Logik wie bei Veröffentlichungen aus der App-Oberfläche, inklusive
 * Live-Updates im Renderer und interaktiven Rückfragen (Input/Confirm).
 * Sie wird per setRunExecutor() injiziert (von api.ts bei Modulinitialisierung),
 * damit hier keine Import-Zirkel entstehen:
 *   api.ts → serverManager → apiServer → publishService  (kein Rückpfeil!)
 *
 * Mehrere Zielseiten werden — wie im Veröffentlichen-Assistenten —
 * nacheinander abgearbeitet, nicht parallel. Eine modulweite Warteschlange
 * stellt sicher, dass sich auch Läufe aus verschiedenen API-Aufrufen
 * nicht überlappen.
 */

export type RunExecutor = (
  datasetId: string,
  siteId: string,
  flowId: string,
  opts?: RunFlowOptions,
) => Promise<PublishRun>;

let runExecutor: RunExecutor | null = null;

/** Wird einmalig aus api.ts heraus registriert */
export function setRunExecutor(executor: RunExecutor): void {
  runExecutor = executor;
}

export interface PublishPlanItem {
  siteId: string;
  siteName: string;
  flowId: string;
  flowName: string;
  loginId: string;
  loginName: string;
  queuePosition: number;
}

export interface PublishLoginOptions {
  /** Pro Seite ein Login oder mehrere Logins: loginIds[<siteId>] */
  loginIds?: Record<string, string | string[]>;
  /** true = für jede Zielseite alle vorhandenen Logins nacheinander ausführen */
  allLogins?: boolean;
}

export interface PublishStartResult {
  datasetId: string;
  datasetTitle: string;
  planned: PublishPlanItem[];
  startedAt: string;
  statusUrl: string;
  note: string;
}

export class PublishValidationError extends Error {
  constructor(
    message: string,
    readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'PublishValidationError';
  }
}

/** Warteschlangen-Ende: jeder neue Lauf hängt sich ans Ende dieser Kette */
let queueTail: Promise<void> = Promise.resolve();
let queueLength = 0;

/** Anzahl der aktuell wartenden oder laufenden, über die API gestarteten Läufe */
export function publishQueueLength(): number {
  return queueLength;
}

/**
 * Reiht eine einzelne Ausführung in die globale serielle Publish-Queue ein.
 * API-/MCP-Läufe und Startup-Scheduler-Läufe nutzen denselben Mechanismus,
 * damit sich Browser-Automationen niemals überlappen. Fehler werden geloggt,
 * aber nicht weiter geworfen: Die Queue muss immer mit dem nächsten Lauf
 * fortsetzen können.
 */
export function enqueuePublishTask(label: string, task: () => Promise<void>): Promise<void> {
  queueLength += 1;
  const execution = queueTail.then(async () => {
    try {
      await task();
    } catch (err) {
      console.error(`${label} fehlgeschlagen:`, err);
    } finally {
      queueLength -= 1;
    }
  });
  queueTail = execution;
  return execution;
}

function uniqueStrings(values: string[]): string[] {
  return [...new Set(values)];
}

/**
 * Löst die gewünschten Logins einer Zielseite auf und validiert sie streng.
 * Ohne Angabe wird der Standard-Login verwendet; allLogins expandiert auf alle
 * Logins der Seite. loginIds akzeptiert bewusst sowohl einen einzelnen String
 * als auch ein Array, damit REST-Clients beide naheliegenden Formen nutzen können.
 */
export function resolveLoginPlan(siteId: string, siteName: string, options?: PublishLoginOptions): { id: string; name: string }[] {
  storage.ensureDefaultLogin(siteId);
  const all = storage.listLoginsForSite(siteId);
  if (all.length === 0) {
    throw new PublishValidationError(`Die Seite „${siteName}“ hat keinen Login.`, 422);
  }
  if (options?.allLogins === true) {
    return all.map((login) => ({ id: login.id, name: login.name }));
  }

  const raw = options?.loginIds?.[siteId];
  if (raw === undefined) {
    const fallback = all.find((login) => login.isDefault) ?? all[0];
    return [{ id: fallback.id, name: fallback.name }];
  }

  const requested = typeof raw === 'string' ? [raw] : Array.isArray(raw) ? raw : null;
  if (!requested || requested.length === 0 || requested.some((id) => typeof id !== 'string' || !id)) {
    throw new PublishValidationError(`loginIds für Seite „${siteName}“ muss ein String oder ein nicht-leeres String-Array sein`);
  }

  return uniqueStrings(requested).map((id) => {
    const login = all.find((entry) => entry.id === id);
    if (!login) {
      throw new PublishValidationError(`Login nicht gefunden auf Seite „${siteName}“: ${id}`, 404);
    }
    return { id: login.id, name: login.name };
  });
}

/**
 * Validiert den Auftrag und reiht die Läufe in die Warteschlange.
 * Gibt sofort zurück — die Läufe erscheinen wenige Sekunden später
 * unter listRuns() bzw. GET /api/runs (neueste zuerst).
 *
 * Wirft PublishValidationError mit passendem Statuscode bei ungültigen Eingaben.
 */
export function startPublish(
  datasetId: string,
  siteIds: string[],
  flowIds?: Record<string, string>,
  loginOptions?: PublishLoginOptions,
): PublishStartResult {
  if (!datasetId || typeof datasetId !== 'string') {
    throw new PublishValidationError('datasetId fehlt oder ist ungültig');
  }
  const dataset = storage.getDataset(datasetId);
  if (!dataset) {
    throw new PublishValidationError(`Eintrag nicht gefunden: ${datasetId}`, 404);
  }
  if (!Array.isArray(siteIds) || siteIds.length === 0) {
    throw new PublishValidationError('siteIds muss ein nicht-leeres Array sein');
  }

  const planned: PublishPlanItem[] = [];
  for (const siteId of siteIds) {
    if (typeof siteId !== 'string' || !siteId) {
      throw new PublishValidationError('siteIds enthält einen ungültigen Eintrag');
    }
    const site = storage.getSite(siteId);
    if (!site) {
      throw new PublishValidationError(`Seite nicht gefunden: ${siteId}`, 404);
    }
    if (site.flows.length === 0) {
      throw new PublishValidationError(
        `Die Seite „${site.name}“ hat keinen Ablauf. Zeichne zuerst einen Ablauf auf.`,
        422,
      );
    }
    // Standard: erster Ablauf der Seite (wie im Veröffentlichen-Assistenten).
    // Optional kann pro Seite ein Ablauf über flowIds[<siteId>] gewählt werden.
    const wantedFlowId = flowIds?.[siteId];
    const flow = wantedFlowId
      ? site.flows.find((f) => f.id === wantedFlowId)
      : site.flows[0];
    if (!flow) {
      throw new PublishValidationError(
        `Ablauf ${wantedFlowId} nicht gefunden auf Seite „${site.name}“`,
        404,
      );
    }
    const logins = resolveLoginPlan(site.id, site.name, loginOptions);
    for (const login of logins) {
      planned.push({
        siteId: site.id,
        siteName: site.name,
        flowId: flow.id,
        flowName: flow.name,
        loginId: login.id,
        loginName: login.name,
        queuePosition: queueLength + planned.length,
      });
    }
  }

  const startedAt = new Date().toISOString();

  for (const item of planned) {
    void enqueuePublishTask(`API-Lauf auf ${item.siteName}`, async () => {
      if (!runExecutor) {
        throw new Error('Veröffentlichungs-Ausführung ist nicht initialisiert (setRunExecutor)');
      }
      await runExecutor(dataset.id, item.siteId, item.flowId, { loginId: item.loginId });
    });
  }

  return {
    datasetId: dataset.id,
    datasetTitle: dataset.title,
    planned,
    startedAt,
    statusUrl: '/api/runs',
    note:
      'Die Läufe werden nacheinander ausgeführt und erscheinen innerhalb weniger Sekunden ' +
      'in GET /api/runs (neueste zuerst). Status und Ergebnis-URL pro Lauf über GET /api/runs/<id>.',
  };
}

// ---------------------------------------------------------------------------
// Lese-Funktionen, die beide Server gemeinsam nutzen
// ---------------------------------------------------------------------------

export function listRunsForApi(limit?: number): PublishRun[] {
  const runs = storage.listRuns();
  return limit && limit > 0 ? runs.slice(0, limit) : runs;
}

export function getRunForApi(runId: string): PublishRun | undefined {
  return storage.listRuns().find((r) => r.id === runId);
}
