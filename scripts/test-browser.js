/**
 * Smoke-Test der Browser-Engine: startet Chrome mit persistentem Profil,
 * injiziert das Capture-Skript, baut einen Element-Fingerabdruck und
 * testet die Auflösung. Nur für Entwicklung.
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CAPTURE = fs.readFileSync(path.join(__dirname, 'capture-test.js'), 'utf-8');

async function main() {
  const profileDir = path.join(os.tmpdir(), 'mf-test-profile');
  console.log('1. Starte Chrome mit Profil:', profileDir);

  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chrome',
    headless: false,
    viewport: null,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--disable-blink-features=AutomationControlled', '--no-first-run'],
  });
  console.log('   OK - Chrome läuft');

  await context.addInitScript(CAPTURE);

  const page = await context.newPage();
  await page.goto('https://example.com', { waitUntil: 'domcontentloaded' });
  console.log('2. Beispielseite geladen');

  // Capture-Skript manuell injizieren (Init-Skript gilt erst ab nächster Navigation)
  await page.evaluate(CAPTURE);

  // Fingerabdruck des Links bauen
  const ref = await page.evaluate(() => {
    const link = document.querySelector('a');
    return window.__mf ? window.__mf.buildRef(link) : null;
  });
  console.log('3. Element-Fingerabdruck:', JSON.stringify(ref, null, 1).slice(0, 600));

  if (!ref || !ref.strategies || ref.strategies.length === 0) {
    throw new Error('Capture-Skript liefert keine Strategien!');
  }
  console.log('4. Strategien vorhanden:', ref.strategies.map((s) => s.kind + ':' + s.score).join(', '));

  // Automation-Erkennung testen
  const webdriver = await page.evaluate(() => navigator.webdriver);
  console.log('5. navigator.webdriver =', webdriver, webdriver === false ? '(gut - nicht als Bot erkennbar)' : '(ACHTUNG: sichtbar!)');

  await context.close();
  console.log('TEST BESTANDEN');
  process.exit(0);
}

main().catch((err) => {
  console.error('TEST FEHLGESCHLAGEN:', err.message);
  process.exit(1);
});
