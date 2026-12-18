import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import type {
  AppSettings,
  AutostartStatus,
  CreationExportFile,
  CreationExportResult,
  CreationImportResult,
  CustomLanguagePackage,
  Dataset,
  DatasetFile,
  ElementRef,
  Flow,
  FormFieldDef,
  FormTemplate,
  LanguageExportRequest,
  LanguageExportResult,
  LanguagePackageFileResult,
  LoginSessionData,
  MultiFileApi,
  NotificationServiceKind,
  PublishRun,
  RecorderEvent,
  RunFlowOptions,
  SchedulerJob,
  SchedulerJobInput,
  SecretMeta,
  ServerStatus,
  SessionKeysPreview,
  Site,
  SiteLogin,
  SiteSessionStatus,
} from '@shared/types';
import { CREATION_EXPORT_EXTENSION } from '@shared/types';
import * as secretsStore from './secretsStore';
import { normalizeSchedulerSchedule, validateSchedulerSchedule, type SchedulerScheduleValidationError } from '@shared/scheduleUtils';
import {
  buildFormExportFile,
  buildSiteExportFile,
  importCreationPayload,
  parseCreationExport,
  serializeCreationExport,
} from './creationTransfer';
import { storage, newId } from './storage';
import { sessionManager, setContextInitHook } from './browser/sessionManager';
import { registerBindings, startRecording, stopRecording, pickElement } from './browser/browserController';
import { runFlow as executeFlow, abortRun } from './browser/flowRunner';
import {
  loadSettings,
  regenerateApiKey as regenerateApiKeyInStore,
  updateSettings as updateSettingsInStore,
} from './server/settings';
import { notifyRunEvent, sendTestNotification, type NotifyDeps, type SessionKeyValueData } from './notifier';
import { getServerStatus } from './server/serverManager';
import { setRunExecutor } from './server/publishService';
import { getAutostartStatus, setAutostartEnabled } from './autostart';
import {
  deleteSchedulerJobRecord,
  getSchedulerJob,
  insertSchedulerJob,
  listSchedulerJobs,
  updateSchedulerJobRecord,
} from './schedulerStore';
import { rescheduleTimedJobs, runSchedulerJobNow, setStartupRunExecutor } from './startupScheduler';

/**
 * Verdrahtet die komplette MultiFileApi über Electron-IPC.
 * Dieselbe API-Oberfläche kann später 1:1 von einem MCP-Server genutzt werden.
 */

// Pending Interaktionen für laufende Runs
const pendingInputs = new Map<string, (value: string) => void>();
const pendingConfirms = new Map<string, (mode: 'click' | 'skip') => void>();

function broadcast(channel: string, ...args: unknown[]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, ...args);
  }
}

function requireSite(siteId: string): Site {
  const site = storage.getSite(siteId);
  if (!site) throw new Error(`Site nicht gefunden: ${siteId}`);
  return site;
}

function requireDataset(datasetId: string): Dataset {
  const ds = storage.getDataset(datasetId);
  if (!ds) throw new Error(`Eintrag nicht gefunden: ${datasetId}`);
  return ds;
}

function requireLogin(siteId: string, loginId?: string): SiteLogin {
  requireSite(siteId);
  const login = storage.resolveLogin(siteId, loginId);
  if (!login) throw new Error(`Login nicht gefunden: ${loginId ?? '(Standard)'}`);
  return login;
}

/**
 * Profil-Zugriff für die cookie./localStorage.-Platzhalter des custom-
 * Benachrichtigungskanals: Liest (über den sessionManager gecacht) die
 * Profil-Daten des gewählten Logins und formt sie in schlüsselzugreifbare
 * Maps um. Wird dem Notifier injiziert, damit dieser electron-/browser-frei
 * bleibt; der Zugriff erfolgt lazy — nur wenn eine Vorlage Profil-Platzhalter
 * tatsächlich referenziert, wird überhaupt ein Profil gelesen.
 */
async function notificationSessionAccessor(siteId: string, loginId?: string): Promise<SessionKeyValueData> {
  const site = requireSite(siteId);
  const login = requireLogin(siteId, loginId);
  const snapshot = await sessionManager.readSessionData(siteId, login.id, site.baseUrl);
  const cookies: Record<string, string> = {};
  for (const cookie of snapshot.cookies) cookies[cookie.name] = cookie.value;
  const localStorageData: Record<string, string> = {};
  for (const entry of snapshot.localStorage) localStorageData[entry.key] = entry.value;
  return { cookies, localStorage: localStorageData };
}

