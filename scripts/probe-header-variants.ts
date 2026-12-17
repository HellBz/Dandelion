/**
 * Probe: Welche __cxy_*-Header braucht die Creality-API wirklich?
 * Testet checkinV2History (NUR LESEN) mit reduzierten Header-Sets.
 * Ergebnis entscheidet, ob __cxy_duid_ im Flow Pflicht ist oder entfallen kann.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

async function tryVariant(label: string, cookieMap: Record<string, string>, headerKeys: string[]): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const allHeaders: Record<string, string> = {
    '__cxy_token_': cookieMap['model_token'] ?? '',
    '__cxy_uid_': cookieMap['model_user_id'] ?? '',
    '__cxy_platform_': '2',
    '__cxy_app_id_': 'cxy-gen2',
    '__cxy_app_ver_': '7.0.0',
    '__cxy_app_ch_': '1',
    '__cxy_duid_': cookieMap['model_device_id'] ?? '',
    '__cxy_os_ver_': 'Windows 11',
    '__cxy_requestid_': crypto.randomUUID(),
  };
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  for (const key of headerKeys) headers[key] = allHeaders[key];
  try {
    const res = await fetch('https://www.crealitycloud.com/api/cxy/v2/task/checkinV2History', {
      method: 'POST',
      headers,
      body: JSON.stringify({ begin: now - 90 * 86400, end: now }),
    });
    const json = await res.json().catch(() => null) as { code?: number; msg?: string; result?: { continueDays?: number } } | null;
    const serie = json?.result?.continueDays;
    console.log(`${label}: HTTP ${res.status}, code=${json?.code}, msg=${json?.msg}, serie=${serie ?? '-'}`);
  } catch (err) {
    console.log(`${label}: fetch-fehler ${err instanceof Error ? err.message : err}`);
  }
}

async function main() {
  const login = logins.find((l: { name: string }) => l.name === 'user3250256259');
  const snapshot = await sessionManager.readSessionData(site.id, login.id, site.baseUrl);
  const cookieMap: Record<string, string> = {};
  for (const c of snapshot.cookies) cookieMap[c.name] = c.value;

  const ALL = ['__cxy_token_', '__cxy_uid_', '__cxy_platform_', '__cxy_app_id_', '__cxy_app_ver_', '__cxy_app_ch_', '__cxy_duid_', '__cxy_os_ver_', '__cxy_requestid_'];
  await tryVariant('alle header          ', cookieMap, ALL);
  await tryVariant('ohne duid            ', cookieMap, ALL.filter((k) => k !== '__cxy_duid_'));
  await tryVariant('ohne duid+os+ch+ver  ', cookieMap, ALL.filter((k) => !['__cxy_duid_', '__cxy_os_ver_', '__cxy_app_ch_', '__cxy_app_ver_'].includes(k)));
  await tryVariant('nur token+uid        ', cookieMap, ['__cxy_token_', '__cxy_uid_']);
  await tryVariant('ohne token (negativ) ', cookieMap, ALL.filter((k) => k !== '__cxy_token_'));

  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((e) => { console.error('FEHLER:', e?.message ?? e); process.exit(1); });
