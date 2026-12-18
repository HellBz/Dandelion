/**
 * Verifikation der Push-Benachrichtigungen (src/main/notifier.ts + Einbindung).
 * Ein lokaler HTTP-Mockserver nimmt die Webhooks entgegen; der Test prüft
 * URL-Pfade, Header und Bodys der Telegram-/ntfy-/Discord-Payloads, das
 * Ereignis-Gating (onSuccess/onFailure), den Disabled-Fall, Fehlerrobustheit
 * und die End-to-End-Einbindung über apiImpl.runFlow (browserlos per
 * apiRequest-Ablauf) inklusive Testlauf-Ausnahme.
 *
 * Bauen:
 *   npx esbuild scripts/test-notifier.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-notifier.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-notifier.js
 */
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import type { AddressInfo } from 'net';
import type { AppSettings, Flow, NotificationSettings, Site, Step } from '../src/shared/types';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import type * as NotifierModule from '../src/main/notifier';
import type * as SettingsModule from '../src/main/server/settings';
import type * as StorageModule from '../src/main/storage';
import type * as ApiModule from '../src/main/api';

let passed = 0;
let failed = 0;
function expect(condition: boolean, name: string): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`);
  }
}
async function expectRejects(fn: () => Promise<unknown>, name: string): Promise<void> {
  try {
    await fn();
    expect(false, name);
  } catch {
    expect(true, name);
  }
}

// ---------------------------------------------------------------------------
// HTTP-Mockserver: nimmt alle Webhooks entgegen und zeichnet sie auf
// ---------------------------------------------------------------------------

interface RecordedRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: string;
}

interface MockServer {
  url: string;
  requests: RecordedRequest[];
  close(): Promise<void>;
}

async function startMockServer(): Promise<MockServer> {
  const requests: RecordedRequest[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      requests.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers, body });
      const url = req.url ?? '';
      if (url === '/hang') {
        // bewusst niemals antworten — der Client-Timeout muss retten
        return;
      }
      if (url.startsWith('/fail500')) {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'kaputt' }));
        return;
      }
      if (url === '/flow-ok') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ result: { state: 'published' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

function findRequest(server: MockServer, urlPart: string): RecordedRequest | undefined {
  return server.requests.find((request) => request.url.includes(urlPart));
}

async function waitForRequest(server: MockServer, urlPart: string, timeoutMs = 5000): Promise<RecordedRequest | undefined> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const hit = findRequest(server, urlPart);
    if (hit) return hit;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return undefined;
}

/** Wartet, bis mindestens `count` passende Requests eingegangen sind, und gibt den neuesten zurück */
async function waitForRequestCount(
  server: MockServer,
  urlPart: string,
  count: number,
  timeoutMs = 5000,
): Promise<RecordedRequest | undefined> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const hits = server.requests.filter((request) => request.url.includes(urlPart));
    if (hits.length >= count) return hits[hits.length - 1];
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return undefined;
}

function countRequests(server: MockServer, urlPart: string): number {
  return server.requests.filter((request) => request.url.includes(urlPart)).length;
}

function notificationsFixture(mock: MockServer): NotificationSettings {
  return {
    onFailure: true,
    onSuccess: false,
    telegram: { enabled: true, botToken: 'TESTTOKEN', chatId: '424242' },
    ntfy: { enabled: true, server: mock.url, topic: 'mein-topic', token: 'ntfy-geheim' },
    discord: { enabled: true, webhookUrl: `${mock.url}/discord-webhook` },
    custom: { enabled: false, url: '', method: 'POST' },
  };
}

function settingsWith(notifications: NotificationSettings): AppSettings {
  return { ...DEFAULT_SETTINGS, notifications };
}

/**
 * Simuliert bewusst schlampige Teil-Patches fremder Aufrufer (handeditiertes
 * JSON, ältere Clients): Der Cast steht für "absichtlich unvollständig" —
 * genau diese Fälle muss der Deep-Merge in updateSettings abfedern.
 */
function sloppyPatch(notifications: unknown): Partial<AppSettings> {
  return { notifications } as Partial<AppSettings>;
}

function apiFlow(id: string, startUrl: string, steps: Step[], name: string): Flow {
  const now = new Date().toISOString();
  return { id, name, startUrl, steps, autoSubmit: true, createdAt: now, updatedAt: now };
}

async function main(): Promise<void> {
  console.log('=== MultiPublish Benachrichtigungs-Test ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-notifier-test-'));
  process.env.MF_TEST_USERDATA = path.join(root, 'userdata');

  const mock = await startMockServer();
  // Erst nach dem Mockserver-Start: die Telegram-Basis zeigt auf den Mock.
  process.env.MF_TELEGRAM_API_BASE = mock.url;

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const notifier = require('../src/main/notifier') as typeof NotifierModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { storage, newId } = require('../src/main/storage') as typeof StorageModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { saveSettings, loadSettings, updateSettings } = require('../src/main/server/settings') as typeof SettingsModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { apiImpl } = require('../src/main/api') as typeof ApiModule;

  try {
    // ------------------------------------------------------------------
    console.log('--- Nachrichtentext ---');
    const errorText = notifier.buildRunNotificationText({
      siteName: 'Creality Cloud',
      flowName: 'Modell hochladen',
      loginName: 'Test-Login',
      status: 'error',
      durationMs: 5000,
      errorMessage: 'Schritt 7 (click): Timeout',
    });
    expect(
      errorText === '❌ Lauf fehlgeschlagen: Creality Cloud — Modell hochladen · Test-Login\nSchritt 7 (click): Timeout',
      `Fehlertext exakt formatiert (war: ${JSON.stringify(errorText)})`,
    );
    const successText = notifier.buildRunNotificationText({
      siteName: 'Printables',
      flowName: 'Check-in',
      loginName: 'Alice',
      status: 'success',
      durationMs: 83_000,
    });
    expect(
      successText === '✅ Lauf erfolgreich: Printables — Check-in · Alice · 1:23 min',
      `Erfolgstext mit Dauer formatiert (war: ${JSON.stringify(successText)})`,
    );
    const triggerText = notifier.buildRunNotificationText({
      siteName: 'S', flowName: 'F', status: 'success', durationMs: 12_000, triggeredBy: 'Zeitplan',
    });
    expect(
      triggerText.includes('12 s') && triggerText.includes('Auslöser: Zeitplan'),
      `Dauer in Sekunden + Auslöser-Zeile (war: ${JSON.stringify(triggerText)})`,
    );
    const noLogin = notifier.buildRunNotificationText({
      siteName: 'S', flowName: 'F', status: 'success', durationMs: 1000,
    });
    expect(noLogin.includes('· — ·'), 'fehlender Login wird als — dargestellt');

    // ------------------------------------------------------------------
    console.log('\n--- Versand an alle drei Dienste (parallel) ---');
    const all = notificationsFixture(mock);
    const before = mock.requests.length;
    const results = await notifier.sendNotifications(all, 'Testnachricht Rumpf', 'MultiPublish: Test');
    expect(results.length === 3, `drei Ergebnisse für drei aktivierte Dienste (war: ${results.length})`);
    expect(results.every((r) => r.ok), `alle drei Versände erfolgreich (${JSON.stringify(results)})`);
    expect(mock.requests.length - before === 3, `drei HTTP-Requests am Mock (war: ${mock.requests.length - before})`);

    const tg = findRequest(mock, '/botTESTTOKEN/sendMessage');
    expect(!!tg, 'Telegram-Pfad /bot<token>/sendMessage wurde aufgerufen');
    if (tg) {
      expect(tg.method === 'POST', 'Telegram-Versand ist POST');
      const tgBody = JSON.parse(tg.body) as { chat_id?: unknown; text?: unknown };
      expect(tgBody.chat_id === 424242, `Telegram chat_id numerisch (war: ${JSON.stringify(tgBody.chat_id)})`);
      expect(tgBody.text === 'Testnachricht Rumpf', 'Telegram text im Body');
      expect((tg.headers['content-type'] ?? '').includes('application/json'), 'Telegram sendet JSON');
    }

    const ntfy = findRequest(mock, '/mein-topic');
    expect(!!ntfy, 'ntfy-Pfad /<topic> wurde aufgerufen');
    if (ntfy) {
      expect(ntfy.method === 'POST', 'ntfy-Versand ist POST');
      expect(ntfy.headers['title'] === 'MultiPublish: Test', `ntfy Title-Header (war: ${ntfy.headers['title'] ?? '-'})`);
      expect(ntfy.headers['authorization'] === 'Bearer ntfy-geheim', `ntfy Bearer-Token (war: ${ntfy.headers['authorization'] ?? '-'})`);
      expect(ntfy.body === 'Testnachricht Rumpf', 'ntfy sendet Text als Body');
    }

    const dc = findRequest(mock, '/discord-webhook');
    expect(!!dc, 'Discord-Webhook-Pfad wurde aufgerufen');
    if (dc) {
      const dcBody = JSON.parse(dc.body) as { content?: unknown };
      expect(dcBody.content === 'Testnachricht Rumpf', 'Discord content im JSON-Body');
    }

    // ------------------------------------------------------------------
    console.log('\n--- Disabled-/Fehlkonfigurations-Fälle ---');
    const disabledAll: NotificationSettings = {
      onFailure: true,
      onSuccess: true,
      telegram: { enabled: false, botToken: 'T', chatId: '1' },
      ntfy: { enabled: false, server: mock.url, topic: 'x' },
      discord: { enabled: false, webhookUrl: `${mock.url}/discord-webhook` },
      custom: { enabled: false, url: '', method: 'POST' },
    };
    const beforeDisabled = mock.requests.length;
    const disabledResults = await notifier.sendNotifications(disabledAll, 'sollte nicht ankommen', 'T');
    expect(disabledResults.length === 0, 'kein aktivierter Dienst → keine Ergebnisse');
    expect(mock.requests.length === beforeDisabled, 'deaktivierte Dienste senden nichts');

    const misconfigured: NotificationSettings = {
      ...notificationsFixture(mock),
      telegram: { enabled: true, botToken: '', chatId: '' },
    };
    const beforeMisc = mock.requests.length;
    const botBeforeMisc = countRequests(mock, '/bot');
    const miscResults = await notifier.sendNotifications(misconfigured, 'x', 'T');
    const tgResult = miscResults.find((r) => r.service === 'telegram');
    expect(tgResult?.ok === false && (tgResult.error ?? '').includes('unvollständig'), `aktiviert ohne Token → Ergebnisfehler statt Versand (${tgResult?.error ?? '-'})`);
    expect(countRequests(mock, '/bot') === botBeforeMisc, 'kein neuer Telegram-Request bei Fehlkonfiguration');
    expect(mock.requests.length - beforeMisc === 2, `ntfy+discord liefen trotzdem (war: ${mock.requests.length - beforeMisc})`);

    // ------------------------------------------------------------------
    console.log('\n--- HTTP-Fehler und isolierte Teilausfälle ---');
    const failing: NotificationSettings = {
      onFailure: true,
      onSuccess: true,
      telegram: { enabled: false, botToken: '', chatId: '' },
      ntfy: { enabled: true, server: `${mock.url}/fail500`, topic: 'x' },
      discord: { enabled: true, webhookUrl: `${mock.url}/discord-webhook` },
      custom: { enabled: false, url: '', method: 'POST' },
    };
    const failResults = await notifier.sendNotifications(failing, 'x', 'T');
    const ntfyFail = failResults.find((r) => r.service === 'ntfy');
    const dcOk = failResults.find((r) => r.service === 'discord');
    expect(ntfyFail?.ok === false && (ntfyFail.error ?? '').includes('HTTP 500'), `ntfy HTTP-500 wird als Fehler gemeldet (${ntfyFail?.error ?? '-'})`);
    expect(dcOk?.ok === true, 'Discord bleibt vom ntfy-Ausfall unberührt');

    // ------------------------------------------------------------------
    console.log('\n--- notifyRunEvent: Ereignis-Gating (fire-and-forget) ---');
    const gateBase = notificationsFixture(mock);
    const eventError = {
      siteName: 'Creality', flowName: 'Upload', loginName: 'Bob',
      status: 'error' as const, durationMs: 2000, errorMessage: 'kaputt',
    };
    const eventSuccess = { ...eventError, status: 'success' as const, errorMessage: undefined };

    // onFailure=false → Fehler sendet nichts; onSuccess=false → Erfolg sendet nichts
    const gateOff = { ...gateBase, onFailure: false, onSuccess: false };
    const beforeGate = mock.requests.length;
    notifier.notifyRunEvent(eventError, settingsWith(gateOff));
    notifier.notifyRunEvent(eventSuccess, settingsWith(gateOff));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(mock.requests.length === beforeGate, 'onFailure/onSuccess aus → keine Requests');

    // onFailure=true → nur der Fehlerlauf benachrichtigt
    const gateFailOnly = { ...gateBase, onFailure: true, onSuccess: false };
    const tgBefore = countRequests(mock, '/botTESTTOKEN/sendMessage');
    const ntfyBefore = countRequests(mock, '/mein-topic');
    notifier.notifyRunEvent(eventError, settingsWith(gateFailOnly));
    const hitTg = await waitForRequestCount(mock, '/botTESTTOKEN/sendMessage', tgBefore + 1);
    expect(!!hitTg, 'Fehlerlauf löst Telegram-Benachrichtigung aus');
    if (hitTg) {
      const body = JSON.parse(hitTg.body) as { text?: string };
      expect((body.text ?? '').startsWith('❌ Lauf fehlgeschlagen: Creality — Upload · Bob'), `Telegram-Text ist der deutsche Fehlertext (${(body.text ?? '').slice(0, 60)})`);
      expect((body.text ?? '').includes('kaputt'), 'Fehlermeldung steckt im Text');
    }
    const ntfyHit = await waitForRequestCount(mock, '/mein-topic', ntfyBefore + 1);
    expect(ntfyHit?.headers['title'] === 'MultiPublish: Lauf fehlgeschlagen', `ntfy-Titel bei Fehlerlauf (war: ${ntfyHit?.headers['title'] ?? '-'})`);

    const countBeforeSuccess = mock.requests.length;
    notifier.notifyRunEvent(eventSuccess, settingsWith(gateFailOnly));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(mock.requests.length === countBeforeSuccess, 'Erfolgslauf ohne onSuccess sendet nichts');

    const gateSuccess = { ...gateBase, onFailure: true, onSuccess: true };
    const dcBefore = countRequests(mock, '/discord-webhook');
    notifier.notifyRunEvent(eventSuccess, settingsWith(gateSuccess));
    const hitSuccess = await waitForRequestCount(mock, '/discord-webhook', dcBefore + 1, 3000);
    expect(!!hitSuccess, 'Erfolgslauf mit onSuccess benachrichtigt');

    // ------------------------------------------------------------------
    console.log('\n--- Robustheit: Versandfehler crasht den Lauf-Pfad nie ---');
    const broken: NotificationSettings = {
      onFailure: true,
      onSuccess: true,
      telegram: { enabled: true, botToken: 'x', chatId: 'y' }, // zeigt auf Mock, aber /botx existiert trotzdem — echte Robustheit folgt
      ntfy: { enabled: true, server: 'http://127.0.0.1:1', topic: 'down' }, // Port 1: Verbindung verweigert
      discord: { enabled: true, webhookUrl: 'keine-url' },
      custom: { enabled: false, url: '', method: 'POST' },
    };
    let threw = false;
    try {
      notifier.notifyRunEvent(eventError, settingsWith(broken));
      notifier.notifyRunEvent(eventError, { notifications: undefined } as unknown as AppSettings);
    } catch {
      threw = true;
    }
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(!threw, 'notifyRunEvent wirft niemals (tote Server, ungültige URLs, fehlende Config)');

    // Timeout-Härtetest: Server nimmt an, antwortet aber nie → 10s-Timeout rettet
    const hanging: NotificationSettings = {
      onFailure: true,
      onSuccess: true,
      telegram: { enabled: false, botToken: '', chatId: '' },
      ntfy: { enabled: true, server: mock.url, topic: 'hang' },
      discord: { enabled: false, webhookUrl: '' },
      custom: { enabled: false, url: '', method: 'POST' },
    };
    const hangStart = Date.now();
    const hangResults = await notifier.sendNotifications(hanging, 'x', 'T');
    const hangMs = Date.now() - hangStart;
    const hangResult = hangResults.find((r) => r.service === 'ntfy');
    expect(
      hangResult?.ok === false && (hangResult.error ?? '').includes('Keine Antwort'),
      `hängender Server läuft in den 10s-Timeout (${hangResult?.error ?? '-'})`,
    );
    expect(hangMs >= 9500 && hangMs < 13_000, `Timeout nach ca. 10 s (war: ${Math.round(hangMs / 100) / 10} s)`);

    // ------------------------------------------------------------------
    console.log('\n--- sendTestNotification ---');
    saveSettings(settingsWith(notificationsFixture(mock)));
    const beforeTest = countRequests(mock, '/mein-topic');
    await notifier.sendTestNotification('ntfy', loadSettings());
    expect(countRequests(mock, '/mein-topic') === beforeTest + 1, 'Test-Benachrichtigung erreicht ntfy-Mock');
    const topicHits = mock.requests.filter((r) => r.url.includes('/mein-topic'));
    const testHit = topicHits[topicHits.length - 1];
    expect(testHit?.body === 'MultiPublish Test-Benachrichtigung ✅', `Test-Text exakt (war: ${testHit?.body ?? '-'})`);
    expect(testHit?.headers['title'] === 'MultiPublish: Test', 'Test-Titel-Header');

    await expectRejects(
      () => notifier.sendTestNotification('ntfy', settingsWith({ ...notificationsFixture(mock), ntfy: { enabled: true, server: `${mock.url}/fail500`, topic: 'x' } })),
      'Test-Benachrichtigung propagiert HTTP-Fehler',
    );
    await expectRejects(
      () => notifier.sendTestNotification('telegram', settingsWith({ ...notificationsFixture(mock), telegram: { enabled: false, botToken: '', chatId: '' } })),
      'Test-Benachrichtigung propagiert Fehlkonfiguration',
    );
    // Gespeicherte Settings mit LEERER Webhook-URL → apiImpl muss werfen
    updateSettings(sloppyPatch({ discord: { enabled: false, webhookUrl: '' } }));
    await expectRejects(
      () => apiImpl.sendTestNotification('discord'),
      'apiImpl.sendTestNotification wirft bei leerer Webhook-URL (gespeicherte Settings)',
    );
    // Discord korrekt konfiguriert → apiImpl-Weg erfolgreich
    updateSettings(sloppyPatch({ discord: { enabled: false, webhookUrl: `${mock.url}/discord-webhook` } }));
    const beforeDcTest = countRequests(mock, '/discord-webhook');
    await apiImpl.sendTestNotification('discord');
    expect(countRequests(mock, '/discord-webhook') === beforeDcTest + 1, 'apiImpl.sendTestNotification sendet auch bei ausgeschaltetem Toggle');

    // ------------------------------------------------------------------
    console.log('\n--- Settings-Migration und Deep-Merge ---');
    // simulierte Alt-Datei ganz ohne notifications-Schlüssel
    const settingsFile = path.join(storage.dataDir, 'settings.json');
    fs.writeFileSync(settingsFile, JSON.stringify({ apiEnabled: true, apiPort: 4173, headless: true }), 'utf-8');
    const migrated = loadSettings();
    expect(migrated.notifications.onFailure === true, 'Migration: onFailure standardmäßig an');
    expect(migrated.notifications.onSuccess === false, 'Migration: onSuccess standardmäßig aus');
    expect(migrated.notifications.ntfy.server === 'https://ntfy.sh', 'Migration: ntfy-Standardserver');
    expect(migrated.notifications.telegram.enabled === false, 'Migration: Dienste standardmäßig aus');
    // Teilobjekte aus Alt-/Handedits werden aufgefüllt
    fs.writeFileSync(settingsFile, JSON.stringify({ notifications: { telegram: { enabled: true, botToken: 'abc' } } }), 'utf-8');
    const partial = loadSettings();
    expect(partial.notifications.telegram.botToken === 'abc' && partial.notifications.telegram.chatId === '', 'Migration füllt fehlende Dienst-Felder auf');
    expect(partial.notifications.discord.webhookUrl === '', 'Migration ergänzt fehlende Dienste');
    // Deep-Merge: Teil-Patch darf andere Felder nicht verwerfen
    saveSettings(settingsWith(notificationsFixture(mock)));
    updateSettings(sloppyPatch({ telegram: { enabled: true, botToken: 'NEU' } }));
    const merged = loadSettings();
    expect(merged.notifications.telegram.botToken === 'NEU', 'Deep-Merge übernimmt Patch-Feld');
    expect(merged.notifications.telegram.chatId === '424242', 'Deep-Merge behält unangetastete Felder');
    expect(merged.notifications.discord.webhookUrl.includes('/discord-webhook'), 'Deep-Merge behält andere Dienste');

    // ------------------------------------------------------------------
    console.log('\n--- End-to-End: Benachrichtigung beim echten Lauf (browserlos) ---');
    saveSettings(settingsWith({ ...notificationsFixture(mock), onSuccess: true }));
    const now = new Date().toISOString();
    const okFlow = apiFlow(newId(), `${mock.url}/`, [
      {
        id: 'check',
        type: 'apiRequest',
        method: 'GET',
        url: `${mock.url}/flow-ok`,
        expect: { jsonPath: 'result.state', equals: 'published' },
      },
    ], 'API-Veröffentlichung');
    const failFlow = apiFlow(newId(), `${mock.url}/`, [
      {
        id: 'check',
        type: 'apiRequest',
        method: 'GET',
        url: `${mock.url}/flow-ok`,
        expect: { jsonPath: 'result.state', equals: 'etwas-anderes' },
      },
    ], 'API-Fehlerlauf');
    const site: Site = {
      id: newId(), name: 'Mock-Seite', baseUrl: mock.url,
      loginUrl: `${mock.url}/login`, createdAt: now, flows: [okFlow, failFlow],
    };
    storage.saveSite(site);
    const login = storage.ensureDefaultLogin(site.id)!;

    // Erfolgreicher echter Lauf → genau eine Erfolgs-Benachrichtigung
    const beforeRun = countRequests(mock, '/discord-webhook');
    const okRun = await apiImpl.runFlow(null, site.id, okFlow.id, { loginId: login.id });
    expect(okRun.status === 'success', `Referenzlauf erfolgreich (${okRun.errorMessage ?? okRun.status})`);
    const okHit = await waitForRequestCount(mock, '/discord-webhook', beforeRun + 1, 4000);
    expect(!!okHit, 'echter Erfolgslauf löst Discord-Benachrichtigung aus');
    if (okHit) {
      const content = (JSON.parse(okHit.body) as { content?: string }).content ?? '';
      expect(content.startsWith('✅ Lauf erfolgreich: Mock-Seite — API-Veröffentlichung'), `Erfolgstext aus echtem Lauf (${content.slice(0, 70)})`);
      expect(content.includes(login.name), 'Login-Name steckt in der Benachrichtigung');
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(countRequests(mock, '/discord-webhook') === beforeRun + 1, `genau EINE Benachrichtigung pro Lauf (war: ${countRequests(mock, '/discord-webhook') - beforeRun})`);

    // Fehlschlagender echter Lauf → Fehler-Benachrichtigung mit Fehlerursache
    const beforeFailRun = countRequests(mock, '/discord-webhook');
    const failRun = await apiImpl.runFlow(null, site.id, failFlow.id, { loginId: login.id });
    expect(failRun.status === 'error', `Referenzlauf schlägt sauber fehl (${failRun.status})`);
    const failHit = await waitForRequestCount(mock, '/discord-webhook', beforeFailRun + 1, 4000);
    expect(!!failHit, 'echter Fehlerlauf löst Discord-Benachrichtigung aus');
    const failContent = failHit ? ((JSON.parse(failHit.body) as { content?: string }).content ?? '') : '';
    expect(failContent.startsWith('❌ Lauf fehlgeschlagen: Mock-Seite — API-Fehlerlauf'), `Fehlertext aus echtem Lauf (${failContent.slice(0, 70)})`);
    expect(failContent.includes('Erwartungsprüfung fehlgeschlagen'), 'echte Fehlerursache steckt in der Benachrichtigung');

    // Testlauf-Flag → KEINE Benachrichtigung
    const beforeTest2 = countRequests(mock, '/discord-webhook');
    const testRun = await apiImpl.runFlow(null, site.id, okFlow.id, { loginId: login.id, isTestRun: true });
    expect(testRun.status === 'success', 'Testlauf selbst läuft normal durch');
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(countRequests(mock, '/discord-webhook') === beforeTest2, 'isTestRun unterdrückt die Benachrichtigung');

    // Versandfehler (toter Server) dürfen den Lauf-Pfad nicht beeinflussen:
    // Der Lauf selbst muss trotzdem erfolgreich zurückkommen.
    saveSettings(settingsWith({
      onFailure: true,
      onSuccess: true,
      telegram: { enabled: false, botToken: '', chatId: '' },
      ntfy: { enabled: true, server: 'http://127.0.0.1:1', topic: 'tot' },
      discord: { enabled: true, webhookUrl: 'http://127.0.0.1:1/webhook' },
      custom: { enabled: false, url: '', method: 'POST' },
    }));
    const surviveRun = await apiImpl.runFlow(null, site.id, okFlow.id, { loginId: login.id });
    expect(surviveRun.status === 'success', `Lauf überlebt tote Benachrichtigungs-Server (${surviveRun.errorMessage ?? surviveRun.status})`);
    await new Promise((resolve) => setTimeout(resolve, 700));
    // unbeschadet weiter: die vorherigen Settings wiederherstellen
    saveSettings(settingsWith({ ...notificationsFixture(mock), onSuccess: true }));

    // ------------------------------------------------------------------
    console.log('\n--- Serielle Queue: jeder Login-Lauf benachrichtigt einzeln ---');
    const { enqueuePublishTask } = require('../src/main/server/publishService') as typeof import('../src/main/server/publishService');
    const bob = storage.saveLogin({ id: newId(), siteId: site.id, name: 'Bob', createdAt: now, isDefault: false });
    const beforeQueue = countRequests(mock, '/discord-webhook');
    await Promise.all([
      enqueuePublishTask('t1', async () => { await apiImpl.runFlow(null, site.id, okFlow.id, { loginId: login.id }); }),
      enqueuePublishTask('t2', async () => { await apiImpl.runFlow(null, site.id, okFlow.id, { loginId: bob.id }); }),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(
      countRequests(mock, '/discord-webhook') === beforeQueue + 2,
      `zwei Queue-Läufe → zwei Benachrichtigungen (war: ${countRequests(mock, '/discord-webhook') - beforeQueue})`,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    await mock.close();
    delete process.env.MF_TELEGRAM_API_BASE;
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Notifier-Test abgestürzt:', err);
  process.exit(1);
});
