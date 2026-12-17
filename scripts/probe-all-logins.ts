/** Bestandsaufnahme: welcher Login ist wirklich eingeloggt, wer hat heute schon eingecheckt? */
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

async function main() {
  const seen = new Set<string>();
  for (const login of logins) {
    if (seen.has(login.name)) continue;
    seen.add(login.name);
    try {
      const page = await sessionManager.getPage(site.id, login.id);
      await page.goto('https://www.crealitycloud.com/de/check-in', { waitUntil: 'domcontentloaded', timeout: 25000 });
      await page.waitForTimeout(4500);
      const probe = await page.evaluate(() => {
        const avatar = !!document.querySelector('.avatar, .user-avatar, img[src*="avatar"]');
        const btn = document.querySelector('button.sign-in-btn') as HTMLButtonElement | null;
        const loginForm = !!document.querySelector('input[type=password], .login-form, [class*=login-container]');
        const serie = /([0-9]+)\s*-?Tage/.exec(document.body.innerText)?.[1] ?? null;
        return {
          avatar,
          loginForm,
          btnDa: !!btn,
          signed: btn?.className.includes('is-signed') ?? null,
          disabled: btn?.disabled ?? null,
          serie,
        };
      });
      const status = probe.loginForm ? 'NICHT EINGELOGGT' : probe.btnDa ? (probe.signed ? 'eingeloggt, heute ERLEDIGT' : 'eingeloggt, check-in OFFEN') : probe.avatar ? 'eingeloggt, button fehlt?' : 'unklar';
      console.log(`${login.name}: ${status} | serie=${probe.serie} avatar=${probe.avatar}`);
    } catch (e: any) {
      console.log(`${login.name}: FEHLER ${e?.message?.slice(0, 80)}`);
    }
  }
  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.error('FEHLER:', e?.message ?? e); process.exit(1); });
