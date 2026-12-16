/**
 * Test der einmaligen userData-Migration MultiFile → MultiPublish.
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

async function main(): Promise<void> {
  console.log('=== userData-Migrationstest MultiFile → MultiPublish ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-userdata-migration-'));
  const appData = path.join(root, 'appdata');
  const legacy = path.join(appData, 'multifile');
  const target = path.join(appData, 'MultiPublish');
  process.env.MF_TEST_APPDATA = appData;
  process.env.MF_TEST_USERDATA = target;

  try {
    // Ziel existiert bereits als leere Hülle, wie nach einem ersten Start ohne Daten.
    for (const dir of ['data', 'datasets', 'profiles', 'languages']) {
      fs.mkdirSync(path.join(target, dir), { recursive: true });
    }

    const siteId = '11111111-2222-4333-8444-555555555555';
    const datasetId = 'dataset-1';
    writeJson(path.join(legacy, 'data', 'sites.json'), [{
      id: siteId,
      name: 'Migrierte Seite',
      baseUrl: 'https://example.com',
      loginUrl: 'https://example.com/login',
      createdAt: new Date().toISOString(),
      flows: [],
    }]);
    writeJson(path.join(legacy, 'data', 'datasets.json'), [{
      id: datasetId,
      title: 'Migrierter Eintrag',
      description: '',
      tags: [],
      files: [],
      customFields: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }]);
    fs.mkdirSync(path.join(legacy, 'datasets', datasetId), { recursive: true });
    fs.writeFileSync(path.join(legacy, 'datasets', datasetId, 'modell.stl'), 'solid test\nendsolid test\n');
    fs.mkdirSync(path.join(legacy, 'languages'), { recursive: true });
    fs.writeFileSync(path.join(legacy, 'languages', 'de-custom.json'), JSON.stringify({ name: 'Test', code: 'de-custom', keys: {} }));

    // Login-relevante Chrome-Dateien müssen mitkommen, Caches dagegen nicht.
    const cookies = path.join(legacy, 'profiles', siteId, 'Default', 'Network', 'Cookies');
    fs.mkdirSync(path.dirname(cookies), { recursive: true });
    fs.writeFileSync(cookies, Buffer.from([0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 1, 2, 3, 4]));
    const cacheFile = path.join(legacy, 'profiles', siteId, 'Default', 'Cache', 'cache-entry.bin');
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile, 'cache');

    const result = migrateLegacyUserData();
    expect(result.migrated && result.reason === 'migrated', 'Migration wird ausgeführt');
    expect(fs.existsSync(path.join(target, USERDATA_MIGRATION_MARKER)), 'Marker-Datei .migrated-from-multifile existiert');
    expect(fs.existsSync(path.join(target, 'data', 'sites.json')), 'data/sites.json wurde kopiert');
    expect(fs.existsSync(path.join(target, 'datasets', datasetId, 'modell.stl')), 'Dataset-Datei wurde kopiert');
    expect(fs.existsSync(path.join(target, 'languages', 'de-custom.json')), 'Sprachpaket wurde kopiert');
    expect(fs.existsSync(path.join(target, 'profiles', siteId, 'Default', 'Network', 'Cookies')), 'Chrome-Cookies-Datei wurde kopiert');
    expect(!fs.existsSync(path.join(target, 'profiles', siteId, 'Default', 'Cache', 'cache-entry.bin')), 'Chrome-Cache wurde übersprungen');
    expect(fs.existsSync(cookies), 'Quelle bleibt erhalten (kopiert, nicht verschoben)');
    expect(result.skippedCacheDirs >= 1, `mindestens ein Cache-Ordner wurde gezählt (${result.skippedCacheDirs})`);

    // Erst jetzt Storage laden: Der electron-stub nutzt MF_TEST_USERDATA.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { storage } = require('../src/main/storage') as typeof import('../src/main/storage');
    expect(storage.root === target, 'Storage verwendet den migrierten MF_TEST_USERDATA-Zielpfad');
    expect(storage.listSites().some((site) => site.id === siteId), 'Storage liest die migrierte Seite');
    expect(storage.listDatasets().some((dataset) => dataset.id === datasetId), 'Storage liest den migrierten Eintrag');

    // Zweiter Lauf: Marker verhindert erneutes Kopieren.
    fs.writeFileSync(path.join(legacy, 'data', 'spaeter.txt'), 'nicht erneut kopieren');
    const second = migrateLegacyUserData({ log: false });
    expect(second.reason === 'already-migrated' && !second.migrated, 'Marker verhindert eine Wiederholung');
    expect(!fs.existsSync(path.join(target, 'data', 'spaeter.txt')), 'spätere Altdateien werden nicht erneut kopiert');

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
