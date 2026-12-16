/** Probe 5: Schritt-2-Struktur vollständig analysieren */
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

  // Schritt 1 komplett
  await page.locator('input[accept=".3mf"]').first().setInputFiles(path.join(folder, 'druckconfig.3mf'));
  await page.locator('input[accept*=".stl"]').first().setInputFiles(path.join(folder, 'Creality_Lineal_15cm.stl'));
  await page.waitForTimeout(7000);
  await page.locator('.step-one-btn.submit').first().click();
  await page.waitForTimeout(3000);

  // Schritt-2-Analyse: alle sichtbaren Inputs
  const inputs = await page.evaluate(() => {
    const vis = (el: any) => el.offsetParent !== null && el.getBoundingClientRect().width > 0;
    return Array.from(document.querySelectorAll('input:not([type=file]), textarea')).filter(vis).map((el: any) => ({
      tag: el.tagName, ph: (el.placeholder || '').slice(0, 45), cls: (el.className || '').slice(0, 40),
      readonly: el.readOnly, id: el.id.slice(0, 20),
    }));
  });
  console.log('INPUTS:', JSON.stringify(inputs));

  // Kategorie-Klick-Versuch + Popper-Analyse
  const kat = page.locator('input[placeholder*="Kategorie"]').first();
  const katErr = await kat.click({ timeout: 4000 }).then(() => 'ok').catch((e: any) => 'FEHLER: ' + e.message.split('\n')[0].slice(0, 60));
  console.log('KAT-KLICK:', katErr);
  await page.waitForTimeout(1200);
  const popper = await page.evaluate(() => {
    const pops = Array.from(document.querySelectorAll('.el-select-dropdown, .el-popper')).filter((p: any) => p.offsetParent !== null || p.getBoundingClientRect().width > 0);
    return pops.map((p: any) => ({
      cls: p.className.slice(0, 40),
      items: Array.from(p.querySelectorAll('.el-select-dropdown__item')).slice(0, 5).map((i: any) => (i.textContent || '').trim().slice(0, 25)),
      itemCount: p.querySelectorAll('.el-select-dropdown__item').length,
    }));
  });
  console.log('POPPER:', JSON.stringify(popper));
  await page.screenshot({ path: 'shots/probe-s2.png' });
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('FEHLER: ' + e.message.slice(0, 150)); process.exit(1); });
