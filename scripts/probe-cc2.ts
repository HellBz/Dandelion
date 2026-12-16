/** Probe 2: Radio auf STL/CAD stellen, Upload in Modell-Box, Struktur analysieren */
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

async function main() {
  const base = path.join(os.homedir(), 'AppData', 'Roaming', 'multifile');
  const sites = JSON.parse(require('fs').readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
  const site = sites.find((s: any) => s.name.toLowerCase().includes('reality'));
  const stlPath = path.join(base, 'datasets', '63412a05-9f4f-4cd6-8532-f29db1e1f118', 'Creality_Lineal_15cm.stl');

  const page = await sessionManager.newPage(site.id);
  await page.goto('https://www.crealitycloud.com/de/create-model', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);

  // 1) Alle Radio-Optionen des Dateityps anzeigen
  const radios = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('.el-radio')).map((r: any) => ({
      text: (r.textContent || '').trim().slice(0, 60),
      cls: r.className.slice(0, 50),
      checked: r.classList.contains('is-checked'),
    }));
  });
  console.log('Radios:', JSON.stringify(radios, null, 1));

  // 2) Auf STL/CAD-Radio klicken (das zweite)
  const stlRadio = page.locator('.el-radio', { hasText: 'STL/CAD' }).first();
  await stlRadio.click().catch((e) => console.log('Radio-Klick-Fehler:', e.message.slice(0, 80)));
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'shots/probe-5-nach-radio.png' });

  // 3) Wie viele file-inputs gibt es jetzt und wo?
  const inputs = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('input[type=file]')).map((inp: any, i: number) => {
      const box = inp.closest('.el-upload');
      const container = inp.closest('[class*="content"], section, [class*="box"]');
      return {
        i,
        name: inp.name,
        accept: inp.accept,
        multiple: inp.multiple,
        boxCls: box ? box.className.slice(0, 50) : '',
        near: container ? (container.textContent || '').trim().slice(0, 60) : '',
      };
    });
  });
  console.log('File-Inputs:', JSON.stringify(inputs, null, 1));

  // 4) Upload in die Modell-Box: der input, dessen accept STL-artige Endungen hat oder der in der Modell-Box sitzt
  const modelInput = page.locator('input[type=file][accept*="stl" i], input[type=file][accept*=".stl" i]').first();
  const count = await modelInput.count();
  console.log('Modell-Inputs mit stl im accept:', count);
  if (count > 0) {
    await modelInput.setInputFiles(stlPath);
    console.log('STL in Modell-Box gesetzt!');
  } else {
    // Fallback: letztes input auf der Seite
    const all = page.locator('input[type=file]');
    const n = await all.count();
    console.log('Fallback: nutze input', n - 1, 'von', n);
    await all.nth(n - 1).setInputFiles(stlPath);
  }
  await page.waitForTimeout(4000);
  await page.screenshot({ path: 'shots/probe-6-nach-stl-upload.png' });

  // 5) Weiter klicken und prüfen
  await page.locator('.step-one-btn.submit').first().click().catch((e) => console.log('Weiter-Fehler:', e.message.slice(0, 80)));
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'shots/probe-7-nach-weiter.png' });
  const catState = await page.evaluate(() => {
    const inp = document.querySelector('input[placeholder*="Kategorie"]') as any;
    if (!inp) return { found: false };
    const r = inp.getBoundingClientRect();
    return { found: true, visible: inp.offsetParent !== null && r.width > 0, w: Math.round(r.width) };
  });
  console.log('Kategorie-Feld nach Weiter:', JSON.stringify(catState));

  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('PROBE-FEHLER:', e.message.slice(0, 300)); process.exit(1); });
