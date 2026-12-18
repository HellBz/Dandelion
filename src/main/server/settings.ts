import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import type { AppSettings, NotificationSettings } from '@shared/types';
import { DEFAULT_SETTINGS, DEFAULT_NOTIFICATION_SETTINGS } from '@shared/types';
import { storage } from '../storage';

/**
 * Einstellungs-Store: settings.json im userData/data-Verzeichnis,
 * gleiches einfache JSON-Muster wie die übrigen Stores (sites.json etc.).
 *
 * Besonderheit: Der API-Schlüssel wird nicht vorab erzeugt, sondern erst
 * beim ersten Aktivieren von API oder MCP — solange beide aus sind,
 * bleibt das Feld leer.
 */

function settingsFile(): string {
  return path.join(storage.dataDir, 'settings.json');
}

function sanitizePort(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) return fallback;
  return n;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

/** Header-Objekt des custom-Kanals: nur String-Schlüssel/-Werte durchlassen */
function normalizeHeaders(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key === 'string' && key.trim() && typeof value === 'string') {
      headers[key.trim()] = value;
    }
  }
  return Object.keys(headers).length > 0 ? headers : undefined;
}

/**
 * Normalisiert die Benachrichtigungs-Einstellungen. Alt-Dateien ohne den
 * Schlüssel bekommen die Standardwerte; teilweise befüllte Objekte (z. B.
 * aus früheren Versionen oder handeditiertem JSON) werden pro Feld aufgefüllt,
 * damit niemals undefined-Werte in den Lauf-Pfad gelangen.
 */
function normalizeNotifications(raw: unknown): NotificationSettings {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Partial<NotificationSettings>)
    : {};
  const telegram = r.telegram && typeof r.telegram === 'object' ? r.telegram : undefined;
  const ntfy = r.ntfy && typeof r.ntfy === 'object' ? r.ntfy : undefined;
  const discord = r.discord && typeof r.discord === 'object' ? r.discord : undefined;
  const custom = r.custom && typeof r.custom === 'object' ? r.custom : undefined;
  return {
    onFailure: r.onFailure !== false,
    onSuccess: r.onSuccess === true,
    telegram: {
      enabled: telegram?.enabled === true,
      botToken: asString(telegram?.botToken, ''),
      chatId: asString(telegram?.chatId, ''),
    },
    ntfy: {
      enabled: ntfy?.enabled === true,
      server: asString(ntfy?.server, DEFAULT_NOTIFICATION_SETTINGS.ntfy.server) || DEFAULT_NOTIFICATION_SETTINGS.ntfy.server,
      topic: asString(ntfy?.topic, ''),
      token: typeof ntfy?.token === 'string' && ntfy.token ? ntfy.token : undefined,
    },
    discord: {
      enabled: discord?.enabled === true,
      webhookUrl: asString(discord?.webhookUrl, ''),
    },
    custom: {
      enabled: custom?.enabled === true,
      url: asString(custom?.url, ''),
      method: custom?.method === 'PUT' ? 'PUT' : 'POST',
      headers: normalizeHeaders(custom?.headers),
      bodyTemplate: typeof custom?.bodyTemplate === 'string' && custom.bodyTemplate ? custom.bodyTemplate : undefined,
      loginSiteId: typeof custom?.loginSiteId === 'string' && custom.loginSiteId ? custom.loginSiteId : undefined,
      loginId: typeof custom?.loginId === 'string' && custom.loginId ? custom.loginId : undefined,
    },
  };
}

function normalize(raw: Partial<AppSettings> | undefined): AppSettings {
  const r = raw ?? {};
  return {
    apiEnabled: r.apiEnabled === true,
    apiKey: typeof r.apiKey === 'string' ? r.apiKey : '',
    apiPort: sanitizePort(r.apiPort, DEFAULT_SETTINGS.apiPort),
    mcpEnabled: r.mcpEnabled === true,
    mcpPort: sanitizePort(r.mcpPort, DEFAULT_SETTINGS.mcpPort),
    headless: r.headless === true,
    closeToTray: r.closeToTray !== false,
    notifications: normalizeNotifications(r.notifications),
  };
}

