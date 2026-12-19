import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Einmalige Bestandsmigration nach dem Rebranding zu Dandelion.
 *
 * Electron leitet userData aus dem Produktnamen ab. Stefans bisherige Daten
 * können daher in zwei Alt-Verzeichnissen liegen:
 *
 *   1. %APPDATA%/MultiPublish  (jüngster Bestand, bevorzugt)
 *   2. %APPDATA%/multifile     (ursprünglicher Bestand, Fallback)
 *
 * Dieses Modul läuft bewusst vor dem ersten Storage-Zugriff und kopiert
 * (nicht verschiebt) den neuesten sinnvollen Altbestand einmalig nach
 * %APPDATA%/Dandelion. Die Browser-Profile unter profiles/ enthalten die
 * Login-Sessions und werden vollständig mitkopiert; lediglich große,
 * jederzeit neu erzeugbare Chrome-Caches werden ausgelassen.
 *
 * Crash-Sicherheit: Der Altbestand wird zuerst komplett in ein temporäres
 * Schwester-Verzeichnis kopiert. Erst wenn dort die Marker-Datei erfolgreich
 * geschrieben wurde, wird das fertige Verzeichnis per Rename an den Zielort
 * gehoben. Ein bereits existierende leere Zielhülle wird dafür kurz als
 * Backup beiseitegeräumt und nach erfolgreichem Rename entfernt. Dadurch
 * entsteht niemals ein halb kopiertes Dandelion-Datenverzeichnis.
 */

export const USERDATA_MIGRATION_MARKER = '.migrated-to-dandelion';

const LEGACY_DIRECTORY_NAMES = ['MultiPublish', 'multifile'] as const;
const APP_DIRECTORIES = ['data', 'profiles', 'datasets', 'languages'] as const;
type AppDirectory = (typeof APP_DIRECTORIES)[number];

const MIGRATION_STAGING_SUFFIX = '.migration-tmp';
const MIGRATION_BACKUP_SUFFIX = '.before-dandelion-migration';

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
  /**
   * Nur für Tests/SONDERFÄLLE: genau ein Alt-Verzeichnis. Wenn gesetzt,
   * überstimmt es die Standardkette MultiPublish → multifile.
   */
  legacyRoot?: string;
  /** Nur für Tests; explizite Suchkette in Prioritätsreihenfolge */
  legacyRoots?: readonly string[];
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

type LegacySourceSelection =
  | { kind: 'meaningful'; root: string; scan: ScanResult }
  | { kind: 'empty'; root: string; scan: ScanResult }
  | { kind: 'missing'; root: string };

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

function defaultLegacyRoots(): string[] {
  return LEGACY_DIRECTORY_NAMES.map((name) => path.join(app.getPath('appData'), name));
}

function configuredLegacyRoots(options: UserDataMigrationOptions): string[] {
  const configured = options.legacyRoots ?? (options.legacyRoot ? [options.legacyRoot] : defaultLegacyRoots());
  const seen = new Set<string>();
  const roots: string[] = [];
  for (const root of configured) {
    const resolved = path.resolve(root);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    roots.push(resolved);
  }
  return roots;
}

function selectLegacySource(candidates: readonly string[]): LegacySourceSelection {
  const first = candidates[0] ?? '';
  let firstExisting: { root: string; scan: ScanResult } | null = null;

  for (const root of candidates) {
    if (!fs.existsSync(root)) continue;
    const scan = scanAppDirectories(root);
    if (!firstExisting) firstExisting = { root, scan };
    if (scan.meaningfulFiles > 0) return { kind: 'meaningful', root, scan };
  }

  if (firstExisting) return { kind: 'empty', root: firstExisting.root, scan: firstExisting.scan };
  return { kind: 'missing', root: first };
}

function migrationStagingRoot(targetRoot: string): string {
  return `${targetRoot}${MIGRATION_STAGING_SUFFIX}`;
}

function migrationBackupRoot(targetRoot: string): string {
  return `${targetRoot}${MIGRATION_BACKUP_SUFFIX}`;
}