const NOTIFY_DEPS: NotifyDeps = { sessionAccessor: notificationSessionAccessor };

/**
 * Maskierung für die Platzhalter-Vorschau — spiegelt bewusst die Session-
 * Daten-Anzeige der Oberfläche: leer als „(leer)", kurze Werte vollständig
 * verborgen, längere auf erste 4 + … + letzte 2 Zeichen gekürzt. Der IPC
 * previewSessionKeys gibt niemals vollständige Werte heraus.
 */
export function maskPreviewValue(value: string): string {
  if (!value) return '(leer)';
  if (value.length <= 8) return '••••••';
  return `${value.slice(0, 4)}…${value.slice(-2)}`;
}

/**
 * Gemeinsame Ausführung für Renderer, lokale API/MCP und Startup-Scheduler.
 * Der einzige Unterschied der Aufrufer ist, woher der Dataset-Datensatz kommt;
 * Validierung, Live-Updates, Interaktionen und Historie bleiben identisch.
 *
 * Zentrale Benachrichtigungs-Stelle: Jeder Lauf — egal ob aus der Oberfläche,
 * der lokalen API/MCP oder dem Zeitplan — läuft genau einmal hier hindurch,
 * deshalb gibt es pro Lauf auch genau eine Push-Benachrichtigung (bei
 * seriellen Queue-Läufen eine je Login). Manuelle Testläufe aus dem
 * Ablauf-Editor (opts.isTestRun) und abgebrochene Läufe werden bewusst nicht
 * gemeldet — beides hat der Nutzer unmittelbar vor Augen.
 */
async function executeDatasetRun(
  dataset: Dataset | null,
  siteId: string,
  flowId: string,
  opts?: RunFlowOptions,
  trigger?: string,
): Promise<PublishRun> {
  const site = requireSite(siteId);
  const flow = site.flows.find((f) => f.id === flowId);
  if (!flow) throw new Error(`Flow nicht gefunden: ${flowId}`);
  if (opts?.loginId) requireLogin(siteId, opts.loginId);

  const run = await executeFlow(dataset, siteId, flow, opts ?? {}, {
    onUpdate: (r) => {
      r.siteName = site.name;
      broadcast('run:update', r);
    },
    requestInput: (runId, promptLabel) => {
      broadcast('run:inputRequest', { runId, promptLabel });
      return new Promise<string>((resolve) => {
        pendingInputs.set(runId, resolve);
      });
    },
    waitForUserConfirm: (runId, message) => {
      broadcast('run:confirmRequest', { runId, message });
      return new Promise<'click' | 'skip'>((resolve) => {
        pendingConfirms.set(runId, resolve);
      });
    },
  });
  run.siteName = site.name;
  storage.saveRun(run);
  // ausstehende Interaktionen dieses Laufs aufräumen (keine hängenden Promises)
  pendingInputs.delete(run.id);
  pendingConfirms.delete(run.id);
  broadcast('run:update', run);

  // Push-Benachrichtigung: fire-and-forget, darf den Lauf niemals beeinflussen.
  // Der Lauf ist an dieser Stelle bereits final und gespeichert.
  if (!opts?.isTestRun && (run.status === 'success' || run.status === 'error')) {
    try {
      notifyRunEvent(
        {
          siteName: site.name,
          flowName: flow.name,
          loginName: run.loginName,
          status: run.status,
          durationMs:
            run.finishedAt && run.startedAt
              ? Math.max(0, Date.parse(run.finishedAt) - Date.parse(run.startedAt))
              : 0,
          errorMessage: run.errorMessage,
          triggeredBy: trigger,
        },
        loadSettings(),
        NOTIFY_DEPS,
      );
    } catch (err) {
      console.error('[notifier] Benachrichtigung konnte nicht ausgelöst werden:', err);
    }
  }

  return run;
}

function schedulerScheduleErrorText(error: SchedulerScheduleValidationError): string {
  switch (error) {
    case 'timeInvalid':
      return 'Bitte eine gültige Uhrzeit im Format HH:MM für den Zeitplan angeben.';
    case 'weekdaysRequired':
      return 'Bitte mindestens einen Wochentag für den wöchentlichen Zeitplan wählen.';
    case 'intervalInvalid':
      return 'Bitte eine gültige positive Minutenzahl für das Intervall angeben.';
    case 'intervalTooSmall':
      return 'Das Intervall muss mindestens 5 Minuten betragen.';
  }
}

