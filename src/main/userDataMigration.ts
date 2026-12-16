import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Einmalige Bestandsmigration nach dem Rebranding MultiFile → MultiPublish.
 *
 * Electron leitet userData aus dem productName ab. Dadurch lagen bestehende
 * Seiten, Einträge und vor allem Browser-Login-Profile zunächst weiter unter
 * %APPDATA%/multifile, während neue Installationen %APPDATA%/MultiPublish
 * nutzen. Dieses Modul läuft bewusst vor dem ersten Storage-Zugriff und
 * kopiert (nicht verschiebt) den Altbestand einmalig in das neue Verzeichnis.
 */

export const USERDATA_MIGRATION_MARKER = '.migrated-from-multifile';

const APP_DIRECTORIES = ['data', 'profiles', 'datasets', 'languages'] as const;
type AppDirectory = (typeof APP_DIRECTORIES)[number];

/**
 * Cache-Verzeichnisse von Chrome/Electron. Sie enthalten keine Login- oder
 * Nutzerdaten und sind oft sehr groß bzw. gesperrt. Cookies, Local Storage,
 * Login Data und alle anderen Profil-Dateien werden ausdrücklich mitkopiert.
 */
const CHROME_CACHE_DIR_NAMES = new Set([
  'cache',
  'code cache',
  'gpucache',
  'gpupersistentcache',
  'shadercache',
  'grshadercache',
  'dawngraphitecache',
  'dawnwebgpucache',
  'media cache',
  'crashpad',
]);

export interface UserDataMigrationOptions {
  /** Nur für Tests; Standard ist app.getPath('userData') */
  targetRoot?: string;
  /** Nur für Tests; Standard ist <appData>/multifile */
  legacyRoot?: string;
  /** false unterdrückt Konsolenausgaben in Unit-Tests */
  log?: boolean;
}

export interface UserDataMigrationResult {
  attempted: boolean;
  migrated: boolean;
  reason:
    | 'migrated'
    | 'already-migrated'
    | 'same-root'
    | 'legacy-missing'
    | 'legacy-empty'
    | 'target-not-empty'
    | 'error';
  sourceRoot: string;
  targetRoot: string;
  copiedFiles: number;
  copiedBytes: number;
  skippedCacheDirs: number;
  error?: string;
}

interface ScanResult {
  files: number;
  bytes: number;
  meaningfulFiles: number;
  skippedCacheDirs: number;
}

function isCacheDirectory(appDirectory: AppDirectory, name: string): boolean {
  // Nur Browserprofile enthalten Chrome-Caches. Ein gleichnamiger Ordner in
  // datasets/ oder languages/ ist Nutzerinhalt und wird niemals ausgelassen.
  return appDirectory === 'profiles' && CHROME_CACHE_DIR_NAMES.has(name.toLowerCase());
}

/** Leere JSON-Container zählen nicht als Nutzerdaten. */
function isEmptyJsonContainer(filePath: string, size: number): boolean {
  if (!filePath.toLowerCase().endsWith('.json') || size > 256) return false;
  try {
    const text = fs.readFileSync(filePath, 'utf-8').trim();
    return text === '' || text === '[]' || text === '{}' || text === 'null';
  } catch {
    return false;
  }
}

function scanDirectory(root: string, appDirectory: AppDirectory, result: ScanResult): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(root, entry.name);
    if (entry.isDirectory()) {
      if (isCacheDirectory(appDirectory, entry.name)) {
        result.skippedCacheDirs += 1;
        continue;
      }
      scanDirectory(fullPath, appDirectory, result);
      continue;
    }
    if (!entry.isFile()) continue;
    let size = 0;
    try {
      size = fs.statSync(fullPath).size;
    } catch {
      continue;
    }
    result.files += 1;
    result.bytes += size;
    if (!isEmptyJsonContainer(fullPath, size)) result.meaningfulFiles += 1;
  }
}

function scanAppDirectories(root: string): ScanResult {
  const result: ScanResult = { files: 0, bytes: 0, meaningfulFiles: 0, skippedCacheDirs: 0 };
  for (const directory of APP_DIRECTORIES) {
    const fullPath = path.join(root, directory);
    if (fs.existsSync(fullPath)) scanDirectory(fullPath, directory, result);
  }
  return result;
}