export function loadSettings(): AppSettings {
  try {
    const file = settingsFile();
    // normalize({}) liefert die Standardwerte mit frisch verschachtelten
    // Objekten — niemals Referenzen auf DEFAULT_SETTINGS herausgeben,
    // damit Aufrufer die Konstante nicht versehentlich mitverändern.
    if (!fs.existsSync(file)) return normalize({});
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<AppSettings>;
    return normalize(raw);
  } catch (err) {
    console.error('settings.json konnte nicht gelesen werden, verwende Standardwerte:', err);
    return normalize({});
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const file = settingsFile();
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(settings, null, 2), 'utf-8');
  fs.renameSync(tmp, file);
  return settings;
}

// ---------------------------------------------------------------------------
// Änderungs-Benachrichtigung: Der Server-Manager hängt sich hier ein, um
// API-/MCP-Server bei Einstellungsänderungen live zu starten/stoppen —
// ohne dass api.ts oder die Server zirkulär voneinander abhängen.
// ---------------------------------------------------------------------------

export type SettingsListener = (settings: AppSettings) => void;
const listeners: SettingsListener[] = [];

export function onSettingsChanged(listener: SettingsListener): void {
  listeners.push(listener);
}

function notifySettingsChanged(settings: AppSettings): void {
  for (const listener of listeners) {
    try {
      listener(settings);
    } catch (err) {
      console.error('Fehler in Einstellungs-Listener:', err);
    }
  }
}

/**
 * Wendet eine Teiländerung an und validiert das Ergebnis.
 * Erzeugt automatisch einen API-Schlüssel, sobald API oder MCP erstmals
 * aktiviert werden. Wirft bei ungültigen Werten einen Fehler.
 */
export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  const current = loadSettings();
  // Benachrichtigungen verschachtelt zusammenführen: Teil-Patches eines
  // Dienstes (z. B. nur { telegram: { enabled: true } }) dürfen die übrigen
  // Felder nicht auf die Standardwerte zurückwerfen.
  const mergedNotifications = patch.notifications
    ? {
        ...current.notifications,
        ...patch.notifications,
        telegram: { ...current.notifications.telegram, ...patch.notifications.telegram },
        ntfy: { ...current.notifications.ntfy, ...patch.notifications.ntfy },
        discord: { ...current.notifications.discord, ...patch.notifications.discord },
        custom: { ...current.notifications.custom, ...patch.notifications.custom },
      }
    : current.notifications;
  const next = normalize({ ...current, ...patch, notifications: mergedNotifications });

  if (patch.apiPort !== undefined && sanitizePort(patch.apiPort, -1) === -1) {
    throw new Error('Ungültiger API-Port (erlaubt: 1024–65535)');
  }
  if (patch.mcpPort !== undefined && sanitizePort(patch.mcpPort, -1) === -1) {
    throw new Error('Ungültiger MCP-Port (erlaubt: 1024–65535)');
  }
  if ((next.apiEnabled || next.mcpEnabled) && !next.apiKey) {
    next.apiKey = randomUUID();
  }
  if (next.apiEnabled && next.mcpEnabled && next.apiPort === next.mcpPort) {
    throw new Error('API- und MCP-Port dürfen nicht identisch sein.');
  }
  const saved = saveSettings(next);
  notifySettingsChanged(saved);
  return saved;
}

/** Neuen Schlüssel erzeugen und speichern (bestehende Integrationen verlieren damit den Zugriff) */
export function regenerateApiKey(): AppSettings {
  const current = loadSettings();
  const saved = saveSettings({ ...current, apiKey: randomUUID() });
  notifySettingsChanged(saved);
  return saved;
}
