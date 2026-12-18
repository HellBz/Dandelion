import type {
  AppSettings,
  CustomNotificationSettings,
  DiscordNotificationSettings,
  NotificationServiceKind,
  NotificationSettings,
  NtfyNotificationSettings,
  TelegramNotificationSettings,
} from '@shared/types';
import { builtinPlaceholderValue, interpolatePlaceholders, referencesSessionPlaceholders } from './placeholders';
import { getSecretValue, scrubSecretValues } from './secretsStore';

/**
 * Push-Benachrichtigungen bei Lauf-Ereignissen über externe Dienste
 * (Telegram, ntfy, Discord).
 *
 * Bewusst electron-frei: Das Modul hängt nur an node-fetch und den geteilten
 * Typen, damit es in Node-Tests ohne Electron-Umgebung verifiziert werden
 * kann. Die Einstellungen werden vom Aufrufer hereingereicht (Dependency
 * Injection) — so bleibt der Versand ohne Dateisystem/Gerätekontext testbar.
 *
 * Sicherheitsgrundsätze:
 *  - notifyRunEvent ist fire-and-forget und wirft NIEMALS — Versandfehler
 *    landen als console.error im Log, aber niemals im Lauf-Pfad.
 *  - Pro Request gilt ein hartes 10-Sekunden-Timeout, damit ein hängender
 *    Dienst die App nicht bremst.
 *  - sendTestNotification ist die bewusste Ausnahme: Dort DÜRFEN Fehler
 *    propagieren, weil die Oberfläche sie direkt am Test-Knopf anzeigt.
 */

/** Maximale Wartezeit pro HTTP-Anfrage */
export const NOTIFY_REQUEST_TIMEOUT_MS = 10_000;

/** Discord begrenzt Nachrichten auf 2000 Zeichen — mit Puffer gekürzt */
const DISCORD_CONTENT_LIMIT = 1900;

/** Fehlermeldungen in Lauf-Benachrichtigungen können durch Seitenmeldungen lang werden */
const ERROR_TEXT_LIMIT = 600;

export interface RunNotificationEvent {
  siteName: string;
  flowName: string;
  loginName?: string;
  status: 'success' | 'error';
  durationMs: number;
  errorMessage?: string;
  /** z. B. „Zeitplan“ — wird nur ergänzt, wenn bekannt */
  triggeredBy?: string;
}

export interface NotificationSendResult {
  service: NotificationServiceKind;
  ok: boolean;
  /** Fehlertext bei ok=false — aktivierte, aber unvollständige Konfiguration zählt als Fehler */
  error?: string;
}

// ---------------------------------------------------------------------------
// Nachrichtentext (deutsch — die App-Oberfläche ist deutsch geführt)
// ---------------------------------------------------------------------------

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds} s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')} min`;
}

