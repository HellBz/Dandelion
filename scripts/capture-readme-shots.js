/**
 * Einmal-Skript: README-Screenshots des Interfaces in Englisch aus der
 * Dev-Instanz (Dandelion-dev userData, produktive Daten unberuehrt).
 * Seed-Formen sind 1:1 aus test-ui-history.js uebernommen (bewiesen lauffaehig).
 */
delete process.env.ELECTRON_RUN_AS_NODE;
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron } = require('playwright-core');
const electronPath = require('electron');
const ROOT = path.resolve(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function appDataRoot() {
  if (process.env.APPDATA) return process.env.APPDATA;
  return path.join(os.homedir(), 'AppData', 'Roaming');
}
const DEV_DATA = path.join(appDataRoot(), 'Dandelion-dev', 'data');
const OUT = path.join(ROOT, 'brand', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf-8');
}

const BASE_TIME = Date.now();
const isoMinutesAgo = (minutes) => new Date(BASE_TIME - minutes * 60000).toISOString();

function makeRun(id, status, minutesAgo, datasetTitle, siteName, flowName, extra = {}) {
  const finished = status === 'success' || status === 'error' || status === 'aborted';
  return {
    id,
    datasetId: datasetTitle ? `dataset-${id}` : undefined,
    datasetTitle,
    siteId: siteName === 'Creality Cloud' ? 'site-creality' : 'site-makerworld',
    siteName,
    flowId: `flow-${id}`,
    flowName,
    loginName: 'demo-user',
    status,
    startedAt: isoMinutesAgo(minutesAgo),
    finishedAt: finished ? isoMinutesAgo(minutesAgo - 2) : undefined,
    captured: {},
    errorMessage: status === 'error' ? 'Target element not found' : undefined,
    log: [],
    ...extra,
  };
}

function seed() {
  writeJson(path.join(DEV_DATA, 'runs.json'), [
    makeRun('run-1', 'success', 15, 'Crystal Dragon', 'Creality Cloud', 'Publish model', { resultUrl: 'https://example.com/models/crystal-dragon' }),
    makeRun('run-2', 'success', 70, 'Crystal Dragon', 'MakerWorld', 'Upload model'),
    makeRun('run-3', 'success', 150, 'Calibration Benchy', 'Creality Cloud', 'Publish model', { resultUrl: 'https://example.com/models/calibration-benchy' }),
    makeRun('run-4', 'aborted', 300, 'Desk Organizer', 'MakerWorld', 'Upload model'),
    makeRun('run-5', 'success', 1500, undefined, 'Creality Cloud', 'Daily check-in'),
    makeRun('run-6', 'success', 2900, 'Flexi Fox', 'MakerWorld', 'Upload model'),
  ]);
  writeJson(path.join(DEV_DATA, 'sites.json'), [
    { id: 'site-creality', name: 'Creality Cloud', baseUrl: 'https://www.crealitycloud.com', loginUrl: 'https://www.crealitycloud.com/login', createdAt: isoMinutesAgo(40000), flows: [] },
    { id: 'site-makerworld', name: 'MakerWorld', baseUrl: 'https://makerworld.com', loginUrl: 'https://makerworld.com/login', createdAt: isoMinutesAgo(39000), flows: [] },
  ]);
  writeJson(path.join(DEV_DATA, 'forms.json'), [
    {
      id: 'form-3d-model',
      name: '3D Model Publication',
      description: 'Standard form for publishing printable models',
      fields: [
        { key: 'title', kind: 'text', label: 'Title', required: true },
        { key: 'shortDescription', kind: 'text', label: 'Short description' },
        { key: 'description', kind: 'longtext', label: 'Description', required: true },
        { key: 'tags', kind: 'tags', label: 'Tags' },
        { key: 'images', kind: 'images', label: 'Images' },
        { key: 'files', kind: 'files', label: 'Files (STL, 3MF, G-code)', required: true },
      ],
      createdAt: isoMinutesAgo(39000),
      updatedAt: isoMinutesAgo(9000),
    },
  ]);
  writeJson(path.join(DEV_DATA, 'datasets.json'), [
    {
      id: 'dataset-run-1',
      formId: 'form-3d-model',
      title: 'Articulated Crystal Dragon',
      description: 'Flexible print-in-place dragon with crystal spine. No supports needed, prints great in silk PLA.',
      shortDescription: 'Flexi dragon, prints in place',
      tags: ['dragon', 'flexi', 'print-in-place', 'articulated'],
      files: [
        { file: 'crystal-dragon.3mf', originalName: 'crystal-dragon.3mf', kind: 'model' },
        { file: 'dragon-cover.jpg', originalName: 'dragon-cover.jpg', kind: 'image', caption: 'Cover' },
        { file: 'dragon-print.jpg', originalName: 'dragon-print.jpg', kind: 'image' },
      ],
      customFields: {},
      createdAt: isoMinutesAgo(8000),
      updatedAt: isoMinutesAgo(70),
    },
    {
      id: 'dataset-run-3',
      formId: 'form-3d-model',
      title: 'Calibration Benchy Fleet',
      description: 'Three benchmark boats for quality comparison across printers.',
      shortDescription: 'Benchmark boats',
      tags: ['benchmark', 'calibration'],
      files: [{ file: 'benchy-fleet.3mf', originalName: 'benchy-fleet.3mf', kind: 'model' }],
      customFields: {},
      createdAt: isoMinutesAgo(7000),
      updatedAt: isoMinutesAgo(160),
    },
  ]);
}

(async () => {
  seed();
  const app = await _electron.launch({
    args: ['.'], executablePath: electronPath, cwd: ROOT, timeout: 30000,
    env: { ...process.env, MF_DISABLE_TRAY: '1' },
  });
  const win = await app.firstWindow();
  win.on('pageerror', (err) => console.log('  [pageerror]', String(err).slice(0, 200)));
  await win.waitForSelector('.page-title', { timeout: 20000 });
  await win.setViewportSize({ width: 1400, height: 900 });
  await win.evaluate(() => {
    localStorage.setItem('dandelion-language', 'en');
    localStorage.setItem('dandelion-theme', 'dark');
    document.documentElement.setAttribute('data-theme', 'dark');
  });
  await sleep(2000);
  const sanity = await win.evaluate(() => document.querySelector('.page-title')?.textContent || 'LEER');
  console.log('start-view:', sanity);

  const shots = [
    [null, 'shot-dashboard.png'],
    ['forms:open', 'shot-forms.png'],
    ['history', 'shot-history.png'],
    ['publish', 'shot-publish.png'],
    ['help', 'shot-help.png'],
  ];
  for (const [nav, file] of shots) {
    if (nav) {
      const [target, extra] = nav.split(':');
      await win.evaluate((lp) => {
        const btns = [...document.querySelectorAll('.app-nav .nav-item')];
        const b = btns.find((x) => x.textContent.toLowerCase().includes(lp));
        if (b) b.click();
      }, target);
      await sleep(1600);
      if (extra === 'open') {
        await win.evaluate(() => {
          const links = [...document.querySelectorAll('a, button')];
          const open = links.find((x) => x.textContent.trim().toLowerCase() === 'open');
          if (open) open.click();
        });
        await sleep(1600);
      }
    }
    await win.screenshot({ path: path.join(OUT, file) });
    console.log('shot:', file);
  }
  await app.close();
  console.log('fertig');
})().catch((e) => { console.error('ERR', e.message.slice(0, 300)); process.exit(1); });
