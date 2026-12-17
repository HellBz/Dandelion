import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

async function main() {
  const login = logins.find((l: any) => l.name === (process.env.PROBE_LOGIN ?? 'user3250256259'));
  const page = await sessionManager.getPage(site.id, login.id);
  await page.goto('https://www.crealitycloud.com/de/check-in', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(3500);

  const probe = await page.evaluate(() => {
    const out: any = {};
    // einchecken-button: finde alle buttons mit dem text
    const btns = [...document.querySelectorAll('button, [role=button], div, span, a')].filter((el) => {
      const tx = (el.textContent ?? '').trim();
      return tx === 'Einchecken' && el.children.length < 4;
    });
    out.eincheckenKandidaten = btns.slice(0, 3).map((el) => ({
      tag: el.tagName.toLowerCase(),
      cls: el.className?.toString().slice(0, 120),
      visible: (el as HTMLElement).offsetHeight > 0,
    }));
    // cookie banner
    const cookie = [...document.querySelectorAll('button, div, a')].filter((el) =>
      /^(accept all|reject all)$/i.test((el.textContent ?? '').trim()) && el.children.length < 4,
    );
    out.cookieButtons = cookie.slice(0, 3).map((el) => ({
      tag: el.tagName.toLowerCase(),
      text: (el.textContent ?? '').trim(),
      cls: el.className?.toString().slice(0, 120),
    }));
    // to-checkin-btn existiert?
    out.toCheckinBtn = !!document.querySelector('.to-checkin-btn');
    return out;
  });
  console.log(JSON.stringify(probe, null, 1));
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.error('FEHLER:', e?.message ?? e); process.exit(1); });