function clip(text: string, limit: number): string {
  const flat = text.replace(/\s*\n\s*/g, ' · ').trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1)}…`;
}

/**
 * Baut den deutschen Nachrichtentext eines Laufs:
 *   Fehler: „❌ Lauf fehlgeschlagen: <site> — <flow> · <login>\n<fehler>“
 *   Erfolg: „✅ Lauf erfolgreich: <site> — <flow> · <login> · <dauer>“
 */
export function buildRunNotificationText(event: RunNotificationEvent): string {
  const login = event.loginName?.trim() || '—';
  const head =
    event.status === 'success'
      ? `✅ Lauf erfolgreich: ${event.siteName} — ${event.flowName} · ${login} · ${formatDuration(event.durationMs)}`
      : `❌ Lauf fehlgeschlagen: ${event.siteName} — ${event.flowName} · ${login}`;
  const lines = [head];
  if (event.status === 'error' && event.errorMessage?.trim()) {
    lines.push(clip(event.errorMessage, ERROR_TEXT_LIMIT));
  }
  if (event.triggeredBy?.trim()) {
    lines.push(`Auslöser: ${event.triggeredBy.trim()}`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// HTTP-Grundgerüst: fetch mit hartem Timeout und 2xx-Prüfung
// ---------------------------------------------------------------------------

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(`Keine Antwort innerhalb von ${Math.round(timeoutMs / 1000)} Sekunden`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function ensure2xx(response: Response, service: string): Promise<void> {
  if (response.status >= 200 && response.status < 300) return;
  const body = (await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 200);
  throw new Error(`${service} meldet HTTP ${response.status}${body ? `: ${body}` : ''}`);
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

// ---------------------------------------------------------------------------
// Dienst-spezifische Versender — werfen bei Fehlern (Aufrufer fängt sie)
// ---------------------------------------------------------------------------

/**
 * Telegram-Basis-URL. Überschreibbar per Umgebungsvariable, damit Tests den
 * Versand gegen einen lokalen Mockserver nachweisen können — produktiv bleibt
 * der Wert unangetastet.
 */
function telegramApiBase(): string {
  return (process.env.MF_TELEGRAM_API_BASE?.trim() || 'https://api.telegram.org').replace(/\/+$/, '');
}

async function sendTelegram(cfg: TelegramNotificationSettings, text: string): Promise<void> {
  const token = cfg.botToken.trim();
  const chatIdRaw = cfg.chatId.trim();
  if (!token || !chatIdRaw) {
    throw new Error('Telegram ist unvollständig konfiguriert: Bot-Token und Chat-ID werden benötigt.');
  }
  // Numerische IDs (auch negative Gruppen-IDs) als Zahl übergeben, Kanäle als @name-String.
  const chatId: number | string = /^-?\d+$/.test(chatIdRaw) ? Number(chatIdRaw) : chatIdRaw;
  const response = await fetchWithTimeout(
    `${telegramApiBase()}/bot${token}/sendMessage`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    },
    NOTIFY_REQUEST_TIMEOUT_MS,
  );
  await ensure2xx(response, 'Telegram');
}

async function sendNtfy(cfg: NtfyNotificationSettings, text: string, title: string): Promise<void> {
  const topic = cfg.topic.trim().replace(/^\/+/, '');
  if (!topic) {
    throw new Error('ntfy ist unvollständig konfiguriert: Ein Topic wird benötigt.');
  }
  const server = (cfg.server.trim() || 'https://ntfy.sh').replace(/\/+$/, '');
  if (!isHttpUrl(server)) {
    throw new Error(`ntfy-Server ist keine gültige http(s)-URL: „${cfg.server}“`);
  }
  const headers: Record<string, string> = {
    // Header-Werte bleiben bewusst ASCII — Umlaute/Emoji stehen im Body.
    Title: title,
    'content-type': 'text/plain; charset=utf-8',
  };
  if (cfg.token?.trim()) {
    headers.Authorization = `Bearer ${cfg.token.trim()}`;
  }
  const response = await fetchWithTimeout(
    `${server}/${topic}`,
    { method: 'POST', headers, body: text },
    NOTIFY_REQUEST_TIMEOUT_MS,
  );
  await ensure2xx(response, 'ntfy');
}

async function sendDiscord(cfg: DiscordNotificationSettings, text: string): Promise<void> {
  const url = cfg.webhookUrl.trim();
  if (!isHttpUrl(url)) {
    throw new Error('Discord ist unvollständig konfiguriert: Eine gültige Webhook-URL wird benötigt.');
  }
  const content = text.length > DISCORD_CONTENT_LIMIT ? `${text.slice(0, DISCORD_CONTENT_LIMIT - 1)}…` : text;
  const response = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content }),
    },
    NOTIFY_REQUEST_TIMEOUT_MS,
  );
  await ensure2xx(response, 'Discord');
}

// ---------------------------------------------------------------------------
// Custom-Kanal: benutzerdefinierter HTTP-Aufruf mit Platzhalter-Interpolation
// ---------------------------------------------------------------------------

/** Profil-Daten eines Logins als schlüsselzugreifbare Maps (für cookie./localStorage.-Platzhalter) */
export interface SessionKeyValueData {
  cookies: Record<string, string>;
  localStorage: Record<string, string>;
}

/**
 * Zugang zu Browser-Profil-Daten für cookie./localStorage.-Platzhalter.
 * Wird von außen injiziert (api.ts verdrahtet sessionManager + storage),
 * damit der Notifier selbst electron- und browser-frei testbar bleibt.
 */
export type NotificationSessionAccessor = (siteId: string, loginId?: string) => Promise<SessionKeyValueData>;

export interface NotifyDeps {
  sessionAccessor?: NotificationSessionAccessor;
}

/**
 * Lauf-Variablen für {{run.*}}-Platzhalter. duration ist bewusst in
 * Sekunden (nicht Millisekunden), damit Vorlagen menschenlesbare Werte
 * bekommen; fehlende Angaben werden zu leeren Strings statt zu „undefined".
 */
function buildRunVars(event: RunNotificationEvent): Record<string, string> {
  return {
    site: event.siteName,
    flow: event.flowName,
    login: event.loginName ?? '',
    status: event.status,
    error: event.errorMessage ?? '',
    duration: String(Math.max(0, Math.round(event.durationMs / 1000))),
    triggeredBy: event.triggeredBy ?? '',
  };
}

/** Leere Lauf-Variablen für Versände ohne Lauf-Kontext (direkte sendNotifications-Aufrufe) */
const EMPTY_RUN_VARS: Record<string, string> = {
  site: '',
  flow: '',
  login: '',
  status: '',
  error: '',
  duration: '',
  triggeredBy: '',
};

interface CustomInterpolationState {
  cfg: CustomNotificationSettings;
  runVars: Record<string, string>;
  deps?: NotifyDeps;
  /** Bereits gemeldete Warnungen — Dedupe, damit z. B. ein fehlendes Login nicht pro Platzhalter warnt */
  warningSet: Set<string>;
  sessionRequested: boolean;
  session: SessionKeyValueData | null;
}

/**
 * Warnung ins Log. Benachrichtigungen sind fire-and-forget — Probleme bei
 * der Platzhalter-Auflösung dürfen den Versand nicht verhindern, müssen
 * aber sichtbar sein, sonst rätselt man warum „{{cookie.x}}" wörtlich
 * beim Empfänger ankommt.
 */
function addCustomWarning(state: CustomInterpolationState, message: string): void {
  if (state.warningSet.has(message)) return;
  state.warningSet.add(message);
  console.warn(`[notifier] custom: ${message}`);
}

/**
 * Liest die Profil-Daten des in den custom-Einstellungen gewählten Logins —
 * genau einmal pro Versand und nur, wenn eine Vorlage sie auch referenziert.
 * Ohne Login-Wahl oder bei Lesefehlern: Warnung ins Log, null zurück —
 * die Platzhalter bleiben dann ungelöst stehen statt den Versand zu killen.
 */
async function loadCustomSession(state: CustomInterpolationState): Promise<SessionKeyValueData | null> {
  if (state.sessionRequested) return state.session;
  state.sessionRequested = true;
  if (!state.cfg.loginSiteId) {
    addCustomWarning(
      state,
      'Die Vorlage verwendet cookie./localStorage.-Platzhalter, aber es ist kein Login als Profil-Quelle gewählt — die Platzhalter bleiben ungelöst stehen.',
    );
    return null;
  }
  if (!state.deps?.sessionAccessor) {
    addCustomWarning(state, 'Kein Profil-Zugriff verfügbar — cookie./localStorage.-Platzhalter bleiben ungelöst stehen.');
    return null;
  }
  try {
    state.session = await state.deps.sessionAccessor(state.cfg.loginSiteId, state.cfg.loginId);
  } catch (err) {
    addCustomWarning(
      state,
      `Session-Daten des gewählten Profils konnten nicht gelesen werden: ${err instanceof Error ? err.message : String(err)} — die Platzhalter bleiben ungelöst stehen.`,
    );
  }
  return state.session;
}

/**
 * Ersetzt die Platzhalter einer custom-Vorlage. Nachsichtig statt streng:
 * Was nicht auflösbar ist, bleibt wörtlich stehen und landet als Warnung
 * im Log — eine Push-Nachricht darf an einem Tippfehler nicht sterben.
 */
async function interpolateCustomTemplate(template: string, state: CustomInterpolationState): Promise<string> {
  const session = referencesSessionPlaceholders(template) ? await loadCustomSession(state) : null;

  return interpolatePlaceholders(template, {
    unresolved: 'keep',
    resolve: (expr) => {
      const builtin = builtinPlaceholderValue(expr);
      if (builtin !== undefined) return builtin;

      const dot = expr.indexOf('.');
      const prefix = dot > 0 ? expr.slice(0, dot) : '';
      const name = dot > 0 ? expr.slice(dot + 1) : '';

      if (prefix === 'run') return state.runVars[name];
      if (prefix === 'cookie') return session?.cookies[name];
      if (prefix === 'localStorage') return session?.localStorage[name];
      if (prefix === 'env') return getSecretValue(name);
      return undefined;
    },
    onUnresolved: (expr) => {
      const dot = expr.indexOf('.');
      const prefix = dot > 0 ? expr.slice(0, dot) : '';
      const name = dot > 0 ? expr.slice(dot + 1) : '';
      if (prefix === 'env') {
        addCustomWarning(
          state,
          `Geheimnis „${name}“ nicht in der Secrets-Verwaltung gefunden — der Platzhalter bleibt stehen. Bitte in den Einstellungen unter „Geheimnisse“ anlegen.`,
        );
        return;
      }
      if ((prefix === 'cookie' || prefix === 'localStorage') && session) {
        addCustomWarning(
          state,
          `${prefix === 'cookie' ? 'Cookie' : 'localStorage-Schlüssel'} „${name}“ nicht im Profil des gewählten Logins gefunden — der Platzhalter bleibt stehen.`,
        );
        return;
      }
      if (prefix === 'cookie' || prefix === 'localStorage') {
        // Ursache (kein Login / Lesefehler) wurde bereits in loadCustomSession gemeldet.
        return;
      }
      if (prefix === 'run') {
        addCustomWarning(
          state,
          `Unbekannter Lauf-Platzhalter „{{${expr}}}“ — erlaubt: run.site, run.flow, run.login, run.status, run.error, run.duration, run.triggeredBy.`,
        );
        return;
      }
      addCustomWarning(state, `Unbekannter Platzhalter „{{${expr}}}“ — bleibt ungelöst stehen.`);
    },
  });
}

/**
 * Versendet den benutzerdefinierten HTTP-Aufruf:
 *  1. Platzhalter in URL/Headern/Body interpolieren (nachsichtig, s. o.)
 *  2. ohne Body-Vorlage: Standard-Nachricht als JSON {"title","text"}
 *  3. content-type application/json als Vorgabe, eigene Header gewinnen
 * Wirft bei Fehlern — der Aufrufer entscheidet (fire-and-forget vs. Test-Knopf).
 */
async function sendCustom(
  cfg: CustomNotificationSettings,
  text: string,
  title: string,
  event?: RunNotificationEvent,
  deps?: NotifyDeps,
): Promise<void> {
  if (!cfg.url.trim()) {
    throw new Error('Der eigene HTTP-Aufruf ist unvollständig konfiguriert: Eine URL wird benötigt.');
  }

  const state: CustomInterpolationState = {
    cfg,
    runVars: event ? buildRunVars(event) : { ...EMPTY_RUN_VARS },
    deps,
    warningSet: new Set(),
    sessionRequested: false,
    session: null,
  };

  const url = (await interpolateCustomTemplate(cfg.url, state)).trim();
  if (!isHttpUrl(url)) {
    // Die URL kann ein interpoliertes Geheimnis enthalten (z. B. Webhook-Token
    // im Pfad) — Fehlermeldungen landen im Log, also vorher vollmaskieren.
    throw new Error(
      `Die URL des eigenen HTTP-Aufrufs ist keine gültige http(s)-URL: „${scrubSecretValues(url.slice(0, 120))}“`,
    );
  }

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(cfg.headers ?? {})) {
    if (!key.trim()) continue;
    headers[key.trim()] = await interpolateCustomTemplate(value, state);
  }
  if (!Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) {
    headers['content-type'] = 'application/json';
  }

  const body = cfg.bodyTemplate?.trim()
    ? await interpolateCustomTemplate(cfg.bodyTemplate, state)
    : JSON.stringify({ title, text });

  const response = await fetchWithTimeout(
    url,
    { method: cfg.method, headers, body },
    NOTIFY_REQUEST_TIMEOUT_MS,
  );
  await ensure2xx(response, 'Eigener HTTP-Aufruf');
}

// ---------------------------------------------------------------------------
// Verteilung an alle aktivierten Dienste
// ---------------------------------------------------------------------------

interface SendTask {
  service: NotificationServiceKind;
  run: () => Promise<void>;
}

/** Zusatzkontext für den custom-Kanal: Lauf-Daten für run.*-Platzhalter + Profil-Zugriff */
export interface SendNotificationsOptions {
  event?: RunNotificationEvent;
  deps?: NotifyDeps;
}

function collectSendTasks(
  notifications: NotificationSettings,
  text: string,
  title: string,
  options?: SendNotificationsOptions,
): SendTask[] {
  const tasks: SendTask[] = [];
  if (notifications.telegram.enabled) {
    tasks.push({ service: 'telegram', run: () => sendTelegram(notifications.telegram, text) });
  }
  if (notifications.ntfy.enabled) {
    tasks.push({ service: 'ntfy', run: () => sendNtfy(notifications.ntfy, text, title) });
  }
  if (notifications.discord.enabled) {
    tasks.push({ service: 'discord', run: () => sendDiscord(notifications.discord, text) });
  }
  // Defensiv optional verkettet: Handeditierte/überalterte settings.json-Stände
  // könnten den custom-Schlüssel theoretisch vermissen — der Versandpfad darf
  // an so etwas niemals sterben.
  if (notifications.custom?.enabled === true) {
    tasks.push({ service: 'custom', run: () => sendCustom(notifications.custom, text, title, options?.event, options?.deps) });
  }
  return tasks;
}

/**
 * Verschickt eine Nachricht parallel an alle aktivierten Dienste.
 * Wirft niemals: Pro Dienst wird ein Ergebnis mit ok/error gesammelt —
 * ein einzelner ausgefallener Dienst blockiert die übrigen nicht.
 */
export async function sendNotifications(
  notifications: NotificationSettings,
  text: string,
  title: string,
  options?: SendNotificationsOptions,
): Promise<NotificationSendResult[]> {
  const tasks = collectSendTasks(notifications, text, title, options);
  return Promise.all(
    tasks.map(async (task) => {
      try {
        await task.run();
        return { service: task.service, ok: true };
      } catch (err) {
        return {
          service: task.service,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );
}

/**
 * Fire-and-forget-Benachrichtigung für einen final beendeten Lauf.
 * Prüft onSuccess/onFailure, baut den deutschen Text und verteilt an alle
 * aktivierten Dienste parallel. NIEMALS werfen: Jeder Fehler wird geloggt,
 * damit der Lauf-Pfad unter keinen Umständen beeinflusst wird.
 */
export function notifyRunEvent(event: RunNotificationEvent, settings: AppSettings, deps?: NotifyDeps): void {
  try {
    const cfg = settings.notifications;
    if (!cfg) return;
    if (event.status === 'success' && !cfg.onSuccess) return;
    if (event.status === 'error' && !cfg.onFailure) return;

    const text = buildRunNotificationText(event);
    // ASCII-Titel für den ntfy-Title-Header; Emoji stehen im Nachrichtentext.
    const title = event.status === 'success' ? 'MultiPublish: Lauf erfolgreich' : 'MultiPublish: Lauf fehlgeschlagen';

    void sendNotifications(cfg, text, title, { event, deps })
      .then((results) => {
        for (const result of results) {
          if (!result.ok) {
            console.error(`[notifier] ${result.service}-Benachrichtigung fehlgeschlagen: ${result.error ?? 'unbekannter Fehler'}`);
          }
        }
      })
      .catch((err) => {
        console.error('[notifier] Unerwarteter Fehler beim Benachrichtigungsversand:', err);
      });
  } catch (err) {
    console.error('[notifier] Benachrichtigung konnte nicht vorbereitet werden:', err);
  }
}

/**
 * Test-Benachrichtigung aus den Einstellungen. Sendet bewusst unabhängig vom
 * enabled-Schalter (der Nutzer will die Konfiguration ja oft vor dem
 * Aktivieren prüfen) und wirft Fehler weiter, damit die Oberfläche die
 * Ursache direkt anzeigen kann.
 */
export async function sendTestNotification(service: NotificationServiceKind, settings: AppSettings, deps?: NotifyDeps): Promise<void> {
  const cfg = settings.notifications;
  if (!cfg) throw new Error('Benachrichtigungen sind noch nicht konfiguriert.');
  const text = 'MultiPublish Test-Benachrichtigung ✅';
  const title = 'MultiPublish: Test';
  switch (service) {
    case 'telegram':
      await sendTelegram(cfg.telegram, text);
      return;
    case 'ntfy':
      await sendNtfy(cfg.ntfy, text, title);
      return;
    case 'discord':
      await sendDiscord(cfg.discord, text);
      return;
    case 'custom': {
      if (!cfg.custom) throw new Error('Der eigene HTTP-Aufruf ist noch nicht konfiguriert.');
      // Beispielwerte, damit run.*-Platzhalter beim Test realistisch gefüllt sind.
      const testEvent: RunNotificationEvent = {
        siteName: 'TestSite',
        flowName: 'TestFlow',
        loginName: 'TestLogin',
        status: 'success',
        durationMs: 42_000,
        triggeredBy: 'Test',
      };
      await sendCustom(cfg.custom, text, title, testEvent, deps);
      return;
    }
    default:
      throw new Error(`Unbekannter Benachrichtigungsdienst: ${String(service)}`);
  }
}
