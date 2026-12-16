/** Probe 3: kompletter korrigierter Schritt-1-Ablauf */
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

async function main() {
  const base = path.join(os.homedir(), 'AppData', 'Roaming', 'multifile');
  const sites = JSON.parse(require('fs').readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
  const site = sites.find((s: any) => s.name.toLowerCase().includes('reality'));
  const stlPath = path.join(base, 'datasets', '63412a05-9f4f-4cd6-8532-f29db1e1f118', 'Creality_Lineal_15cm.stl');
  const out: string[] = [];
  const log = (s: string) => { out.push(s); console.log(s); };

  const page = await sessionManager.newPage(site.id);
  await page.goto('https://www.crealitycloud.com/de/create-model', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);

  // Radio-Struktur kompakt analysieren
  const radioHtml = await page.evaluate(() => {
    const r = document.querySelectorAll('.el-radio')[1] as any;
    return r ? r.outerHTML.slice(0, 250) : 'keins';
  });
  log('Radio1-HTML: ' + radioHtml.replace(/\s+/g, ' '));

  // STL/CAD-Radio: zweites el-radio klicken
  await page.locator('.el-radio').nth(1).click({ force: true }).catch((e) => log('radio klick fehler: ' + e.message.slice(0, 60)));
  await page.waitForTimeout(1200);
  const radioState = await page.evaluate(() => {
    const rs = Array.from(document.querySelectorAll('.el-radio'));
    return rs.slice(0, 2).map((r: any) => r.classList.contains('is-checked'));
  });
  log('Radio checked [0,1]: ' + JSON.stringify(radioState));

  // Inputs analysieren: accept-Werte
  const inputs = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('input[type=file]')).map((inp: any) => (inp.accept || '').slice(0, 60));
  });
  log('accepts: ' + JSON.stringify(inputs));

  // Richtigen Input wählen: accept enthält .stl
  let target = page.locator('input[type=file][accept*=".stl"]').first();
  if ((await target.count()) === 0) target = page.locator('input[type=file]').nth(1);
  await target.setInputFiles(stlPath);
  log('STL gesetzt');

  // Warten bis Verarbeitung fertig: Fortschritt verschwindet / Datei erscheint fertig
  for (let i = 0; i < 15; i++) {
    await page.waitForTimeout(2000);
    const done = await page.evaluate(() => {
      const prog = document.querySelector('.el-progress, [class*="progress"]');
      const progVisible = prog && (prog as any).offsetParent !== null;
      return { progVisible: !!progVisible };
    });
    if (i > 1 && !done.progVisible) { log('Verarbeitung fertig nach ~' + (i * 2) + 's'); break; }
    if (i === 14) log('Verarbeitungs-Wartezeit abgelaufen');
  }

  await page.locator('.step-one-btn.submit').first().click().catch((e) => log('weiter fehler: ' + e.message.slice(0, 60)));
  await page.waitForTimeout(3500);
  const step2 = await page.evaluate(() => {
    const inp = document.querySelector('input[placeholder*="Kategorie"]') as any;
    const warn = document.body.textContent?.includes('Druckeinstellungen hinzufügen');
    const r = inp ? inp.getBoundingClientRect() : { width: 0 };
    return { katVisible: r.width > 0, warnung: !!warn };
  });
  log('ERGEBNIS: ' + JSON.stringify(step2));
  await page.screenshot({ path: 'shots/probe-8-final.png' });
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('FEHLER: ' + e.message.slice(0, 200)); process.exit(1); });
