/** Check: wurde etwas veroeffentlicht? Modell-Liste pruefen */
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

async function main() {
  const base = path.join(os.homedir(), 'AppData', 'Roaming', 'multifile');
  const sites = JSON.parse(require('fs').readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
  const site = sites.find((s: any) => s.name.toLowerCase().includes('reality'));
  const page = await sessionManager.newPage(site.id);
  await page.goto('https://www.crealitycloud.com/de/user', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(4000);
  const txt = await page.evaluate(() => document.body.textContent?.replace(/\s+/g, ' ').slice(0, 600));
  console.log('USERPAGE: ' + txt);
  const links = await page.evaluate(() => Array.from(document.querySelectorAll('a[href*="model-detail"]')).slice(0, 10).map((a: any) => a.href.split('/').pop() + ' ' + (a.textContent || '').trim().slice(0, 30)));
  console.log('MODELLE: ' + JSON.stringify(links));
  await page.screenshot({ path: 'shots/check-user.png' });
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('FEHLER: ' + e.message.slice(0, 150)); process.exit(1); });
