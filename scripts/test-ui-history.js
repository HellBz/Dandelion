/**
 * Smoke-Test der erweiterten Verlauf-Ansicht in der echten Electron-App:
 *  - Status-Chips zählen alle Run-Stati live und filtern korrekt
 *  - Zeit-Sortierung auf-/absteigend über die klickbaren Tabellenköpfe
 *  - Alle-auswählen-Checkbox und Mehrfachauswahl
 *  - Bulk-Löschen entfernt exakt die ausgewählten Läufe (seriell über deleteRun)
 *  - Dashboard-/Hilfe-Maskottchen sind eingebunden und laden wirklich
 *
 * Nutzt das seit der Dev-Trennung eigene userData-Verzeichnis Dandelion-dev.
 * Vorhandene dev-Daten werden für die Laufzeit des Tests gesichert und am Ende
 * wiederhergestellt. Aufruf: node scripts/test-ui-history.js
 */
delete process.env.ELECTRON_RUN_AS_NODE;

const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots', 'history');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function appDataRoot() {
  if (process.env.APPDATA) return process.env.APPDATA;
  if (process.platform === 'win32') return path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(os.homedir(), '.config');
}

const DEV_USERDATA = path.join(appDataRoot(), 'Dandelion-dev');
const DEV_DATA = path.join(DEV_USERDATA, 'data');

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf-8');
}

function readRunsFile() {
  return JSON.parse(fs.readFileSync(path.join(DEV_DATA, 'runs.json'), 'utf-8'));
}

function backupDevData() {
  const backupRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dandelion-dev-data-backup-'));
  const backupData = path.join(backupRoot, 'data');
  const existed = fs.existsSync(DEV_DATA);
  if (existed) fs.cpSync(DEV_DATA, backupData, { recursive: true });
  return {
    restore() {
      fs.rmSync(DEV_DATA, { recursive: true, force: true });
      if (existed) fs.cpSync(backupData, DEV_DATA, { recursive: true });
      fs.rmSync(backupRoot, { recursive: true, force: true });
    },
  };
}

function isoMinutesAgo(base, minutes) {
  return new Date(base - minutes * 60_000).toISOString();
}

function makeRun(id, status, minutesAgo, datasetTitle, siteName, flowName, extra = {}) {
  const startedAt = isoMinutesAgo(BASE_TIME, minutesAgo);
  const finished = status === 'success' || status === 'error' || status === 'aborted';
  return {
    id,
    datasetId: datasetTitle ? `dataset-${id}` : undefined,
    datasetTitle,
    siteId: siteName === 'AlphaHub' ? 'site-alpha' : 'site-beta',
    siteName,
    flowId: `flow-${id}`,
    flowName,
    loginName: 'Test-Login',
    status,
    startedAt,
    finishedAt: finished ? isoMinutesAgo(BASE_TIME, minutesAgo - 2) : undefined,
    captured: {},
    errorMessage: status === 'error' ? 'Testfehler: Zielelement nicht gefunden' : undefined,
    log: [],
    ...extra,
  };
}

const BASE_TIME = Date.parse('2026-01-15T12:00:00.000Z');
const RUNS = [
  makeRun('run-running', 'running', 0, 'Mitte-Spacer', 'AlphaHub', 'Modell hochladen'),
  makeRun('run-success-new', 'success', 60, 'Zebrahalter', 'AlphaHub', 'Modell hochladen', {
    resultUrl: 'https://example.com/models/zebrahalter',
  }),
  makeRun('run-error', 'error', 120, 'Adapterring', 'BetaBase', 'CAD-Veröffentlichung'),
  makeRun('run-waiting', 'waiting_user', 180, undefined, 'AlphaHub', 'Manueller Submit'),
  makeRun('run-success-old', 'success', 240, 'Alpha-Würfel', 'BetaBase', 'Modell hochladen'),
  makeRun('run-aborted', 'aborted', 300, 'Beta-Vase', 'AlphaHub', 'Check-in'),
  makeRun('run-pending', 'pending', 360, 'Gamma-Test', 'BetaBase', 'Warteschlange'),
];

