/**
 * Session-Daten-Probe: Wo liegt das Creality-Token im Browser-Profil?
 *
 * Laedt crealitycloud.com mit einem userXXXX-Login HEADLESS und gibt aus:
 *  - ALLE localStorage-Keys (Werte maskiert: erste 4 + … + letzte 2 Zeichen)
 *  - alle relevanten Cookies (maskiert)
 *  - welche Keys token-/auth-typisch aussehen
 *
 * Liest NUR — schreibt nichts auf die Seite.
 * Bauen: esbuild mit --alias:electron=./scripts/electron-stub-real.js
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

function mask(value: string): string {
  if (!value) return '(leer)';
  if (value.length <= 8) return `…(${value.length} Zeichen)`;
  return `${value.slice(0, 4)}…${value.slice(-2)} (${value.length} Zeichen)`;
}

function looksTokeny(key: string, value: string): boolean {
  return /token|jwt|auth|secret|session|uid|ticket|sign/i.test(key) || /^[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/.test(value);
}

async function main() {
  const login = logins.find((l: { name: string }) => l.name === LOGIN_NAME);
  if (!login) {
    console.log('login nicht gefunden. vorhanden:', logins.map((l: { name: string }) => l.name).join(', '));
    process.exit(1);
  }
  if (/hellbz|bella/i.test(login.name)) throw new Error('persoenliche logins tabu');
  console.log(`probiere login: ${login.name} (${login.id})`);

  const page = await sessionManager.getPage(site.id, login.id);
  await page.goto('https://www.crealitycloud.com/de/check-in', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForTimeout(5000);
  console.log('url nach laden:', page.url());

  const storageDump = await page.evaluate(() => {
    const out: { key: string; value: string }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      out.push({ key, value: localStorage.getItem(key) ?? '' });
    }
    // sessionStorage auch interessant
    const session: { key: string; value: string }[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)!;
      session.push({ key, value: sessionStorage.getItem(key) ?? '' });
    }
    return { local: out, session };
  });

  console.log('\n=== localStorage ===');
  for (const entry of storageDump.local.sort((a, b) => a.key.localeCompare(b.key))) {
    const marker = looksTokeny(entry.key, entry.value) ? '  <<< TOKEN-KANDIDAT' : '';
    console.log(`  ${entry.key} = ${mask(entry.value)}${marker}`);
  }
  console.log(`\n=== sessionStorage (${storageDump.session.length} keys) ===`);
  for (const entry of storageDump.session) {
    console.log(`  ${entry.key} = ${mask(entry.value)}`);
  }

  const context = page.context();
  const cookies = await context.cookies('https://www.crealitycloud.com');
  console.log(`\n=== cookies (${cookies.length}) ===`);
  for (const cookie of cookies.sort((a, b) => a.name.localeCompare(b.name))) {
    const marker = looksTokeny(cookie.name, cookie.value) ? '  <<< TOKEN-KANDIDAT' : '';
    const expires = cookie.expires > 0 ? new Date(cookie.expires * 1000).toISOString().slice(0, 10) : 'session';
    console.log(`  ${cookie.name} = ${mask(cookie.value)}  [${cookie.domain}, expires ${expires}]${marker}`);
  }

  // Token-Kandidaten vertiefen: wenn ein localStorage-Wert JSON ist, die ersten Keys zeigen
  console.log('\n=== JSON-Strukturen in token-Kandidaten ===');
  for (const entry of storageDump.local) {
    if (!entry.value.startsWith('{') && !entry.value.startsWith('[')) continue;
    if (!/token|user|auth|cxy|account|login/i.test(entry.key)) continue;
    try {
      const parsed = JSON.parse(entry.value);
      const keys = typeof parsed === 'object' && parsed !== null ? Object.keys(parsed).slice(0, 25) : [];
      console.log(`  ${entry.key}: JSON mit keys: ${keys.join(', ')}`);
      // eine Ebene tiefer nach token-artigen Feldern suchen
      if (typeof parsed === 'object' && parsed !== null) {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && /token|uid|jwt/i.test(k)) {
            console.log(`    .${k} = ${mask(v)}  <<<`);
          }
        }
      }
    } catch { /* kein JSON */ }
  }

  await sessionManager.closeAll().catch(() => undefined);
  process.exit(0);
}

main().catch((err) => {
  console.error('FEHLER:', err?.message ?? err);
  process.exit(1);
});
