/** Liest NUR: checkinV2History aller userXXXX-Testlogins. Kein HellBz/Bella! */
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { chromium } from 'playwright-core';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));

const todayUtc = Math.floor(Date.now() / 86400000) * 86400;

async function readLogin(login: { id: string; name: string; siteId: string; profilePath?: string }) {
  const profileDir = path.join(base, 'profiles', login.profilePath ?? `${login.siteId}/${login.id}`);
  if (!fs.existsSync(profileDir)) {
    console.log(`${login.name}: profil fehlt`);
    return;
  }
  let context;
  try {
    context = await chromium.launchPersistentContext(profileDir, {
      channel: 'chrome',
      headless: true,
      timeout: 15000,
      args: ['--disable-blink-features=AutomationControlled', '--no-first-run'],
    });
  } catch (err) {
    console.log(`${login.name}: profil-start fehlgeschlagen: ${err instanceof Error ? err.message.slice(0, 80) : err}`);
    return;
  }
  try {
    const cookies = await context.cookies('https://www.crealitycloud.com');
    const cm: Record<string, string> = {};
    for (const c of cookies) cm[c.name] = c.value;
    if (!cm['model_token']) {
      console.log(`${login.name}: kein model_token cookie`);
      return;
    }
    const page = context.pages()[0] ?? await context.newPage();
    const ua = await page.evaluate(() => navigator.userAgent).catch(() => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36');
    const now = Math.floor(Date.now() / 1000);
    const res = await fetch('https://www.crealitycloud.com/api/cxy/v2/task/checkinV2History', {
      method: 'POST',
      headers: {
        '__cxy_token_': cm['model_token'],
        '__cxy_uid_': cm['model_user_id'] ?? '',
        '__cxy_platform_': '2',
        '__cxy_app_id_': 'cxy-gen2',
        '__cxy_app_ver_': '7.0.0',
        '__cxy_app_ch_': '1',
        '__cxy_duid_': cm['model_device_id'] ?? '',
        '__cxy_os_ver_': 'Windows 11',
        '__cxy_requestid_': crypto.randomUUID(),
        'content-type': 'application/json',
        'origin': 'https://www.crealitycloud.com',
        'cookie': cookies.map((c) => `${c.name}=${c.value}`).join('; '),
        'user-agent': ua,
      },
      body: JSON.stringify({ begin: now - 90 * 86400, end: now }),
    });
    const json = await res.json() as { msg?: string; result?: { continueDays?: number; checkinDays?: { checkinDay: number }[] } };
    const first = json.result?.checkinDays?.[0]?.checkinDay ?? 0;
    const doneToday = first >= todayUtc;
    console.log(`${login.name}: msg=${json.msg} serie=${json.result?.continueDays ?? '?'} heute=${doneToday ? 'JA erledigt' : 'NEIN offen'} (erster eintrag ${first}, heute ${todayUtc})`);
  } catch (err) {
    console.log(`${login.name}: fehler: ${err instanceof Error ? err.message.slice(0, 100) : err}`);
  } finally {
    await context.close().catch(() => undefined);
  }
}

async function main() {
  const testLogins = logins.filter((l: { name: string }) => /^user\d+$/.test(l.name));
  console.log(`lese ${testLogins.length} test-logins (heute-mitternacht-utc: ${todayUtc})`);
  for (const login of testLogins) {
    await readLogin(login);
  }
  process.exit(0);
}
main().catch((err) => { console.error('FEHLER:', err?.message ?? err); process.exit(1); });
