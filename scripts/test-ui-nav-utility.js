/**
 * Smoke-Test für den Nav-Fuß (Sprach-Schnellwechsler + Theme-Toggle) in der echten Electron-App:
 *  - Zweierleiste vorhanden, beide Kästchen gleich groß
 *  - Sprach-Popover öffnet/schließt korrekt (Auswahl, Escape, Klick daneben)
 *  - Sprachwechsel wirkt sofort und wird gespeichert
 *  - Theme-Toggle rotiert durch die Modi und trägt den i18n-Tooltip
 *  - Systemsprachen-Erkennung beim ersten Start (--lang=fr / zh-CN, manuelle Wahl hat Vorrang)
 *
 * Nutzt isolierte userData-Verzeichnisse und verändert keine Nutzerdaten.
 * Aufruf: node scripts/test-ui-nav-utility.js
 */
delete process.env.ELECTRON_RUN_AS_NODE;

const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots', 'nav-utility');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function launch(extraArgs = []) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dandelion-navutil-test-'));
  const app = await _electron.launch({
    args: ['.', `--user-data-dir=${userDataDir}`, ...extraArgs],
    executablePath: electronPath,
    cwd: ROOT,
    timeout: 30000,
  });
  const win = await app.firstWindow();
  win.on('pageerror', (err) => console.log('  [pageerror]', String(err).slice(0, 240)));
  await win.waitForSelector('.page-title', { timeout: 20000 });
  return { app, win, userDataDir };
}

async function closeAll(sessions) {
  for (const s of sessions) {
    await s.app.close().catch(() => undefined);
    fs.rmSync(s.userDataDir, { recursive: true, force: true });
  }
}

