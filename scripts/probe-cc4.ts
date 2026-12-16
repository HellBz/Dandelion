/** Probe 4: Radio über sichtbaren Text, kompletter Schritt 1 */
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

async function main() {
  const base = path.join(os.homedir(), 'AppData', 'Roaming', 'multifile');
  const sites = JSON.parse(require('fs').readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
  const site = sites.find((s: any) => s.name.toLowerCase().includes('reality'));
  const stlPath = path.join(base, 'datasets', '63412a05-9f4f-4cd6-8532-f29db1e1f118', 'Creality_Lineal_15cm.stl');
  const log = (s: string) => console.log(s);

  const page = await sessionManager.newPage(site.id);
  await page.goto('https://www.crealitycloud.com/de/create-model', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);

  // Radio über sichtbaren Text
  const clicked = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll('span, label, div'));
    const t = els.find((e: any) => e.childElementCount === 0 && (e.textContent || '').trim().startsWith('STL/CAD')) as any;
    if (!t) return 'nicht gefunden';
    let node = t;
    for (let i = 0; i < 4 && node; i++) {
      if (node.tagName === 'LABEL' || node.classList.contains('el-radio')) break;
      node = node.parentElement;
    }
    (node || t).click();
    return 'geklickt: ' + (node || t).tagName + '.' + ((node || t).className || '').slice(0, 30);
  });
  log('Radio: ' + clicked);
  await page.waitForTimeout(1200);
  const rs = await page.evaluate(() => Array.from(document.querySelectorAll('.el-radio')).slice(0, 3).map((r: any) => r.classList.contains('is-checked')));
  log('checked: ' + JSON.stringify(rs));

  await page.locator('input[type=file][accept*=".stl"]').first().setInputFiles(stlPath);
  log('STL gesetzt');
  await page.waitForTimeout(6000);
  await page.locator('.step-one-btn.submit').first().click().catch((e) => log('weiter: ' + e.message.slice(0, 50)));
  await page.waitForTimeout(3500);
  const erg = await page.evaluate(() => {
    const inp = document.querySelector('input[placeholder*="Kategorie"]') as any;
    return {
      katVisible: inp ? inp.getBoundingClientRect().width > 0 : false,
      warnung: document.body.textContent?.includes('Druckeinstellungen hinzufügen') || false,
    };
  });
  log('ERGEBNIS: ' + JSON.stringify(erg));
  await page.screenshot({ path: 'shots/probe-9-final.png' });
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('FEHLER: ' + e.message.slice(0, 150)); process.exit(1); });
