import { app } from 'electron';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { AutostartStatus } from '@shared/types';

/**
 * Autostart-Verwaltung, plattform-verzweigt:
 *
 * - **Windows:** Electrons Login-Item-API (Registry-Run-Key unter der
 *   AppUserModelId de.dandelion.app). Der Betriebssystemzustand ist die
 *   einzige Wahrheit; er wird nicht zusätzlich in settings.json gespiegelt.
 * - **Linux:** XDG-Autostart gemäß freedesktop-Spezifikation. Beim Aktivieren
 *   wird `~/.config/autostart/dandelion.desktop` geschrieben (bzw.
 *   `$XDG_CONFIG_HOME/autostart/…`, falls gesetzt), beim Deaktivieren wieder
 *   entfernt. Der Status ergibt sich aus der Existenz dieser Datei.
 * - **Alle anderen Plattformen** sowie Node-Tests ohne passende Umgebung:
 *   bewusst „nicht verfügbar", aber niemals ein Fehler.
 *
 * Linux-Sonderfall AppImage: `process.execPath` zeigt dort in den flüchtigen
 * FUSE-Mountpoint (/tmp/.mount_…), der nach einem Neustart ungültig wäre.
 * Die AppImage-Laufzeit setzt deshalb die Umgebungsvariable APPIMAGE auf den
 * echten Dateipfad des Images — der hat in der desktop-Datei Vorrang.
 */

export interface LoginItemSettingsProvider {
  getLoginItemSettings(): { openAtLogin: boolean };
  setLoginItemSettings(settings: { openAtLogin: boolean }): void;
}

/**
 * Test-Haken für den Linux-Pfad: Verzeichnis und Exec-Zeile sind injizierbar,
 * damit Node-Tests niemals das echte ~/.config/autostart anfassen.
 */
export interface LinuxAutostartEnvironment {
  /** Override des XDG-Autostart-Verzeichnisses (nur Tests) */
  autostartDir?: string;
  /** Override des ausführbaren Pfads in der desktop-Datei (nur Tests) */
  executablePath?: string;
}

const LINUX_DESKTOP_FILE_NAME = 'dandelion.desktop';

function unavailable(): AutostartStatus {
  return { available: false, openAtLogin: false };
}

// ---------------------------------------------------------------------------
// Linux: XDG-Autostart über eine desktop-Datei
// ---------------------------------------------------------------------------

function defaultLinuxAutostartDir(): string {
  const xdgConfig = process.env.XDG_CONFIG_HOME;
  const base = xdgConfig && xdgConfig.trim().length > 0
    ? xdgConfig
    : path.join(os.homedir(), '.config');
  return path.join(base, 'autostart');
}

function linuxDesktopFilePath(env: LinuxAutostartEnvironment): string {
  return path.join(env.autostartDir ?? defaultLinuxAutostartDir(), LINUX_DESKTOP_FILE_NAME);
}

/**
 * Ermittelt den Pfad, den die desktop-Datei starten soll. AppImage zuerst,
 * weil der Mountpoint-Pfad flüchtig ist. Im Dev-Lauf ist das der nackte
 * electron-Binary — nutzlos, aber harmlos, wie unter Windows auch.
 */
function linuxExecutablePath(env: LinuxAutostartEnvironment): string {
  if (env.executablePath) return env.executablePath;
  const appImage = process.env.APPIMAGE;
  if (appImage && appImage.trim().length > 0) return appImage;
  return process.execPath;
}

/** XDG-konformes Quoting: Pfad in doppelte Anführungszeichen, \ und " escaped. */
function quoteDesktopExec(executablePath: string): string {
  return `"${executablePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function linuxDesktopFileContent(env: LinuxAutostartEnvironment): string {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.0',
    'Name=Dandelion',
    'Comment=Publish once. Spread everywhere.',
    `Exec=${quoteDesktopExec(linuxExecutablePath(env))}`,
    'Terminal=false',
    'Categories=Utility;',
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n');
}

function getLinuxAutostartStatus(env: LinuxAutostartEnvironment): AutostartStatus {
  try {
    return { available: true, openAtLogin: fs.existsSync(linuxDesktopFilePath(env)) };
  } catch (err) {
    return {
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function setLinuxAutostartEnabled(enabled: boolean, env: LinuxAutostartEnvironment): AutostartStatus {
  try {
    const file = linuxDesktopFilePath(env);
    if (enabled) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, linuxDesktopFileContent(env), 'utf-8');
    } else if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
    }
    return getLinuxAutostartStatus(env);
  } catch (err) {
    return {
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

// ---------------------------------------------------------------------------
// Öffentliche, plattform-verzweigte API — Verhalten für den Renderer identisch
// ---------------------------------------------------------------------------

/** Ergänzt das platform-Feld, damit die Oberfläche passende Texte wählen kann. */
function withPlatform(status: AutostartStatus, platform: NodeJS.Platform): AutostartStatus {
  return { ...status, platform };
}

export function getAutostartStatus(
  provider: LoginItemSettingsProvider = app,
  platform: NodeJS.Platform = process.platform,
  linuxEnv: LinuxAutostartEnvironment = {},
): AutostartStatus {
  if (platform === 'linux') return withPlatform(getLinuxAutostartStatus(linuxEnv), platform);
  if (platform !== 'win32') return withPlatform(unavailable(), platform);
  try {
    return withPlatform({ available: true, openAtLogin: provider.getLoginItemSettings().openAtLogin === true }, platform);
  } catch (err) {
    return withPlatform({
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err),
    }, platform);
  }
}

export function setAutostartEnabled(
  enabled: boolean,
  provider: LoginItemSettingsProvider = app,
  platform: NodeJS.Platform = process.platform,
  linuxEnv: LinuxAutostartEnvironment = {},
): AutostartStatus {
  if (platform === 'linux') return withPlatform(setLinuxAutostartEnabled(enabled, linuxEnv), platform);
  if (platform !== 'win32') return withPlatform(unavailable(), platform);
  try {
    provider.setLoginItemSettings({ openAtLogin: enabled });
    return getAutostartStatus(provider, platform);
  } catch (err) {
    return withPlatform({
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err),
    }, platform);
  }
}