const EXPECTED_DESC = [
  'run-running',
  'run-success-new',
  'run-error',
  'run-waiting',
  'run-success-old',
  'run-aborted',
  'run-pending',
];
const EXPECTED_ASC = [...EXPECTED_DESC].reverse();
const EXPECTED_AFTER_DELETE = EXPECTED_DESC.filter((id) => id !== 'run-success-new' && id !== 'run-success-old');

function fingerprintTree(root) {
  if (!fs.existsSync(root)) return '';
  const entries = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(root, full);
      try {
        const stat = fs.lstatSync(full);
        if (stat.isDirectory()) walk(full);
        else entries.push(`${rel}:${stat.size}:${Math.round(stat.mtimeMs)}`);
      } catch { /* flüchtige Chromium-Dateien ignorieren */ }
    }
  };
  walk(root);
  return entries.sort().join('\n');
}

function treeEntries(root) {
  if (!fs.existsSync(root)) return [];
  const entries = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      entries.push(path.relative(root, full));
      if (entry.isDirectory()) walk(full);
    }
  };
  walk(root);
  return entries;
}

async function verifyExplicitUserDataDirIsRespected() {
  // Die Dev-Trennung darf den bewusst isolierten Testmodus niemals überstimmen:
  // electron . --user-data-dir=<temp> muss vollständig im Temp-Profil landen.
  const explicitRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dandelion-explicit-userdata-'));
  const before = fingerprintTree(DEV_USERDATA);
  let app = null;
  try {
    app = await _electron.launch({
      args: ['.', `--user-data-dir=${explicitRoot}`],
      executablePath: electronPath,
      cwd: ROOT,
      timeout: 30000,
      env: { ...process.env, MF_DISABLE_TRAY: '1' },
    });
    const win = await app.firstWindow();
    await win.waitForSelector('.page-title', { timeout: 20000 });
  } finally {
    if (app) await app.close().catch(() => undefined);
    await sleep(700);
  }
  const entries = treeEntries(explicitRoot);
  const usesExplicitProfile = entries.some((entry) => /Cache|Local Storage|Network|Cookies/i.test(entry));
  check('Explizites --user-data-dir wird nicht von der Dev-Trennung überschrieben', usesExplicitProfile, entries.slice(0, 6).join(', '));
  check('Explizit isolierter Testlauf verändert Dandelion-dev nicht', fingerprintTree(DEV_USERDATA) === before);
  fs.rmSync(explicitRoot, { recursive: true, force: true });
}

function seedDevData() {
  fs.rmSync(DEV_DATA, { recursive: true, force: true });
  writeJson(path.join(DEV_DATA, 'runs.json'), RUNS);
  writeJson(path.join(DEV_DATA, 'sites.json'), [
    {
      id: 'site-alpha',
      name: 'AlphaHub',
      baseUrl: 'https://alpha.example.com',
      loginUrl: 'https://alpha.example.com/login',
      createdAt: isoMinutesAgo(BASE_TIME, 5000),
      flows: [],
    },
    {
      id: 'site-beta',
      name: 'BetaBase',
      baseUrl: 'https://beta.example.com',
      loginUrl: 'https://beta.example.com/login',
      createdAt: isoMinutesAgo(BASE_TIME, 5000),
      flows: [],
    },
  ]);
  writeJson(path.join(DEV_DATA, 'datasets.json'), []);
}

async function launch() {
  const app = await _electron.launch({
    args: ['.'],
    executablePath: electronPath,
    cwd: ROOT,
    timeout: 30000,
    env: { ...process.env, MF_DISABLE_TRAY: '1' },
  });
  const win = await app.firstWindow();
  win.on('pageerror', (err) => console.log('  [pageerror]', String(err).slice(0, 240)));
  await win.waitForSelector('.page-title', { timeout: 20000 });
  return { app, win };
}

async function visibleRowIds(win) {
  return win.locator('tbody tr[data-run-id]').evaluateAll((rows) =>
    rows.map((row) => row.getAttribute('data-run-id')),
  );
}

async function chipCount(win, filter) {
  const text = await win.locator(`.history-filter-chip[data-filter="${filter}"] .history-filter-count`).textContent();
  return Number(String(text).replace(/[^0-9]/g, ''));
}

