/**
 * Migrationstest für das Multi-Login-System auf einer Kopie der echten
 * %APPDATA%/multifile-Daten. Große Browser-Caches werden beim Kopieren
 * ausgelassen (für die Migration irrelevant, oft gesperrt und sehr groß);
 * data/, Datensatz-Dateien und profilrelevante kleine Dateien kommen mit.
 *
 * Bauen:
 *   npx esbuild scripts/test-login-migration.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-login-migration.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-login-migration.js
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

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

const SKIP_DIRS = new Set([
  'Cache', 'Code Cache', 'GPUCache', 'ShaderCache', 'GrShaderCache', 'Crashpad',
  'Service Worker', 'component_crx_cache', 'optimization_guide', 'Media Cache',
]);
const MAX_FILE_BYTES = 5 * 1024 * 1024;

function copySelective(src: string, dst: string): void {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    if (SKIP_DIRS.has(path.basename(src))) return;
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copySelective(path.join(src, entry), path.join(dst, entry));
    }
    return;
  }
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  try {
    fs.copyFileSync(src, dst);
  } catch {
    // Von Chrome gerade gesperrte Dateien sind für den Migrationstest irrelevant.
  }
}

async function main(): Promise<void> {
  console.log('=== Multi-Login-Migrationstest (Kopie echter Daten) ===\n');
  const appData = process.env.APPDATA;
  if (!appData) throw new Error('APPDATA ist nicht gesetzt');
  // Electron leitet userData aus productName ab (aktuell „MultiPublish“). Das
  // ältere Verzeichnis „multifile“ existiert auf manchen Maschinen noch aus
  // Vorversionen und dient nur als Fallback.
  const candidates = [path.join(appData, 'MultiPublish'), path.join(appData, 'multifile')];
  const realRoot = candidates.find((candidate) => fs.existsSync(path.join(candidate, 'data', 'sites.json')));
  if (!realRoot) {
    throw new Error(`Keine echte sites.json gefunden unter ${candidates.join(' oder ')}`);
  }
  console.log(`Quelle: ${realRoot}`);

  const userData = path.join(os.tmpdir(), `mf-login-migration-${Date.now()}`);
  process.env.MF_TEST_USERDATA = userData;
  copySelective(realRoot, userData);

  // Die Kopie wird bewusst in den Vor-Migrations-Zustand versetzt; das Original
  // unter %APPDATA% wird niemals angefasst.
  const copiedLogins = path.join(userData, 'data', 'logins.json');
  if (fs.existsSync(copiedLogins)) fs.rmSync(copiedLogins, { force: true });

  // Erst jetzt storage laden: Der electron-stub wertet MF_TEST_USERDATA beim
  // ersten userData-Zugriff aus.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { storage, newId } = require('../src/main/storage') as typeof import('../src/main/storage');

  try {
    const sites = storage.listSites();
    expect(sites.length > 0, `echte Seiten wurden kopiert (${sites.length})`);
    expect(!fs.existsSync(copiedLogins), 'Kopie startet ohne logins.json (Altstand)');

    const logins = storage.listLogins();
    expect(fs.existsSync(copiedLogins), 'logins.json wird bei der ersten Abfrage migriert');
    expect(logins.length === sites.length, `jede bestehende Seite erhält genau einen Standard-Login (${logins.length}/${sites.length})`);

    const siteIds = new Set(sites.map((site) => site.id));
    expect(logins.every((login) => siteIds.has(login.siteId)), 'alle migrierten Logins gehören zu vorhandenen Seiten');
    expect(logins.every((login) => login.isDefault === true), 'alle migrierten Logins sind als Standard markiert');
    expect(logins.every((login) => login.profilePath === login.siteId), 'alle migrierten Logins zeigen explizit auf das flache Altprofil');
    expect(logins.every((login) => login.name === 'Standard-Login'), 'Migration vergibt den Namen Standard-Login');

    for (const login of logins) {
      const expected = path.resolve(storage.profilesDir, login.siteId);
      expect(path.resolve(storage.loginProfileDir(login)) === expected, `flacher Profil-Pfad bleibt für ${login.siteId.slice(0, 8)} erhalten`);
    }

    const firstSite = sites[0];
    const nested = storage.saveLogin({
      id: newId(),
      siteId: firstSite.id,
      name: 'Migration Zusatzlogin',
      createdAt: new Date().toISOString(),
      isDefault: false,
    });
    const nestedDir = storage.loginProfileDir(nested);
    expect(path.resolve(nestedDir) === path.resolve(storage.profilesDir, firstSite.id, nested.id), 'neue Logins erhalten den verschachtelten Standardpfad');

    // Sicheres Löschen des flachen Standardprofils: eigene Dateien weg,
    // verschachtelte Profile der übrigen Logins bleiben unangetastet.
    const defaultLogin = storage.getDefaultLogin(firstSite.id)!;
    const rootDir = storage.profileDir(firstSite.id);
    fs.mkdirSync(nestedDir, { recursive: true });
    fs.writeFileSync(path.join(nestedDir, 'keep.txt'), 'nested profile');
    fs.mkdirSync(rootDir, { recursive: true });
    fs.writeFileSync(path.join(rootDir, 'legacy.txt'), 'legacy profile');
    storage.deleteLogin(defaultLogin.id);
    expect(!fs.existsSync(path.join(rootDir, 'legacy.txt')), 'Altprofil-Datei des gelöschten Standard-Logins wird entfernt');
    expect(fs.existsSync(path.join(nestedDir, 'keep.txt')), 'verschachteltes Profil des anderen Logins bleibt beim Löschen erhalten');
    expect(storage.getDefaultLogin(firstSite.id)?.id === nested.id, 'nach dem Löschen wird ein verbleibender Login neuer Standard');

    const evil = { ...nested, profilePath: '../outside' };
    let traversalBlocked = false;
    try {
      storage.loginProfileDir(evil);
    } catch {
      traversalBlocked = true;
    }
    expect(traversalBlocked, 'Profil-Pfade außerhalb von profiles/ werden abgelehnt');
  } finally {
    fs.rmSync(userData, { recursive: true, force: true });
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Migrationstest abgestürzt:', err);
  process.exit(1);
});
