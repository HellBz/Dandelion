/**
 * Theme-Regressionstest für MultiPublish (Playwright Electron, echte App):
 *  - startet die gebaute App und setzt die Sprache für stabile Screenshots auf Deutsch
 *  - fotografiert jede Hauptansicht im Dunkel- und Hellmodus nach scripts/shots/themes/
 *  - prüft zusätzlich eine repräsentative Auswahl sichtbarer Texte programmatisch auf Kontrast
 *  - testet am Ende den echten Theme-Umschalter in der Navigation
 *
 * Aufruf: node scripts/test-ui-themes.js
 */

// WICHTIG: sonst startet Electron als reines Node!
delete process.env.ELECTRON_RUN_AS_NODE;

const fs = require('fs');
const path = require('path');
const os = require('os');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots', 'themes');

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const VIEWS = [
  { key: 'dashboard', nav: 'Übersicht', title: 'Übersicht' },
  { key: 'sites', nav: 'Seiten', title: 'Seiten' },
  { key: 'forms', nav: 'Formulare', title: 'Formulare' },
  { key: 'publish', nav: 'Veröffentlichen', title: 'Veröffentlichen' },
  { key: 'history', nav: 'Verlauf', title: 'Verlauf' },
  { key: 'settings', nav: 'Einstellungen', title: 'Einstellungen' },
  { key: 'docs', nav: 'Hilfe', title: 'Hilfe' },
];

async function navTo(win, view) {
  await win.locator('button.nav-item').filter({ hasText: view.nav }).first().click();
  await win.locator('.page-title').filter({ hasText: view.title }).first().waitFor({ timeout: 10000 });
  await sleep(650);
}

async function setTheme(win, theme) {
  await win.evaluate((nextTheme) => {
    window.localStorage.setItem('multipublish-theme', nextTheme);
    document.documentElement.dataset.theme = nextTheme;
  }, theme);
  await sleep(180);
}

/**
 * Misst echte Computed-Styles im Renderer. Hintergründe mit Alpha werden
 * rekursiv auf den Elternhintergrund gemischt, damit auch dim-Badges realistisch bewertet werden.
 */
async function contrastReport(win) {
  return win.evaluate(() => {
    function parseColor(input) {
      const match = /^rgba?\(([^)]+)\)$/.exec(input.trim());
      if (!match) return null;
      const parts = match[1].split(',').map((part) => part.trim());
      if (parts.length < 3) return null;
      return {
        r: Number.parseFloat(parts[0]),
        g: Number.parseFloat(parts[1]),
        b: Number.parseFloat(parts[2]),
        a: parts.length >= 4 ? Number.parseFloat(parts[3]) : 1,
      };
    }
    function effectiveColor(el, property) {
      let node = el;
      const value = window.getComputedStyle(el)[property];
      const parsed = parseColor(value);
      if (property === 'color') return parsed;
      if (!parsed) return { r: 0, g: 0, b: 0, a: 1 };
      if (parsed.a >= 1) return parsed;
      let parent = null;
      while ((node = node.parentElement)) {
        const parentColor = parseColor(window.getComputedStyle(node).backgroundColor);
        if (parentColor && parentColor.a > 0) {
          parent = parentColor.a >= 1 ? parentColor : effectiveColor(node, 'backgroundColor');
          break;
        }
      }
      if (!parent) parent = { r: 255, g: 255, b: 255, a: 1 };
      return {
        r: parsed.r * parsed.a + parent.r * (1 - parsed.a),
        g: parsed.g * parsed.a + parent.g * (1 - parsed.a),
        b: parsed.b * parsed.a + parent.b * (1 - parsed.a),
        a: 1,
      };
    }
    function channel(v) {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
    }
    function luminance(c) {
      return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
    }
    function contrast(a, b) {
      const la = luminance(a);
      const lb = luminance(b);
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    }
    function visible(el) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return rect.width > 2 && rect.height > 2 && style.visibility !== 'hidden' && style.display !== 'none';
    }

    const selector = [
      '.nav-item',
      'main .page-title',
      'main .page-subtitle',
      'main .card-title',
      'main .card-meta',
      'main .btn',
      'main .badge',
      'main .input',
      'main .select',
      'main .table th',
      'main .table td',
      'main .log-line',
      'main .settings-code',
    ].join(',');
    const rows = [];
    for (const el of Array.from(document.querySelectorAll(selector))) {
      if (!visible(el)) continue;
      const text = (el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim();
      if (!text && !('value' in el)) continue;
      const style = window.getComputedStyle(el);
      const fg = parseColor(style.color);
      const bg = effectiveColor(el, 'backgroundColor');
      if (!fg || !bg) continue;
      rows.push({
        ratio: contrast(fg, bg),
        text: text.slice(0, 70),
        className: typeof el.className === 'string' ? el.className : '',
        color: style.color,
        background: style.backgroundColor,
      });
    }
    rows.sort((a, b) => a.ratio - b.ratio);
    return {
      count: rows.length,
      minimum: rows[0] ?? null,
      worst: rows.slice(0, 8),
    };
  });
}