function validateSchedulerJobInput(input: SchedulerJobInput): SchedulerJobInput {
  const siteId = typeof input.siteId === 'string' ? input.siteId.trim() : '';
  const flowId = typeof input.flowId === 'string' ? input.flowId.trim() : '';
  const site = siteId ? requireSite(siteId) : undefined;
  if (!site) throw new Error('Bitte eine Seite für den Zeitplan-Job wählen.');
  const flow = site.flows.find((entry) => entry.id === flowId);
  if (!flow) throw new Error('Bitte einen Ablauf für den Zeitplan-Job wählen.');

  const allLogins = input.allLogins === true;
  const loginId = typeof input.loginId === 'string' && input.loginId.trim() ? input.loginId.trim() : undefined;
  if (allLogins && loginId) throw new Error('Zeitplan-Job ungültig: loginId und allLogins schließen sich aus.');
  if (!allLogins) {
    if (!loginId) throw new Error('Bitte einen Login oder „alle Logins“ für den Zeitplan-Job wählen.');
    requireLogin(siteId, loginId);
  } else if (storage.listLoginsForSite(siteId).length === 0) {
    throw new Error('Diese Seite hat keinen Login für „alle Logins“.');
  }

  const datasetId = typeof input.datasetId === 'string' && input.datasetId.trim() ? input.datasetId.trim() : undefined;
  if (datasetId) requireDataset(datasetId);

  // Fehlende schedule-Felder sind Alt-Clients/Alt-Daten und bleiben Startup-
  // Jobs. Ein explizit mitgegebener, aber unbekannter Typ darf dagegen nicht
  // konservativ zu startup fallen: Sonst würde ein Client-Tippfehler beim
  // nächsten App-Start unerwartet einen automatischen Lauf auslösen.
  if (input.schedule !== undefined) {
    const rawSchedule = input.schedule as unknown;
    const rawType = rawSchedule && typeof rawSchedule === 'object' && !Array.isArray(rawSchedule)
      ? (rawSchedule as { type?: unknown }).type
      : undefined;
    if (rawType !== 'startup' && rawType !== 'daily' && rawType !== 'weekly' && rawType !== 'interval') {
      throw new Error('Bitte einen gültigen Zeitplan-Typ für den Zeitplan-Job wählen.');
    }
    if (rawType === 'weekly') {
      const rawWeekdays = (rawSchedule as { weekdays?: unknown }).weekdays;
      // normalizeSchedulerSchedule würde ungültige Einträge sonst still
      // verwerfen; an der API-Grenze sind sie eindeutig ein Client-Fehler.
      if (Array.isArray(rawWeekdays) && rawWeekdays.some((day) =>
        typeof day !== 'number' || !Number.isInteger(day) || day < 0 || day > 6,
      )) {
        throw new Error('Bitte gültige Wochentage (0 bis 6) für den wöchentlichen Zeitplan wählen.');
      }
    }
  }
  // Für neue Zeitpläne wird streng validiert, damit die Timer-Engine niemals
  // mit halben Eingaben plant.
  const schedule = normalizeSchedulerSchedule(input.schedule);
  const scheduleError = validateSchedulerSchedule(schedule);
  if (scheduleError) throw new Error(schedulerScheduleErrorText(scheduleError));

  return {
    siteId,
    flowId,
    loginId: allLogins ? undefined : loginId,
    allLogins,
    datasetId,
    schedule,
    enabled: input.enabled !== false,
  };
}

// ---------------------------------------------------------------------------
// Creations-Export: Dateiname und nativer Speicherdialog
// ---------------------------------------------------------------------------

/** Exporte bleiben kleine JSON-Dateien; der Wert deckt auch sehr lange Abläufe großzügig ab. */
const MAX_CREATION_EXPORT_BYTES = 5 * 1024 * 1024;

function sanitizeExportFileName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return cleaned || 'creation';
}

/**
 * Erzwingt die Doppelendung `.multipublish.json`, ohne eine bereits korrekte
 * oder eine schlichte `.json`-Eingabe des Nutzers zu verstümmeln.
 */
function ensureCreationExportExtension(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(CREATION_EXPORT_EXTENSION)) return filePath;
  if (lower.endsWith('.json')) {
    return filePath.slice(0, filePath.length - '.json'.length) + CREATION_EXPORT_EXTENSION;
  }
  return filePath + CREATION_EXPORT_EXTENSION;
}

