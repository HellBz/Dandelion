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
 * WICHTIGER WINDOWS-GRUND FÜR DIE DIREKTE MERGE-KOPIE:
 * Der laufende Electron-Prozess hält sein eigenes userData-Verzeichnis im
 * Live-Betrieb gesperrt (u. a. lockfile sowie Cache-/LevelDB-Dateien). Ein
 * Rename des kompletten Zielverzeichnisses — auch als scheinbar atomarer
 * Staging-Finalisierungsschritt — scheitert dort unter Windows daher im
 * realen App-Start, obwohl er in isolierten Unit-Tests funktioniert. Darum
 * gibt es hier bewusst kein Staging-, Backup- oder Rename-Konzept mehr.
 * Stattdessen werden ausschließlich die vier eigenen App-Verzeichnisse
 * (data, profiles, datasets, languages) direkt in den Zielordner gemergt.
 * Electron-Laufzeitdateien im Ziel (Cache, GPUCache, lockfile, Local State,
 * Local Storage, Network …) liegen außerhalb dieser vier Verzeichnisse bzw.
 * werden bei Profil-Caches gezielt übersprungen und werden nie angefasst.
 *
 * Crash-Sicherheit: Der Marker wird erst nach vollständigem Kopiervorgang in
 * das Ziel geschrieben. Bricht der Vorgang vorher ab, kopiert der nächste
 * Start einfach erneut. Damit dabei der Schutz vor fremden Nutzerdaten
 * erhalten bleibt, darf ein befülltes Ziel nur dann fortgesetzt werden, wenn
 * alle meaningfulen Zieldateien bytegleiche Teilkopien derselben Legacy-Quelle
 * sind. Fremde oder abweichende Dateien blockieren weiterhin mit
 * „target-not-empty“.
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
  /** Nur für Tests; Standard ist process.platform */
  platform?: NodeJS.Platform;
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
    | 'unsupported-platform'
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

interface ScannedAppFile {
  appDirectory: AppDirectory;
  /** Pfad relativ zum jeweiligen App-Verzeichnis, z. B. Default/Network/Cookies */
  relativePath: string;
  fullPath: string;
  meaningful: boolean;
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

function scanDirectory(
  root: string,
  appDirectory: AppDirectory,
  result: ScanResult,
  relativeDirectory = '',
  collectedFiles?: ScannedAppFile[],
): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(root, entry.name);
    const relativePath = relativeDirectory ? path.join(relativeDirectory, entry.name) : entry.name;
    if (entry.isDirectory()) {
      if (isCacheDirectory(appDirectory, entry.name)) {
        result.skippedCacheDirs += 1;
        continue;
      }
      scanDirectory(fullPath, appDirectory, result, relativePath, collectedFiles);
      continue;
    }
    if (!entry.isFile()) continue;
    let size = 0;
    try {
      size = fs.statSync(fullPath).size;
    } catch {
      continue;
    }
    const meaningful = !isEmptyJsonContainer(fullPath, size);
    result.files += 1;
    result.bytes += size;
    if (meaningful) result.meaningfulFiles += 1;
    collectedFiles?.push({ appDirectory, relativePath, fullPath, meaningful });
  }
}

