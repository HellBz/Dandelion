import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

export const BRAND_NAME = 'Dandelion';
export const APP_USER_MODEL_ID = 'de.dandelion.app';

/**
 * Löst Laufzeit-Branding-Dateien sowohl im Development-Checkout als auch im
 * gepackten Windows-Build auf. electron-builder legt sie per extraResources
 * außerhalb des ASAR-Archivs nach resources/branding; im Dev-Lauf liegen sie
 * direkt im Repository unter resources/branding.
 */
export function brandingAssetPath(fileName: string): string {
  const candidates = [
    path.join(process.resourcesPath, 'branding', fileName),
    path.join(app.getAppPath(), 'resources', 'branding', fileName),
    // Fallback für electron-vite-Dev-Starts, bei denen app.getAppPath nicht
    // erwartungsgemäß auf den Projektstamm zeigt: out/main -> Projektstamm.
    path.join(__dirname, '..', '..', 'resources', 'branding', fileName),
  ];

  const seen = new Set<string>();
  for (const candidate of candidates) {
    const normalized = path.resolve(candidate);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    if (fs.existsSync(normalized)) return normalized;
  }

  // Der Rückfallpfad ist bewusst der jeweils erwartete Zielort. nativeImage
  // erzeugt daraus dann ein leeres Bild statt den App-Start zu verhindern,
  // und der exe-/Installer-Fallback von Windows greift weiterhin.
  return path.resolve(candidates[app.isPackaged ? 0 : 1]);
}
