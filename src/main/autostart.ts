import { app } from 'electron';
import type { AutostartStatus } from '@shared/types';

/**
 * Windows-Autostart über Electrons Login-Item-API. Der Betriebssystemzustand
 * ist die einzige Wahrheit; er wird nicht zusätzlich in settings.json
 * gespiegelt. Auf Nicht-Windows-Systemen und in Node-Tests ist das Feature
 * bewusst „nicht verfügbar“, aber niemals ein Fehler.
 */

export interface LoginItemSettingsProvider {
  getLoginItemSettings(): { openAtLogin: boolean };
  setLoginItemSettings(settings: { openAtLogin: boolean }): void;
}

function unavailable(): AutostartStatus {
  return { available: false, openAtLogin: false };
}

export function getAutostartStatus(
  provider: LoginItemSettingsProvider = app,
  platform: NodeJS.Platform = process.platform,
): AutostartStatus {
  if (platform !== 'win32') return unavailable();
  try {
    return { available: true, openAtLogin: provider.getLoginItemSettings().openAtLogin === true };
  } catch (err) {
    return {
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function setAutostartEnabled(
  enabled: boolean,
  provider: LoginItemSettingsProvider = app,
  platform: NodeJS.Platform = process.platform,
): AutostartStatus {
  if (platform !== 'win32') return unavailable();
  try {
    provider.setLoginItemSettings({ openAtLogin: enabled });
    return getAutostartStatus(provider, platform);
  } catch (err) {
    return {
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