function scanAppDirectories(root: string, collectedFiles?: ScannedAppFile[]): ScanResult {
  const result: ScanResult = { files: 0, bytes: 0, meaningfulFiles: 0, skippedCacheDirs: 0 };
  for (const directory of APP_DIRECTORIES) {
    const fullPath = path.join(root, directory);
    if (fs.existsSync(fullPath)) scanDirectory(fullPath, directory, result, '', collectedFiles);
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
    // copyFileSync überschreibt vorhandene Zieldateien bewusst: Bei einem
    // Crash-Neustart sind inhaltsgleiche Teilkopien dadurch kein Hindernis.
    // Abweichende Fremddaten wurden vorher durch den Zielschutz ausgesperrt.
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

/** Entfernt ausschließlich Pfade mit unserem eindeutigen Migrations-Suffix. */
function removeArtifactPath(artifactPath: string, expectedSuffix: string): void {
  if (!path.basename(artifactPath).endsWith(expectedSuffix)) {
    throw new Error(`Sicherheitsabbruch: kein Migrations-Artefakt: ${artifactPath}`);
  }
  fs.rmSync(artifactPath, { recursive: true, force: true });
}

/**
 * Räumt Artefakte des früheren Staging/Rename-Konzepts auf. Sie enthalten
 * nur Kopien bzw. leere Zielhüllen; die Legacy-Quelle bleibt immer unangetastet.
 * Aufräumfehler sind bewusst nicht fatal, weil die neue Direktkopie davon
 * völlig unabhängig ist.
 */
function cleanupLegacyMigrationArtifacts(targetRoot: string, log: boolean): void {
  const artifacts: { artifactPath: string; suffix: string }[] = [
    { artifactPath: migrationStagingRoot(targetRoot), suffix: MIGRATION_STAGING_SUFFIX },
    { artifactPath: migrationBackupRoot(targetRoot), suffix: MIGRATION_BACKUP_SUFFIX },
  ];
  for (const artifact of artifacts) {
    if (!fs.existsSync(artifact.artifactPath)) continue;
    try {
      removeArtifactPath(artifact.artifactPath, artifact.suffix);
    } catch (err) {
      if (log) {
        console.error(`[userDataMigration] Altes Migrations-Artefakt konnte nicht entfernt werden: ${artifact.artifactPath}`, err);
      }
    }
  }
}

const FILE_COMPARE_CHUNK_BYTES = 1024 * 1024;

/** Bytegenauer Dateivergleich in Chunks, damit auch große Profildateien sicher geprüft werden. */
function filesHaveSameContent(firstPath: string, secondPath: string, firstBuffer: Buffer, secondBuffer: Buffer): boolean {
  let firstFd = -1;
  let secondFd = -1;
  try {
    const firstStat = fs.statSync(firstPath);
    const secondStat = fs.statSync(secondPath);
    if (!firstStat.isFile() || !secondStat.isFile() || firstStat.size !== secondStat.size) return false;

    firstFd = fs.openSync(firstPath, 'r');
    secondFd = fs.openSync(secondPath, 'r');
    let offset = 0;
    while (offset < firstStat.size) {
      const wanted = Math.min(FILE_COMPARE_CHUNK_BYTES, firstStat.size - offset);
      const firstRead = fs.readSync(firstFd, firstBuffer, 0, wanted, offset);
      const secondRead = fs.readSync(secondFd, secondBuffer, 0, wanted, offset);
      if (firstRead !== secondRead || firstRead === 0) return false;
      if (!firstBuffer.subarray(0, firstRead).equals(secondBuffer.subarray(0, secondRead))) return false;
      offset += firstRead;
    }
    return true;
  } catch {
    return false;
  } finally {
    if (firstFd >= 0) {
      try { fs.closeSync(firstFd); } catch { /* Schließen ist hier best effort. */ }
    }
    if (secondFd >= 0) {
      try { fs.closeSync(secondFd); } catch { /* Schließen ist hier best effort. */ }
    }
  }
}

/**
 * Prüft, ob vorhandene meaningful Nutzerdaten im Ziel ausschließlich bytegleiche
 * Dateien der ausgewählten Legacy-Quelle sind. Genau dieser Fall entsteht nach
 * einem Crash mitten in der Direktkopie und darf erneut kopiert werden. Jede
 * zusätzliche oder abweichende meaningful Datei gilt dagegen als eigenständiger
 * Nutzerbestand und behält den harten „target-not-empty“-Schutz.
 */
function targetContainsOnlySourceCopies(sourceRoot: string, targetFiles: readonly ScannedAppFile[]): boolean {
  const meaningfulFiles = targetFiles.filter((file) => file.meaningful);
  if (meaningfulFiles.length === 0) return true;

  const firstBuffer = Buffer.allocUnsafe(FILE_COMPARE_CHUNK_BYTES);
  const secondBuffer = Buffer.allocUnsafe(FILE_COMPARE_CHUNK_BYTES);
  return meaningfulFiles.every((file) => {
    const sourcePath = path.join(sourceRoot, file.appDirectory, file.relativePath);
    return filesHaveSameContent(sourcePath, file.fullPath, firstBuffer, secondBuffer);
  });
}

function writeMigrationMarker(targetRoot: string, sourceRoot: string, result: UserDataMigrationResult): void {
  const marker = {
    migratedAt: new Date().toISOString(),
    sourceRoot,
    targetProduct: 'Dandelion',
    migrationMode: 'direct-merge-copy',
    copiedFiles: result.copiedFiles,
    copiedBytes: result.copiedBytes,
    note: 'Bestandsmigration MultiPublish/multifile → Dandelion; Quelle wurde aus Sicherheitsgründen nur kopiert.',
  };
  // Der Marker wird bewusst erst nach allen Nutzdateien geschrieben. Ein
  // Abbruch beim Kopieren hinterlässt daher niemals ein fälschlich komplett
  // markiertes Zielverzeichnis; der nächste Start kopiert idempotent erneut.
  fs.writeFileSync(path.join(targetRoot, USERDATA_MIGRATION_MARKER), JSON.stringify(marker, null, 2), 'utf-8');
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

/**
 * Führt die Migration höchstens einmal aus. Das Ziel gilt nur dann als leer,
 * wenn seine App-Verzeichnisse keine meaningfulen Nutzerdateien enthalten —
 * Electron-Laufzeitdateien wie „Local State“ oder GPU-Caches blockieren die
 * Migration bewusst nicht. Eine Ausnahme ist die erkannte bytegleiche Teilkopie
 * eines abgebrochenen früheren Migrationslaufs; sie wird idempotent fortgesetzt.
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
    // Plattform-Guard: Die Altbestände MultiPublish/multifile sind reine
    // Windows-Hinterlassenschaften (%APPDATA%); die mitkopierten Chrome-Profile
    // wären auf anderen Systemen ohnehin unbrauchbar (u. a. DPAPI-verschlüsselte
    // Cookies). Auf Nicht-Windows-Systemen endet die Standardmigration deshalb
    // als sauberer no-op, BEVOR irgendein Dateisystem-Zugriff erfolgt — kein
    // Fehler, keine Geister-Verzeichnisse. Explizit injizierte legacyRoots
    // (Tests/Sonderfälle) überstimmen diesen Guard bewusst, damit die
    // Kopier-Engine selbst plattformunabhängig prüfbar bleibt.
    const platform = options.platform ?? process.platform;
    const hasExplicitLegacyRoots = options.legacyRoots !== undefined || options.legacyRoot !== undefined;
    if (platform !== 'win32' && !hasExplicitLegacyRoots) {
      return finish('unsupported-platform');
    }

    // Alte Artefakte des verworfenen Staging/Rename-Designs behindern die
    // Direktkopie nicht, sollen aber nicht dauerhaft liegen bleiben.
    cleanupLegacyMigrationArtifacts(targetRoot, log);

    if (candidates.length === 0) return finish('same-root');

    if (fs.existsSync(path.join(targetRoot, USERDATA_MIGRATION_MARKER))) {
      return finish('already-migrated');
    }

    const selection = selectLegacySource(candidates);
    if (selection.kind === 'missing') return finish('legacy-missing');
    result.sourceRoot = selection.root;
    if (selection.kind === 'empty') return finish('legacy-empty');

    // Das Ziel darf bereits als Hülle mit leeren App-Ordnern, leeren
    // JSON-Containern und beliebigen Electron-Laufzeitdateien existieren.
    // Sobald dort echte fremde Nutzerdaten liegen, wird nichts überschrieben
    // oder vermischt. Bytegleiche Dateien derselben Quelle sind dagegen der
    // eindeutige Fingerabdruck einer abgebrochenen eigenen Teilkopie.
    if (fs.existsSync(targetRoot)) {
      const targetFiles: ScannedAppFile[] = [];
      const targetScan = scanAppDirectories(targetRoot, targetFiles);
      if (targetScan.meaningfulFiles > 0 && !targetContainsOnlySourceCopies(selection.root, targetFiles)) {
        return finish('target-not-empty');
      }
    }

    result.attempted = true;
    fs.mkdirSync(targetRoot, { recursive: true });
    for (const directory of APP_DIRECTORIES) {
      copyDirectory(path.join(selection.root, directory), path.join(targetRoot, directory), directory, result);
    }
    writeMigrationMarker(targetRoot, selection.root, result);
    return finish('migrated');
  } catch (err) {
    return finish('error', err);
  }
}
