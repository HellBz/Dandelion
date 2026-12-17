import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

async function main() {
  const login = logins.find((l: any) => l.name === (process.env.PROBE_LOGIN ?? 'user5860597643'));
  const page = await sessionManager.getPage(site.id, login.id);
  await page.goto('https://www.crealitycloud.com/de/check-in', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(3500);

  const btn = page.locator('button.sign-in-btn').first();
  if (await btn.count() === 0) {
    console.log('heute schon eingecheckt bei diesem account');
    await sessionManager.closeAll().catch(() => undefined);
    process.exit(0);
  }
  await btn.click();
  await page.waitForTimeout(3500);

  const fertigProbe = await page.evaluate(() => {
    const cands = [...document.querySelectorAll('button, div, span')]
      .filter((el) => (el.textContent ?? '').trim() === 'Fertig' && el.children.length < 4)
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        cls: el.className?.toString().slice(0, 120),
        visible: (el as HTMLElement).offsetHeight > 0,
      }));
    // dialog-container
    const dlg = [...document.querySelectorAll('[class*=dialog], [class*=modal]')]
      .filter((el) => (el as HTMLElement).offsetHeight > 0)[0];
    return { fertigKandidaten: cands.slice(0, 4), dialogCls: dlg?.className?.toString().slice(0, 100) ?? null };
  });
  console.log(JSON.stringify(fertigProbe, null, 1));
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.error('FEHLER:', e?.message ?? e); process.exit(1); });
