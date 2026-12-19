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
    fs.mkdirSync(path.join(multiPublish, 'languages'), { recursive: true });
    fs.writeFileSync(path.join(multiPublish, 'languages', 'de-custom.json'), JSON.stringify({ name: 'Test', code: 'de-custom', keys: {} }));

    // Login-relevante Chrome-Dateien müssen mitkommen, Caches dagegen nicht.
    const cookies = path.join(multiPublish, 'profiles', siteId, 'Default', 'Network', 'Cookies');
    fs.mkdirSync(path.dirname(cookies), { recursive: true });
    fs.writeFileSync(cookies, Buffer.from([0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 1, 2, 3, 4]));
    const cacheFile = path.join(multiPublish, 'profiles', siteId, 'Default', 'Cache', 'cache-entry.bin');
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile, 'cache');

    const result = migrateLegacyUserData();
    expect(result.migrated && result.reason === 'migrated', 'Migration wird ausgeführt');
    expect(path.resolve(result.sourceRoot) === path.resolve(multiPublish), 'MultiPublish wird gegenüber multifile bevorzugt');
    expect(fs.existsSync(path.join(target, USERDATA_MIGRATION_MARKER)), `Marker-Datei ${USERDATA_MIGRATION_MARKER} existiert`);
    expect(fs.existsSync(path.join(target, 'data', 'sites.json')), 'data/sites.json wurde kopiert');
    expect((JSON.parse(fs.readFileSync(path.join(target, 'data', 'sites.json'), 'utf-8')) as { id: string }[])[0].id === siteId, 'Inhalt stammt aus dem neueren MultiPublish-Bestand');
    expect(fs.existsSync(path.join(target, 'datasets', datasetId, 'modell.stl')), 'Dataset-Datei wurde kopiert');
    expect(fs.existsSync(path.join(target, 'languages', 'de-custom.json')), 'Sprachpaket wurde kopiert');
    expect(fs.existsSync(path.join(target, 'profiles', siteId, 'Default', 'Network', 'Cookies')), 'Chrome-Cookies-Datei wurde kopiert');
    expect(!fs.existsSync(path.join(target, 'profiles', siteId, 'Default', 'Cache', 'cache-entry.bin')), 'Chrome-Cache wurde übersprungen');
    expect(fs.existsSync(cookies), 'Quelle bleibt erhalten (kopiert, nicht verschoben)');
    expect(result.skippedCacheDirs >= 1, `mindestens ein Cache-Ordner wurde gezählt (${result.skippedCacheDirs})`);
    expect(!fs.existsSync(`${target}.migration-tmp`), 'kein Staging-Verzeichnis bleibt zurück');
    expect(!fs.existsSync(`${target}.before-dandelion-migration`), 'leere Zielhüllen-Sicherung wurde aufgeräumt');

    // Erst jetzt Storage laden: Der electron-stub nutzt MF_TEST_USERDATA.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { storage } = require('../src/main/storage') as typeof import('../src/main/storage');
    expect(storage.root === target, 'Storage verwendet den migrierten MF_TEST_USERDATA-Zielpfad');
    expect(storage.listSites().some((site) => site.id === siteId), 'Storage liest die migrierte Seite');
    expect(storage.listDatasets().some((dataset) => dataset.id === datasetId), 'Storage liest den migrierten Eintrag');

    // Zweiter Lauf: Marker verhindert erneutes Kopieren.
    fs.writeFileSync(path.join(multiPublish, 'data', 'spaeter.txt'), 'nicht erneut kopieren');
    const second = migrateLegacyUserData({ log: false });
    expect(second.reason === 'already-migrated' && !second.migrated, 'Marker verhindert eine Wiederholung');
    expect(!fs.existsSync(path.join(target, 'data', 'spaeter.txt')), 'spätere Altdateien werden nicht erneut kopiert');

    // Fallback-Kette: Ist MultiPublish nicht vorhanden oder leer, gewinnt multifile.
    const fallbackLegacy = path.join(root, 'fallback-multifile');
    const fallbackPreferred = path.join(root, 'fallback-preferred');
    const fallbackTarget = path.join(root, 'fallback-target');
    writeTestSite(path.join(fallbackLegacy, 'data', 'sites.json'), 'fallback-site', 'Fallback');
    fs.mkdirSync(path.join(fallbackPreferred, 'data'), { recursive: true });
    fs.writeFileSync(path.join(fallbackPreferred, 'data', 'sites.json'), '[]');
    const fallback = migrateLegacyUserData({ legacyRoots: [fallbackPreferred, fallbackLegacy], targetRoot: fallbackTarget, log: false });
    expect(fallback.migrated && path.resolve(fallback.sourceRoot) === path.resolve(fallbackLegacy), 'leeres bevorzugtes Verzeichnis überspringt die Migration nicht');
    expect(fs.existsSync(path.join(fallbackTarget, 'data', 'sites.json')), 'Fallback-Bestand wurde migriert');

    // Crash-Recovery: unvollständiges Staging ist nur Kopierabfall und wird neu aufgebaut.
    const crashLegacy = path.join(root, 'crash-legacy');
    const crashTarget = path.join(root, 'crash-target');
    writeTestSite(path.join(crashLegacy, 'data', 'sites.json'), 'crash-site', 'Crash-Recovery');
    const partialStaging = `${crashTarget}.migration-tmp`;
    fs.mkdirSync(path.join(partialStaging, 'data'), { recursive: true });
    fs.writeFileSync(path.join(partialStaging, 'data', 'partial.txt'), 'halber Kopiervorgang');
    const crashRecovery = migrateLegacyUserData({ legacyRoot: crashLegacy, targetRoot: crashTarget, log: false });
    expect(crashRecovery.migrated, 'unvollständiges Staging wird erneut migriert');
    expect(!fs.existsSync(path.join(crashTarget, 'data', 'partial.txt')), 'unvollständige Staging-Dateien landen nicht im Ziel');
    expect(fs.existsSync(path.join(crashTarget, 'data', 'sites.json')), 'Crash-Recovery kopiert den vollständigen Bestand');

    // Schutzfall: ein bereits befülltes Ziel wird niemals überschrieben/vermischt.
    const otherLegacy = path.join(root, 'other-legacy');
    const otherTarget = path.join(root, 'other-target');
    writeJson(path.join(otherLegacy, 'data', 'sites.json'), [{ id: 'alt' }]);
    writeJson(path.join(otherTarget, 'data', 'sites.json'), [{ id: 'neu' }]);
    const blocked = migrateLegacyUserData({ legacyRoot: otherLegacy, targetRoot: otherTarget, log: false });
    expect(blocked.reason === 'target-not-empty' && !blocked.migrated, 'befülltes Ziel blockiert die Migration');
    expect((JSON.parse(fs.readFileSync(path.join(otherTarget, 'data', 'sites.json'), 'utf-8')) as { id: string }[])[0].id === 'neu', 'bestehende Zieldaten bleiben unverändert');

    // Schutzfall: reine Chrome-Caches ohne Nutzerdaten sind keine migrierenswerte Altinstallation.
    const cacheOnlyLegacy = path.join(root, 'cache-only-legacy');
    const cacheOnlyTarget = path.join(root, 'cache-only-target');
    const onlyCache = path.join(cacheOnlyLegacy, 'profiles', 'x', 'Cache', 'only.bin');
    fs.mkdirSync(path.dirname(onlyCache), { recursive: true });
    fs.writeFileSync(onlyCache, 'cache');
    const emptyResult = migrateLegacyUserData({ legacyRoot: cacheOnlyLegacy, targetRoot: cacheOnlyTarget, log: false });
    expect(emptyResult.reason === 'legacy-empty' && !emptyResult.migrated, 'Altordner nur mit Caches gilt als leer');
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
