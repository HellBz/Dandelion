/** Diagnose: was passiert nach dem Upload auf Creality Cloud wirklich? */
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
  await page.screenshot({ path: 'shots/probe-1-start.png' });

  // Upload direkt ins versteckte input
  const input = page.locator('input.el-upload__input').first();
  await input.setInputFiles(stlPath);
  console.log('Upload gesetzt, warte auf Verarbeitung...');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'shots/probe-2-nach-upload.png' });

  // Zustand der Weiter-Buttons prüfen
  const btnInfo = await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('.step-one-btn, [class*="submit"], .el-button'));
    return btns.slice(0, 8).map((b: any) => ({
      cls: (b.className || '').slice(0, 60),
      text: (b.textContent || '').trim().slice(0, 30),
      disabled: b.disabled || b.classList.contains('is-disabled'),
      visible: b.offsetParent !== null,
    }));
  });
  console.log('Buttons nach Upload:', JSON.stringify(btnInfo, null, 1));

  // Warten bis Weiter enabled ist (max 20s) und dann klicken
  for (let i = 0; i < 10; i++) {
    const state = await page.evaluate(() => {
      const b = document.querySelector('.step-one-btn.submit') as any;
      return b ? { disabled: b.classList.contains('disabled') || b.disabled, cls: b.className.slice(0, 80) } : null;
    });
    console.log(`Weiter-Zustand ${i}: ${JSON.stringify(state)}`);
    if (state && !state.disabled) break;
    await page.waitForTimeout(2000);
  }
  await page.screenshot({ path: 'shots/probe-3-vor-weiter.png' });

  const weiter = page.locator('.step-one-btn.submit').first();
  await weiter.click({ timeout: 5000 }).catch((e) => console.log('Weiter-Klick-Fehler:', e.message.slice(0, 100)));
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'shots/probe-4-nach-weiter.png' });

  // Ist das Kategorie-Feld jetzt sichtbar?
  const catState = await page.evaluate(() => {
    const inp = document.querySelector('input[placeholder*="Kategorie"]') as any;
    if (!inp) return { found: false };
    const r = inp.getBoundingClientRect();
    return { found: true, visible: inp.offsetParent !== null, rect: { w: r.width, h: r.height }, placeholder: inp.placeholder };
  });
  console.log('Kategorie-Feld:', JSON.stringify(catState));

  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('PROBE-FEHLER:', e.message.slice(0, 300)); process.exit(1); });
