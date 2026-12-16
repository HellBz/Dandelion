/** Probe 8: Bild-Input-Unterscheidung + Galerie-Struktur */
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

async function main() {
  const base = path.join(os.homedir(), 'AppData', 'Roaming', 'multifile');
  const sites = JSON.parse(require('fs').readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
  const site = sites.find((s: any) => s.name.toLowerCase().includes('reality'));
  const folder = path.join(base, 'datasets', '63412a05-9f4f-4cd6-8532-f29db1e1f118');

  const page = await sessionManager.newPage(site.id);
  await page.goto('https://www.crealitycloud.com/de/create-model', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.locator('input[accept=".3mf"]').first().setInputFiles(path.join(folder, 'druckconfig.3mf'));
  await page.locator('input[accept*=".stl"]').first().setInputFiles(path.join(folder, 'Creality_Lineal_15cm.stl'));
  await page.waitForTimeout(8000);
  await page.locator('.step-one-btn.submit').first().click();
  await page.waitForTimeout(2500);

  const detail = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('input[type=file][accept*="jp"]')).map((inp: any, i: number) => {
      // finde naechsten Vorfahren mit Titelbild/Bilder-Bezug + Format-Info
      let el = inp, label = '', fmt = '';
      for (let l = 0; l < 10 && el.parentElement; l++) {
        el = el.parentElement;
        const t = (el.textContent || '').replace(/\s+/g, ' ');
        if (!fmt && t.includes('Web-Format')) fmt = 'wrapper-beide';
        if (!label && (t.startsWith('4:3') || t.includes('Titelbild'))) label = t.slice(0, 40);
      }
      // direkter Container des Inputs
      const up = inp.closest('.el-upload');
      const parentTxt = up && up.parentElement ? (up.parentElement.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50) : '';
      return { i, multiple: inp.multiple, upCls: (up ? up.className : '').slice(0, 40), parentTxt };
    });
  });
  console.log('IMG-INPUTS-DETAIL: ' + JSON.stringify(detail, null, 1).replace(/\n\s*/g, ' '));
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('FEHLER: ' + e.message.slice(0, 150)); process.exit(1); });