async function main() {
  console.log('=== UI-Smoke-Test: Nav-Fuß Sprache/Theme ===\n');
  fs.mkdirSync(SHOTS, { recursive: true });
  const sessions = [];

  // ---------- Teil 1: Interaktion mit erzwungener Sprache Deutsch ----------
  const s1 = await launch();
  sessions.push(s1);
  const { win } = s1;
  await win.evaluate(() => {
    window.localStorage.setItem('dandelion-language', 'de');
    window.localStorage.setItem('dandelion-theme', 'dark');
  });
  await win.reload();
  await win.waitForSelector('.page-title', { timeout: 20000 });
  await sleep(700);

  const langBtn = win.locator('button.nav-utility-lang');
  const themeBtn = win.locator('button.nav-utility-theme');
  check('Sprach- und Theme-Kästchen sind sichtbar', (await langBtn.count()) === 1 && (await themeBtn.count()) === 1);
  check('Sprach-Kästchen zeigt das Kürzel DE', (await langBtn.textContent()).includes('DE'), (await langBtn.textContent()).trim());

  const [langBox, themeBox] = await Promise.all([langBtn.boundingBox(), themeBtn.boundingBox()]);
  check(
    'Beide Kästchen gleich groß und gleiche Höhe',
    !!langBox && !!themeBox && Math.abs(langBox.width - themeBox.width) < 1.5 && Math.abs(langBox.height - themeBox.height) < 1.5,
    langBox && themeBox ? `lang ${langBox.width}x${langBox.height} / theme ${themeBox.width}x${themeBox.height}` : 'kein Boxmodell',
  );

  check('Alter Theme-Button ist entfernt', (await win.locator('button.nav-theme-toggle').count()) === 0);
  check('Einstellungen/Hilfe bleiben Nav-Items',
    (await win.locator('button.nav-item').filter({ hasText: 'Einstellungen' }).count()) === 1 &&
    (await win.locator('button.nav-item').filter({ hasText: 'Hilfe' }).count()) === 1);

  // Tooltip des Theme-Toggles (i18n, Modus Dunkel)
  const title = await themeBtn.getAttribute('title');
  check('Theme-Tooltip zeigt Modus als Text (i18n)', title === 'Erscheinungsbild: Dunkel', String(title));

  // ---------- Popover öffnen ----------
  await langBtn.click();
  await sleep(350);
  const popover = win.locator('.nav-lang-popover');
  check('Klick öffnet die Sprach-Auswahl', (await popover.count()) === 1);
  const optionCount = await win.locator('.nav-lang-option').count();
  check('Alle 20 Sprachen werden angeboten', optionCount === 20, `${optionCount} Optionen`);
  const activeOpt = win.locator('.nav-lang-option.active');
  check('Aktive Sprache ist markiert (Deutsch)',
    (await activeOpt.count()) === 1 && (await activeOpt.textContent()).includes('Deutsch'),
    (await activeOpt.textContent().catch(() => '-')).trim());
  const selectedCount = await win.locator('.nav-lang-option[aria-selected="true"]').count();
  check('aria-selected genau einmal gesetzt', selectedCount === 1);

  // Sichtbarkeit: Popover liegt oberhalb der Leiste innerhalb des Fensters
  const popBox = await popover.boundingBox();
  const langBox2 = await langBtn.boundingBox();
  check('Popover klappt nach oben auf',
    !!popBox && !!langBox2 && popBox.y + popBox.height <= langBox2.y + 2,
    popBox && langBox2 ? `popover endet bei y=${Math.round(popBox.y + popBox.height)}, Leiste bei y=${Math.round(langBox2.y)}` : 'kein Boxmodell');

  await win.locator('.app-nav').screenshot({ path: path.join(SHOTS, 'popover-open-de.png') });
  console.log('  [shot] popover-open-de.png');

  // ---------- Sprachwechsel wirkt sofort ----------
  await win.locator('.nav-lang-option').filter({ hasText: 'English' }).click();
  await sleep(500);
  const overviewCount = await win.locator('button.nav-item').filter({ hasText: 'Overview' }).count();
  check('Wechsel zu English wirkt sofort', overviewCount === 1);
  check('Popover schließt nach der Auswahl', (await popover.count()) === 0);
  const storedLang = await win.evaluate(() => window.localStorage.getItem('dandelion-language'));
  check('Sprachwahl wird gespeichert', storedLang === 'en', String(storedLang));
  check('Kürzel aktualisiert sich auf EN', (await langBtn.textContent()).includes('EN'), (await langBtn.textContent()).trim());

  // ---------- Escape schließt ----------
  await langBtn.click();
  await sleep(250);
  await win.keyboard.press('Escape');
  await sleep(250);
  check('Escape schließt die Auswahl', (await popover.count()) === 0);

  // ---------- Klick daneben schließt ----------
  await langBtn.click();
  await sleep(250);
  await win.locator('.app-main').click({ position: { x: 60, y: 60 } });
  await sleep(250);
  check('Klick in den Inhaltsbereich schließt die Auswahl', (await popover.count()) === 0);

  // ---------- Theme-Rotation ----------
  const storedBefore = await win.evaluate(() => window.localStorage.getItem('dandelion-theme'));
  check('Theme-Ausgangslage ist dark', storedBefore === 'dark', String(storedBefore));
  await themeBtn.click();
  await sleep(300);
  const afterFirst = await win.evaluate(() => window.localStorage.getItem('dandelion-theme'));
  check('Rotation dark → system', afterFirst === 'system', String(afterFirst));
  await themeBtn.click();
  await sleep(300);
  const afterSecond = await win.evaluate(() => ({
    stored: window.localStorage.getItem('dandelion-theme'),
    resolved: document.documentElement.dataset.theme,
  }));
  check('Rotation system → light (data-theme light)', afterSecond.stored === 'light' && afterSecond.resolved === 'light', JSON.stringify(afterSecond));
  await themeBtn.click();
  await sleep(300);
  const afterThird = await win.evaluate(() => ({
    stored: window.localStorage.getItem('dandelion-theme'),
    resolved: document.documentElement.dataset.theme,
  }));
  check('Rotation light → dark (data-theme dark)', afterThird.stored === 'dark' && afterThird.resolved === 'dark', JSON.stringify(afterThird));

  // Tooltip nach Wechsel auf Englisch übersetzt
  const titleEn = await themeBtn.getAttribute('title');
  check('Theme-Tooltip auf Englisch übersetzt', titleEn === 'Theme: Dark', String(titleEn));

  // Screenshot dunkel + hell (Nav-Ausschnitt)
  await win.locator('.app-nav').screenshot({ path: path.join(SHOTS, 'nav-dark-en.png') });
  console.log('  [shot] nav-dark-en.png');
  await themeBtn.click(); // dark -> system? nein: aktuell dark nach afterThird -> system
  await sleep(200);
  await win.evaluate(() => {
    window.localStorage.setItem('dandelion-theme', 'light');
  });
  await win.reload();
  await win.waitForSelector('.page-title', { timeout: 20000 });
  await sleep(700);
  await win.locator('.app-nav').screenshot({ path: path.join(SHOTS, 'nav-light-en.png') });
  console.log('  [shot] nav-light-en.png');

  // ---------- Teil 2: Systemsprachen-Erkennung (frisches Profil, --lang=fr) ----------
  console.log('\n-- Systemsprache: französisches System --');
  const s2 = await launch(['--lang=fr-FR']);
  sessions.push(s2);
  await sleep(800);
  const frNav = await s2.win.evaluate(() => window.navigator.language);
  const frDash = await s2.win.locator('button.nav-item').first().textContent();
  check('fr-FR-System startet auf Französisch', (frDash || '').trim() === 'Aperçu', `nav="${(frDash || '').trim()}" navigator.language=${frNav}`);

  // ---------- Teil 3: Systemsprache zh-CN ----------
  console.log('\n-- Systemsprache: chinesisches System --');
  const s3 = await launch(['--lang=zh-CN']);
  sessions.push(s3);
  await sleep(800);
  const zhDash = await s3.win.locator('button.nav-item').first().textContent();
  check('zh-CN-System startet auf Chinesisch', (zhDash || '').trim() === '概述', `nav="${(zhDash || '').trim()}"`);
  const zhLabel = await s3.win.locator('button.nav-utility-lang').textContent();
  check('Kürzel zeigt ZH-CN', (zhLabel || '').includes('ZH-CN'), (zhLabel || '').trim());
  await s3.win.locator('.app-nav').screenshot({ path: path.join(SHOTS, 'nav-zh-CN-firststart.png') });
  console.log('  [shot] nav-zh-CN-firststart.png');

  // ---------- Teil 4: Manuelle Wahl hat Vorrang vor Systemerkennung ----------
  console.log('\n-- Vorrang der manuellen Wahl --');
  const s4 = await launch(['--lang=fr-FR']);
  sessions.push(s4);
  await s4.win.evaluate(() => {
    window.localStorage.setItem('dandelion-language', 'it');
  });
  await s4.win.reload();
  await s4.win.waitForSelector('.page-title', { timeout: 20000 });
  await sleep(700);
  const itDash = await s4.win.locator('button.nav-item').first().textContent();
  check('Gespeicherte Wahl (it) schlägt Systemsprache (fr)', (itDash || '').trim() === 'Panoramica', `nav="${(itDash || '').trim()}"`);

  // ---------- Teil 5: Nicht unterstützte Systemsprache fällt auf Deutsch ----------
  console.log('\n-- Nicht unterstützte Systemsprache --');
  const s5 = await launch(['--lang=hu-HU']);
  sessions.push(s5);
  await sleep(800);
  const huDash = await s5.win.locator('button.nav-item').first().textContent();
  check('hu-HU (nicht unterstützt) fällt auf Deutsch zurück', (huDash || '').trim() === 'Übersicht', `nav="${(huDash || '').trim()}"`);

  // ---------- Teil 6: Regionsmapping de-AT → de ----------
  console.log('\n-- Regionsmapping --');
  const s6 = await launch(['--lang=de-AT']);
  sessions.push(s6);
  await sleep(800);
  const atDash = await s6.win.locator('button.nav-item').first().textContent();
  check('de-AT wird auf de abgebildet', (atDash || '').trim() === 'Übersicht', `nav="${(atDash || '').trim()}"`);
  const atStored = await s6.win.evaluate(() => window.localStorage.getItem('dandelion-language'));
  check('Erkannte Sprache wird nicht persistiert (reine Voreinstellung)', atStored === null, String(atStored));

  await closeAll(sessions);

  const failedCount = results.filter((r) => !r.ok).length;
  console.log(`\n=== Ergebnis: ${results.length - failedCount}/${results.length} bestanden ===`);
  process.exit(failedCount === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Nav-Utility-Test abgestürzt:', err);
  process.exit(1);
});
