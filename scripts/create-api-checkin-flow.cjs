/**
 * Legt den Flow „Täglicher Check-in (API)" in den Produktivdaten an
 * (idempotent — bei vorhandenem Flow wird er aktualisiert).
 *
 * Design: Zielzustand-Prüfung statt Aktions-Prüfung —
 *  Schritt 1 (checkinV2) loest den Check-in aus, ohne harte Erwartung:
 *    ein erneuter Lauf am selben Tag ist KEIN Fehler.
 *  Schritt 2 (checkinV2History) verifiziert, dass der neueste Eintrag
 *    exakt der heutige UTC-Mitternachts-Timestamp ist — egal ob der
 *    Check-in eben oder schon frueher passiert ist. Schlaegt die Auth
 *    fehl, ist heute nicht eingecheckt und der Schritt scheitert rot.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const base = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
const sitesPath = path.join(base, 'data', 'sites.json');

const HEADERS = {
  '__cxy_token_': '{{cookie.model_token}}',
  '__cxy_uid_': '{{cookie.model_user_id}}',
  '__cxy_platform_': '2',
  '__cxy_app_id_': 'cxy-gen2',
  '__cxy_app_ver_': '7.0.0',
  '__cxy_app_ch_': '1',
  '__cxy_os_ver_': 'Windows 11',
  '__cxy_requestid_': '{{uuid}}',
  'content-type': 'application/json',
  'origin': 'https://www.crealitycloud.com',
};

const steps = [
  {
    id: crypto.randomUUID(),
    type: 'apiRequest',
    method: 'POST',
    url: 'https://www.crealitycloud.com/api/cxy/v2/task/checkinV2',
    headers: { ...HEADERS },
    bodyTemplate: '{}',
    extract: [{ key: 'msg', jsonPath: 'msg' }],
    disabled: false,
  },
  {
    id: crypto.randomUUID(),
    type: 'apiRequest',
    method: 'POST',
    url: 'https://www.crealitycloud.com/api/cxy/v2/task/checkinV2History',
    headers: { ...HEADERS },
    bodyTemplate: '{"begin": {{unixtimeMinus90d}}, "end": {{unixtime}}}',
    expect: { jsonPath: 'result.checkinDays[0].checkinDay', equals: '{{unixtimeTodayUtc}}' },
    extract: [{ key: 'serie', jsonPath: 'result.continueDays' }],
    disabled: false,
  },
];

const sites = JSON.parse(fs.readFileSync(sitesPath, 'utf-8'));
const site = sites[0];
const backup = sitesPath + '.bak-' + Date.now();
fs.writeFileSync(backup, JSON.stringify(sites, null, 2), 'utf-8');
console.log('backup:', backup);

const existing = site.flows.find((f) => f.name === 'Täglicher Check-in (API)');
if (existing) {
  existing.steps = steps;
  existing.updatedAt = new Date().toISOString();
  console.log('flow aktualisiert:', existing.id);
} else {
  const now = new Date().toISOString();
  site.flows.push({
    id: crypto.randomUUID(),
    name: 'Täglicher Check-in (API)',
    startUrl: 'https://www.crealitycloud.com/de/check-in',
    steps,
    autoSubmit: true,
    createdAt: now,
    updatedAt: now,
  });
  console.log('flow neu angelegt');
}

fs.writeFileSync(sitesPath, JSON.stringify(sites, null, 2), 'utf-8');
console.log('sites.json gespeichert — flows jetzt:', site.flows.map((f) => f.name).join(' | '));
