/**
 * Smoke-Test für eigene Sprachpakete in der echten Electron-App:
 * Export mit nativem Dialog (gestubbt), JSON anpassen, Import, Persistenz nach Reload,
 * Auswahl im Dropdown und Löschen über die Einstellungen.
 * Nutzt ein isoliertes userData-Verzeichnis und verändert keine Nutzerdaten.
 *
 * Aufruf: node scripts/test-ui-languages.js
 */
delete process.env.ELECTRON_RUN_AS_NODE;

const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  console.log('=== UI-Smoke-Test: Sprachpaket Export/Import/Löschen ===\n');
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'multipublish-lang-test-'));
  const exportPath = path.join(userDataDir, 'de-custom-export.json');
  fs.mkdirSync(SHOTS, { recursive: true });

  const app = await _electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    executablePath: electronPath,
    cwd: ROOT,
    timeout: 30000,
  });
  const win = await app.firstWindow();
  win.on('pageerror', (err) => console.log('  [pageerror]', String(err).slice(0, 240)));
  await win.waitForSelector('.page-title', { timeout: 20000 });
  await win.evaluate(() => window.localStorage.setItem('multipublish-language', 'de'));
  await win.reload();
  await win.waitForSelector('.page-title', { timeout: 20000 });
  await sleep(600);

  await win.locator('button.nav-item').filter({ hasText: 'Einstellungen' }).first().click();
  await win.locator('.page-title').filter({ hasText: 'Einstellungen' }).waitFor({ timeout: 10000 });
  await sleep(500);
  check('Export- und Import-Buttons sind sichtbar',
    (await win.locator('button').filter({ hasText: 'Sprache exportieren' }).count()) === 1 &&
    (await win.locator('button').filter({ hasText: 'Sprachpaket importieren' }).count()) === 1);

  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = () => Promise.resolve({ canceled: false, filePath });
  }, exportPath);
  await win.locator('button').filter({ hasText: 'Sprache exportieren' }).first().click();
  let exported = null;
  for (let i = 0; i < 30 && !exported; i += 1) {
    if (fs.existsSync(exportPath)) exported = JSON.parse(fs.readFileSync(exportPath, 'utf-8'));
    else await sleep(150);
  }
  check('Sprache wird als vollständige JSON-Datei exportiert',
    !!exported && exported.code === 'de-custom' && exported.keys && exported.keys['nav.dashboard'] === 'Übersicht' && Object.keys(exported.keys).length > 700,
    exported ? `${exported.code}, ${Object.keys(exported.keys).length} Keys` : 'keine Datei');

  // Negativfälle zuerst über dieselbe echte Import-UI prüfen.
  const invalidPath = path.join(userDataDir, 'invalid-language.json');
  fs.writeFileSync(invalidPath, '{ kaputt', 'utf-8');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [filePath] });
  }, invalidPath);
  await win.locator('button').filter({ hasText: 'Sprachpaket importieren' }).first().click();
  await win.locator('.language-notice').waitFor({ timeout: 8000 });
  const invalidNotice = (await win.locator('.language-notice').textContent()) || '';
  check('Kaputtes JSON wird sichtbar abgelehnt', invalidNotice.includes('kein gültiges JSON'), invalidNotice.slice(0, 100));

  const collisionPath = path.join(userDataDir, 'collision-language.json');
  fs.writeFileSync(collisionPath, JSON.stringify({ name: 'Kollision', code: 'de', keys: { 'nav.dashboard': 'X' } }), 'utf-8');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [filePath] });
  }, collisionPath);
  await win.locator('button').filter({ hasText: 'Sprachpaket importieren' }).first().click();
  await win.waitForFunction(() => document.querySelector('.language-notice')?.textContent?.includes('eingebauten Sprache'), undefined, { timeout: 8000 });
  check('Kollision mit eingebautem Sprachcode wird abgelehnt', true);

  // Export bewusst zu einem kleinen, teilweisen Paket umbauen: fehlende Keys müssen
  // fallbacken, ein unbekannter Schlüssel muss als Warnung gemeldet werden.
  const importedPackage = {
    name: 'Mein Deutsch',
    code: 'de-custom',
    keys: {
      'nav.dashboard': 'Startzentrale',
      'common.save': 'Sichern',
      'unknown.demoKey': 'Darf warnen',
    },
  };
  fs.writeFileSync(exportPath, JSON.stringify(importedPackage, null, 2), 'utf-8');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [filePath] });
  }, exportPath);
  await win.locator('button').filter({ hasText: 'Sprachpaket importieren' }).first().click();
  await win.locator('.language-pack-row').filter({ hasText: 'Mein Deutsch' }).waitFor({ timeout: 10000 });
  await sleep(500);

  const selectValue = await win.locator('select.select').first().inputValue();
  const navText = await win.locator('.app-nav').textContent();
  const noticeText = (await win.locator('.language-notice').textContent().catch(() => '')) || '';
  check('Import aktiviert das eigene Paket sofort', selectValue === 'de-custom', `select=${selectValue}`);
  check('Überschriebener Key greift in der Navigation', navText.includes('Startzentrale'), navText.slice(0, 100));
  check('Fallback greift für fehlende Keys über Englisch', navText.includes('Sites') && navText.includes('Settings'));
  check('Unbekannte Keys erzeugen eine Warnung', noticeText.includes('unbekannte'), noticeText.slice(0, 140));
  check('Paket ist in userData/languages persistiert', fs.existsSync(path.join(userDataDir, 'languages', 'de-custom.json')));
  await win.screenshot({ path: path.join(SHOTS, 'language-custom-imported.png') });

  await win.reload();
  await win.waitForSelector('.page-title', { timeout: 20000 });
  await sleep(800);
  const navAfterReload = await win.locator('.app-nav').textContent();
  check('Importiertes Paket überlebt einen Reload', navAfterReload.includes('Startzentrale'));

  await win.locator('button.nav-item').filter({ hasText: 'Settings' }).first().click();
  await sleep(400);
  await win.locator('.language-pack-row').filter({ hasText: 'Mein Deutsch' }).locator('button.danger').click();
  await win.locator('.modal-footer button.danger').filter({ hasText: 'Delete' }).click();
  await win.waitForSelector('.language-pack-row', { state: 'detached', timeout: 10000 }).catch(() => undefined);
  await sleep(500);
  const navAfterDelete = await win.locator('.app-nav').textContent();
  check('Löschen entfernt Paket und stellt auf Deutsch zurück',
    !fs.existsSync(path.join(userDataDir, 'languages', 'de-custom.json')) && navAfterDelete.includes('Übersicht') && !navAfterDelete.includes('Startzentrale'));

  await app.close().catch(() => undefined);
  fs.rmSync(userDataDir, { recursive: true, force: true });

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n=== Ergebnis: ${results.length - failed}/${results.length} bestanden ===`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('Sprachpaket-Smoke-Test abgestürzt:', err);
  process.exit(1);
});
