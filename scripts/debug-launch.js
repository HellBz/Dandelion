/** Debug: Startet die gebaute App und fängt Konsolen-Fehler ab */
const { _electron: electron } = require('playwright-core');

(async () => {
  console.log('Starte win-unpacked/MultiFile.exe ...');
  try {
    const app = await electron.launch({
      executablePath: 'dist-installer/win-unpacked/MultiFile.exe',
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '' },
      timeout: 20000,
    });
    const win = await app.firstWindow().catch(() => null);
    if (!win) { console.log('KEIN FENSTER!'); await app.close(); process.exit(1); }
    const errors = [];
    win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    win.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
    await win.waitForTimeout(4000);
    console.log('Fenster-Titel:', await win.title());
    console.log('URL:', win.url());
    const bodyText = await win.evaluate(() => document.body.innerText.slice(0, 300)).catch((e) => 'NICHT LESBAR: ' + e.message);
    console.log('Inhalt:', JSON.stringify(bodyText));
    console.log('JS-Fehler:', errors.length === 0 ? 'keine' : errors.slice(0, 3).join(' | '));
    await app.close();
    console.log('TEST ENDE');
  } catch (e) {
    console.error('START-FEHLER:', e.message.slice(0, 500));
    process.exit(1);
  }
})();
