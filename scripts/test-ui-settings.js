/**
 * UI-Test der Einstellungen-Seite (Playwright Electron, echte App):
 *  - öffnet „Einstellungen", aktiviert die lokale API per Klick auf den Schalter
 *  - prüft: Schlüssel wird angezeigt + der Server antwortet live auf localhost
 *  - aktiviert den MCP-Server und ruft tools/list über HTTP ab
 *  - aktiviert den Headless-Schalter und prüft die Persistenz in settings.json
 *  - räumt auf: schaltet alles wieder aus und prüft, dass die Server stoppen
 *
 * Nutzt die echte userData-Installation (%APPDATA%/multifile) — das einzige
 * veränderte Objekt ist data/settings.json, das zuvor nicht existierte.
 *
 * Aufruf: node scripts/test-ui-settings.js
 */

// WICHTIG: sonst startet Electron als reines Node!
delete process.env.ELECTRON_RUN_AS_NODE;

const path = require('path');
const fs = require('fs');
const os = require('os');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const SETTINGS_FILE = path.join(os.homedir(), 'AppData', 'Roaming', 'multifile', 'data', 'settings.json');

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiGet(port, key) {
  const res = await fetch(`http://127.0.0.1:${port}/api/status`, { headers: { 'x-api-key': key } });
  return res.status;
}

async function main() {
  console.log('=== UI-Test: Einstellungen / lokale API + MCP (echte App) ===\n');

  const app = await _electron.launch({ args: [path.join(ROOT, '.')], executablePath: electronPath, timeout: 30_000 });
  const win = await app.firstWindow();
  win.on('pageerror', (err) => console.log('  [pageerror]', String(err).slice(0, 200)));
  await win.waitForLoadState('domcontentloaded');
  await sleep(1500);

  // 1) Navigation: Einstellungen vorhanden und vorletzter Eintrag vor „Hilfe"
  const navLabels = await win.locator('.nav-item').allTextContents();
  const settingsIdx = navLabels.findIndex((t) => t.includes('Einstellungen'));
  const docsIdx = navLabels.findIndex((t) => t.includes('Hilfe'));
  check('Navigationspunkt „Einstellungen" vorhanden', settingsIdx >= 0, navLabels.join('|'));
  check('„Einstellungen" steht direkt über „Hilfe"', settingsIdx >= 0 && docsIdx === settingsIdx + 1);

  await win.locator('.nav-item', { hasText: 'Einstellungen' }).click();
  await sleep(700);
  await win.screenshot({ path: path.join(SHOTS, 'settings-01-ausgang.png') });

  // 2) API aktivieren
  const apiToggle = win.locator('button[role="switch"][aria-label="Lokale API aktivieren"]');
  check('API-Schalter sichtbar', (await apiToggle.count()) === 1);
  await apiToggle.click();
  await sleep(1500);
  await win.screenshot({ path: path.join(SHOTS, 'settings-02-api-an.png') });

  // Schlüssel im UI?
  const keyInput = win.locator('input.input.mono[readonly]');
  const keyValue = await keyInput.inputValue().catch(() => '');
  const uuidLike = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(keyValue);
  check('API-Schlüssel wird als UUID angezeigt', uuidLike, keyValue.slice(0, 18) + '…');

  // Server live erreichbar?
  let apiStatus = 0;
  try { apiStatus = await apiGet(4173, keyValue); } catch { /* nicht erreichbar */ }
  check('API-Server antwortet live auf 127.0.0.1:4173', apiStatus === 200, `HTTP ${apiStatus}`);

  // ohne Schlüssel → 401?
  let unauth = 0;
  try {
    const res = await fetch('http://127.0.0.1:4173/api/status');
    unauth = res.status;
  } catch { /* nicht erreichbar */ }
  check('API verlangt den Schlüssel (401 ohne)', unauth === 401, `HTTP ${unauth}`);

  // Status-Badge im UI?
  const badgeText = await win.locator('.badge').allTextContents();
  check('UI zeigt „läuft auf Port 4173"', badgeText.some((t) => t.includes('läuft auf Port 4173')), badgeText.join('|'));

  // 3) MCP aktivieren
  const mcpToggle = win.locator('button[role="switch"][aria-label="MCP-Server aktivieren"]');
  await mcpToggle.click();
  await sleep(1500);

  let mcpOk = false;
  let toolCount = 0;
  try {
    const res = await fetch('http://127.0.0.1:4174/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': keyValue },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    const json = await res.json();
    toolCount = json?.result?.tools?.length ?? 0;
    mcpOk = res.status === 200 && toolCount === 4;
  } catch { /* nicht erreichbar */ }
  check('MCP-Server antwortet live, tools/list mit 4 Werkzeugen', mcpOk, `tools: ${toolCount}`);
  await win.screenshot({ path: path.join(SHOTS, 'settings-03-mcp-an.png') });

  // 4) Headless-Schalter
  const headlessToggle = win.locator('button[role="switch"][aria-label="Browser im Hintergrund ausführen"]');
  check('Headless-Schalter sichtbar', (await headlessToggle.count()) === 1);
  await headlessToggle.click();
  await sleep(900);

  // Persistenz in settings.json prüfen
  let persisted = {};
  try { persisted = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8')); } catch { /* nicht da */ }
  check(
    'settings.json persistiert apiEnabled/mcpEnabled/headless',
    persisted.apiEnabled === true && persisted.mcpEnabled === true && persisted.headless === true,
    JSON.stringify(persisted),
  );

  // 5) Aufräumen: alles wieder ausschalten
  await apiToggle.click();
  await sleep(900);
  await mcpToggle.click();
  await sleep(900);
  await headlessToggle.click();
  await sleep(900);

  let apiGone = false;
  try {
    await fetch('http://127.0.0.1:4173/api/status', { signal: AbortSignal.timeout(1200) });
  } catch {
    apiGone = true;
  }
  check('API-Server stoppt live nach dem Deaktivieren', apiGone);
  let mcpGone = false;
  try {
    await fetch('http://127.0.0.1:4174/mcp', { method: 'POST', signal: AbortSignal.timeout(1200) });
  } catch {
    mcpGone = true;
  }
  check('MCP-Server stoppt live nach dem Deaktivieren', mcpGone);

  let final = {};
  try { final = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8')); } catch { /* nicht da */ }
  check(
    'Aufräumen: alles wieder deaktiviert persistiert',
    final.apiEnabled === false && final.mcpEnabled === false && final.headless === false,
  );
  await win.screenshot({ path: path.join(SHOTS, 'settings-04-aufgeraeumt.png') });

  await app.close().catch(() => undefined);

  const failedCount = results.filter((r) => !r.ok).length;
  console.log(`\n=== Ergebnis: ${results.length - failedCount}/${results.length} bestanden ===`);
  process.exit(failedCount === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('UI-Test abgestürzt:', err);
  process.exit(1);
});
