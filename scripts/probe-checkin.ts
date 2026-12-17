/**
 * Diagnose der echten Creality-Check-in-Seite mit einem userXXXX-Login.
 * Liest nur — klickt NICHT. Zeigt: eingeloggt? Button-Zustand? Bereits
 * eingecheckt? Captcha? Screenshots fuer die visuelle Pruefung.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

const LOGIN_NAME = process.env.PROBE_LOGIN ?? 'user3250256259';

async function main() {
  const login = logins.find((l: any) => l.name === LOGIN_NAME);
  if (!login) {
    console.log('login nicht gefunden. vorhanden:', logins.map((l: any) => l.name).join(', '));
    process.exit(1);
  }
  console.log(`probiere login: ${login.name} (${login.id})`);

  const page = await sessionManager.getPage(site.id, login.id);
  await page.goto('https://www.crealitycloud.com/de/check-in', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(4000);

  const url = page.url();
  console.log('url nach laden:', url);

  const probe = await page.evaluate(() => {
    const text = (document.body?.innerText ?? '').slice(0, 500);
    const btn = document.querySelector('.to-checkin-btn');
    const btnText = btn?.textContent?.trim() ?? null;
    const btnDisabled = btn ? (btn as HTMLButtonElement).disabled : null;
    const btnVisible = btn ? (btn as HTMLElement).offsetHeight > 0 : null;
    // login-indikatoren
    const avatar = document.querySelector('.avatar, .user-avatar, img[src*="avatar"]');
    const loginLinks = [...document.querySelectorAll('a,button')].filter((el) =>
      /log\s*in|anmelden|sign\s*in/i.test(el.textContent ?? ''),
    ).length;
    return {
      title: document.title,
      btnText,
      btnDisabled,
      btnVisible,
      btnExists: !!btn,
      avatarVorhanden: !!avatar,
      loginLinkCount: loginLinks,
      bodyAusschnitt: text.replace(/\s+/g, ' ').slice(0, 300),
    };
  });
  console.log('probe:', JSON.stringify(probe, null, 1));

  await page.screenshot({ path: 'shots/checkin-probe.png', fullPage: false });
  console.log('screenshot: shots/checkin-probe.png');

  // NICHT schliessen — der browser bleibt zur weiteren diagnose offen?
  // doch schliessen: wir wollen den rechner nicht vollmuellen.
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}

main().catch((err) => {
  console.error('FEHLER:', err?.message ?? err);
  process.exit(1);
});
