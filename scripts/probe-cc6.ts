/** Probe 6: Kategorie-Dropdown komplett knacken */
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
  // auf Verarbeitung warten: bis kein Progress mehr sichtbar
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(1500);
    const busy = await page.evaluate(() => {
      const p = document.querySelector('.el-progress-bar__inner, [class*="progress"]');
      return p ? (p as any).offsetParent !== null : false;
    });
    if (!busy && i > 2) { log('verarbeitet nach ~' + (i * 1.5) + 's'); break; }
  }
  await page.locator('.step-one-btn.submit').first().click();
  await page.waitForTimeout(2500);

  // Kategorie anklicken, laenger warten, dann ALLE dropdowns analysieren
  await page.locator('input[placeholder*="Kategorie"]').first().click();
  await page.waitForTimeout(3000);
  const dd = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('.el-select-dropdown')).map((d: any) => {
      const r = d.getBoundingClientRect();
      return {
        display: getComputedStyle(d).display, w: Math.round(r.width),
        items: Array.from(d.querySelectorAll('.el-select-dropdown__item')).slice(0, 8).map((i: any) => (i.textContent || '').trim().slice(0, 30)),
        count: d.querySelectorAll('.el-select-dropdown__item').length,
      };
    });
  });
  log('DROPDOWNS: ' + JSON.stringify(dd));

  // Falls Items da: eines waehlen und pruefen ob Auswahl gesetzt
  if (dd.length && dd.some((d: any) => d.count > 0)) {
    const item = page.locator('.el-select-dropdown__item:visible').first();
    const txt = await item.textContent().catch(() => '?');
    await item.click().catch((e: any) => log('item-klick fehler: ' + e.message.slice(0, 50)));
    await page.waitForTimeout(800);
    const val = await page.evaluate(() => (document.querySelector('input[placeholder*="Kategorie"]') as any)?.value);
    log('GEWAEHLT: ' + (txt || '').trim().slice(0, 30) + ' -> Input-Wert: ' + val);
  } else {
    // Vielleicht muss man erst tippen — Suche testen
    log('keine Items — teste Tippen im Kategoriefeld');
    await page.locator('input[placeholder*="Kategorie"]').first().type('Art', { delay: 60 });
    await page.waitForTimeout(2000);
    const dd2 = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('.el-select-dropdown__item')).slice(0, 6).map((i: any) => (i.textContent || '').trim().slice(0, 30));
    });
    log('nach Tippen: ' + JSON.stringify(dd2));
  }
  await page.screenshot({ path: 'shots/probe-kat.png' });
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.log('FEHLER: ' + e.message.slice(0, 150)); process.exit(1); });
