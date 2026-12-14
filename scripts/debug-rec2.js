/** Repro 2: Aufzeichnen-Klick im echten Ablauf-Editor, mit Screenshots */
const { _electron: electron } = require('playwright-core');
const { execSync } = require('child_process');

function mfChrome() {
  try {
    const out = execSync(
      'powershell -Command "\$c = Get-CimInstance Win32_Process -Filter \\"Name=\'chrome.exe\'\\" | Where-Object { \$_.CommandLine -like \'*multifile*profiles*\' -and \$_.CommandLine -notlike \'*--type=*\' }; (\$c | Measure-Object).Count"',
      { encoding: 'utf8' },
    );
    return out.trim();
  } catch { return '?'; }
}

(async () => {
  const errors = [];
  const app = await electron.launch({ args: ['.'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '' } });
  const win = await app.firstWindow();
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
  await win.waitForTimeout(2000);
  console.log('Browser-Fenster am Anfang:', mfChrome());

  await win.click('text=Seiten');
  await win.waitForTimeout(1000);
  // erste Seitenkarte klicken
  await win.click('.card.hoverable >> nth=0');
  await win.waitForTimeout(1500);
  await win.screenshot({ path: 'scripts/shots/dbg1-sitedetail.png' });

  // Ablauf-Karte im Detail finden (hat Schritte/Bearbeiten Text)
  const flowClicked = await win.evaluate(() => {
    const cards = [...document.querySelectorAll('.card')];
    const c = cards.find((el) => /Schritte|Ablauf/.test(el.innerText) && el.className.includes('hoverable'));
    if (c) { c.click(); return c.innerText.slice(0, 80); }
    return null;
  });
  console.log('Ablauf-Karte:', JSON.stringify(flowClicked));
  await win.waitForTimeout(2000);
  await win.screenshot({ path: 'scripts/shots/dbg2-floweditor.png' });

  // Sichtbarer Bereich: gibt es den Aufzeichnen-Button?
  const btnInfo = await win.evaluate(() => {
    const btns = [...document.querySelectorAll('button')].map((b) => b.innerText.trim().slice(0, 30));
    return btns;
  });
  console.log('Buttons in der Ansicht:', JSON.stringify(btnInfo));

  // Zum Aufzeichnen-Bereich scrollen falls nötig und klicken
  const startClicked = await win.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Aufzeichnen'));
    if (!btn) return 'nicht gefunden';
    btn.scrollIntoView({ block: 'center' });
    btn.click();
    return 'geklickt';
  });
  console.log('Aufzeichnen:', startClicked);

  for (let i = 1; i <= 6; i++) {
    await win.waitForTimeout(1000);
    console.log(`+${i}s Browser-Fenster: ${mfChrome()}`);
  }
  await win.screenshot({ path: 'scripts/shots/dbg3-nach-klick.png' });
  const state = await win.evaluate(() => {
    const banner = document.querySelector('.fe-recording-banner');
    const err = document.querySelector('[class*="error"], .notice-error');
    return {
      aufnahmeBanner: !!banner,
      fehler: err ? err.innerText.slice(0, 200) : null,
    };
  });
  console.log('Aufnahme-Banner sichtbar:', state.aufnahmeBanner, '| UI-Fehler:', state.fehler);
  console.log('JS-Fehler:', errors.length ? errors.slice(0, 2).join(' | ') : 'keine');
  await app.close();
})().catch((e) => { console.error('ABBRUCH:', e.message.slice(0, 300)); process.exit(1); });
