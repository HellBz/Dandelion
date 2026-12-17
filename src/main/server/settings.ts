import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import type { AppSettings } from '@shared/types';
import { DEFAULT_SETTINGS } from '@shared/types';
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
  };
}

export function loadSettings(): AppSettings {
  try {
    const file = settingsFile();
    if (!fs.existsSync(file)) return { ...DEFAULT_SETTINGS };
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<AppSettings>;
    return normalize(raw);
  } catch (err) {
    console.error('settings.json konnte nicht gelesen werden, verwende Standardwerte:', err);
    return { ...DEFAULT_SETTINGS };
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
  const next = normalize({ ...current, ...patch });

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
