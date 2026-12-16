/**
 * End-to-End-Test der lokalen API + des MCP-Servers:
 *  - startet beide Server auf Test-Ports (14173/14174) im tmp-userData
 *  - prüft Auth (401 ohne Schlüssel), alle GET-Endpunkte, Fehlercodes
 *  - prüft den MCP-Handshake (initialize, tools/list, tools/call)
 *  - startet eine echte Veröffentlichung über POST /api/publish gegen eine
 *    data:-URL-Testseite — mit headless:true (testet den Headless-Modus gleich mit)
 *  - pollt /api/runs/<id> bis der Lauf durch ist und erwartet „success"
 *
 * Bauen (wie die anderen Tests, electron-stub wird eingebunden):
 *   npx esbuild scripts/test-api.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-api.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-api.js
 */
import { storage, newId } from '../src/main/storage';
import { saveSettings } from '../src/main/server/settings';
import { applyServerSettings, shutdownServers, getServerStatus } from '../src/main/server/serverManager';
import { sessionManager } from '../src/main/browser/sessionManager';
import '../src/main/api'; // registriert den Run-Executor für die Server-Schicht
import type { Dataset, Flow, PublishRun, Site } from '../src/shared/types';

const API_PORT = 14173;
const MCP_PORT = 14174;
const API_KEY = 'test-key-14173';
const API = `http://127.0.0.1:${API_PORT}`;
const MCP = `http://127.0.0.1:${MCP_PORT}/mcp`;

let passed = 0;
let failed = 0;

function expect(cond: boolean, name: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`);
  }
}

async function apiFetch(path: string, opts?: { method?: string; key?: string | null; body?: unknown }): Promise<{ status: number; json: unknown }> {
  const headers: Record<string, string> = {};
  if (opts?.key !== null) headers['x-api-key'] = opts?.key ?? API_KEY;
  if (opts?.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}${path}`, {
    method: opts?.method ?? 'GET',
    headers,
    body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* leer */ }
  return { status: res.status, json };
}

async function mcpCall(message: unknown, key?: string | null): Promise<{ status: number; json: unknown; rawLen: number }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key !== null) headers['x-api-key'] = key ?? API_KEY;
  const res = await fetch(MCP, { method: 'POST', headers, body: JSON.stringify(message) });
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* 202 leer */ }
  return { status: res.status, json, rawLen: text.length };
}

// ---------------------------------------------------------------------------
// Testseite + Daten
// ---------------------------------------------------------------------------

const TEST_PAGE = `
<!doctype html><html><head><meta charset="utf-8"><title>API-Test</title></head><body>
  <h1>Testformular</h1>
  <input id="title" placeholder="Titel eingeben" />
  <button id="save">Speichern</button>
  <div id="out"></div>
  <script>
    document.getElementById('save').onclick = () => {
      document.getElementById('out').textContent = 'Gespeichert: ' + document.getElementById('title').value;
    };
  </script>
</body></html>
`;

