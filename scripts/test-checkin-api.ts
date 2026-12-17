/**
 * LIVE-BEWEIS: Der apiRequest-Flow „Täglicher Check-in (API)" durch die
 * echte runFlow-Engine — browserlos, mit Zielzustand-Verifizierung.
 *
 * Ablauf des Tests:
 *  1. Vorab direkte History-Abfrage (Serie + heute-Status vor dem Lauf)
 *  2. Flow durch die Engine laufen lassen (checkinV2 + History-Verifizierung)
 *  3. Danach Serie erneut lesen und mit der Vorab-Messung vergleichen
 *
 * Erfolgskriterien:
 *  - run.status === 'success'
 *  - die expect-Prüfung des Flows hat den heutigen UTC-Mitternachts-
 *    Timestamp in der History bestätigt (Engine-intern)
 *  - extrahierte Serie ist eine Zahl; sie ist entweder gleich geblieben
 *    (war heute schon eingecheckt) oder um genau 1 gestiegen
 *
 * Aufruf: node scripts/test-checkin-api.js   (Login per PROBE_LOGIN wählbar,
 * Standard user3250256259 — niemals HellBz3D/BellaPrints!)
 */
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { runFlow } from '../src/main/browser/flowRunner';
import { sessionManager } from '../src/main/browser/sessionManager';

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const logins = JSON.parse(fs.readFileSync(path.join(base, 'data', 'logins.json'), 'utf-8'));
const sites = JSON.parse(fs.readFileSync(path.join(base, 'data', 'sites.json'), 'utf-8'));
const site = sites[0];

const LOGIN_NAME = process.env.PROBE_LOGIN ?? 'user3250256259';

interface HistoryInfo {
  serie: number;
  todayDone: boolean;
  firstCheckinDay: number;
}

/** Liest die Check-in-History direkt (Referenzmessung neben der Engine) */
async function readHistory(loginId: string): Promise<HistoryInfo> {
  const snapshot = await sessionManager.readSessionData(site.id, loginId, site.baseUrl ?? 'https://www.crealitycloud.com');
  const cookieMap: Record<string, string> = {};
  for (const c of snapshot.cookies) cookieMap[c.name] = c.value;
  const token = cookieMap['model_token'] ?? '';
  const uid = cookieMap['model_user_id'] ?? '';
  if (!token || !uid) throw new Error('model_token/model_user_id nicht im Profil — Login abgelaufen?');
  const now = Math.floor(Date.now() / 1000);
  const cookieHeader = Object.entries(cookieMap).map(([k, v]) => `${k}=${v}`).join('; ');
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
      'content-type': 'application/json',
      'origin': 'https://www.crealitycloud.com',
      'cookie': cookieHeader,
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36',
    },
    body: JSON.stringify({ begin: now - 90 * 86400, end: now }),
  });
  const json = await res.json() as { result?: { continueDays?: number; checkinDays?: { checkinDay: number }[] } };
  const serie = json.result?.continueDays ?? -1;
  const firstCheckinDay = json.result?.checkinDays?.[0]?.checkinDay ?? 0;
  const todayUtc = Math.floor(Date.now() / 86400000) * 86400;
  return { serie, todayDone: firstCheckinDay >= todayUtc, firstCheckinDay };
}

async function main() {
  if (/hellbz|bella/i.test(LOGIN_NAME)) throw new Error('persoenliche logins tabu!');
  const login = logins.find((l: { name: string; id: string }) => l.name === LOGIN_NAME);
  if (!login) {
    console.log('login nicht gefunden. vorhanden:', logins.map((l: { name: string }) => l.name).join(', '));
    process.exit(1);
  }
  const flow = site.flows.find((f: { name: string }) => f.name === 'Täglicher Check-in (API)');
  if (!flow) throw new Error('flow „Täglicher Check-in (API)" nicht in sites.json — erst create-api-checkin-flow.cjs laufen lassen');

  console.log(`login: ${login.name}`);
  console.log(`flow: „${flow.name}" (${flow.steps.length} schritte)`);
  console.log(`heute-mitternacht-utc: ${Math.floor(Date.now() / 86400000) * 86400}\n`);

  console.log('--- vorab-messung (direkte history-abfrage) ---');
  const before = await readHistory(login.id);
  console.log(`serie vorher: ${before.serie}, heute schon erledigt: ${before.todayDone}, checkinDay[0]: ${before.firstCheckinDay}`);
  // Cache invalidieren, damit der Engine-Lauf frisch liest
  sessionManager.invalidateSessionData(site.id, login.id);

  console.log('\n--- engine-lauf: runFlow mit dem apiRequest-flow ---');
  const startedAt = Date.now();
  const run = await runFlow(null, site.id, flow, {
    autoSubmit: true,
    keepOpen: false,
    loginId: login.id,
    stepTimeoutMs: 20000,
  }, {
    onUpdate: () => undefined,
    requestInput: async () => '',
    waitForUserConfirm: async () => 'skip' as const,
  });
  const duration = ((Date.now() - startedAt) / 1000).toFixed(1);

  console.log(`\nendstatus: ${run.status} (${duration}s)`);
  for (const l of run.log) {
    console.log(`  [${l.status}] schritt ${l.stepIndex + 1} (${l.stepType}) ${l.message ?? ''} (${l.durationMs}ms)`);
  }
  if (run.errorMessage) console.log('fehler:', run.errorMessage.slice(0, 300));
  console.log('extrahierte werte:', JSON.stringify(run.captured ?? {}));

  console.log('\n--- nach-messung ---');
  const after = await readHistory(login.id);
  console.log(`serie nachher: ${after.serie}, heute erledigt: ${after.todayDone}, checkinDay[0]: ${after.firstCheckinDay}`);

  // ---- Bewertung ---------------------------------------------------------
  const problems: string[] = [];
  if (run.status !== 'success') problems.push(`run-status ist ${run.status}, nicht success`);
  if (!after.todayDone) problems.push('heute ist laut history NICHT eingecheckt — zielzustand verfehlt');
  const diff = after.serie - before.serie;
  if (before.todayDone) {
    if (diff !== 0) problems.push(`serie hat sich um ${diff} geändert, obwohl heute schon eingecheckt war (erwartet 0)`);
  } else {
    if (diff !== 1) problems.push(`serie ist um ${diff} gestiegen, erwartet genau +1 (frischer checkin)`);
  }
  const capturedSerie = Number(run.captured?.['serie']);
  if (!Number.isFinite(capturedSerie) || capturedSerie < 1) problems.push('extract „serie" fehlt oder ist unplausibel');
  if (LOGIN_NAME === 'user3250256259' && after.serie < 175) {
    problems.push(`serie ${after.serie} < 175 — referenz-account sollte mindestens 175 haben`);
  }

  console.log('\n=== ERGEBNIS ===');
  if (problems.length === 0) {
    console.log(`GRÜN: checkin-api-flow erfolgreich. serie ${before.serie} → ${after.serie}${before.todayDone ? ' (war heute schon erledigt)' : ' (frischer checkin!)'}`);
  } else {
    console.log('ROT:');
    for (const p of problems) console.log('  - ' + p);
  }

  await sessionManager.closeAll().catch(() => undefined);
  process.exit(problems.length === 0 ? 0 : 1);
}
main().catch((e) => { console.error('FEHLER:', e?.message ?? e); process.exit(1); });
