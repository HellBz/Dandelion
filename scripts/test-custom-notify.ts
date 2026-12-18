/**
 * Verifikation des custom-Benachrichtigungskanals (vierter Dienst in
 * src/main/notifier.ts): benutzerdefinierter HTTP-Aufruf mit Platzhalter-
 * Interpolation in URL, Headern und Body.
 *
 * Nachweise:
 *  - run.*-Interpolation (site/flow/login/status/error/duration/triggeredBy)
 *  - {{uuid}}/{{unixtime}}-Generatoren
 *  - cookie./localStorage.-Interpolation über einen injizierten Mock-Accessor
 *    (kein Browser nötig — der Accessor ist bewusst austauschbar)
 *  - Lazy-Verhalten: ohne Profil-Platzhalter wird der Accessor nie gerufen
 *  - fehlende Login-Wahl / fehlende Schlüssel / explodierender Accessor:
 *    Platzhalter bleiben stehen, Warnung ins Log, Versand läuft weiter
 *  - Standard-Body und content-type-Regeln, PUT-Methode
 *  - Fire-and-forget-Robustheit + Fehler-Propagation beim Test-Knopf
 *  - Settings-Normalisierung und Deep-Merge für den neuen Dienst
 *  - End-to-End über apiImpl.runFlow (browserlos, run.*-only-Vorlage)
 *  - previewSessionKeys: Fehlerpfade browserlos, positiver Pfad einmalig
 *    mit echtem headless Chrome gegen den Mockserver
 *
 * Bauen:
 *   npx esbuild scripts/test-custom-notify.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-custom-notify.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-custom-notify.js
 */
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import type { AddressInfo } from 'net';
import type { AppSettings, CustomNotificationSettings, Flow, NotificationSettings, Site, Step } from '../src/shared/types';
import { DEFAULT_SETTINGS } from '../src/shared/types';
import type * as NotifierModule from '../src/main/notifier';
import type * as SettingsModule from '../src/main/server/settings';
import type * as StorageModule from '../src/main/storage';
import type * as ApiModule from '../src/main/api';
import type * as SessionModule from '../src/main/browser/sessionManager';
import type * as ApiRequestModule from '../src/main/browser/apiRequestStep';
import type { Dataset } from '../src/shared/types';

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
// console.warn-Fänger: die nicht auflösbaren Platzhalter müssen als Warnung
// im Log landen — das ist Teil der Spezifikation.
// ---------------------------------------------------------------------------

const warnLog: string[] = [];
const originalWarn = console.warn;
function captureWarnings(): void {
  warnLog.length = 0;
  console.warn = (...args: unknown[]) => {
    warnLog.push(args.map((arg) => String(arg)).join(' '));
  };
}
function restoreWarnings(): void {
  console.warn = originalWarn;
}
function warningsWith(text: string): string[] {
  return warnLog.filter((line) => line.includes(text));
}

// ---------------------------------------------------------------------------
// HTTP-Mockserver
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
      if (url.startsWith('/fail500')) {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'kaputt' }));
        return;
      }
      if (url === '/' || url === '/index.html') {
        // Profil-Seeder für den previewSessionKeys-Browsertest: Set-Cookie
        // plus ein Skript, das localStorage-Einträge schreibt.
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'set-cookie': 'preview_session=abc123secretvalue456; Path=/',
        });
        res.end('<!doctype html><html><head><script>localStorage.setItem("preview_ls_key","ls-value-987654321");</script></head><body>mock</body></html>');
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

function customCfg(partial: Partial<CustomNotificationSettings>): CustomNotificationSettings {
  return { enabled: true, url: '', method: 'POST', ...partial };
}

function notificationsWithCustom(custom: CustomNotificationSettings): NotificationSettings {
  return {
    onFailure: true,
    onSuccess: true,
    telegram: { enabled: false, botToken: '', chatId: '' },
    ntfy: { enabled: false, server: 'https://ntfy.sh', topic: '' },
    discord: { enabled: false, webhookUrl: '' },
    custom,
  };
}

function settingsWith(notifications: NotificationSettings): AppSettings {
  return { ...DEFAULT_SETTINGS, notifications };
}

const successEvent = {
  siteName: 'Creality Cloud',
  flowName: 'Modell hochladen',
  loginName: 'TestLogin',
  status: 'success' as const,
  durationMs: 83_000,
  triggeredBy: 'Zeitplan',
};

