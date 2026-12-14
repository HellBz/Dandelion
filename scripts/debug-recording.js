/** Repro: Aufzeichnung über die echte UI starten und beobachten */
const { _electron: electron } = require('playwright-core');
const { execSync } = require('child_process');

function mfBrowsers() {
  try {
    const out = execSync(
      'powershell -Command "Get-CimInstance Win32_Process -Filter \\"Name=\'chrome.exe\'\\" | Where-Object { $_.CommandLine -like \'*multifile*profiles*\' } | Measure-Object | Select-Object -ExpandProperty Count"',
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

  // zu Seiten
  await win.click('text=Seiten');
  await win.waitForTimeout(1200);
  // erste Seite mit Ablauf oeffnen
  await win.click('.card.hoverable >> nth=0');
  await win.waitForTimeout(1500);
  console.log('Seiten-Detail geladen. Browser:', mfBrowsers());

  // Ablauf oeffnen (erster in der Liste)
  const flowBtn = await win.$('text=/Test-Flow|Ablauf/');
  const opened = await win.evaluate(() => {
    const els = [...document.querySelectorAll('.card.hoverable, .card')];
    const flow = els.find((el) => el.innerText.includes('Test-Flow') || el.innerText.includes('Schritte'));
    if (flow) { flow.click(); return true; }
    return false;
  });
  console.log('Ablauf geöffnet:', opened);
  await win.waitForTimeout(1500);

  // Aufzeichnen-Button suchen und klicken
  const recBtn = await win.$('button:has-text("Aufzeichnen")');
  console.log('Aufzeichnen-Button gefunden:', !!recBtn);
  if (recBtn) {
    await recBtn.click();
    console.log('geklickt — warte auf Browser...');
    for (let i = 1; i <= 8; i++) {
      await win.waitForTimeout(1000);
      const n = mfBrowsers();
      console.log(`+${i}s Browser-Prozesse: ${n}`);
      if (n !== '0') break;
    }
    // Fehlermeldungen in der UI?
    const errText = await win.evaluate(() => {
      const el = document.querySelector('.error, .alert, [class*="error"]');
      return el ? el.innerText : null;
    });
    if (errText) console.log('UI-FEHLER:', errText);
  }
  console.log('JS-Konsolenfehler:', errors.length ? errors.slice(0, 3).join(' | ') : 'keine');
  await app.close();
})().catch((e) => { console.error('ABBRUCH:', e.message.slice(0, 300)); process.exit(1); });
