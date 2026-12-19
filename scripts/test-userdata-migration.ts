/**
 * Test der einmaligen userData-Migration MultiPublish/multifile → Dandelion.
 *
 * Bauen:
 *   npx esbuild scripts/test-userdata-migration.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-userdata-migration.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-userdata-migration.js
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { migrateLegacyUserData, USERDATA_MIGRATION_MARKER } from '../src/main/userDataMigration';

let passed = 0;
let failed = 0;
function expect(condition: boolean, name: string): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`);
  }
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf-8');
}

function writeText(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf-8');
}

function writeTestSite(file: string, siteId: string, name: string): void {
  writeJson(file, [{
    id: siteId,
    name,
    baseUrl: 'https://example.com',
    loginUrl: 'https://example.com/login',
    createdAt: new Date().toISOString(),
    flows: [],
  }]);
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf-8')) as T;
}

async function main(): Promise<void> {
  console.log('=== userData-Migrationstest MultiPublish/multifile → Dandelion ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dandelion-userdata-migration-'));
  const appData = path.join(root, 'appdata');
  const multiPublish = path.join(appData, 'MultiPublish');
  const legacy = path.join(appData, 'multifile');
  const target = path.join(appData, 'Dandelion');
  process.env.MF_TEST_APPDATA = appData;
  process.env.MF_TEST_USERDATA = target;

  try {
    // Ziel existiert bereits als leere Hülle, wie nach einem ersten Start ohne Daten.
    for (const dir of ['data', 'datasets', 'profiles', 'languages']) {
      fs.mkdirSync(path.join(target, dir), { recursive: true });
    }
    // Ein leerer JSON-Container im Ziel ist kein Nutzerbestand und wird ersetzt.
    writeJson(path.join(target, 'data', 'sites.json'), []);

    // Typische Electron-Laufzeitdateien im Ziel müssen unangetastet bleiben.
    writeText(path.join(target, 'lockfile'), 'laufender electron-prozess');
    writeText(path.join(target, 'Local State'), 'target-local-state');
    writeText(path.join(target, 'Cache', 'runtime-cache.bin'), 'target-cache');
    writeText(path.join(target, 'GPUCache', 'runtime-gpu.bin'), 'target-gpu-cache');
    writeText(path.join(target, 'Local Storage', 'leveldb', 'CURRENT'), 'target-local-storage');

    // Artefakte des alten Staging/Rename-Designs werden beim Start aufgeräumt
    // und nicht etwa nachträglich ins Ziel „finalisiert“.
    writeText(`${target}.migration-tmp${path.sep}data${path.sep}stale.txt`, 'alter staging-rest');
    writeText(`${target}.before-dandelion-migration${path.sep}data${path.sep}stale-backup.txt`, 'alter backup-rest');

    const siteId = '11111111-2222-4333-8444-555555555555';
    const datasetId = 'dataset-1';

    // Beide Altbestände sind gefüllt: MultiPublish ist die jüngere Generation
    // und muss gegenüber multifile gewinnen.
    writeTestSite(path.join(legacy, 'data', 'sites.json'), 'alt-multifile', 'Nicht bevorzugter Altbestand');
    writeTestSite(path.join(multiPublish, 'data', 'sites.json'), siteId, 'Migrierte Seite');
    writeJson(path.join(multiPublish, 'data', 'datasets.json'), [{
      id: datasetId,
      title: 'Migrierter Eintrag',
      description: '',
      tags: [],
      files: [],
      customFields: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }]);
    fs.mkdirSync(path.join(multiPublish, 'datasets', datasetId), { recursive: true });
    fs.writeFileSync(path.join(multiPublish, 'datasets', datasetId, 'modell.stl'), 'solid test\nendsolid test\n');
    writeJson(path.join(multiPublish, 'languages', 'de-custom.json'), { name: 'Test', code: 'de-custom', keys: {} });

    // Dateien außerhalb der vier App-Verzeichnisse gehören nicht zur Migration,
    // selbst wenn sie im Legacy-Root existieren.
    writeText(path.join(multiPublish, 'Local State'), 'legacy-local-state-muss-nicht-mitkommen');
    writeText(path.join(multiPublish, 'Cache', 'legacy-cache.bin'), 'legacy-cache');

    // Login-relevante Chrome-Dateien müssen mitkommen, Caches dagegen nicht.
    const cookies = path.join(multiPublish, 'profiles', siteId, 'Default', 'Network', 'Cookies');
    fs.mkdirSync(path.dirname(cookies), { recursive: true });
    fs.writeFileSync(cookies, Buffer.from([0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 1, 2, 3, 4]));
    const cacheFile = path.join(multiPublish, 'profiles', siteId, 'Default', 'Cache', 'cache-entry.bin');
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile, 'cache');

    // Die Windows-Standardmigration wird explizit als win32 angepinnt, damit
    // die Kopier-Engine auf jedem Test-Host (auch Linux/macOS) prüfbar bleibt.
    const result = migrateLegacyUserData({ platform: 'win32' });
    expect(result.migrated && result.reason === 'migrated', 'Migration wird ausgeführt');
    expect(path.resolve(result.sourceRoot) === path.resolve(multiPublish), 'MultiPublish wird gegenüber multifile bevorzugt');
    expect(fs.existsSync(path.join(target, USERDATA_MIGRATION_MARKER)), `Marker-Datei ${USERDATA_MIGRATION_MARKER} existiert`);
    const marker = readJson<{ migrationMode?: string; copiedFiles?: number }>(path.join(target, USERDATA_MIGRATION_MARKER));
    expect(marker.migrationMode === 'direct-merge-copy' && marker.copiedFiles === result.copiedFiles, 'Marker beschreibt die abgeschlossene Direktkopie');
    expect(fs.existsSync(path.join(target, 'data', 'sites.json')), 'data/sites.json wurde kopiert');
    expect((readJson<{ id: string }[]>(path.join(target, 'data', 'sites.json')))[0].id === siteId, 'leerer Ziel-JSON-Container wurde durch den MultiPublish-Bestand ersetzt');
    expect(fs.existsSync(path.join(target, 'datasets', datasetId, 'modell.stl')), 'Dataset-Datei wurde kopiert');
    expect(fs.existsSync(path.join(target, 'languages', 'de-custom.json')), 'Sprachpaket wurde kopiert');
    expect(fs.existsSync(path.join(target, 'profiles', siteId, 'Default', 'Network', 'Cookies')), 'Chrome-Cookies-Datei wurde kopiert');
    expect(!fs.existsSync(path.join(target, 'profiles', siteId, 'Default', 'Cache', 'cache-entry.bin')), 'Chrome-Cache wurde übersprungen');
    expect(fs.existsSync(cookies), 'Quelle bleibt erhalten (kopiert, nicht verschoben)');
    expect(result.skippedCacheDirs >= 1, `mindestens ein Cache-Ordner wurde gezählt (${result.skippedCacheDirs})`);
    expect(!fs.existsSync(`${target}.migration-tmp`), 'altes Staging-Verzeichnis wurde aufgeräumt');
    expect(!fs.existsSync(`${target}.before-dandelion-migration`), 'altes Backup-Verzeichnis wurde aufgeräumt');
    expect(!fs.existsSync(path.join(target, 'data', 'stale.txt')), 'alte Staging-Inhalte werden nicht nachträglich ins Ziel kopiert');
    expect(fs.readFileSync(path.join(target, 'lockfile'), 'utf-8') === 'laufender electron-prozess', 'Electron-lockfile im Ziel bleibt unverändert');
    expect(fs.readFileSync(path.join(target, 'Local State'), 'utf-8') === 'target-local-state', 'Local State im Ziel bleibt unverändert');
    expect(fs.readFileSync(path.join(target, 'Cache', 'runtime-cache.bin'), 'utf-8') === 'target-cache', 'Electron-Cache im Ziel bleibt unverändert');
    expect(fs.readFileSync(path.join(target, 'GPUCache', 'runtime-gpu.bin'), 'utf-8') === 'target-gpu-cache', 'GPUCache im Ziel bleibt unverändert');
    expect(fs.readFileSync(path.join(target, 'Local Storage', 'leveldb', 'CURRENT'), 'utf-8') === 'target-local-storage', 'Local Storage im Ziel bleibt unverändert');
    expect(!fs.existsSync(path.join(target, 'Cache', 'legacy-cache.bin')), 'Legacy-Root-Cache wird nicht mitkopiert');

    // Erst jetzt Storage laden: Der electron-stub nutzt MF_TEST_USERDATA.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { storage } = require('../src/main/storage') as typeof import('../src/main/storage');
    expect(storage.root === target, 'Storage verwendet den migrierten MF_TEST_USERDATA-Zielpfad');
    expect(storage.listSites().some((site) => site.id === siteId), 'Storage liest die migrierte Seite');
    expect(storage.listDatasets().some((dataset) => dataset.id === datasetId), 'Storage liest den migrierten Eintrag');

    // Zweiter Lauf: Marker verhindert erneutes Kopieren.
    fs.writeFileSync(path.join(multiPublish, 'data', 'spaeter.txt'), 'nicht erneut kopieren');
    const second = migrateLegacyUserData({ log: false, platform: 'win32' });
    expect(second.reason === 'already-migrated' && !second.migrated, 'Marker verhindert eine Wiederholung');
    expect(!fs.existsSync(path.join(target, 'data', 'spaeter.txt')), 'spätere Altdateien werden nicht erneut kopiert');

    // Fallback-Kette: Ist MultiPublish nicht vorhanden oder leer, gewinnt multifile.
    const fallbackLegacy = path.join(root, 'fallback-multifile');
    const fallbackPreferred = path.join(root, 'fallback-preferred');
    const fallbackTarget = path.join(root, 'fallback-target');
    writeTestSite(path.join(fallbackLegacy, 'data', 'sites.json'), 'fallback-site', 'Fallback');
    writeJson(path.join(fallbackPreferred, 'data', 'sites.json'), []);
    const fallback = migrateLegacyUserData({ legacyRoots: [fallbackPreferred, fallbackLegacy], targetRoot: fallbackTarget, log: false });
    expect(fallback.migrated && path.resolve(fallback.sourceRoot) === path.resolve(fallbackLegacy), 'leeres bevorzugtes Verzeichnis überspringt die Migration nicht');
    expect(fs.existsSync(path.join(fallbackTarget, 'data', 'sites.json')), 'Fallback-Bestand wurde migriert');

    // Crash-Recovery der Direktkopie: Eine bytegleiche Teilkopie derselben
    // Quelle ist eindeutig unser eigener abgebrochener Lauf und wird fortgesetzt.
    const crashLegacy = path.join(root, 'crash-legacy');
    const crashTarget = path.join(root, 'crash-target');
    writeTestSite(path.join(crashLegacy, 'data', 'sites.json'), 'crash-site', 'Crash-Recovery');
    writeText(path.join(crashLegacy, 'data', 'extra.txt'), 'vollständig nachziehen');
    fs.mkdirSync(path.join(crashTarget, 'data'), { recursive: true });
    fs.copyFileSync(path.join(crashLegacy, 'data', 'sites.json'), path.join(crashTarget, 'data', 'sites.json'));
    const crashRecovery = migrateLegacyUserData({ legacyRoot: crashLegacy, targetRoot: crashTarget, log: false });
    expect(crashRecovery.migrated, 'bytegleiche Teilkopie blockiert die Wiederholung nicht');
    expect(fs.existsSync(path.join(crashTarget, 'data', 'sites.json')), 'bereits kopierte Teildatei bleibt erhalten');
    expect(fs.readFileSync(path.join(crashTarget, 'data', 'extra.txt'), 'utf-8') === 'vollständig nachziehen', 'fehlende Dateien werden beim Crash-Neustart nachkopiert');
    expect(fs.existsSync(path.join(crashTarget, USERDATA_MIGRATION_MARKER)), 'Crash-Neustart schreibt den Marker erst nach vollständigem Nachkopieren');

    // Vollständig kopierte, aber noch unmarkierte Ziele (Crash exakt vor dem
    // Marker) dürfen ebenfalls idempotent abgeschlossen werden.
    const completeLegacy = path.join(root, 'complete-legacy');
    const completeTarget = path.join(root, 'complete-target');
    writeTestSite(path.join(completeLegacy, 'data', 'sites.json'), 'complete-site', 'Komplett ohne Marker');
    fs.mkdirSync(path.join(completeTarget, 'data'), { recursive: true });
    fs.copyFileSync(path.join(completeLegacy, 'data', 'sites.json'), path.join(completeTarget, 'data', 'sites.json'));
    const completeRecovery = migrateLegacyUserData({ legacyRoot: completeLegacy, targetRoot: completeTarget, log: false });
    expect(completeRecovery.migrated && fs.existsSync(path.join(completeTarget, USERDATA_MIGRATION_MARKER)), 'vollständige bytegleiche Kopie ohne Marker wird abgeschlossen');

    // Schutzfall: ein bereits befülltes Ziel wird niemals überschrieben/vermischt.
    const otherLegacy = path.join(root, 'other-legacy');
    const otherTarget = path.join(root, 'other-target');
    writeJson(path.join(otherLegacy, 'data', 'sites.json'), [{ id: 'alt' }]);
    writeJson(path.join(otherTarget, 'data', 'sites.json'), [{ id: 'neu' }]);
    const blocked = migrateLegacyUserData({ legacyRoot: otherLegacy, targetRoot: otherTarget, log: false });
    expect(blocked.reason === 'target-not-empty' && !blocked.migrated, 'befülltes Ziel blockiert die Migration');
    expect((readJson<{ id: string }[]>(path.join(otherTarget, 'data', 'sites.json')))[0].id === 'neu', 'bestehende Zieldaten bleiben unverändert');
    expect(!fs.existsSync(path.join(otherTarget, USERDATA_MIGRATION_MARKER)), 'blockiertes Ziel bekommt keinen Marker');

    // Schutzfall verschärft: selbst eine fast vollständige Teilkopie darf nicht
    // fortgesetzt werden, wenn auch nur eine Nutzerdatei abweicht oder fremd ist.
    const mixedLegacy = path.join(root, 'mixed-legacy');
    const mixedTarget = path.join(root, 'mixed-target');
    writeText(path.join(mixedLegacy, 'data', 'shared.txt'), 'gleicher inhalt');
    writeText(path.join(mixedLegacy, 'data', 'nachzug.txt'), 'darf nicht kopiert werden');
    writeText(path.join(mixedTarget, 'data', 'shared.txt'), 'gleicher inhalt');
    writeText(path.join(mixedTarget, 'data', 'fremd.txt'), 'fremde nutzerdaten');
    const mixed = migrateLegacyUserData({ legacyRoot: mixedLegacy, targetRoot: mixedTarget, log: false });
    expect(mixed.reason === 'target-not-empty' && !mixed.migrated, 'Teilkopie mit zusätzlicher Fremddatei bleibt blockiert');
    expect(!fs.existsSync(path.join(mixedTarget, 'data', 'nachzug.txt')), 'bei target-not-empty wird keine fehlende Datei nachkopiert');

    const changedLegacy = path.join(root, 'changed-legacy');
    const changedTarget = path.join(root, 'changed-target');
    writeText(path.join(changedLegacy, 'data', 'shared.txt'), 'original');
    writeText(path.join(changedTarget, 'data', 'shared.txt'), 'vom nutzer geaendert');
    const changed = migrateLegacyUserData({ legacyRoot: changedLegacy, targetRoot: changedTarget, log: false });
    expect(changed.reason === 'target-not-empty' && !changed.migrated, 'abweichende Datei gleichen Pfads bleibt geschützt');
    expect(fs.readFileSync(path.join(changedTarget, 'data', 'shared.txt'), 'utf-8') === 'vom nutzer geaendert', 'abweichende Zieldatei wird nicht überschrieben');

    // Schutzfall: reine Chrome-Caches ohne Nutzerdaten sind keine migrierenswerte Altinstallation.
    const cacheOnlyLegacy = path.join(root, 'cache-only-legacy');
    const cacheOnlyTarget = path.join(root, 'cache-only-target');
    const onlyCache = path.join(cacheOnlyLegacy, 'profiles', 'x', 'Cache', 'only.bin');
    fs.mkdirSync(path.dirname(onlyCache), { recursive: true });
    fs.writeFileSync(onlyCache, 'cache');
    const emptyResult = migrateLegacyUserData({ legacyRoot: cacheOnlyLegacy, targetRoot: cacheOnlyTarget, log: false });
    expect(emptyResult.reason === 'legacy-empty' && !emptyResult.migrated, 'Altordner nur mit Caches gilt als leer');

    // API-Schutz: source === target wird gar nicht erst angefasst.
    const sameRoot = path.join(root, 'same-root');
    const same = migrateLegacyUserData({ legacyRoot: sameRoot, targetRoot: sameRoot, log: false });
    expect(same.reason === 'same-root' && !same.attempted, 'identischer Quell- und Zielpfad wird nicht migriert');

    // Plattform-Guard: Auf Linux endet die Standardmigration als sauberer
    // no-op — obwohl über MF_TEST_APPDATA ein gefüllter MultiPublish-Bestand
    // auffindbar wäre. Nichts wird kopiert, nicht einmal das Ziel angelegt.
    const linuxTarget = path.join(root, 'linux-target');
    const linuxNoop = migrateLegacyUserData({ platform: 'linux', targetRoot: linuxTarget, log: false });
    expect(linuxNoop.reason === 'unsupported-platform' && !linuxNoop.migrated && !linuxNoop.attempted, 'Linux-Standardmigration ist ein sauberer no-op (unsupported-platform)');
    expect(!fs.existsSync(linuxTarget), 'Linux-no-op legt nicht einmal das Zielverzeichnis an');
    expect(!fs.existsSync(path.join(linuxTarget, USERDATA_MIGRATION_MARKER)), 'Linux-no-op schreibt keinen Marker');

    // Der Guard gilt nur für die Standardkette: explizit injizierte
    // legacyRoots (Tests/Sonderfälle) überstimmen ihn bewusst.
    const linuxExplicitLegacy = path.join(root, 'linux-explicit-legacy');
    const linuxExplicitTarget = path.join(root, 'linux-explicit-target');
    writeTestSite(path.join(linuxExplicitLegacy, 'data', 'sites.json'), 'linux-explicit-site', 'Explizit injiziert');
    const linuxExplicit = migrateLegacyUserData({ platform: 'linux', legacyRoot: linuxExplicitLegacy, targetRoot: linuxExplicitTarget, log: false });
    expect(linuxExplicit.migrated && fs.existsSync(path.join(linuxExplicitTarget, 'data', 'sites.json')), 'explizite legacyRoots überstimmen den Plattform-Guard');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Migrationstest abgestürzt:', err);
  process.exit(1);
});