function seedData(): { site: Site; flow: Flow; dataset: Dataset } {
  const dataUrl = 'data:text/html;charset=utf-8,' + encodeURIComponent(TEST_PAGE);
  const now = new Date().toISOString();
  const flow: Flow = {
    id: newId(),
    name: 'API-Testablauf',
    startUrl: dataUrl,
    autoSubmit: true,
    steps: [
      {
        id: newId(),
        type: 'type',
        clearFirst: true,
        target: {
          strategies: [
            { kind: 'id', value: 'title', score: 90 },
            { kind: 'placeholder', value: 'Titel eingeben', score: 80 },
            { kind: 'css', value: '#title', score: 40 },
          ],
          tagName: 'INPUT',
        },
        source: { kind: 'datasetField', field: 'title' },
      },
      {
        id: newId(),
        type: 'click',
        target: {
          strategies: [
            { kind: 'id', value: 'save', score: 90 },
            { kind: 'text', value: 'Speichern', score: 80 },
          ],
          tagName: 'BUTTON',
        },
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
  const site: Site = {
    id: newId(),
    name: 'API-Testseite',
    baseUrl: 'http://localhost/',
    loginUrl: 'http://localhost/',
    createdAt: now,
    flows: [flow],
  };
  storage.saveSite(site);

  const dataset: Dataset = {
    id: newId(),
    title: 'API-Testmodell 42',
    description: '',
    tags: [],
    files: [],
    customFields: {},
    createdAt: now,
    updatedAt: now,
  };
  storage.saveDataset(dataset);
  return { site, flow, dataset };
}

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log('=== MultiFile API/MCP End-to-End-Test ===\n');

  // 1) Einstellungen: beide Server aktiv, Headless an, fester Testschlüssel
  saveSettings({
    apiEnabled: true,
    apiKey: API_KEY,
    apiPort: API_PORT,
    mcpEnabled: true,
    mcpPort: MCP_PORT,
    headless: true,
  });
  await applyServerSettings({
    apiEnabled: true,
    apiKey: API_KEY,
    apiPort: API_PORT,
    mcpEnabled: true,
    mcpPort: MCP_PORT,
    headless: true,
  });
  // kurz warten, bis beide Server horchen
  await new Promise((r) => setTimeout(r, 400));

  const status = getServerStatus();
  console.log('--- Server-Status ---');
  expect(status.api.running, 'API-Server läuft');
  expect(status.mcp.running, 'MCP-Server läuft');

  const { site, flow, dataset } = seedData();
  const defaultLogin = storage.ensureDefaultLogin(site.id)!;
  const secondLogin = storage.saveLogin({
    id: newId(),
    siteId: site.id,
    name: 'API Zweitlogin',
    createdAt: new Date().toISOString(),
    isDefault: false,
  });

  // 2) REST-API: Auth
  console.log('\n--- REST-API: Auth ---');
  const noKey = await apiFetch('/api/status', { key: null });
  expect(noKey.status === 401, 'GET /api/status ohne Schlüssel → 401');
  const wrongKey = await apiFetch('/api/status', { key: 'falscher-schluessel' });
  expect(wrongKey.status === 401, 'GET /api/status mit falschem Schlüssel → 401');

  // 3) REST-API: Endpunkte
  console.log('\n--- REST-API: Endpunkte ---');
  const st = await apiFetch('/api/status');
  expect(st.status === 200, 'GET /api/status → 200');
  const stJson = st.json as { server?: string; endpoints?: unknown[] };
  expect(stJson.server === 'multifile-api', 'Status meldet multifile-api');
  expect(Array.isArray(stJson.endpoints) && stJson.endpoints.length >= 6, 'Status listet Endpunkte');

  const sites = await apiFetch('/api/sites');
  const sitesArr = sites.json as { id: string }[];
  expect(sites.status === 200 && Array.isArray(sitesArr), 'GET /api/sites → 200 Array');
  expect(sitesArr.some((s) => s.id === site.id), 'Testseite ist in /api/sites');

  const datasets = await apiFetch('/api/datasets');
  const dsArr = datasets.json as { id: string }[];
  expect(datasets.status === 200 && dsArr.some((d) => d.id === dataset.id), 'Test-Eintrag ist in /api/datasets');

  const forms = await apiFetch('/api/forms');
  expect(forms.status === 200 && Array.isArray(forms.json), 'GET /api/forms → 200 Array');

  const logins = await apiFetch('/api/logins');
  const loginArr = logins.json as { id: string; siteId: string; isDefault?: boolean }[];
  expect(logins.status === 200 && loginArr.some((l) => l.id === defaultLogin.id), 'GET /api/logins enthält den Standard-Login');
  const filteredLogins = await apiFetch(`/api/logins?siteId=${site.id}`);
  const filteredArr = filteredLogins.json as { id: string; siteId: string }[];
  expect(filteredLogins.status === 200 && filteredArr.length === 2 && filteredArr.every((l) => l.siteId === site.id), 'GET /api/logins?siteId filtert korrekt');
  expect(filteredArr.some((l) => l.id === secondLogin.id), 'zweiter Login ist über REST sichtbar');

  const unknown = await apiFetch('/api/gibtsnicht');
  expect(unknown.status === 404, 'unbekannter Endpunkt → 404');
  const unknownJson = unknown.json as { error?: string };
  expect(typeof unknownJson.error === 'string', 'Fehler kommt als { error }');

  // 4) REST-API: Publish-Validierung
  console.log('\n--- REST-API: Publish-Validierung ---');
  const badDs = await apiFetch('/api/publish', { method: 'POST', body: { datasetId: 'gibts-nicht', siteIds: [site.id] } });
  expect(badDs.status === 404, 'publish mit unbekanntem datasetId → 404');
  const badSite = await apiFetch('/api/publish', { method: 'POST', body: { datasetId: dataset.id, siteIds: ['gibts-nicht'] } });
  expect(badSite.status === 404, 'publish mit unbekannter siteId → 404');
  const noSites = await apiFetch('/api/publish', { method: 'POST', body: { datasetId: dataset.id, siteIds: [] } });
  expect(noSites.status === 400, 'publish mit leeren siteIds → 400');
  const badBody = await apiFetch('/api/publish', { method: 'POST', body: { siteIds: [site.id] } });
  expect(badBody.status === 400, 'publish ohne datasetId → 400');
  const badLoginShape = await apiFetch('/api/publish', { method: 'POST', body: { datasetId: dataset.id, siteIds: [site.id], loginIds: { [site.id]: [] } } });
  expect(badLoginShape.status === 400, 'publish mit leerem loginIds-Array → 400');
  const unknownLogin = await apiFetch('/api/publish', { method: 'POST', body: { datasetId: dataset.id, siteIds: [site.id], loginIds: { [site.id]: newId() } } });
  expect(unknownLogin.status === 404, 'publish mit unbekanntem Login → 404');
  const badAllLogins = await apiFetch('/api/publish', { method: 'POST', body: { datasetId: dataset.id, siteIds: [site.id], allLogins: 'ja' } });
  expect(badAllLogins.status === 400, 'publish mit nicht-boolean allLogins → 400');

  // 5) REST-API: echte Veröffentlichung (headless!)
  console.log('\n--- REST-API: echte Veröffentlichung (headless) ---');
  const pub = await apiFetch('/api/publish', { method: 'POST', body: { datasetId: dataset.id, siteIds: [site.id], loginIds: { [site.id]: secondLogin.id } } });
  expect(pub.status === 202, 'POST /api/publish → 202');
  const pubJson = pub.json as { planned?: { siteId: string; flowId: string; loginId?: string; loginName?: string }[]; datasetTitle?: string };
  expect(pubJson.planned?.length === 1 && pubJson.planned[0].siteId === site.id, 'Antwort enthält geplanten Lauf');
  expect(pubJson.planned?.[0]?.flowId === flow.id, 'geplanter Lauf nutzt ersten Ablauf der Seite');
  expect(pubJson.planned?.[0]?.loginId === secondLogin.id && pubJson.planned?.[0]?.loginName === secondLogin.name, 'geplanter Lauf nutzt den explizit gewählten Login');

  // warten, bis der Lauf in /api/runs erscheint
  let run: PublishRun | undefined;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const runs = await apiFetch('/api/runs');
    const arr = runs.json as PublishRun[];
    run = arr.find((r) => r.datasetId === dataset.id && r.siteId === site.id);
    if (run) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  expect(!!run, 'Lauf erscheint in GET /api/runs');

  if (run) {
    const detail = await apiFetch(`/api/runs/${run.id}`);
    expect(detail.status === 200, 'GET /api/runs/<id> → 200');

    // bis zum Ende pollen
    let finalRun: PublishRun | undefined;
    const endDeadline = Date.now() + 60_000;
    while (Date.now() < endDeadline) {
      const r = await apiFetch(`/api/runs/${run!.id}`);
      finalRun = r.json as PublishRun;
      if (finalRun && finalRun.status !== 'running' && finalRun.status !== 'pending' && finalRun.status !== 'waiting_user') break;
      await new Promise((res) => setTimeout(res, 800));
    }
    expect(finalRun?.status === 'success', `Lauf endet mit success (war: ${finalRun?.status}${finalRun?.errorMessage ? ', ' + finalRun.errorMessage : ''})`);
    expect(finalRun?.loginId === secondLogin.id && finalRun?.loginName === secondLogin.name, 'Run speichert gewählte Login-ID und Login-Namen');
    expect((finalRun?.log.length ?? 0) >= 2, 'Lauf hat Log-Einträge');
    const typeEntry = finalRun?.log.find((l) => l.stepType === 'type');
    expect(typeEntry?.status === 'ok', 'type-Schritt gelaufen (headless Tastatureingabe funktioniert)');
  }

  const missingRun = await apiFetch(`/api/runs/${newId()}`);
  expect(missingRun.status === 404, 'GET /api/runs/<unbekannt> → 404');

  // 6) MCP-Server
  console.log('\n--- MCP-Server ---');
  const mcpNoKey = await mcpCall({ jsonrpc: '2.0', id: 1, method: 'ping' }, null);
  expect(mcpNoKey.status === 401, 'MCP ohne Schlüssel → 401');

  const init = await mcpCall({
    jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } },
  });
  const initResult = (init.json as { result?: { protocolVersion?: string; serverInfo?: { name?: string }; capabilities?: { tools?: unknown } } });
  expect(init.status === 200 && initResult.result?.serverInfo?.name === 'multifile', 'initialize → serverInfo multifile');
  expect(initResult.result?.protocolVersion === '2025-03-26', 'initialize echo’ed Client-Protokollversion');
  expect(!!initResult.result?.capabilities?.tools, 'initialize meldet tools-Capability');

  const notif = await mcpCall({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect(notif.status === 202 && notif.rawLen === 0, 'notification → 202 ohne Body');

  const toolsList = await mcpCall({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  const tools = (toolsList.json as { result?: { tools?: { name: string; inputSchema?: unknown }[] } })?.result?.tools;
  expect(Array.isArray(tools) && tools.length === 4, 'tools/list → 4 Werkzeuge');
  const toolNames = (tools ?? []).map((t) => t.name).sort().join(',');
  expect(toolNames === 'get_run_status,list_datasets,list_sites,publish_model', `Werkzeugnamen korrekt (${toolNames})`);

  const callSites = await mcpCall({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_sites', arguments: {} } });
  const callResult = (callSites.json as { result?: { content?: { type: string; text: string }[] } })?.result;
  const sitesText = callResult?.content?.[0]?.text ?? '';
  expect(sitesText.includes(site.id), 'tools/call list_sites enthält Testseite');
  expect(sitesText.includes(secondLogin.id) && sitesText.includes('API Zweitlogin'), 'tools/call list_sites enthält Logins der Seite');

  const callDs = await mcpCall({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_datasets', arguments: {} } });
  const dsText = ((callDs.json as { result?: { content?: { text: string }[] } })?.result?.content?.[0]?.text) ?? '';
  expect(dsText.includes('API-Testmodell 42'), 'tools/call list_datasets enthält Testmodell');

  if (run) {
    const callRun = await mcpCall({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_run_status', arguments: { runId: run.id } } });
    const runText = ((callRun.json as { result?: { content?: { text: string }[] } })?.result?.content?.[0]?.text) ?? '';
    expect(runText.includes('"status"') && runText.includes('success'), 'tools/call get_run_status zeigt success');
  }

  const badMcpLogin = await mcpCall({ jsonrpc: '2.0', id: 55, method: 'tools/call', params: { name: 'publish_model', arguments: { datasetId: dataset.id, siteIds: [site.id], loginIds: { [site.id]: newId() } } } });
  const badMcpText = ((badMcpLogin.json as { result?: { content?: { text: string }[] } })?.result?.content?.[0]?.text) ?? '';
  expect(badMcpText.includes('Login nicht gefunden'), 'MCP publish_model meldet unbekannten Login als Fehler');

  const badTool = await mcpCall({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'gibtsnicht' } });
  const badErr = (badTool.json as { error?: { code?: number } })?.error;
  expect(badErr?.code === -32602, 'unbekanntes Werkzeug → JSON-RPC invalid params (-32602)');

  const badMethod = await mcpCall({ jsonrpc: '2.0', id: 7, method: 'gibtsnicht' });
  const badMethodErr = (badMethod.json as { error?: { code?: number } })?.error;
  expect(badMethodErr?.code === -32601, 'unbekannte Methode → JSON-RPC method not found (-32601)');

  const wrongPath = await fetch(`http://127.0.0.1:${MCP_PORT}/falsch`, {
    method: 'POST', headers: { 'x-api-key': API_KEY }, body: '{}',
  });
  expect(wrongPath.status === 404, 'falscher Pfad → 404');

  const getMcp = await fetch(MCP, { headers: { 'x-api-key': API_KEY } });
  expect(getMcp.status === 405, 'GET /mcp → 405 (kein SSE in Minimalimplementierung)');

  const bearer = await fetch(MCP, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'ping' }),
  });
  expect(bearer.status === 200, 'Bearer-Auth alternativ akzeptiert');

  const batch = await mcpCall([
    { jsonrpc: '2.0', id: 10, method: 'ping' },
    { jsonrpc: '2.0', id: 11, method: 'tools/list' },
  ]);
  expect(Array.isArray(batch.json) && (batch.json as unknown[]).length === 2, 'JSON-RPC Batch funktioniert');

  // 7) Live-Neustart bei Portwechsel
  console.log('\n--- Live-Neustart ---');
  const NEW_PORT = 14175;
  saveSettings({
    apiEnabled: true, apiKey: API_KEY, apiPort: NEW_PORT,
    mcpEnabled: true, mcpPort: MCP_PORT, headless: true,
  });
  await applyServerSettings({
    apiEnabled: true, apiKey: API_KEY, apiPort: NEW_PORT,
    mcpEnabled: true, mcpPort: MCP_PORT, headless: true,
  });
  await new Promise((r) => setTimeout(r, 500));
  let moved = false;
  try {
    const res = await fetch(`http://127.0.0.1:${NEW_PORT}/api/status`, { headers: { 'x-api-key': API_KEY } });
    moved = res.status === 200;
  } catch { /* nicht erreichbar */ }
  expect(moved, 'API-Server läuft nach Portwechsel auf neuem Port');
  let oldGone = false;
  try {
    await fetch(`http://127.0.0.1:${API_PORT}/api/status`, { headers: { 'x-api-key': API_KEY }, signal: AbortSignal.timeout(1500) });
  } catch {
    oldGone = true;
  }
  expect(oldGone, 'alter Port ist nach Wechsel geschlossen');

  // Deaktivieren stoppt den Server
  await applyServerSettings({
    apiEnabled: false, apiKey: API_KEY, apiPort: NEW_PORT,
    mcpEnabled: true, mcpPort: MCP_PORT, headless: true,
  });
  await new Promise((r) => setTimeout(r, 500));
  let stopped = false;
  try {
    await fetch(`http://127.0.0.1:${NEW_PORT}/api/status`, { headers: { 'x-api-key': API_KEY }, signal: AbortSignal.timeout(1500) });
  } catch {
    stopped = true;
  }
  expect(stopped, 'Deaktivieren stoppt den API-Server live');

  // 8) Aufräumen
  await shutdownServers();
  await sessionManager.closeAll().catch(() => undefined);

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Test abgestürzt:', err);
  process.exit(1);
});