function copyDirectory(source: string, target: string, appDirectory: AppDirectory, result: UserDataMigrationResult): void {
  if (!fs.existsSync(source)) return;
  fs.mkdirSync(target, { recursive: true });

  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const sourcePath = path.join(source, entry.name);
    const targetPath = path.join(target, entry.name);

    if (entry.isDirectory()) {
      if (isCacheDirectory(appDirectory, entry.name)) {
        result.skippedCacheDirs += 1;
        continue;
      }
      copyDirectory(sourcePath, targetPath, appDirectory, result);
      continue;
    }

    if (!entry.isFile()) continue;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const size = fs.statSync(sourcePath).size;
    fs.copyFileSync(sourcePath, targetPath);
    result.copiedFiles += 1;
    result.copiedBytes += size;
  }
}

function defaultLegacyRoot(): string {
  return path.join(app.getPath('appData'), 'multifile');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

/**
 * Führt die Migration höchstens einmal aus. Das Ziel gilt nur dann als leer,
 * wenn seine App-Verzeichnisse keine meaningfulen Nutzerdateien enthalten —
 * Electron-Laufzeitdateien wie „Local State“ oder GPU-Caches blockieren die
 * Migration bewusst nicht.
 */
export function migrateLegacyUserData(options: UserDataMigrationOptions = {}): UserDataMigrationResult {
  const targetRoot = path.resolve(options.targetRoot ?? app.getPath('userData'));
  const sourceRoot = path.resolve(options.legacyRoot ?? defaultLegacyRoot());
  const log = options.log !== false;

  const result: UserDataMigrationResult = {
    attempted: false,
    migrated: false,
    reason: 'error',
    sourceRoot,
    targetRoot,
    copiedFiles: 0,
    copiedBytes: 0,
    skippedCacheDirs: 0,
  };

  const finish = (reason: UserDataMigrationResult['reason'], error?: unknown): UserDataMigrationResult => {
    result.reason = reason;
    result.migrated = reason === 'migrated';
    if (error !== undefined) result.error = error instanceof Error ? error.message : String(error);

    if (log) {
      if (result.migrated) {
        console.log(
          `[userDataMigration] Bestandsdaten kopiert: ${result.copiedFiles} Dateien (${formatBytes(result.copiedBytes)}) ` +
            `von ${sourceRoot} nach ${targetRoot}; ${result.skippedCacheDirs} Cache-Ordner übersprungen.`,
        );
      } else if (reason === 'error') {
        console.error(`[userDataMigration] Migration fehlgeschlagen: ${result.error}`);
      } else {
        console.log(`[userDataMigration] Keine Migration nötig (${reason}).`);
      }
    }
    return result;
  };

  try {
    if (sourceRoot === targetRoot) return finish('same-root');
    if (fs.existsSync(path.join(targetRoot, USERDATA_MIGRATION_MARKER))) return finish('already-migrated');
    if (!fs.existsSync(sourceRoot)) return finish('legacy-missing');

    const legacyScan = scanAppDirectories(sourceRoot);
    if (legacyScan.meaningfulFiles === 0) return finish('legacy-empty');

    // Das Ziel darf bereits als Hülle mit leeren App-Ordnern oder leeren
    // JSON-Containern existieren. Sobald dort echte Nutzerdaten liegen,
    // wird nichts überschrieben oder vermischt.
    if (fs.existsSync(targetRoot)) {
      const targetScan = scanAppDirectories(targetRoot);
      if (targetScan.meaningfulFiles > 0) return finish('target-not-empty');
    }

    result.attempted = true;
    fs.mkdirSync(targetRoot, { recursive: true });
    for (const directory of APP_DIRECTORIES) {
      copyDirectory(path.join(sourceRoot, directory), path.join(targetRoot, directory), directory, result);
    }

    const marker = {
      migratedAt: new Date().toISOString(),
      sourceRoot,
      copiedFiles: result.copiedFiles,
      copiedBytes: result.copiedBytes,
      note: 'Bestandsmigration MultiFile → MultiPublish; Quelle wurde aus Sicherheitsgründen nur kopiert.',
    };
    fs.writeFileSync(path.join(targetRoot, USERDATA_MIGRATION_MARKER), JSON.stringify(marker, null, 2), 'utf-8');
    return finish('migrated');
  } catch (err) {
    return finish('error', err);
  }
}
