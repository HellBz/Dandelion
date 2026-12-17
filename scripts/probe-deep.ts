import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

function mask(value: unknown): string {
  if (typeof value !== 'string') return typeof value;
  if (!value) return '(leer)';
  if (value.length <= 8) return `…(${value.length})`;
  return `${value.slice(0, 4)}…${value.slice(-2)} (${value.length})`;
}

function walk(obj: unknown, prefix: string, depth: number): void {
  if (depth > 4 || obj === null || typeof obj !== 'object') return;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof v === 'string') {
      console.log(`  ${prefix}${k} = ${mask(v)}`);
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      console.log(`  ${prefix}${k} = ${v}`);
    } else if (v && typeof v === 'object') {
      console.log(`  ${prefix}${k}:`);
      walk(v, prefix + '  ', depth + 1);
    }
  }
}

async function main() {
  const login = logins.find((l: { name: string }) => l.name === 'user3250256259');
  const page = await sessionManager.getPage(site.id, login.id);
  await page.goto('https://www.crealitycloud.com/de/check-in', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(4500);

  const dump = await page.evaluate(() => {
    const grab = (key: string) => {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      try { return JSON.parse(raw); } catch { return raw; }
    };
    return {
      ccSessionInfo: grab('cc_session_info'),
      appConfig: grab('cxy-appConfig'),
      anid: localStorage.getItem('anid'),
    };
  });

  console.log('=== cc_session_info (voll, maskiert) ===');
  walk(dump.ccSessionInfo, '', 0);
  console.log('\n=== cxy-appConfig.data (keys) ===');
  if (dump.appConfig?.data) walk(dump.appConfig.data, '', 0);
  console.log('\nanid:', mask(dump.anid));

  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}
main().catch((err) => { console.error('FEHLER:', err?.message ?? err); process.exit(1); });