/** Legt ein kleines, deterministisches Demo-Datenbild im isolierten userData-Ordner an. */
function seedUserData(userDataDir) {
  const dataDir = path.join(userDataDir, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const now = '2025-12-16T12:00:00.000Z';
  const target = {
    strategies: [{ kind: 'label', value: 'Titel', score: 70 }],
    tagName: 'INPUT',
    textSnippet: 'Titel',
    label: 'Eingabefeld "Titel"',
  };
  const flows = [
    {
      id: 'theme-flow-1',
      name: 'Modell veröffentlichen',
      description: 'Demo-Ablauf für Theme-Screenshots',
      startUrl: 'https://example.com/upload',
      autoSubmit: false,
      createdAt: now,
      updatedAt: now,
      steps: [
        { id: 'theme-step-1', type: 'navigate', url: 'https://example.com/upload' },
        { id: 'theme-step-2', type: 'type', target, source: { kind: 'datasetField', field: 'title' }, clearFirst: true },
        { id: 'theme-step-3', type: 'wait', ms: 800 },
      ],
    },
    {
      id: 'theme-flow-2',
      name: 'Kurzformular',
      startUrl: 'https://example.com/short',
      autoSubmit: true,
      createdAt: now,
      updatedAt: now,
      steps: [{ id: 'theme-step-4', type: 'navigate', url: 'https://example.com/short' }],
    },
  ];
  const sites = [{
    id: 'theme-site-1',
    name: 'Demo-Plattform',
    baseUrl: 'https://example.com',
    loginUrl: 'https://example.com/login',
    createdAt: now,
    flows,
    notes: 'Isolierte Testdaten für den Theme-Regressionstest.',
  }];
  const forms = [{
    id: 'theme-form-1',
    name: '3D-Modell Standard',
    description: 'Typische Felder für eine Modell-Veröffentlichung',
    fields: [
      { key: 'title', kind: 'text', label: 'Titel', required: true },
      { key: 'shortDescription', kind: 'text', label: 'Kurzbeschreibung' },
      { key: 'description', kind: 'longtext', label: 'Beschreibung', required: true },
      { key: 'tags', kind: 'tags', label: 'Tags' },
      { key: 'images', kind: 'images', label: 'Bilder' },
      { key: 'files', kind: 'files', label: 'Dateien (STL, 3MF, G-Code)' },
    ],
    createdAt: now,
    updatedAt: now,
  }];
  const datasets = [{
    id: 'theme-dataset-1',
    formId: 'theme-form-1',
    title: 'Praktischer Ersatzteil-Halter',
    description: 'Ein stabiler Halter mit Montagebohrungen und verrundeten Kanten.',
    shortDescription: 'Stabiler Halter zum Anschrauben',
    tags: ['halter', 'werkzeug', 'organisation'],
    files: [
      { file: 'cover.png', originalName: 'cover.png', kind: 'image' },
      { file: 'halter.stl', originalName: 'halter.stl', kind: 'model' },
      { file: 'halter.gcode', originalName: 'halter.gcode', kind: 'gcode' },
    ],
    customFields: {},
    createdAt: now,
    updatedAt: now,
  }];
  const runBase = {
    datasetId: 'theme-dataset-1',
    datasetTitle: 'Praktischer Ersatzteil-Halter',
    siteId: 'theme-site-1',
    siteName: 'Demo-Plattform',
    flowId: 'theme-flow-1',
    flowName: 'Modell veröffentlichen',
    captured: {},
  };
  const logOk = [
    { stepId: 'theme-step-1', stepIndex: 0, stepType: 'navigate', status: 'ok', at: now, durationMs: 620 },
    { stepId: 'theme-step-2', stepIndex: 1, stepType: 'type', status: 'ok', at: now, durationMs: 210 },
  ];
  const runs = [
    {
      ...runBase,
      id: 'theme-run-success',
      status: 'success',
      startedAt: '2025-12-16T11:58:00.000Z',
      finishedAt: '2025-12-16T11:58:09.000Z',
      captured: { resultUrl: 'https://example.com/model/12345' },
      resultUrl: 'https://example.com/model/12345',
      log: logOk,
    },
    {
      ...runBase,
      id: 'theme-run-error',
      status: 'error',
      startedAt: '2025-12-16T11:42:00.000Z',
      finishedAt: '2025-12-16T11:42:06.000Z',
      errorStepIndex: 1,
      errorMessage: 'Das Zielelement wurde nicht gefunden.',
      captured: {},
      log: [
        logOk[0],
        { stepId: 'theme-step-2', stepIndex: 1, stepType: 'type', status: 'error', message: 'Das Zielelement wurde nicht gefunden.', at: now, durationMs: 5000 },
      ],
    },
    {
      ...runBase,
      id: 'theme-run-aborted',
      status: 'aborted',
      startedAt: '2025-12-16T11:20:00.000Z',
      finishedAt: '2025-12-16T11:20:04.000Z',
      captured: {},
      log: logOk.slice(0, 1),
    },
  ];
  const write = (name, value) => fs.writeFileSync(path.join(dataDir, name), JSON.stringify(value, null, 2), 'utf-8');
  write('sites.json', sites);
  write('forms.json', forms);
  write('datasets.json', datasets);
  write('runs.json', runs);
}

async function main() {
  console.log('=== UI-Test: Dark-/Light-Theme Screenshots + Kontraste ===\n');
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const file of fs.readdirSync(SHOTS)) {
    if (/^(dark|light)-.+\.png$/.test(file) || file === 'contrast-report.json') {
      fs.unlinkSync(path.join(SHOTS, file));
    }
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'multipublish-theme-test-'));
  seedUserData(userDataDir);
  console.log(`  [info] isolierte Testdaten: ${userDataDir}`);

  const app = await _electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`],
    executablePath: electronPath,
    cwd: ROOT,
    timeout: 30000,
  });
  const win = await app.firstWindow();
  win.on('pageerror', (err) => console.log('  [pageerror]', String(err).slice(0, 240)));
  await win.waitForLoadState('domcontentloaded');
  await win.waitForSelector('.page-title', { timeout: 20000 });

  // Stabile, locale unabhängige Ausgangslage für Texte und Theme.
  await win.evaluate(() => {
    window.localStorage.setItem('multipublish-language', 'de');
    window.localStorage.setItem('multipublish-theme', 'dark');
  });
  await win.reload();
  await win.waitForSelector('.page-title', { timeout: 20000 });
  await sleep(900);

  const report = {};
  for (const theme of ['dark', 'light']) {
    console.log(`\n== ${theme === 'dark' ? 'Dunkel' : 'Hell'} ==`);
    await setTheme(win, theme);
    report[theme] = {};
    for (const view of VIEWS) {
      await navTo(win, view);
      const file = path.join(SHOTS, `${theme}-${view.key}.png`);
      await win.screenshot({ path: file });
      console.log(`  [shot] ${path.basename(file)}`);
      const viewContrast = await contrastReport(win);
      report[theme][view.key] = viewContrast;
      if (viewContrast.minimum) {
        console.log(
          `  [kontrast] min ${viewContrast.minimum.ratio.toFixed(2)}:1 — ${viewContrast.minimum.className} — ${viewContrast.minimum.text}`,
        );
      }
    }

    // Zusätzliche kritische Zustände, die in den sieben Hauptansichten sonst nicht
    // sichtbar sind: aktivierte API/MCP-Karten mit Eingaben und Mono-/Code-Blöcken,
    // ein echtes Modal sowie Checkboxen/Radios im Veröffentlichen-Wizard.
    const captureExtraState = async (key) => {
      const file = path.join(SHOTS, `${theme}-${key}.png`);
      await win.screenshot({ path: file });
      console.log(`  [shot] ${path.basename(file)}`);
      report[theme][key] = await contrastReport(win);
      if (report[theme][key].minimum) {
        console.log(
          `  [kontrast] min ${report[theme][key].minimum.ratio.toFixed(2)}:1 — ${report[theme][key].minimum.className} — ${report[theme][key].minimum.text}`,
        );
      }
    };

    await navTo(win, VIEWS.find((view) => view.key === 'settings'));
    for (const label of ['Lokale API aktivieren', 'MCP-Server aktivieren']) {
      const toggle = win.locator(`button.toggle[aria-label="${label}"]`).first();
      if ((await toggle.count()) > 0 && (await toggle.getAttribute('aria-checked')) !== 'true') {
        await toggle.click();
        await sleep(900);
      }
    }
    await captureExtraState('settings-integrations');

    await navTo(win, VIEWS.find((view) => view.key === 'sites'));
    await win.locator('button').filter({ hasText: '+ Neue Seite' }).first().click();
    await win.locator('.modal-title').filter({ hasText: 'Neue Seite anlegen' }).waitFor({ timeout: 6000 });
    await sleep(300);
    await captureExtraState('modal-site');
    await win.locator('.modal-footer button').filter({ hasText: 'Abbrechen' }).first().click();
    await sleep(300);

    await navTo(win, VIEWS.find((view) => view.key === 'publish'));
    await win.locator('.grid-3 > .card').first().click();
    await sleep(300);
    await win.locator('button').filter({ hasText: 'Weiter →' }).first().click();
    await win.locator('.section-title').filter({ hasText: '2. Daten eingeben oder laden' }).waitFor({ timeout: 6000 });
    await win.locator('select.select').first().selectOption('theme-dataset-1');
    await sleep(300);
    await win.locator('button').filter({ hasText: 'Weiter →' }).first().click();
    await win.locator('.section-title').filter({ hasText: '3. Ziele wählen' }).waitFor({ timeout: 6000 });
    await win.locator('input[type="checkbox"]').first().check();
    await sleep(300);
    await captureExtraState('publish-targets');
  }

  fs.writeFileSync(path.join(SHOTS, 'contrast-report.json'), JSON.stringify(report, null, 2), 'utf-8');

  // Die programmatische Prüfung ist bewusst streng: normaler Text sollte WCAG-AA-artig
  // mindestens 4,5:1 erreichen. Einzelne große Titel lägen auch darüber, daher gilt die
  // Grenze für alle abgetasteten Texte einheitlich.
  const failures = [];
  for (const theme of Object.keys(report)) {
    for (const viewKey of Object.keys(report[theme])) {
      const item = report[theme][viewKey];
      if (item.count === 0) failures.push(`${theme}/${viewKey}: keine Textprobe gefunden`);
      if (item.minimum && item.minimum.ratio < 4.5) {
        failures.push(
          `${theme}/${viewKey}: ${item.minimum.ratio.toFixed(2)}:1 (${item.minimum.className}: ${item.minimum.text})`,
        );
      }
    }
  }
  check('Alle abgetasteten Texte erreichen mindestens 4,5:1 Kontrast', failures.length === 0, failures.slice(0, 5).join(' | '));

  // Echten Umschalter testen: von light zurück auf dark. Vorher neu laden,
  // damit der React-State nicht durch das direkte screenshotbedingte Umschalten verzogen ist.
  await setTheme(win, 'light');
  await win.reload();
  await win.waitForSelector('.page-title', { timeout: 20000 });
  await sleep(500);
  const before = await win.evaluate(() => document.documentElement.dataset.theme);
  await win.locator('button.nav-utility-btn.nav-utility-theme').click();
  await sleep(250);
  const after = await win.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    stored: window.localStorage.getItem('dandelion-theme'),
  }));
  check('Theme-Umschalter wechselt data-theme und localStorage', before === 'light' && after.theme === 'dark' && after.stored === 'dark', JSON.stringify(after));

  await app.close().catch(() => undefined);
  fs.rmSync(userDataDir, { recursive: true, force: true });

  const failedCount = results.filter((r) => !r.ok).length;
  console.log(`\n=== Ergebnis: ${results.length - failedCount}/${results.length} bestanden ===`);
  process.exit(failedCount === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Theme-Test abgestürzt:', err);
  process.exit(1);
});
