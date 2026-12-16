/** Probe 7: Schritt-2-Selektoren exakt bestimmen */
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

async function main() {
  const base = path.join(os.homedir(), 'AppData', 'Roaming', 'multifile');
  const sites = JSON.parse(require('fs').readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
  const site = sites.find((s: any) => s.name.toLowerCase().includes('reality'));
  const folder = path.join(base, 'datasets', '63412a05-9f4f-4cd6-8532-f29db1e1f118');
  const log = (s: string) => console.log(s);

  const page = await sessionManager.newPage(site.id);
  await page.goto('https://www.crealitycloud.com/de/create-model', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.locator('input[accept=".3mf"]').first().setInputFiles(path.join(folder, 'druckconfig.3mf'));
  await page.locator('input[accept*=".stl"]').first().setInputFiles(path.join(folder, 'Creality_Lineal_15cm.stl'));
  await page.waitForTimeout(8000);
  await page.locator('.step-one-btn.submit').first().click();
  await page.waitForTimeout(2500);

  // Kategorie: tippen und Vorschlags-DOM analysieren
  const kat = page.locator('input[placeholder*="Kategorie"]').first();
  await kat.click();
  await kat.type('kunst', { delay: 50 });
  await page.waitForTimeout(2500);
  const sugg = await page.evaluate(() => {
    const inp = document.querySelector('input[placeholder*="Kategorie"]') as any;
    // suche Container nach dem Input: Geschwister/Eltern-Struktur
    let box = inp.closest('div');
    const out: any = { candidates: [] };
    // alle sichtbaren Elemente die "/" oder Kategorie-artigen Text enthalten
    const all = Array.from(document.querySelectorAll('div, li, span')).filter((el: any) => {
      const t = (el.textContent || '').trim();
      const r = el.getBoundingClientRect();
      return el.childElementCount <= 3 && t.length > 5 && t.length < 60 && t.includes('/') && r.width > 100 && r.height > 10 && r.height < 60 && el.offsetParent !== null;
    });
    out.candidates = all.slice(0, 5).map((el: any) => ({
      tag: el.tagName, cls: (el.className || '').slice(0, 60), text: (el.textContent || '').trim().slice(0, 50),
    }));
    return out;
  });
  log('KATEGORIE-VORSCHLAEGE: ' + JSON.stringify(sugg.candidates));

  // Bild-Inputs den Boxen zuordnen: welcher accept-input in welchem Kontext
  const imgInputs = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('input[type=file]')).map((inp: any) => {
      if (!(inp.accept || '').includes('jp')) return null;
      // steige auf bis zu einem Container mit erkennbarem Text
      let el = inp;
      for (let i = 0; i < 8 && el.parentElement; i++) {
        el = el.parentElement;
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (t.includes('Titelbild') || t.includes('Bilder') || t.includes('Format')) {
          return { ctx: t.slice(0, 60), cls: (el.className || '').slice(0, 50), lvl: i };
        }
      }
      return { ctx: '?', cls: '', lvl: -1 };
    }).filter(Boolean);
  });
  log('BILD-INPUTS: ' + JSON.stringify(imgInputs));

  // Checkbox + Einreichen-Button
  const bottom = await page.evaluate(() => {
    const cb = document.querySelector('.agreement-checkbox input[type=checkbox], input.el-checkbox__original') as any;
    const btns = Array.from(document.querySelectorAll('button, [class*="btn"]')).filter((b: any) => /einreichen|zurück/i.test(b.textContent || '')).map((b: any) => ({
      text: (b.textContent || '').trim().slice(0, 15), cls: (b.className || '').slice(0, 50), visible: b.offsetParent !== null,
    }));
    return { checkboxGefunden: !!cb, buttons: btns.slice(0, 4) };
  });
  log('UNTEN: ' + JSON.stringify(bottom));
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('FEHLER: ' + e.message.slice(0, 150)); process.exit(1); });
