/**
 * Echter Check-in-Test: Cookie-Banner akzeptieren (optional), Einchecken klicken,
 * Ergebnis dokumentieren. Nutzt einen userXXXX-Login — NIE HellBz/BellaPrints.
 */
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

async function main() {
  const name = process.env.PROBE_LOGIN ?? 'user3250256259';
  if (/hellbz|bella/i.test(name)) throw new Error('niemals persoenliche logins fuer tests!');
  const login = logins.find((l: any) => l.name === name);
  const page = await sessionManager.getPage(site.id, login.id);
  await page.goto('https://www.crealitycloud.com/de/check-in', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(3500);

  // 1) cookie-banner weg (einmalig — profil merkt es sich)
  const cookieBtn = page.locator('button.cm__btn', { hasText: 'Accept all' }).first();
  if (await cookieBtn.count() > 0 && await cookieBtn.isVisible().catch(() => false)) {
    await cookieBtn.click().catch(() => undefined);
    console.log('cookie-banner akzeptiert');
    await page.waitForTimeout(800);
  }

  // 2) zustand vor dem klick
  const before = await page.evaluate(() => {
    const serie = /([0-9]+)\s*-?Tage/.exec(document.body.innerText)?.[1] ?? '?';
    const btn = document.querySelector('button.sign-in-btn') as HTMLButtonElement | null;
    return { serie, btnDa: !!btn, btnText: btn?.textContent?.trim() ?? null, btnDisabled: btn?.disabled ?? null };
  });
  console.log('vorher:', JSON.stringify(before));

  if (!before.btnDa) {
    console.log('ergebnis: kein einchecken-button — vermutlich heute schon eingecheckt');
    await page.screenshot({ path: 'shots/checkin-final.png' });
    await sessionManager.closeAll().catch(() => undefined);
    process.exit(0);
  }

  // 3) der echte klick
  await page.locator('button.sign-in-btn').first().click();
  console.log('einchecken geklickt — warte auf reaktion...');
  await page.waitForTimeout(4000);
  await page.screenshot({ path: 'shots/checkin-after.png' });

  // 4) zustand nach dem klick: erfolg? captcha? dialog?
  const after = await page.evaluate(() => {
    const text = document.body.innerText.replace(/\s+/g, ' ').slice(0, 400);
    const dialogs = [...document.querySelectorAll('.el-dialog, .el-message-box, [class*=modal], [class*=dialog]')]
      .filter((el) => (el as HTMLElement).offsetHeight > 0)
      .map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').slice(0, 120));
    const captcha = !!document.querySelector('[class*=captcha], [class*=verify], iframe[src*=captcha]');
    const btn = document.querySelector('button.sign-in-btn') as HTMLButtonElement | null;
    const toasts = [...document.querySelectorAll('.el-message, .el-notification')]
      .map((el) => (el.textContent ?? '').trim().slice(0, 120));
    return {
      serie: /([0-9]+)\s*-?Tage/.exec(document.body.innerText)?.[1] ?? '?',
      btnDa: !!btn,
      captcha,
      dialogs: dialogs.slice(0, 3),
      toasts,
      textAusschnitt: text.slice(0, 250),
    };
  });
  console.log('nachher:', JSON.stringify(after, null, 1));
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.error('FEHLER:', e?.message ?? e); process.exit(1); });
