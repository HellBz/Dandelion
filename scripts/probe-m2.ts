import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';
async function main() {
  const base = path.join(os.homedir(), 'AppData', 'Roaming', 'multifile');
  const sites = JSON.parse(require('fs').readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
  const site = sites.find((s: any) => s.name.toLowerCase().includes('reality'));
  const page = await sessionManager.newPage(site.id);
  await page.goto('https://www.crealitycloud.com/de/user/@hellbz3d', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(5000);
  const models = await page.evaluate(() => Array.from(document.querySelectorAll('a[href*="model-detail"]')).slice(0, 8).map((a: any) => (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 45)));
  console.log('MODELLE: ' + JSON.stringify(models));
  await page.screenshot({ path: 'shots/check-m2.png' });
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('FEHLER: ' + e.message.slice(0, 150)); process.exit(1); });