/** Entfernt ausschließlich Verzeichnisse mit unserem eindeutigen Migrations-Suffix. */
function removeArtifactDirectory(directory: string, expectedSuffix: string): void {
  if (!path.basename(directory).endsWith(expectedSuffix)) {
    throw new Error(`Sicherheitsabbruch: kein Migrations-Artefakt: ${directory}`);
  }
  fs.rmSync(directory, { recursive: true, force: true });
}

function readMarkerStats(stagingRoot: string): { copiedFiles: number; copiedBytes: number } | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(stagingRoot, USERDATA_MIGRATION_MARKER), 'utf-8')) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;
    const copiedFiles = (parsed as { copiedFiles?: unknown }).copiedFiles;
    const copiedBytes = (parsed as { copiedBytes?: unknown }).copiedBytes;
    if (
      typeof copiedFiles !== 'number' || !Number.isFinite(copiedFiles) || copiedFiles < 0 ||
      typeof copiedBytes !== 'number' || !Number.isFinite(copiedBytes) || copiedBytes < 0
    ) {
      return null;
    }
    return { copiedFiles, copiedBytes };
  } catch {
    return null;
  }
}

function writeMigrationMarker(stagingRoot: string, sourceRoot: string, result: UserDataMigrationResult): void {
  const marker = {
    migratedAt: new Date().toISOString(),
    sourceRoot,
    targetProduct: 'Dandelion',
    copiedFiles: result.copiedFiles,
    copiedBytes: result.copiedBytes,
    note: 'Bestandsmigration MultiPublish/multifile → Dandelion; Quelle wurde aus Sicherheitsgründen nur kopiert.',
  };
  // Der Marker wird bewusst erst nach allen Nutzdateien geschrieben. Ein
  // Abbruch beim Kopieren hinterlässt daher niemals ein fälschlich komplett
  // markiertes Staging-Verzeichnis.
  fs.writeFileSync(path.join(stagingRoot, USERDATA_MIGRATION_MARKER), JSON.stringify(marker, null, 2), 'utf-8');
}

function prepareStagedCopy(
  sourceRoot: string,
  sourceScan: ScanResult,
  stagingRoot: string,
  result: UserDataMigrationResult,
): void {
  if (fs.existsSync(stagingRoot)) {
    const stats = readMarkerStats(stagingRoot);
    if (stats) {
      // Abbruch-Recovery: Das vollständig kopierte Staging eines früheren
      // Starts wird nicht erneut übertragen, sondern nur noch finalisiert.
      result.copiedFiles = stats.copiedFiles;
      result.copiedBytes = stats.copiedBytes;
      result.skippedCacheDirs = sourceScan.skippedCacheDirs;
      return;
    }
    // Ein unvollständiges Staging ist garantiert nur ein temporärer Kopier-
    // rest dieser Migration und darf verworfen werden. Die unveränderte
    // Legacy-Quelle bleibt die einzige Wahrheit.
    removeArtifactDirectory(stagingRoot, MIGRATION_STAGING_SUFFIX);
  }

  fs.mkdirSync(stagingRoot, { recursive: true });
  for (const directory of APP_DIRECTORIES) {
    copyDirectory(path.join(sourceRoot, directory), path.join(stagingRoot, directory), directory, result);
  }
  writeMigrationMarker(stagingRoot, sourceRoot, result);
}

function removeBackupIfPresent(backupRoot: string, strict: boolean): void {
  if (!fs.existsSync(backupRoot)) return;
  const backupScan = scanAppDirectories(backupRoot);
  if (backupScan.meaningfulFiles > 0) {
    const message = `Sicherheitsabbruch: Migrations-Backup enthält unerwartet Nutzerdaten: ${backupRoot}`;
    if (strict) throw new Error(message);
    console.error(`[userDataMigration] ${message} — Backup wird nicht entfernt.`);
    return;
  }
  try {
    removeArtifactDirectory(backupRoot, MIGRATION_BACKUP_SUFFIX);
  } catch (err) {
    if (strict) throw err;
    console.error(`[userDataMigration] Migrations-Backup konnte nicht aufgeräumt werden: ${backupRoot}`, err);
  }
}