async function writeCreationExportWithDialog(
  file: CreationExportFile,
  warnings: string[],
  name: string,
): Promise<CreationExportResult | null> {
  const content = serializeCreationExport(file);
  if (Buffer.byteLength(content, 'utf-8') > MAX_CREATION_EXPORT_BYTES) {
    throw new Error('Der Export ist zu groß — das deutet auf fehlerhafte Daten hin und wird abgebrochen.');
  }
  const win = BrowserWindow.getAllWindows()[0];
  const result = await dialog.showSaveDialog(win, {
    title: 'Creation exportieren',
    defaultPath: `${sanitizeExportFileName(name)}${CREATION_EXPORT_EXTENSION}`,
    filters: [{ name: 'MultiPublish-Export', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const filePath = ensureCreationExportExtension(result.filePath);
  fs.writeFileSync(filePath, content, 'utf-8');
  return { filePath, warnings };
}

// ---------------------------------------------------------------------------
// API-Implementierung (prozessneutral gehalten -> später MCP-fähig)
// ---------------------------------------------------------------------------

export const apiImpl = {
  // ---- Sites ----
  async listSites(): Promise<Site[]> {
    return storage.listSites();
  },

  async createSite(input: { name: string; baseUrl: string; loginUrl: string }): Promise<Site> {
    const site: Site = {
      id: newId(),
      name: input.name.trim(),
      baseUrl: input.baseUrl.trim(),
      loginUrl: input.loginUrl.trim(),
      createdAt: new Date().toISOString(),
      flows: [],
    };
    const saved = storage.saveSite(site);
    // Jede Seite besitzt von Anfang an einen benannten Standard-Login.
    storage.ensureDefaultLogin(saved.id);
    return saved;
  },

  async updateSite(site: Site): Promise<Site> {
    return storage.saveSite(site);
  },

  async deleteSite(siteId: string): Promise<void> {
    await sessionManager.closeAllForSite(siteId);
    storage.deleteSite(siteId);
  },

  // ---- Logins ----
  async listLogins(siteId?: string): Promise<SiteLogin[]> {
    const logins = storage.listLogins();
    if (!siteId) return logins;
    return logins
      .filter((login) => login.siteId === siteId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  async createLogin(siteId: string, input: { name: string }): Promise<SiteLogin> {
    requireSite(siteId);
    const name = input.name.trim();
    if (!name) throw new Error('Der Login braucht einen Namen.');
    const login: SiteLogin = {
      id: newId(),
      siteId,
      name,
      createdAt: new Date().toISOString(),
      isDefault: false,
    };
    return storage.saveLogin(login);
  },

  async renameLogin(loginId: string, name: string): Promise<SiteLogin> {
    const login = storage.getLogin(loginId);
    if (!login) throw new Error(`Login nicht gefunden: ${loginId}`);
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Der Login braucht einen Namen.');
    login.name = trimmed;
    return storage.saveLogin(login);
  },

  async deleteLogin(loginId: string): Promise<void> {
    const login = storage.getLogin(loginId);
    if (!login) return;
    const siblings = storage.listLoginsForSite(login.siteId).filter((entry) => entry.id !== loginId);
    if (siblings.length === 0) {
      throw new Error('Der letzte Login einer Seite kann nicht gelöscht werden.');
    }
    await sessionManager.close(login.siteId, login.id);
    storage.deleteLogin(loginId);
  },

  // ---- Flows ----
  async saveFlow(siteId: string, flow: Flow): Promise<Site> {
    const site = requireSite(siteId);
    flow.updatedAt = new Date().toISOString();
    const i = site.flows.findIndex((f) => f.id === flow.id);
    if (i >= 0) site.flows[i] = flow;
    else {
      flow.createdAt = flow.createdAt || new Date().toISOString();
      site.flows.push(flow);
    }
    return storage.saveSite(site);
  },

  async deleteFlow(siteId: string, flowId: string): Promise<Site> {
    const site = requireSite(siteId);
    site.flows = site.flows.filter((f) => f.id !== flowId);
    return storage.saveSite(site);
  },

  // ---- Datasets ----
  // ---- Formulare ----
  async listForms(): Promise<FormTemplate[]> {
    return storage.listForms();
  },

  async createForm(input: { name: string; description?: string; fields: FormFieldDef[] }): Promise<FormTemplate> {
    if (!input.name?.trim()) throw new Error('Das Formular braucht einen Namen.');
    if (!Array.isArray(input.fields)) throw new Error('Das Formular braucht eine gültige Feldliste (leer ist erlaubt).');
    const now = new Date().toISOString();
    const form: FormTemplate = {
      id: newId(),
      name: input.name.trim(),
      description: input.description,
      fields: input.fields,
      createdAt: now,
      updatedAt: now,
    };
    return storage.saveForm(form);
  },

  async updateForm(form: FormTemplate): Promise<FormTemplate> {
    if (!storage.getForm(form.id)) throw new Error(`Formular nicht gefunden: ${form.id}`);
    return storage.saveForm(form);
  },

  async deleteForm(formId: string): Promise<void> {
    const entries = storage.listDatasets().filter((d) => d.formId === formId);
    if (entries.length > 0) {
      throw new Error(
        `Das Formular kann nicht gelöscht werden: ${entries.length} gespeicherte ${entries.length === 1 ? 'Eingabe ist' : 'Eingaben sind'} damit verknüpft. Lösche zuerst die Einträge.`,
      );
    }
    storage.deleteForm(formId);
  },

  async listDatasets(): Promise<Dataset[]> {
    return storage.listDatasets();
  },

  async createDataset(input: Partial<Dataset>): Promise<Dataset> {
    const now = new Date().toISOString();
    const ds: Dataset = {
      id: newId(),
      formId: input.formId,
      title: input.title ?? '',
      description: input.description ?? '',
      shortDescription: input.shortDescription ?? '',
      tags: input.tags ?? [],
      files: input.files ?? [],
      customFields: input.customFields ?? {},
      createdAt: now,
      updatedAt: now,
    };
    storage.datasetDir(ds.id);
    return storage.saveDataset(ds);
  },

  async updateDataset(dataset: Dataset): Promise<Dataset> {
    return storage.saveDataset(dataset);
  },


  async getFileDataUrl(datasetId: string, file: string): Promise<string> {
    const filePath = storage.datasetFilePath(datasetId, file);
    if (!fs.existsSync(filePath)) throw new Error('Datei nicht gefunden');
    const ext = file.toLowerCase().split('.').pop() ?? '';
    const mime =
      ext === 'png' ? 'image/png'
      : ext === 'gif' ? 'image/gif'
      : ext === 'webp' ? 'image/webp'
      : ext === 'bmp' ? 'image/bmp'
      : 'image/jpeg';
    const buf = fs.readFileSync(filePath);
    if (buf.length > 20 * 1024 * 1024) throw new Error('Datei zu gross fuer Vorschau');
    return 'data:' + mime + ';base64,' + buf.toString('base64');
  },

  async deleteDataset(datasetId: string): Promise<void> {
    storage.deleteDataset(datasetId);
  },

  async importFiles(datasetId: string, kind: DatasetFile['kind']): Promise<Dataset> {
    const ds = requireDataset(datasetId);
    const win = BrowserWindow.getAllWindows()[0];

    const filters =
      kind === 'image'
        ? [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }]
        : kind === 'model'
          ? [{ name: '3D-Modelle', extensions: ['stl', '3mf', 'obj', 'step', 'stp', 'amf', 'ply'] }]
          : kind === 'gcode'
            ? [{ name: 'Druckdateien', extensions: ['gcode', 'gco', 'bgcode'] }]
            : [{ name: 'Alle Dateien', extensions: ['*'] }];

    const result = await dialog.showOpenDialog(win, {
      title: kind === 'image' ? 'Bilder auswählen' : 'Dateien auswählen',
      properties: ['openFile', 'multiSelections'],
      filters,
    });

    if (!result.canceled) {
      for (const filePath of result.filePaths) {
        const storedName = storage.importFileIntoDataset(datasetId, filePath);
        ds.files.push({
          file: storedName,
          originalName: filePath.split(/[\\/]/).pop() ?? storedName,
          kind,
        });
      }
      storage.saveDataset(ds);
    }
    return ds;
  },

  async removeFile(datasetId: string, file: string): Promise<Dataset> {
    const ds = requireDataset(datasetId);
    storage.removeFileFromDataset(datasetId, file);
    ds.files = ds.files.filter((f) => f.file !== file);
    return storage.saveDataset(ds);
  },

  async openDatasetFolder(datasetId: string): Promise<void> {
    await shell.openPath(storage.datasetDir(datasetId));
  },

  // ---- Browser / Sessions ----
  async openLogin(siteId: string, loginId?: string): Promise<void> {
    const site = requireSite(siteId);
    const login = requireLogin(siteId, loginId);
    const page = await sessionManager.getPage(siteId, login.id);
    if (page.url() !== site.loginUrl) {
      await page.goto(site.loginUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => undefined);
    }
    await page.bringToFront().catch(() => undefined);
    storage.touchLogin(login.id);
    // Nach einer manuellen Anmeldung sind gecachte Session-Daten veraltet.
    sessionManager.invalidateSessionData(siteId, login.id);
  },

  async closeBrowser(siteId: string, loginId?: string): Promise<void> {
    if (loginId) {
      await sessionManager.close(siteId, loginId);
    } else {
      await sessionManager.closeAllForSite(siteId);
    }
  },

  async sessionStatus(siteId: string, loginId?: string): Promise<SiteSessionStatus> {
    const site = storage.getSite(siteId);
    const login = site ? requireLogin(siteId, loginId) : undefined;
    const open = login ? sessionManager.isOpen(siteId, login.id) : false;
    let loggedIn: SiteSessionStatus['loggedIn'] = 'unknown';
    if (site && login) {
      loggedIn = (await sessionManager.hasSessionCookies(siteId, site.baseUrl, login.id)) ? 'yes' : 'unknown';
    }
    return {
      siteId,
      loginId: login?.id,
      loginName: login?.name,
      browserOpen: open,
      openLoginIds: sessionManager.openLoginIds(siteId),
      loggedIn,
      checking: false,
    };
  },

  async readSessionData(siteId: string, loginId?: string): Promise<LoginSessionData> {
    const site = requireSite(siteId);
    const login = requireLogin(siteId, loginId);
    const snapshot = await sessionManager.readSessionData(siteId, login.id, site.baseUrl);
    return {
      loginId: login.id,
      loginName: login.name,
      cookies: snapshot.cookies,
      localStorage: snapshot.localStorage,
      readAt: new Date().toISOString(),
    };
  },

  // ---- Recorder ----
  async startRecording(siteId: string, startUrl: string, loginId?: string): Promise<void> {
    const login = requireLogin(siteId, loginId);
    await startRecording(siteId, startUrl, (ev) => {
      broadcast('recorder:event', siteId, login.id, ev);
    }, login.id);
  },

  async stopRecording(siteId: string, loginId?: string): Promise<RecorderEvent[]> {
    return stopRecording(siteId, loginId);
  },

  // ---- Picker ----
  async pickElement(siteId: string, url: string, loginId?: string): Promise<ElementRef | null> {
    const login = requireLogin(siteId, loginId);
    return pickElement(siteId, url, login.id);
  },

  // ---- Ausführen ----
  async runFlow(
    datasetId: string | null | undefined,
    siteId: string,
    flowId: string,
    opts?: RunFlowOptions,
  ): Promise<PublishRun> {
    const normalizedDatasetId = typeof datasetId === 'string' && datasetId.trim() ? datasetId.trim() : null;
    const dataset = normalizedDatasetId ? requireDataset(normalizedDatasetId) : null;
    return executeDatasetRun(dataset, siteId, flowId, opts);
  },

  async abortRun(runId: string): Promise<void> {
    abortRun(runId);
    pendingInputs.get(runId)?.('');
    pendingConfirms.get(runId)?.('skip');
    pendingInputs.delete(runId);
    pendingConfirms.delete(runId);
  },

  // ---- Historie ----
  async listRuns(): Promise<PublishRun[]> {
    return storage.listRuns();
  },

  async deleteRun(runId: string): Promise<void> {
    storage.deleteRun(runId);
  },

  // ---- Einstellungen (lokale API / MCP / Headless) ----
  // Server-Start/Stopp passiert live über den Settings-Listener im
  // serverManager — diese Methoden müssen sich nicht selbst darum kümmern.
  async getSettings(): Promise<AppSettings> {
    return loadSettings();
  },

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    return updateSettingsInStore(patch);
  },

  async regenerateApiKey(): Promise<AppSettings> {
    return regenerateApiKeyInStore();
  },

  async getServerStatus(): Promise<ServerStatus> {
    return getServerStatus();
  },

  async sendTestNotification(service: NotificationServiceKind): Promise<void> {
    if (service !== 'telegram' && service !== 'ntfy' && service !== 'discord' && service !== 'custom') {
      throw new Error(`Unbekannter Benachrichtigungsdienst: ${String(service)}`);
    }
    // Fehler propagieren hier bewusst bis in die Oberfläche — der Nutzer
    // soll am Test-Knopf sofort sehen, warum der Versand nicht klappt.
    await sendTestNotification(service, loadSettings(), NOTIFY_DEPS);
  },

  // ---- Geheimnisse (zentrale Secrets-Verwaltung) ----
  // Write-only-Schnittstelle: Werte verlassen den Main-Prozess niemals in
  // Richtung Oberfläche — listen/setzen/löschen liefern ausschließlich Metadaten.
  async listSecrets(): Promise<SecretMeta[]> {
    return secretsStore.listSecrets();
  },

  async setSecret(name: string, value: string): Promise<SecretMeta[]> {
    secretsStore.setSecret(name, value);
    return secretsStore.listSecrets();
  },

  async deleteSecret(name: string): Promise<SecretMeta[]> {
    secretsStore.deleteSecret(name);
    return secretsStore.listSecrets();
  },

  async previewSessionKeys(siteId: string, loginId?: string): Promise<SessionKeysPreview> {
    const site = requireSite(siteId);
    const login = requireLogin(siteId, loginId);
    const snapshot = await sessionManager.readSessionData(siteId, login.id, site.baseUrl);
    return {
      loginId: login.id,
      loginName: login.name,
      cookies: snapshot.cookies.map((cookie) => ({ key: cookie.name, maskedValue: maskPreviewValue(cookie.value) })),
      localStorage: snapshot.localStorage.map((entry) => ({ key: entry.key, maskedValue: maskPreviewValue(entry.value) })),
      readAt: new Date().toISOString(),
    };
  },

  // ---- Windows-Autostart ----
  async getAutostartStatus(): Promise<AutostartStatus> {
    return getAutostartStatus();
  },

  async setAutostartEnabled(enabled: boolean): Promise<AutostartStatus> {
    return setAutostartEnabled(enabled === true);
  },

  // ---- Zeitplan-Jobs für den App-Start ----
  async listSchedulerJobs(): Promise<SchedulerJob[]> {
    return listSchedulerJobs();
  },

  async createSchedulerJob(input: SchedulerJobInput): Promise<SchedulerJob> {
    const created = insertSchedulerJob(validateSchedulerJobInput(input));
    rescheduleTimedJobs();
    return created;
  },

  async updateSchedulerJob(job: SchedulerJob): Promise<SchedulerJob> {
    if (!getSchedulerJob(job.id)) throw new Error(`Zeitplan-Job nicht gefunden: ${job.id}`);
    const validated = validateSchedulerJobInput(job);
    const updated = updateSchedulerJobRecord({ ...job, ...validated });
    rescheduleTimedJobs();
    return updated;
  },

  async deleteSchedulerJob(jobId: string): Promise<void> {
    deleteSchedulerJobRecord(jobId);
    rescheduleTimedJobs();
  },

  async runSchedulerJobNow(jobId: string): Promise<void> {
    // Validierung und In-flight-Schutz passieren synchron in der Engine;
    // die Läufe selbst gehen in die serielle Queue.
    runSchedulerJobNow(jobId);
  },

  // ---- Eigene Sprachpakete ----
  async listCustomLanguages(): Promise<CustomLanguagePackage[]> {
    return storage.listCustomLanguages();
  },

  async saveCustomLanguage(language: CustomLanguagePackage): Promise<CustomLanguagePackage> {
    return storage.saveCustomLanguage(language);
  },

  async deleteCustomLanguage(code: string): Promise<void> {
    storage.deleteCustomLanguage(code);
  },

  async exportLanguagePackage(input: LanguageExportRequest): Promise<LanguageExportResult> {
    if (!input || typeof input.content !== 'string' || input.content.trim().length === 0) {
      throw new Error('Leeres Sprachpaket kann nicht exportiert werden');
    }
    if (Buffer.byteLength(input.content, 'utf-8') > 2 * 1024 * 1024) {
      throw new Error('Sprachpaket ist zu groß');
    }
    const win = BrowserWindow.getAllWindows()[0];
    const requestedName = path.basename(input.suggestedFileName || 'sprachpaket.json');
    const safeName = requestedName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');
    const withExtension = safeName.toLowerCase().endsWith('.json') ? safeName : `${safeName}.json`;
    const result = await dialog.showSaveDialog(win, {
      title: typeof input.title === 'string' && input.title.trim() ? input.title.trim().slice(0, 120) : 'Sprache exportieren',
      defaultPath: withExtension,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    let filePath = result.filePath;
    if (!filePath.toLowerCase().endsWith('.json')) filePath += '.json';
    fs.writeFileSync(filePath, input.content, 'utf-8');
    return { canceled: false, filePath };
  },

  async pickLanguagePackageFile(title?: string): Promise<LanguagePackageFileResult> {
    const win = BrowserWindow.getAllWindows()[0];
    const result = await dialog.showOpenDialog(win, {
      title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : 'Sprachpaket importieren',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    const filePath = result.filePaths[0];
    if (result.canceled || !filePath) return { canceled: true };
    const stat = fs.statSync(filePath);
    if (stat.size > 2 * 1024 * 1024) throw new Error('Sprachpaket ist zu groß');
    return { canceled: false, filePath, content: fs.readFileSync(filePath, 'utf-8') };
  },

  // ---- Creations teilen (Export/Import portabler Dateien) ----
  async exportSite(siteId: string): Promise<CreationExportResult | null> {
    const site = requireSite(siteId);
    const { file, warnings } = buildSiteExportFile(site);
    return writeCreationExportWithDialog(file, warnings, site.name);
  },

  async exportForm(formId: string): Promise<CreationExportResult | null> {
    const form = storage.getForm(formId);
    if (!form) throw new Error(`Formular nicht gefunden: ${formId}`);
    const { file, warnings } = buildFormExportFile(form);
    return writeCreationExportWithDialog(file, warnings, form.name);
  },

  async importCreation(): Promise<CreationImportResult | null> {
    const win = BrowserWindow.getAllWindows()[0];
    const result = await dialog.showOpenDialog(win, {
      title: 'Creation importieren',
      properties: ['openFile'],
      filters: [
        { name: 'MultiPublish-Export', extensions: ['json'] },
        { name: 'Alle Dateien', extensions: ['*'] },
      ],
    });
    const filePath = result.filePaths[0];
    if (result.canceled || !filePath) return null;

    let content: string;
    try {
      const stat = fs.statSync(filePath);
      if (stat.size > MAX_CREATION_EXPORT_BYTES) {
        throw new Error('too-big');
      }
      content = fs.readFileSync(filePath, 'utf-8');
    } catch (err) {
      if (err instanceof Error && err.message === 'too-big') {
        throw new Error('Die Exportdatei ist zu groß für einen MultiPublish-Export (maximal 5 MB).');
      }
      throw new Error('Die Datei konnte nicht gelesen werden. Bitte prüfe, ob sie existiert und zugänglich ist.');
    }
    const parsed = parseCreationExport(content);
    return importCreationPayload(parsed, storage);
  },

  // ---- Sonstiges ----
  async openExternal(url: string): Promise<void> {
    if (!/^https?:\/\//i.test(url)) throw new Error('Nur http(s)-URLs erlaubt');
    await shell.openExternal(url);
  },
};

// Veröffentlichungs-Ausführung für die Server-Schicht (lokale API + MCP)
// registrieren — ohne Import-Zirkel, siehe server/publishService.ts.
setRunExecutor((datasetId, siteId, flowId, opts) => apiImpl.runFlow(datasetId, siteId, flowId, opts));
// Der Scheduler nutzt dieselbe Ausführung inklusive Interaktionen und Verlauf,
// darf aber Eintragsdaten optional als leeren Datensatz übergeben.
// Der Auslöser „Zeitplan“ wandert in die Push-Benachrichtigung, damit
// automatische Läufe von manuellen Veröffentlichungen unterscheidbar bleiben.
setStartupRunExecutor((dataset, siteId, flowId, opts) => executeDatasetRun(dataset, siteId, flowId, opts, 'Zeitplan'));

export type ApiImpl = typeof apiImpl;

// ---------------------------------------------------------------------------
// IPC-Verdrahtung
// ---------------------------------------------------------------------------

export function registerIpc(): void {
  setContextInitHook(registerBindings);

  for (const [name, fn] of Object.entries(apiImpl)) {
    ipcMain.handle(`api:${name}`, async (_event, ...args: unknown[]) => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return { ok: true, data: await (fn as any)(...args) };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    });
  }

  ipcMain.handle('run:provideInput', (_e, runId: string, value: string) => {
    pendingInputs.get(runId)?.(value);
    pendingInputs.delete(runId);
  });

  ipcMain.handle('run:confirm', (_e, runId: string, mode: 'click' | 'skip' = 'click') => {
    pendingConfirms.get(runId)?.(mode);
    pendingConfirms.delete(runId);
  });
}
