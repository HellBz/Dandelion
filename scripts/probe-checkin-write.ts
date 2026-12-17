/**
 * Einmaliger Schreib-Test: checkinV2 bei bereits erfolgtem heutigem Check-in.
 * Auftrag von Stefan: Erfolg = msg ok ODER already-Indikator.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

async function main() {
  const login = logins.find((l: { name: string }) => l.name === 'user3250256259');
  const page = await sessionManager.getPage(site.id, login.id);
  await page.goto('https://www.crealitycloud.com/de/check-in', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(2500);

  const context = page.context();
  const cookies = await context.cookies('https://www.crealitycloud.com');
  const cm: Record<string, string> = {};
  for (const c of cookies) cm[c.name] = c.value;
  const ua = await page.evaluate(() => navigator.userAgent);
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');

  const headers: Record<string, string> = {
    '__cxy_token_': cm['model_token'] ?? '',
    '__cxy_uid_': cm['model_user_id'] ?? '',
    '__cxy_platform_': '2',
    '__cxy_app_id_': 'cxy-gen2',
    '__cxy_app_ver_': '7.0.0',
    '__cxy_app_ch_': '1',
    '__cxy_duid_': cm['model_device_id'] ?? '',
    '__cxy_os_ver_': 'Windows 11',
    'accept': 'application/json, text/plain, */*',
    'content-type': 'application/json',
    'origin': 'https://www.crealitycloud.com',
    'cookie': cookieHeader,
    'user-agent': ua,
  };

  console.log('=== history voll (struktur) ===');
  const now = Math.floor(Date.now() / 1000);
  const hRes = await fetch('https://www.crealitycloud.com/api/cxy/v2/task/checkinV2History', {
    method: 'POST',
    headers: { ...headers, '__cxy_requestid_': crypto.randomUUID() },
    body: JSON.stringify({ begin: now - 90 * 86400, end: now }),
  });
  const hJson = await hRes.json() as Record<string, unknown>;
  // vollstaendige struktur ohne die langen reward-listen
  const result = hJson.result as Record<string, unknown> | undefined;
  if (result) {
    console.log('result-top-level-keys:', Object.keys(result).join(', '));
    console.log('continueDays:', JSON.stringify(result.continueDays));
    console.log('checkinDays[0]:', JSON.stringify((result.checkinDays as unknown[])?.[0]).slice(0, 300));
    const arr = result.checkinDays as { checkinDay: number }[] | undefined;
    console.log('anzahl checkinDays:', arr?.length, ' heute-mitternacht-utc:', Math.floor(Date.now() / 86400000) * 86400);
  }
  console.log('msg:', hJson.msg, 'code:', hJson.code);

  console.log('\n=== checkinV2 schreib-test (heute bereits eingecheckt) ===');
  const cRes = await fetch('https://www.crealitycloud.com/api/cxy/v2/task/checkinV2', {
    method: 'POST',
    headers: { ...headers, '__cxy_requestid_': crypto.randomUUID() },
    body: '{}',
  });
  const cText = await cRes.text();
  console.log('status:', cRes.status);
  console.log('body:', cText.slice(0, 500));

  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((err) => { console.error('FEHLER:', err?.message ?? err); process.exit(1); });
