/**
 * Experiment: reicht direkter node-fetch gegen die Creality-API (Cloudflare)?
 * Liest token/uid/cf_clearance aus dem Profil, versucht checkinV2History.
 * NUR LESEN — kein checkinV2.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

function mask(value: string): string {
  if (!value) return '(leer)';
  if (value.length <= 8) return '…';
  return `${value.slice(0, 4)}…${value.slice(-2)}`;
}

async function main() {
  const login = logins.find((l: { name: string }) => l.name === 'user3250256259');
  const page = await sessionManager.getPage(site.id, login.id);
  await page.goto('https://www.crealitycloud.com/de/check-in', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(3000);

  const context = page.context();
  const cookies = await context.cookies('https://www.crealitycloud.com');
  const cookieMap: Record<string, string> = {};
  for (const c of cookies) cookieMap[c.name] = c.value;
  const ua = await page.evaluate(() => navigator.userAgent);
  console.log('user-agent:', ua);

  const token = cookieMap['model_token'] ?? '';
  const uid = cookieMap['model_user_id'] ?? '';
  console.log('token:', mask(token), ' uid:', uid, ' cf_clearance:', mask(cookieMap['cf_clearance'] ?? ''));

  const now = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({ begin: now - 90 * 86400, end: now });
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');

  console.log('\n=== VERSUCH 1: direkter node-fetch, header-auth, mit cookies ===');
  try {
    const res = await fetch('https://www.crealitycloud.com/api/cxy/v2/task/checkinV2History', {
      method: 'POST',
      headers: {
        '__cxy_token_': token,
        '__cxy_uid_': uid,
        '__cxy_platform_': '2',
        '__cxy_app_id_': 'cxy-gen2',
        '__cxy_app_ver_': '7.0.0',
        '__cxy_app_ch_': '1',
        '__cxy_duid_': cookieMap['model_device_id'] ?? '',
        '__cxy_os_ver_': 'Windows 11',
        '__cxy_requestid_': crypto.randomUUID(),
        'accept': 'application/json, text/plain, */*',
        'content-type': 'application/json',
        'origin': 'https://www.crealitycloud.com',
        'cookie': cookieHeader,
        'user-agent': ua,
      },
      body,
    });
    const text = await res.text();
    console.log('status:', res.status, ' content-type:', res.headers.get('content-type'));
    console.log('body-anfang:', text.slice(0, 400));
  } catch (err) {
    console.log('fetch-fehler:', err instanceof Error ? err.message : err);
  }

  console.log('\n=== VERSUCH 2: fetch im browser-kontext (page.evaluate) ===');
  try {
    const result = await page.evaluate(async (args) => {
      const res = await fetch(args.url, {
        method: 'POST',
        headers: {
          '__cxy_token_': args.token,
          '__cxy_uid_': args.uid,
          '__cxy_platform_': '2',
          '__cxy_app_id_': 'cxy-gen2',
          '__cxy_app_ver_': '7.0.0',
          '__cxy_app_ch_': '1',
          '__cxy_duid_': args.duid,
          '__cxy_os_ver_': 'Windows 11',
          '__cxy_requestid_': crypto.randomUUID(),
          'content-type': 'application/json',
        },
        body: args.body,
      });
      const text = await res.text();
      return { status: res.status, contentType: res.headers.get('content-type') ?? '', text: text.slice(0, 600) };
    }, { url: 'https://www.crealitycloud.com/api/cxy/v2/task/checkinV2History', token, uid, duid: cookieMap['model_device_id'] ?? '', body });
    console.log('status:', result.status, ' content-type:', result.contentType);
    console.log('body-anfang:', result.text.slice(0, 400));
  } catch (err) {
    console.log('browser-fetch-fehler:', err instanceof Error ? err.message : err);
  }

  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((err) => { console.error('FEHLER:', err?.message ?? err); process.exit(1); });
