/** Reproduktion: Wie viele Tabs/Fenster entstehen beim Login-Oeffnen? */
import { chromium } from 'playwright-core';
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';

async function main() {
  const profileDir = path.join(os.tmpdir(), 'mf-login-test-' + Date.now());
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chrome',
    headless: false,
    viewport: null,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--disable-blink-features=AutomationControlled'],
  });

  // Listener wie im sessionManager: erst NACH dem Launch angehaengt
  const trackedPages = new Set();
  context.on('page', (p) => trackedPages.add(p));

  await new Promise((r) => setTimeout(r, 1500));

  const realPages = context.pages();
  console.log('Tatsaechliche Pages im Kontext nach Launch:', realPages.length);
  realPages.forEach((p, i) => console.log(`  [${i}] ${p.url()}`));
  console.log('Vom Event-Listener getrackte Pages:', trackedPages.size);
  console.log('---');
  console.log('=> getPage() sieht', trackedPages.size, 'Pages und wuerde', trackedPages.size === 0 ? 'eine NEUE Page erstellen (zusaetzlicher Tab!)' : 'bestehende nutzen');

  await context.close();
  fs.rmSync(profileDir, { recursive: true, force: true });
}
main().catch((e) => { console.error(e); process.exit(1); });