/**
 * Hebt ein vollständig kopiertes Staging-Verzeichnis an den Zielort.
 * Existiert bereits eine leere Zielhülle, wird sie zunächst atomar als
 * Backup beiseitegeräumt. Bei einem Fehler wird sie wieder zurückgeholt;
 * nach einem Prozessabbruch kann der nächste Start mit dem vollständigen
 * Staging dieselbe Finalisierung einfach wiederholen.
 */
function finalizeStagedCopy(stagingRoot: string, targetRoot: string): void {
  const backupRoot = migrationBackupRoot(targetRoot);
  const targetExists = fs.existsSync(targetRoot);
  let targetMovedAside = false;

  try {
    if (targetExists) {
      removeBackupIfPresent(backupRoot, true);
      fs.renameSync(targetRoot, backupRoot);
      targetMovedAside = true;
    }

    fs.renameSync(stagingRoot, targetRoot);
    targetMovedAside = false;

    // Nach dem Erfolg ist die leere Zielhülle nicht mehr nötig. Enthält sie
    // wider Erwarten doch Daten, bleibt sie aus Sicherheitsgründen liegen.
    removeBackupIfPresent(backupRoot, false);
  } catch (err) {
    if (targetMovedAside && !fs.existsSync(targetRoot) && fs.existsSync(backupRoot)) {
      try {
        fs.renameSync(backupRoot, targetRoot);
      } catch (rollbackErr) {
        throw new Error(
          `Finalisierung fehlgeschlagen (${err instanceof Error ? err.message : String(err)}); ` +
          `Rollback ebenfalls fehlgeschlagen (${rollbackErr instanceof Error ? rollbackErr.message : String(rollbackErr)})`,
        );
      }
    }
    throw err;
  }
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
  const allCandidates = configuredLegacyRoots(options);
  const candidates = allCandidates.filter((candidate) => candidate !== targetRoot);
  const firstCandidate = allCandidates[0] ?? candidates[0] ?? targetRoot;
  const log = options.log !== false;

  const result: UserDataMigrationResult = {
    attempted: false,
    migrated: false,
    reason: 'error',
    sourceRoot: firstCandidate,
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
          `[userDataMigration] Bestandsdaten nach Dandelion kopiert: ${result.copiedFiles} Dateien (${formatBytes(result.copiedBytes)}) ` +
            `von ${result.sourceRoot} nach ${targetRoot}; ${result.skippedCacheDirs} Cache-Ordner übersprungen.`,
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
    if (candidates.length === 0) return finish('same-root');

    const stagingRoot = migrationStagingRoot(targetRoot);
    const backupRoot = migrationBackupRoot(targetRoot);

    if (fs.existsSync(path.join(targetRoot, USERDATA_MIGRATION_MARKER))) {
      // Falls ein früherer Start exakt nach dem erfolgreichen Rename, aber
      // vor dem Backup-Cleanup abgebrochen wurde, jetzt nachholen.
      removeBackupIfPresent(backupRoot, false);
      if (fs.existsSync(stagingRoot) && !readMarkerStats(stagingRoot)) {
        removeArtifactDirectory(stagingRoot, MIGRATION_STAGING_SUFFIX);
      }
      return finish('already-migrated');
    }

    const selection = selectLegacySource(candidates);
    if (selection.kind === 'missing') return finish('legacy-missing');
    result.sourceRoot = selection.root;
    if (selection.kind === 'empty') return finish('legacy-empty');

    // Das Ziel darf bereits als Hülle mit leeren App-Ordnern oder leeren
    // JSON-Containern existieren. Sobald dort echte Nutzerdaten liegen,
    // wird nichts überschrieben oder vermischt.
    if (fs.existsSync(targetRoot)) {
      const targetScan = scanAppDirectories(targetRoot);
      if (targetScan.meaningfulFiles > 0) return finish('target-not-empty');
    }

    result.attempted = true;
    prepareStagedCopy(selection.root, selection.scan, stagingRoot, result);
    finalizeStagedCopy(stagingRoot, targetRoot);
    return finish('migrated');
  } catch (err) {
    return finish('error', err);
  }
}
