/** Repro 3: korrekt durch den Ablauf-Editor */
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

  await win.click('text=Seiten');
  await win.waitForTimeout(1000);
  await win.click('.card.hoverable >> nth=0');
  await win.waitForTimeout(1500);

  // „Bearbeiten" beim Ablauf klicken (nicht das Bearbeiten der Seite — das steht weiter oben)
  const editBtns = await win.$$('button:has-text("Bearbeiten")');
  console.log('Bearbeiten-Buttons:', editBtns.length);
  if (editBtns.length > 1) await editBtns[editBtns.length - 1].click();
  else if (editBtns.length === 1) await editBtns[0].click();
  await win.waitForTimeout(2000);

  const hasRecord = await win.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Aufzeichnen'));
    if (!btn) return null;
    btn.scrollIntoView({ block: 'center' });
    return true;
  });
  console.log('Aufzeichnen-Button im Editor:', hasRecord);

  if (hasRecord) {
    console.log('Browser vor Klick:', mfChrome());
    await win.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => b.innerText.includes('Aufzeichnen'));
      btn.click();
    });
    for (let i = 1; i <= 8; i++) {
      await win.waitForTimeout(1000);
      const n = mfChrome();
      console.log(`+${i}s Browser: ${n}`);
      if (n !== '0' && i >= 2) break;
    }
    await win.screenshot({ path: 'scripts/shots/dbg4-nach-aufzeichnen.png' });
    const state = await win.evaluate(() => ({
      banner: !!document.querySelector('.fe-recording-banner'),
      bodyText: document.body.innerText.slice(-400),
    }));
    console.log('Aufnahme-Banner:', state.banner);
    if (!state.banner) console.log('Text-Ende der Ansicht:', JSON.stringify(state.bodyText.slice(-250)));
  }
  console.log('JS-Fehler:', errors.length ? errors.slice(0, 2).join(' | ').slice(0, 300) : 'keine');
  await app.close();
})().catch((e) => { console.error('ABBRUCH:', e.message.slice(0, 300)); process.exit(1); });