const errorEvent = {
  siteName: 'Printables',
  flowName: 'Check-in',
  loginName: 'Bob',
  status: 'error' as const,
  durationMs: 5_000,
  errorMessage: 'Schritt 3 (click): Timeout',
};

async function main(): Promise<void> {
  console.log('=== MultiPublish Custom-Benachrichtigungs-Test ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-custom-notify-test-'));
  process.env.MF_TEST_USERDATA = path.join(root, 'userdata');

  const mock = await startMockServer();

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const notifier = require('../src/main/notifier') as typeof NotifierModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { storage, newId } = require('../src/main/storage') as typeof StorageModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { saveSettings, loadSettings, updateSettings } = require('../src/main/server/settings') as typeof SettingsModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { apiImpl, maskPreviewValue } = require('../src/main/api') as typeof ApiModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { sessionManager } = require('../src/main/browser/sessionManager') as typeof SessionModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { interpolateTemplate } = require('../src/main/browser/apiRequestStep') as typeof ApiRequestModule;

  /** Mock-Accessor: liefert Profil-Daten ohne Browser und zeichnet die Aufrufe auf */
  const accessorCalls: { siteId: string; loginId?: string }[] = [];
  const mockAccessor = async (siteId: string, loginId?: string) => {
    accessorCalls.push({ siteId, loginId });
    return {
      cookies: { session_token: 'tok-value-123456789', other_cookie: 'other' },
      localStorage: { auth_key: 'lsauth-abcdefgh' },
    };
  };
  const deps = { sessionAccessor: mockAccessor };

  try {
    // ------------------------------------------------------------------
    console.log('--- Regression: apiRequest-interpolateTemplate nach Platzhalter-Modul-Extraktion ---');
    // Die gemeinsame Engine aus src/main/placeholders.ts muss sich im
    // apiRequest-Schritt exakt so verhalten wie vor der Extraktion:
    // harte Fehler bei fehlenden Schlüsseln, frische Generatoren pro Vorkommen.
    const datasetFixture = {
      id: 'd1', title: 'Mein Titel', description: 'desc', tags: ['a', 'b'],
      files: [], customFields: { farbe: 'rot' }, createdAt: '', updatedAt: '',
    } as Dataset;
    const apiAccessor = {
      getSessionData: async () => ({ cookies: { tok: 'cookie-wert' }, localStorage: { ls: 'ls-wert' } }),
      vars: { serie: '175' },
      dataset: datasetFixture,
      getFallbackPage: async () => {
        throw new Error('nicht benötigt');
      },
    };
    const interpolated = await interpolateTemplate(
      '{{cookie.tok}}|{{localStorage.ls}}|{{field.title}}|{{field.tags}}|{{field.custom:farbe}}|{{var.serie}}',
      apiAccessor,
    );
    expect(
      interpolated === 'cookie-wert|ls-wert|Mein Titel|a, b|rot|175',
      `apiRequest: alle Platzhalter-Arten interpoliert (war: ${interpolated})`,
    );
    const uuidPair = await interpolateTemplate('{{uuid}} {{uuid}}', apiAccessor);
    expect(uuidPair.split(' ')[0] !== uuidPair.split(' ')[1], 'apiRequest: zwei uuid-Vorkommen frisch');
    const unixNow = await interpolateTemplate('{{unixtime}}', apiAccessor);
    expect(Math.abs(Number(unixNow) - Math.floor(Date.now() / 1000)) < 30, 'apiRequest: unixtime plausibel');
    await expectRejects(
      () => interpolateTemplate('{{cookie.fehlt}}', apiAccessor),
      'apiRequest: fehlender Cookie ist harter Fehler',
    );
    await expectRejects(
      () => interpolateTemplate('{{var.unbekannt}}', apiAccessor),
      'apiRequest: fehlende Lauf-Variable ist harter Fehler',
    );
    let unknownMsg = '';
    try {
      await interpolateTemplate('{{quatsch}}', apiAccessor);
    } catch (err) {
      unknownMsg = err instanceof Error ? err.message : String(err);
    }
    expect(unknownMsg.includes('Unbekannter Platzhalter'), `apiRequest: unbekannter Platzhalter-Fehlertext unverändert (war: ${unknownMsg})`);
    let sessionReads = 0;
    const countingAccessor = {
      ...apiAccessor,
      getSessionData: async () => {
        sessionReads++;
        return { cookies: {}, localStorage: {} };
      },
    };
    await interpolateTemplate('{{field.title}} {{var.serie}} {{uuid}}', countingAccessor);
    expect(sessionReads === 0, 'apiRequest: ohne Profil-Platzhalter wird getSessionData nicht gerufen (lazy)');
    await interpolateTemplate('{{cookie.x}}', countingAccessor).catch(() => undefined);
    expect(sessionReads === 1, 'apiRequest: mit Profil-Platzhalter wird getSessionData einmal gerufen');

    // ------------------------------------------------------------------
    console.log('\n--- run.*-Interpolation in URL, Headern und Body ---');
    captureWarnings();
    const cfg = customCfg({
      url: `${mock.url}/hook/{{run.site}}/{{run.status}}`,
      headers: {
        'x-flow': '{{run.flow}}',
        'x-login': '{{run.login}}',
        'x-duration': '{{run.duration}}',
        'x-trigger': '{{run.triggeredBy}}',
        'x-error': '{{run.error}}',
      },
      bodyTemplate: '{"site":"{{run.site}}","status":"{{run.status}}","error":"{{run.error}}","duration":{{run.duration}}}',
    });
    const results = await notifier.sendNotifications(notificationsWithCustom(cfg), 'Rumpf', 'Titel', {
      event: successEvent,
      deps,
    });
    restoreWarnings();
    expect(results.length === 1 && results[0].service === 'custom' && results[0].ok, `custom-Versand erfolgreich (${JSON.stringify(results)})`);
    const hit = findRequest(mock, '/hook/');
    expect(!!hit, 'Request am Mockserver eingegangen');
    if (hit) {
      expect(hit.url === '/hook/Creality%20Cloud/success' || hit.url === '/hook/Creality Cloud/success', `run.site+run.status in URL interpoliert (war: ${hit.url})`);
      expect(hit.headers['x-flow'] === 'Modell hochladen', `run.flow im Header (war: ${hit.headers['x-flow'] ?? '-'})`);
      expect(hit.headers['x-login'] === 'TestLogin', `run.login im Header (war: ${hit.headers['x-login'] ?? '-'})`);
      expect(hit.headers['x-duration'] === '83', `run.duration in Sekunden (war: ${hit.headers['x-duration'] ?? '-'})`);
      expect(hit.headers['x-trigger'] === 'Zeitplan', `run.triggeredBy im Header (war: ${hit.headers['x-trigger'] ?? '-'})`);
      expect(hit.headers['x-error'] === '', `run.error leer bei Erfolg (war: ${JSON.stringify(hit.headers['x-error'])})`);
      const body = JSON.parse(hit.body) as Record<string, unknown>;
      expect(body.site === 'Creality Cloud' && body.status === 'success' && body.duration === 83 && body.error === '', `Body vollständig interpoliert (${hit.body})`);
    }
    expect(accessorCalls.length === 0, 'ohne Profil-Platzhalter wird der Accessor nie gerufen (lazy)');
    expect(warnLog.length === 0, `keine Warnungen bei vollständig auflösbarer Vorlage (${warnLog.join(' | ')})`);

    // run.error bei Fehlerlauf
    const errResults = await notifier.sendNotifications(notificationsWithCustom(cfg), 'Rumpf', 'Titel', {
      event: errorEvent,
      deps,
    });
    expect(errResults[0]?.ok === true, 'Fehlerlauf-Versand erfolgreich');
    const errHit = mock.requests.filter((r) => r.url.includes('/hook/')).pop();
    expect(errHit?.headers['x-error'] === 'Schritt 3 (click): Timeout', `run.error bei Fehlerlauf gefüllt (war: ${errHit?.headers['x-error'] ?? '-'})`);
    expect(errHit?.url.endsWith('/error'), `run.status=error in der URL (war: ${errHit?.url ?? '-'})`);

    // ------------------------------------------------------------------
    console.log('\n--- Standard-Body und content-type-Regeln ---');
    const defaultBodyCfg = customCfg({ url: `${mock.url}/default-body` });
    await notifier.sendNotifications(notificationsWithCustom(defaultBodyCfg), 'Mein Text', 'Mein Titel', { event: successEvent });
    const defHit = findRequest(mock, '/default-body');
    expect(!!defHit, 'Versand ohne bodyTemplate läuft');
    if (defHit) {
      const body = JSON.parse(defHit.body) as { title?: string; text?: string };
      expect(body.title === 'Mein Titel' && body.text === 'Mein Text', `Standard-Body ist {"title","text"} (war: ${defHit.body})`);
      expect((defHit.headers['content-type'] ?? '').includes('application/json'), 'content-type standardmäßig application/json');
      expect(defHit.method === 'POST', 'Methode standardmäßig POST');
    }
    const ownTypeCfg = customCfg({
      url: `${mock.url}/own-type`,
      method: 'PUT',
      headers: { 'content-type': 'text/plain' },
      bodyTemplate: 'nur text',
    });
    await notifier.sendNotifications(notificationsWithCustom(ownTypeCfg), 'x', 'T', { event: successEvent });
    const ownHit = findRequest(mock, '/own-type');
    expect(ownHit?.method === 'PUT', `PUT-Methode wird verwendet (war: ${ownHit?.method ?? '-'})`);
    expect(ownHit?.headers['content-type'] === 'text/plain', `eigener content-type gewinnt (war: ${ownHit?.headers['content-type'] ?? '-'})`);
    expect(ownHit?.body === 'nur text', 'eigener Body unverändert');

    // ------------------------------------------------------------------
    console.log('\n--- {{uuid}} und {{unixtime}} ---');
    const genCfg = customCfg({
      url: `${mock.url}/generators`,
      bodyTemplate: '{"a":"{{uuid}}","b":"{{uuid}}","ts":{{unixtime}}}',
    });
    await notifier.sendNotifications(notificationsWithCustom(genCfg), 'x', 'T', { event: successEvent });
    const genHit = findRequest(mock, '/generators');
    if (genHit) {
      const body = JSON.parse(genHit.body) as { a?: string; b?: string; ts?: number };
      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
      expect(!!body.a && uuidRe.test(body.a), `uuid a ist eine UUID (war: ${body.a ?? '-'})`);
      expect(!!body.b && uuidRe.test(body.b) && body.a !== body.b, 'zwei uuid-Vorkommen unterscheiden sich');
      const nowSec = Math.floor(Date.now() / 1000);
      expect(typeof body.ts === 'number' && Math.abs(body.ts - nowSec) < 30, `unixtime nahe jetzt (war: ${body.ts ?? '-'})`);
    } else {
      expect(false, 'Generator-Request eingegangen');
    }

    // ------------------------------------------------------------------
    console.log('\n--- cookie./localStorage.-Interpolation über den Login-Accessor ---');
    captureWarnings();
    accessorCalls.length = 0;
    const sessionCfg = customCfg({
      url: `${mock.url}/session`,
      loginSiteId: 'site-1',
      loginId: 'login-1',
      headers: { 'x-token': '{{cookie.session_token}}' },
      bodyTemplate: '{"auth":"{{localStorage.auth_key}}"}',
    });
    const sessionResults = await notifier.sendNotifications(notificationsWithCustom(sessionCfg), 'x', 'T', {
      event: successEvent,
      deps,
    });
    restoreWarnings();
    expect(sessionResults[0]?.ok === true, `Versand mit Profil-Platzhaltern erfolgreich (${sessionResults[0]?.error ?? 'ok'})`);
    const sessionHit = findRequest(mock, '/session');
    expect(sessionHit?.headers['x-token'] === 'tok-value-123456789', `cookie.session_token interpoliert (war: ${sessionHit?.headers['x-token'] ?? '-'})`);
    expect(!!sessionHit && sessionHit.body.includes('lsauth-abcdefgh'), `localStorage.auth_key interpoliert (war: ${sessionHit?.body ?? '-'})`);
    expect(accessorCalls.length === 1, `Accessor genau einmal pro Versand (war: ${accessorCalls.length})`);
    expect(accessorCalls[0]?.siteId === 'site-1' && accessorCalls[0]?.loginId === 'login-1', 'Accessor mit loginSiteId/loginId des Settings gerufen');
    expect(warnLog.length === 0, `keine Warnungen bei auflösbaren Profil-Platzhaltern (${warnLog.join(' | ')})`);

    // Mehrere Profil-Platzhalter über url+headers+body → trotzdem nur EIN Accessor-Lauf (Cache pro Versand)
    accessorCalls.length = 0;
    const multiCfg = customCfg({
      url: `${mock.url}/multi/{{cookie.other_cookie}}`,
      loginSiteId: 'site-1',
      headers: { 'x-token': '{{cookie.session_token}}' },
      bodyTemplate: '{{localStorage.auth_key}}',
    });
    await notifier.sendNotifications(notificationsWithCustom(multiCfg), 'x', 'T', { event: successEvent, deps });
    expect(accessorCalls.length === 1, `ein Accessor-Lauf für alle Vorlagen eines Versands (war: ${accessorCalls.length})`);

    // ------------------------------------------------------------------
    console.log('\n--- fehlende Login-Wahl: Platzhalter bleibt stehen + Warnung ---');
    captureWarnings();
    const noLoginCfg = customCfg({
      url: `${mock.url}/no-login`,
      bodyTemplate: '{"token":"{{cookie.session_token}}"}',
    });
    const noLoginResults = await notifier.sendNotifications(notificationsWithCustom(noLoginCfg), 'x', 'T', {
      event: successEvent,
      deps,
    });
    restoreWarnings();
    expect(noLoginResults[0]?.ok === true, `Versand läuft trotz ungelöstem Platzhalter weiter (${noLoginResults[0]?.error ?? 'ok'})`);
    const noLoginHit = findRequest(mock, '/no-login');
    expect(!!noLoginHit && noLoginHit.body.includes('{{cookie.session_token}}'), `Platzhalter bleibt wörtlich stehen (war: ${noLoginHit?.body ?? '-'})`);
    const noLoginWarnings = warningsWith('kein Login');
    expect(noLoginWarnings.length === 1 && noLoginWarnings[0].includes('[notifier] custom:'), `genau eine Login-Warnung im Log (${warnLog.join(' | ')})`);

    // ------------------------------------------------------------------
    console.log('\n--- fehlender Schlüssel im Profil: steht + Warnung, Versand läuft ---');
    captureWarnings();
    const missingCfg = customCfg({
      url: `${mock.url}/missing-key`,
      loginSiteId: 'site-1',
      bodyTemplate: '{"x":"{{cookie.nicht_vorhanden}}","y":"{{localStorage.fehlt_auch}}"}',
    });
    const missingResults = await notifier.sendNotifications(notificationsWithCustom(missingCfg), 'x', 'T', {
      event: successEvent,
      deps,
    });
    restoreWarnings();
    expect(missingResults[0]?.ok === true, 'Versand trotz fehlender Schlüssel erfolgreich');
    const missingHit = findRequest(mock, '/missing-key');
    expect(!!missingHit && missingHit.body.includes('{{cookie.nicht_vorhanden}}') && missingHit.body.includes('{{localStorage.fehlt_auch}}'), 'beide Platzhalter bleiben stehen');
    expect(warningsWith('nicht_vorhanden').length >= 1 && warningsWith('fehlt_auch').length >= 1, `Warnungen benennen die fehlenden Schlüssel (${warnLog.join(' | ')})`);
    expect(warningsWith('nicht im Profil').length >= 1, 'Warnung erklärt die Ursache (nicht im Profil)');

    // ------------------------------------------------------------------
    console.log('\n--- explodierender Accessor + unbekannte Platzhalter ---');
    captureWarnings();
    const brokenAccessor = async () => {
      throw new Error('Profil kaputt');
    };
    const brokenCfg = customCfg({
      url: `${mock.url}/broken-accessor`,
      loginSiteId: 'site-1',
      bodyTemplate: '{{cookie.session_token}} {{unsinn}} {{run.bogus}}',
    });
    const brokenResults = await notifier.sendNotifications(notificationsWithCustom(brokenCfg), 'x', 'T', {
      event: successEvent,
      deps: { sessionAccessor: brokenAccessor },
    });
    restoreWarnings();
    expect(brokenResults[0]?.ok === true, `Versand überlebt explodierenden Accessor (${brokenResults[0]?.error ?? 'ok'})`);
    const brokenHit = findRequest(mock, '/broken-accessor');
    expect(!!brokenHit && brokenHit.body.includes('{{cookie.session_token}}') && brokenHit.body.includes('{{unsinn}}') && brokenHit.body.includes('{{run.bogus}}'), 'alle unlösbaren Platzhalter bleiben stehen');
    expect(warningsWith('Profil kaputt').length >= 1, 'Accessor-Fehler wird als Warnung gemeldet');
    expect(warningsWith('unsinn').length >= 1, 'unbekannter Platzhalter wird gemeldet');
    expect(warningsWith('run.bogus').length >= 1, 'unbekannter run.*-Platzhalter wird gemeldet');

    // ------------------------------------------------------------------
    console.log('\n--- Fehlkonfiguration und HTTP-Fehler ---');
    const emptyUrlResults = await notifier.sendNotifications(notificationsWithCustom(customCfg({ url: '' })), 'x', 'T', { event: successEvent });
    expect(emptyUrlResults[0]?.ok === false && (emptyUrlResults[0]?.error ?? '').includes('unvollständig'), `leere URL ist Ergebnisfehler (${emptyUrlResults[0]?.error ?? '-'})`);
    const badUrlResults = await notifier.sendNotifications(notificationsWithCustom(customCfg({ url: 'ftp://nein' })), 'x', 'T', { event: successEvent });
    expect(badUrlResults[0]?.ok === false && (badUrlResults[0]?.error ?? '').includes('http(s)'), `nicht-http(s)-URL ist Ergebnisfehler (${badUrlResults[0]?.error ?? '-'})`);
    const failResults = await notifier.sendNotifications(notificationsWithCustom(customCfg({ url: `${mock.url}/fail500` })), 'x', 'T', { event: successEvent });
    expect(failResults[0]?.ok === false && (failResults[0]?.error ?? '').includes('HTTP 500'), `HTTP 500 wird als Fehler gemeldet (${failResults[0]?.error ?? '-'})`);

    // deaktivierter custom-Kanal sendet nichts
    const disabledResults = await notifier.sendNotifications(
      notificationsWithCustom(customCfg({ url: `${mock.url}/sollte-nicht`, enabled: false })),
      'x', 'T', { event: successEvent },
    );
    expect(disabledResults.length === 0 && !findRequest(mock, '/sollte-nicht'), 'deaktivierter custom-Kanal sendet nichts');

    // notifyRunEvent wirft niemals, auch nicht bei totem Server
    let threw = false;
    try {
      notifier.notifyRunEvent(
        { siteName: 'S', flowName: 'F', status: 'error', durationMs: 1000 },
        settingsWith(notificationsWithCustom(customCfg({ url: 'http://127.0.0.1:1/tot', bodyTemplate: '{{cookie.x}}' }))),
        deps,
      );
    } catch {
      threw = true;
    }
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(!threw, 'notifyRunEvent wirft niemals (toter Server, Profil-Platzhalter ohne Login)');

    // ------------------------------------------------------------------
    console.log('\n--- sendTestNotification: Beispielwerte + Fehler-Propagation ---');
    captureWarnings();
    saveSettings(settingsWith(notificationsWithCustom(customCfg({
      url: `${mock.url}/test-send`,
      bodyTemplate: '{"site":"{{run.site}}","flow":"{{run.flow}}","login":"{{run.login}}","status":"{{run.status}}","duration":{{run.duration}},"trigger":"{{run.triggeredBy}}"}',
    }))));
    await apiImpl.sendTestNotification('custom');
    restoreWarnings();
    const testHit = findRequest(mock, '/test-send');
    expect(!!testHit, 'Test-Versand erreicht den Mockserver');
    if (testHit) {
      const body = JSON.parse(testHit.body) as Record<string, unknown>;
      expect(body.site === 'TestSite' && body.flow === 'TestFlow' && body.login === 'TestLogin', `Testevent-Beispielwerte interpoliert (${testHit.body})`);
      expect(body.status === 'success' && body.duration === 42 && body.trigger === 'Test', `Testevent status/duration/trigger (${testHit.body})`);
    }

    updateSettings({ notifications: { ...loadSettings().notifications, custom: customCfg({ url: `${mock.url}/fail500` }) } });
    await expectRejects(() => apiImpl.sendTestNotification('custom'), 'Test-Versand propagiert HTTP-Fehler bis in die Oberfläche');
    updateSettings({ notifications: { ...loadSettings().notifications, custom: customCfg({ url: '' }) } });
    await expectRejects(() => apiImpl.sendTestNotification('custom'), 'Test-Versand propagiert Fehlkonfiguration');

    // ------------------------------------------------------------------
    console.log('\n--- Settings-Normalisierung und Deep-Merge ---');
    const settingsFile = path.join(storage.dataDir, 'settings.json');
    fs.writeFileSync(settingsFile, JSON.stringify({ apiEnabled: false }), 'utf-8');
    const migrated = loadSettings();
    expect(migrated.notifications.custom.enabled === false, 'Migration: custom standardmäßig aus');
    expect(migrated.notifications.custom.method === 'POST', 'Migration: Methode standardmäßig POST');
    expect(migrated.notifications.custom.url === '', 'Migration: URL leer');
    fs.writeFileSync(settingsFile, JSON.stringify({
      notifications: {
        custom: {
          enabled: true,
          url: 'http://x',
          method: 'DELETE',
          headers: { gut: 'ja', kaputt: 42 },
          bodyTemplate: 'abc',
          loginSiteId: 's1',
          loginId: 'l1',
        },
      },
    }), 'utf-8');
    const partial = loadSettings();
    expect(partial.notifications.custom.method === 'POST', 'ungültige Methode fällt auf POST zurück');
    expect(partial.notifications.custom.enabled === true && partial.notifications.custom.url === 'http://x', 'Custom-Felder überleben die Normalisierung');
    expect(!!partial.notifications.custom.headers && partial.notifications.custom.headers.gut === 'ja' && !('kaputt' in partial.notifications.custom.headers), 'Header-Normalisierung filtert Nicht-Strings');
    expect(partial.notifications.custom.bodyTemplate === 'abc' && partial.notifications.custom.loginSiteId === 's1' && partial.notifications.custom.loginId === 'l1', 'bodyTemplate/loginSiteId/loginId normalisiert');

    // Deep-Merge: Teil-Patch darf andere custom-Felder nicht verlieren
    saveSettings(settingsWith(notificationsWithCustom(customCfg({
      url: `${mock.url}/merge`,
      method: 'PUT',
      headers: { a: '1' },
      bodyTemplate: 'x',
      loginSiteId: 'site-x',
      loginId: 'login-x',
    }))));
    updateSettings({ notifications: { custom: { url: `${mock.url}/merge-neu` } } as Partial<NotificationSettings> });
    const merged = loadSettings();
    expect(merged.notifications.custom.url === `${mock.url}/merge-neu`, 'Deep-Merge übernimmt geändertes Feld');
    expect(merged.notifications.custom.method === 'PUT', 'Deep-Merge behält Methode');
    expect(merged.notifications.custom.headers?.a === '1', 'Deep-Merge behält Header');
    expect(merged.notifications.custom.loginSiteId === 'site-x' && merged.notifications.custom.loginId === 'login-x', 'Deep-Merge behält Login-Wahl');
    expect(merged.notifications.telegram.enabled === false, 'Deep-Merge behält andere Dienste unangetastet');

    // Leer-Strings leeren Felder (UI-Konvention für „löschen")
    updateSettings({ notifications: { custom: { loginSiteId: '', loginId: '', bodyTemplate: '' } } as Partial<NotificationSettings> });
    const cleared = loadSettings();
    expect(cleared.notifications.custom.loginSiteId === undefined && cleared.notifications.custom.loginId === undefined, 'Leer-String leert die Login-Wahl');
    expect(cleared.notifications.custom.bodyTemplate === undefined, 'Leer-String leert die Body-Vorlage');
    expect(cleared.notifications.custom.url === `${mock.url}/merge-neu`, 'URL bleibt beim Leeren anderer Felder erhalten');

    // ------------------------------------------------------------------
    console.log('\n--- End-to-End: echter Lauf benachrichtigt über custom (browserlos) ---');
    saveSettings(settingsWith(notificationsWithCustom(customCfg({
      url: `${mock.url}/e2e`,
      bodyTemplate: '{"site":"{{run.site}}","flow":"{{run.flow}}","login":"{{run.login}}","status":"{{run.status}}"}',
    }))));
    const now = new Date().toISOString();
    const okFlow: Flow = {
      id: newId(), name: 'API-Veröffentlichung', startUrl: `${mock.url}/`,
      steps: [{
        id: 'check', type: 'apiRequest', method: 'GET',
        url: `${mock.url}/flow-ok`,
        expect: { jsonPath: 'result.state', equals: 'published' },
      } as Step],
      autoSubmit: true, createdAt: now, updatedAt: now,
    };
    const site: Site = {
      id: newId(), name: 'Mock-Seite', baseUrl: mock.url,
      loginUrl: `${mock.url}/login`, createdAt: now, flows: [okFlow],
    };
    storage.saveSite(site);
    const login = storage.ensureDefaultLogin(site.id)!;

    const beforeE2e = countRequests(mock, '/e2e');
    const run = await apiImpl.runFlow(null, site.id, okFlow.id, { loginId: login.id });
    expect(run.status === 'success', `Referenzlauf erfolgreich (${run.errorMessage ?? run.status})`);
    const e2eHit = await waitForRequestCount(mock, '/e2e', beforeE2e + 1, 4000);
    expect(!!e2eHit, 'echter Lauf löst custom-Benachrichtigung aus');
    if (e2eHit) {
      const body = JSON.parse(e2eHit.body) as Record<string, unknown>;
      expect(body.site === 'Mock-Seite' && body.flow === 'API-Veröffentlichung' && body.status === 'success', `echte Lauf-Daten interpoliert (${e2eHit.body})`);
      expect(body.login === login.name, `Login-Name aus dem Lauf interpoliert (war: ${JSON.stringify(body.login)})`);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(countRequests(mock, '/e2e') === beforeE2e + 1, `genau eine Benachrichtigung pro Lauf (war: ${countRequests(mock, '/e2e') - beforeE2e})`);

    // ------------------------------------------------------------------
    console.log('\n--- previewSessionKeys: Maskierung und Fehlerpfade ---');
    expect(maskPreviewValue('') === '(leer)', 'Maskierung: leer');
    expect(maskPreviewValue('kurz') === '••••••', 'Maskierung: kurze Werte vollständig verborgen');
    expect(maskPreviewValue('12345678') === '••••••', 'Maskierung: 8 Zeichen noch verborgen');
    expect(maskPreviewValue('abcdefghijk') === 'abcd…jk', `Maskierung: erste 4 + … + letzte 2 (war: ${maskPreviewValue('abcdefghijk')})`);

    await expectRejects(() => apiImpl.previewSessionKeys('gibts-nicht'), 'previewSessionKeys wirft bei unbekannter Seite');
    await expectRejects(() => apiImpl.previewSessionKeys(site.id, 'gibts-nicht'), 'previewSessionKeys wirft bei unbekanntem Login');

    // ------------------------------------------------------------------
    console.log('\n--- previewSessionKeys: positiver Pfad mit echtem Profil (headless Chrome) ---');
    // Der Mockserver setzt ein Cookie per Set-Cookie und localStorage per
    // Skript. Einmal mit dem Profil besuchen, dann liest der IPC die Schlüssel
    // aus demselben persistenten Profil — Werte bleiben maskiert.
    let browserTestNote = '';
    try {
      const seedPage = await sessionManager.newPage(site.id, login.id, { headlessOverride: true });
      await seedPage.goto(mock.url, { waitUntil: 'domcontentloaded', timeout: 15_000 });
      await seedPage.waitForTimeout(500);
      await seedPage.close().catch(() => undefined);

      const preview = await apiImpl.previewSessionKeys(site.id, login.id);
      const cookieEntry = preview.cookies.find((entry) => entry.key === 'preview_session');
      const lsEntry = preview.localStorage.find((entry) => entry.key === 'preview_ls_key');
      expect(!!cookieEntry, 'Cookie-Schlüssel aus dem Profil in der Vorschau');
      expect(!!lsEntry, 'localStorage-Schlüssel aus dem Profil in der Vorschau');
      if (cookieEntry) {
        expect(cookieEntry.maskedValue === maskPreviewValue('abc123secretvalue456'), `Cookie-Wert maskiert wie erwartet (${cookieEntry.maskedValue})`);
        expect(!cookieEntry.maskedValue.includes('abc123secretvalue456'), 'Vorschau gibt NIEMALS den vollen Cookie-Wert heraus');
      }
      if (lsEntry) {
        expect(lsEntry.maskedValue === 'ls-v…21', `localStorage-Wert maskiert (${lsEntry.maskedValue})`);
        expect(!lsEntry.maskedValue.includes('ls-value-987654321'), 'Vorschau gibt NIEMALS den vollen localStorage-Wert heraus');
      }
      expect(preview.loginId === login.id && preview.loginName === login.name, 'Vorschau nennt Login-ID und -Name');
      expect(JSON.stringify(preview).includes('abc123secretvalue456') === false, 'gesamte IPC-Antwort enthält keinen vollständigen Cookie-Wert');
    } catch (err) {
      browserTestNote = err instanceof Error ? err.message : String(err);
      expect(false, `Browser-gestützter previewSessionKeys-Test (war: ${browserTestNote})`);
    } finally {
      await sessionManager.close(site.id, login.id).catch(() => undefined);
    }
  } finally {
    restoreWarnings();
    fs.rmSync(root, { recursive: true, force: true });
    await mock.close();
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  restoreWarnings();
  console.error('Custom-Notify-Test abgestürzt:', err);
  process.exit(1);
});
