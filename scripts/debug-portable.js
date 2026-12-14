/** Test: Startet die PORTABLE exe (nicht win-unpacked!) */
const { _electron: electron } = require('playwright-core');
(async () => {
  console.log('Starte portable MultiFile 0.1.0.exe ...');
  try {
    const app = await electron.launch({
      executablePath: 'dist-installer/MultiFile 0.1.0.exe',
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '' },
      timeout: 30000,
    });
    const win = await app.firstWindow().catch(() => null);
    if (!win) { console.log('KEIN FENSTER!'); process.exit(1); }
    await win.waitForTimeout(3500);
    console.log('Titel:', await win.title());
    console.log('PORTABLE STARTET OK');
    await app.close();
  } catch (e) {
    console.error('FEHLER:', e.message.slice(0, 400));
    process.exit(1);
  }
})();