async function main() {
  console.log('=== UI-Smoke-Test: Verlauf als Arbeitswerkzeug ===\n');
  if (!fs.existsSync(path.join(ROOT, 'out', 'main', 'index.js'))) {
    throw new Error('out/main/index.js fehlt — bitte zuerst npm run build ausführen.');
  }
  fs.mkdirSync(SHOTS, { recursive: true });

  const backup = backupDevData();
  let session = null;
  try {
    await verifyExplicitUserDataDirIsRespected();
    seedDevData();
    session = await launch();
    const { win } = session;

    await win.evaluate(() => {
      window.localStorage.clear();
      window.localStorage.setItem('dandelion-language', 'de');
      window.localStorage.setItem('dandelion-theme', 'dark');
    });
    await win.reload();
    await win.waitForSelector('.page-title', { timeout: 20000 });
    await sleep(700);

    await win.locator('button.nav-item').filter({ hasText: 'Verlauf' }).click();
    await win.waitForSelector('tbody tr[data-run-id]', { timeout: 10000 });
    await sleep(350);

    const initialIds = await visibleRowIds(win);
    check('Standard-Sortierung ist Zeitpunkt absteigend', JSON.stringify(initialIds) === JSON.stringify(EXPECTED_DESC), initialIds.join(','));

    const expectedCounts = { all: 7, success: 2, error: 1, aborted: 1, running: 1, waiting_user: 1, pending: 1 };
    let countsOk = true;
    const countDetails = [];
    for (const [filter, expected] of Object.entries(expectedCounts)) {
      const actual = await chipCount(win, filter);
      countDetails.push(`${filter}=${actual}/${expected}`);
      if (actual !== expected) countsOk = false;
    }
    check('Status-Chips zählen alle Läufe korrekt', countsOk, countDetails.join(' '));
    check('Alle sieben Status-Filter-Chips sind sichtbar', (await win.locator('.history-filter-chip').count()) === 7);

    await win.locator('.history-filter-chip[data-filter="error"]').click();
    await sleep(300);
    const errorIds = await visibleRowIds(win);
    check('Fehlgeschlagen-Filter zeigt nur fehlgeschlagene Läufe', JSON.stringify(errorIds) === JSON.stringify(['run-error']), errorIds.join(','));
    check('Fehler-Chip ist aktiv markiert', (await win.locator('.history-filter-chip[data-filter="error"].active').count()) === 1);
    await win.screenshot({ path: path.join(SHOTS, 'filter-error.png'), fullPage: true });
    console.log('  [shot] filter-error.png');

    await win.locator('.history-filter-chip[data-filter="all"]').click();
    await sleep(300);

    await win.locator('.table-sort-button[data-sort-key="time"]').click();
    await sleep(300);
    const ascIds = await visibleRowIds(win);
    const ascArrow = await win.locator('.table-sort-button[data-sort-key="time"] .sort-arrow').textContent();
    check('Zeit-Sortierung aufsteigend nach erstem Klick', JSON.stringify(ascIds) === JSON.stringify(EXPECTED_ASC), ascIds.join(','));
    check('Aktive aufsteigende Zeit-Sortierung zeigt Pfeil nach oben', (ascArrow || '').trim() === '↑', String(ascArrow));
    await win.screenshot({ path: path.join(SHOTS, 'sort-time-asc.png'), fullPage: true });
    console.log('  [shot] sort-time-asc.png');

    await win.locator('.table-sort-button[data-sort-key="time"]').click();
    await sleep(300);
    const descIds = await visibleRowIds(win);
    const descArrow = await win.locator('.table-sort-button[data-sort-key="time"] .sort-arrow').textContent();
    check('Zeit-Sortierung absteigend nach zweitem Klick', JSON.stringify(descIds) === JSON.stringify(EXPECTED_DESC), descIds.join(','));
    check('Aktive absteigende Zeit-Sortierung zeigt Pfeil nach unten', (descArrow || '').trim() === '↓', String(descArrow));

    await win.locator('.history-select-all').click();
    await sleep(250);
    const allChecked = await win.locator('input.history-run-checkbox:checked').count();
    check('Kopf-Checkbox wählt alle sichtbaren Läufe aus', allChecked === 7, `${allChecked}/7`);
    const selectedAllText = await win.locator('.history-selection-count').textContent();
    check('Auswahl-Zähler zeigt 7 ausgewählt', (selectedAllText || '').includes('7 ausgewählt'), String(selectedAllText));
    await win.locator('.history-select-all').click();
    await sleep(250);
    check('Erneuter Klick auf Kopf-Checkbox leert die Auswahl', (await win.locator('.history-selection-bar').count()) === 0);

    await win.locator('input.history-run-checkbox[data-run-id="run-success-new"]').click();
    await win.locator('input.history-run-checkbox[data-run-id="run-success-old"]').click();
    await sleep(250);
    const selectedTwoText = await win.locator('.history-selection-count').textContent();
    check('Mehrfachauswahl zeigt 2 ausgewählt', (selectedTwoText || '').includes('2 ausgewählt'), String(selectedTwoText));
    const deleteLabel = await win.locator('.history-delete-selected').textContent();
    check('Aktionsleiste zeigt Löschen (2)', (deleteLabel || '').includes('Löschen (2)'), String(deleteLabel));
    await win.screenshot({ path: path.join(SHOTS, 'selection-two-success.png'), fullPage: true });
    console.log('  [shot] selection-two-success.png');

    await win.locator('.history-delete-selected').click();
    await win.waitForSelector('.modal', { timeout: 5000 });
    const dialogText = await win.locator('.modal').textContent();
    check('Bulk-Löschen verlangt Bestätigung', (dialogText || '').includes('Auswahl (2)'), String(dialogText).slice(0, 130));
    await win.locator('.modal-footer .btn.danger').click();
    await sleep(900);

    const afterDeleteIds = await visibleRowIds(win);
    check('Bulk-Delete entfernt genau die zwei ausgewählten Läufe', JSON.stringify(afterDeleteIds) === JSON.stringify(EXPECTED_AFTER_DELETE), afterDeleteIds.join(','));
    check('Auswahlleiste verschwindet nach erfolgreichem Bulk-Delete', (await win.locator('.history-selection-bar').count()) === 0);
    const storedIds = readRunsFile().map((run) => run.id);
    check('runs.json enthält exakt die fünf nicht ausgewählten Läufe', JSON.stringify(storedIds.sort()) === JSON.stringify([...EXPECTED_AFTER_DELETE].sort()), storedIds.join(','));
    check('Erfolgreich-Zähler aktualisiert sich live auf 0', (await chipCount(win, 'success')) === 0);
    await win.screenshot({ path: path.join(SHOTS, 'after-bulk-delete.png'), fullPage: true });
    console.log('  [shot] after-bulk-delete.png');

    // Ohne erfolgreiche Läufe erscheint die Willkommens-Checkliste inklusive Maskottchen.
    await win.locator('button.nav-item').filter({ hasText: 'Übersicht' }).click();
    await win.waitForSelector('.dashboard-mascot', { timeout: 10000 });
    const dashboardMascotLoaded = await win.locator('.dashboard-mascot').evaluate((img) => img.complete && img.naturalWidth > 0);
    check('Dashboard-Willkommensbereich zeigt ein ladendes Maskottchen', dashboardMascotLoaded === true);
    await win.screenshot({ path: path.join(SHOTS, 'dashboard-mascot.png'), fullPage: true });
    console.log('  [shot] dashboard-mascot.png');

    await win.locator('button.nav-item').filter({ hasText: 'Hilfe' }).click();
    await win.waitForSelector('.docs-hero-mascot', { timeout: 10000 });
    const docsMascots = await win.locator('.docs-hero-mascot, .docs-inline-mascot').evaluateAll((images) =>
      images.map((img) => img.complete && img.naturalWidth > 0),
    );
    check('Hilfe bindet alle drei Maskottchen-Varianten ein', docsMascots.length === 3 && docsMascots.every(Boolean), `${docsMascots.length} Bilder`);
    await win.screenshot({ path: path.join(SHOTS, 'docs-mascots.png'), fullPage: true });
    console.log('  [shot] docs-mascots.png');
  } finally {
    if (session) await session.app.close().catch(() => undefined);
    await sleep(700);
    backup.restore();
  }

  const failedCount = results.filter((result) => !result.ok).length;
  console.log(`\n=== Ergebnis: ${results.length - failedCount}/${results.length} bestanden ===`);
  process.exit(failedCount === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Verlauf-UI-Test abgestürzt:', err);
  process.exit(1);
});
