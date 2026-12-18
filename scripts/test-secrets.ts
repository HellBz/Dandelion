/**
 * Verifikation der zentralen Secrets-Verwaltung (src/main/secretsStore.ts)
 * und des {{env.NAME}}-Platzhalters in apiRequest-Schritten und im
 * custom-Benachrichtigungskanal.
 *
 * Nachweise:
 *  - Store-Rundreise mit injizierter Test-Crypto: setzen/lesen/listen/löschen,
 *    Uppercase-Normalisierung, Namensregeln, leere Werte, Überschreiben
 *  - listSecrets enthält NIEMALS Werte; secrets.json enthält keine Klartextwerte
 *  - Klartext-Fallback ohne Crypto (einmalige Warnung, nie crashen)
 *  - Toleranz gegenüber unlesbaren (fremd verschlüsselten) Werten
 *  - Interpolation {{env.X}} in apiRequest: Auflösung + harter Fehler bei fehlendem Secret
 *  - Maskierung: Secrets landen niemals in Run-Logs (expect-Echo, Fehlermeldung, Netzwerkfehler)
 *  - apiRequest-End-to-End über apiImpl.runFlow gegen Mockserver (browserlos)
 *  - custom-Benachrichtigung mit {{env.X}}: Versand mit Klartextwert am Wire,
 *    fehlendes Secret bleibt stehen + Warnung, URL-Fehler maskiert
 *  - IPC-Rundreise über apiImpl
 *  - Export-Scan: {{env.X}} gilt als sauber, harte Literale warnen weiterhin
 *
 * Bauen:
 *   npx esbuild scripts/test-secrets.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-secrets.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-secrets.js
 */
import * as fs from 'fs';
import * as http from 'http';
import * as os from 'os';
import * as path from 'path';
import type { AddressInfo } from 'net';
import type { Flow, Site, Step } from '../src/shared/types';
import type * as SecretsModule from '../src/main/secretsStore';
import type * as StorageModule from '../src/main/storage';
import type * as ApiModule from '../src/main/api';
import type * as ApiRequestModule from '../src/main/browser/apiRequestStep';
import type * as NotifierModule from '../src/main/notifier';
import type * as TransferModule from '../src/main/creationTransfer';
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
function expectThrows(fn: () => unknown, needle: string, name: string): void {
  try {
    fn();
    expect(false, `${name} (kein Fehler geworfen)`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    expect(message.includes(needle), `${name} (Fehlertext: „${message.slice(0, 100)}")`);
  }
}

// ---------------------------------------------------------------------------
// console.warn-Fänger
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
// HTTP-Mockserver: /echo spiegelt den authorization-Header als JSON zurück,
// damit expect/extract gegen das gesendete Secret prüfen können.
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
      // WICHTIG: /echo-other VOR /echo prüfen — startsWith('/echo') würde
      // /echo-other sonst verschlucken.
      if (url.startsWith('/echo-other')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ result: { echo: 'etwas-anderes' } }));
        return;
      }
      if (url.startsWith('/echo')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ result: { echo: req.headers.authorization ?? '', state: 'published' } }));
        return;
      }
      if (url.startsWith('/plaintext')) {
        // Spiegelt das Secret als KLARTEXT (nicht-JSON) zurück — der Parse-
        // Fehlerauszug in der Fehlermeldung würde es sonst unmaskiert zeigen.
        res.writeHead(200, { 'content-type': 'text/plain' });
        res.end(`echo: ${req.headers.authorization ?? ''}`);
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

/** Einfache reversible Test-Crypto: base64 — nicht Klartext, aber ohne Schlüssel knackbar (nur für Tests!) */
const testCrypto = {
  encrypt: (plain: string): string => Buffer.from(plain, 'utf-8').toString('base64'),
  decrypt: (blob: string): string => Buffer.from(blob, 'base64').toString('utf-8'),
};

const SECRET_VALUE = 'tok-live-geheim-abcdef1234567890';
const SECRET_VALUE_2 = 'zweites-geheim-zyxwvu987654321';

async function main(): Promise<void> {
  console.log('=== MultiPublish Secrets-Verwaltungs-Test ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-secrets-test-'));
  process.env.MF_TEST_USERDATA = path.join(root, 'userdata');

  const mock = await startMockServer();

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const secrets = require('../src/main/secretsStore') as typeof SecretsModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { storage, newId } = require('../src/main/storage') as typeof StorageModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { apiImpl } = require('../src/main/api') as typeof ApiModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { interpolateTemplate } = require('../src/main/browser/apiRequestStep') as typeof ApiRequestModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const notifier = require('../src/main/notifier') as typeof NotifierModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const transfer = require('../src/main/creationTransfer') as typeof TransferModule;

  // Test-Crypto injizieren, BEVOR der Store zum ersten Mal schreibt.
  secrets.configureSecretsCrypto(testCrypto);

  const secretsFile = (): string => {
    const file = path.join(storage.dataDir, 'secrets.json');
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf-8') : '';
  };

  const apiAccessor = {
    getSessionData: async () => ({ cookies: {}, localStorage: {} }),
    vars: {} as Record<string, string>,
    dataset: null as Dataset | null,
    getFallbackPage: async () => {
      throw new Error('nicht benötigt');
    },
    sensitiveValues: new Set<string>(),
  };

  try {
    // ------------------------------------------------------------------
    console.log('--- A: Store-Rundreise mit injizierter Test-Crypto ---');
    const meta = secrets.setSecret('my_token', SECRET_VALUE);
    expect(meta.name === 'MY_TOKEN', `Name wird uppercase normalisiert (war: ${meta.name})`);
    expect(secrets.getSecretValue('MY_TOKEN') === SECRET_VALUE, 'Wert-Rundreise stimmt');
    expect(secrets.getSecretValue('my_token') === SECRET_VALUE, 'Kleinschreibung wird beim Lesen normalisiert');
    expect(secrets.normalizeSecretName('  abc_def  ') === 'ABC_DEF', 'normalizeSecretName trimmt und wandelt');

    const list = secrets.listSecrets();
    expect(list.length === 1 && list[0].name === 'MY_TOKEN', 'listSecrets enthält das Secret');
    expect(typeof list[0].createdAt === 'string' && typeof list[0].updatedAt === 'string', 'listSecrets liefert Zeitstempel');
    expect(!JSON.stringify(list).includes(SECRET_VALUE), 'listSecrets enthält NIEMALS Werte');
    expect(!Object.keys(list[0]).some((key) => key.toLowerCase().includes('value')), 'listSecrets hat gar kein Wert-Feld');

    const fileText = secretsFile();
    expect(fileText.length > 0, 'secrets.json wurde geschrieben');
    expect(!fileText.includes(SECRET_VALUE), 'verschlüsselte Datei enthält KEINEN Klartextwert');
    expect(fileText.includes('enc:'), 'Wert liegt mit enc:-Prefix verschlüsselt vor');

    // Namensregeln
    expectThrows(() => secrets.setSecret('mit leerzeichen', 'x'), 'Ungültiger Geheimnis-Name', 'Leerzeichen im Namen wird abgelehnt');
    expectThrows(() => secrets.setSecret('minus-name', 'x'), 'Ungültiger Geheimnis-Name', 'Bindestrich im Namen wird abgelehnt');
    expectThrows(() => secrets.setSecret('umlautü', 'x'), 'Ungültiger Geheimnis-Name', 'Umlaut im Namen wird abgelehnt');
    expectThrows(() => secrets.setSecret('', 'x'), 'Ungültiger Geheimnis-Name', 'leerer Name wird abgelehnt');
    expectThrows(() => secrets.setSecret('VALID', ''), 'darf nicht leer sein', 'leerer Wert wird abgelehnt');
    // lowercase ascii ist dagegen erlaubt und wird automatisch uppercase.
    secrets.setSecret('valid_123', 'ok-wert');
    expect(secrets.getSecretValue('VALID_123') === 'ok-wert', 'lowercase ascii wird uppercase gespeichert');
    secrets.deleteSecret('valid_123');

    // Überschreiben: createdAt bleibt, Wert neu
    const before = secrets.listSecrets().find((entry) => entry.name === 'MY_TOKEN');
    secrets.setSecret('MY_TOKEN', SECRET_VALUE_2);
    const after = secrets.listSecrets().find((entry) => entry.name === 'MY_TOKEN');
    expect(secrets.getSecretValue('MY_TOKEN') === SECRET_VALUE_2, 'Überschreiben ersetzt den Wert');
    expect(!!before && !!after && after.createdAt === before.createdAt, 'createdAt bleibt beim Überschreiben erhalten');
    expect(secrets.listSecrets().filter((entry) => entry.name === 'MY_TOKEN').length === 1, 'Namen sind eindeutig (kein Duplikat nach Überschreiben)');

    // Sortierung + Löschen
    secrets.setSecret('AAA_FIRST', 'eins');
    const sortedNames = secrets.listSecrets().map((entry) => entry.name);
    expect(sortedNames[0] === 'AAA_FIRST', `listSecrets ist nach Name sortiert (${sortedNames.join(',')})`);
    secrets.deleteSecret('AAA_FIRST');
    expect(secrets.getSecretValue('AAA_FIRST') === undefined, 'gelöschtes Secret ist weg');
    expect(!secrets.listSecrets().some((entry) => entry.name === 'AAA_FIRST'), 'gelöschtes Secret fehlt in der Liste');
    secrets.deleteSecret('GIBTS_NICHT');
    expect(true, 'Löschen eines unbekannten Namens ist idempotent (kein Fehler)');

    // ------------------------------------------------------------------
    console.log('\n--- B: Klartext-Fallback ohne Crypto (einmalige Warnung) ---');
    captureWarnings();
    secrets.configureSecretsCrypto(null); // Auto-Erkennung: Stub hat kein safeStorage → Fallback
    secrets.setSecret('FALLBACK_KEY', 'fallback-wert');
    secrets.setSecret('FALLBACK_KEY2', 'fallback-wert-2');
    restoreWarnings();
    expect(warningsWith('Klartext').length === 1, `genau EINE Klartext-Warnung trotz zweier Schreibungen (${warnLog.length}x: ${warnLog.join(' | ').slice(0, 120)})`);
    expect(secretsFile().includes('plain:fallback-wert'), 'Fallback speichert mit plain:-Prefix');
    expect(secrets.getSecretValue('FALLBACK_KEY') === 'fallback-wert', 'Klartext-Rundreise funktioniert');
    // Mischstand: enc:-Werte aus Test-Crypto-Zeit sind jetzt unlesbar, dürfen aber nicht crashen
    expect(secrets.getSecretValue('MY_TOKEN') === undefined, 'fremd verschlüsselter Wert ohne passende Crypto wird wie „fehlt" behandelt (kein Crash)');
    secrets.deleteSecret('FALLBACK_KEY');
    secrets.deleteSecret('FALLBACK_KEY2');
    secrets.configureSecretsCrypto(testCrypto); // zurück zur Test-Crypto

    // ------------------------------------------------------------------
    console.log('\n--- C: Unlesbare Werte stürzen nie ab ---');
    secrets.setSecret('BROKEN_LATER', 'heil');
    const brokenCrypto = {
      encrypt: (plain: string): string => Buffer.from(plain, 'utf-8').toString('base64'),
      decrypt: (): string => {
        throw new Error('anderes Windows-Konto');
      },
    };
    secrets.configureSecretsCrypto(brokenCrypto);
    expect(secrets.getSecretValue('BROKEN_LATER') === undefined, 'Entschlüsselungsfehler → undefined statt Crash');
    expect(secrets.listSecrets().some((entry) => entry.name === 'BROKEN_LATER'), 'Metadaten bleiben trotz unlesbarem Wert sichtbar');
    secrets.configureSecretsCrypto(testCrypto);
    expect(secrets.getSecretValue('BROKEN_LATER') === 'heil', 'mit passender Crypto lesbar');
    secrets.deleteSecret('BROKEN_LATER');

    // ------------------------------------------------------------------
    console.log('\n--- D: Interpolation {{env.X}} in apiRequest-Templates ---');
    secrets.setSecret('API_KEY', SECRET_VALUE);
    const interpolated = await interpolateTemplate('Bearer {{env.API_KEY}}', apiAccessor);
    expect(interpolated === `Bearer ${SECRET_VALUE}`, `env-Platzhalter wird aufgelöst (war: ${interpolated})`);
    expect(apiAccessor.sensitiveValues.has(SECRET_VALUE), 'aufgelöster Wert landet im sensitiveValues-Sammelbecken');
    await expectRejects(() => interpolateTemplate('{{env.FEHLT_KOMPLETT}}', apiAccessor), 'fehlendes Secret ist harter Fehler (apiRequest)');
    let missingMsg = '';
    try {
      await interpolateTemplate('{{env.FEHLT_KOMPLETT}}', apiAccessor);
    } catch (err) {
      missingMsg = err instanceof Error ? err.message : String(err);
    }
    expect(missingMsg.includes('FEHLT_KOMPLETT') && missingMsg.includes('Geheimnisse'), `Fehlertext nennt Secret und Einstellungs-Ort (war: ${missingMsg})`);
    expect(!missingMsg.includes(SECRET_VALUE), 'Fehlertext enthält kein fremdes Secret');

    // Maskierung direkt am Store
    expect(secrets.scrubSecretValues(`xx ${SECRET_VALUE} yy`) === `xx ${secrets.SECRET_VALUE_MASK} yy`, 'scrubSecretValues maskiert den Klartextwert vollständig');
    expect(secrets.scrubSecretValues('unbeteiligter text') === 'unbeteiligter text', 'unbeteiligter Text bleibt unverändert');
    secrets.setSecret('KURZ', 'ab');
    expect(secrets.scrubSecretValues('ab und zu').includes('ab'), 'sehr kurze Werte (<4) werden nicht maskiert (Log-Lesbarkeit)');
    secrets.deleteSecret('KURZ');

    // ------------------------------------------------------------------
    console.log('\n--- E: apiRequest e2e gegen Mockserver — Wire-Wert echt, Log maskiert ---');
    const now = new Date().toISOString();
    // Der Server spiegelt den authorization-Header; expect vergleicht mit dem
    // Secret — die Erfolgszeile „result.echo=<secret> ✓" müsste das Secret
    // enthalten, wenn nicht maskiert würde.
    const echoFlow: Flow = {
      id: newId(), name: 'Echo-Flow', startUrl: `${mock.url}/`,
      steps: [{
        id: 'echo', type: 'apiRequest', method: 'POST',
        url: `${mock.url}/echo`,
        headers: { authorization: 'Bearer {{env.API_KEY}}' },
        bodyTemplate: '{"key":"{{env.API_KEY}}"}',
        expect: { jsonPath: 'result.echo', equals: 'Bearer {{env.API_KEY}}' },
      } as Step],
      autoSubmit: true, createdAt: now, updatedAt: now,
    };
    const site: Site = {
      id: newId(), name: 'Mock-Seite', baseUrl: mock.url,
      loginUrl: `${mock.url}/login`, createdAt: now, flows: [echoFlow],
    };
    storage.saveSite(site);
    const login = storage.ensureDefaultLogin(site.id)!;

    const run = await apiImpl.runFlow(null, site.id, echoFlow.id, { loginId: login.id });
    expect(run.status === 'success', `Echo-Lauf erfolgreich (${run.errorMessage ?? run.status})`);
    const echoHit = findRequest(mock, '/echo');
    expect(!!echoHit && echoHit.headers.authorization === `Bearer ${SECRET_VALUE}`, 'Server erhält den ECHTEN Secret-Wert am Wire');
    expect(!!echoHit && echoHit.body.includes(SECRET_VALUE), 'Body am Wire enthält den echten Wert');
    const logText = JSON.stringify(run.log);
    expect(!logText.includes(SECRET_VALUE), 'Run-Log enthält das Secret NICHT (Erfolgspfad)');
    expect(logText.includes(secrets.SECRET_VALUE_MASK), 'Run-Log zeigt die Vollmaskierung in der expect-Zeile');
    expect(logText.includes('result.echo='), 'expect-Zusammenfassung bleibt prinzipiell lesbar');

    // Fehlerpfad: Server liefert etwas anderes, expect verlangt das Secret —
    // die Fehlermeldung „erwartet <secret>" darf das Secret nicht verraten.
    const mismatchFlow: Flow = {
      id: newId(), name: 'Mismatch-Flow', startUrl: `${mock.url}/`,
      steps: [{
        id: 'mismatch', type: 'apiRequest', method: 'GET',
        url: `${mock.url}/echo-other`,
        headers: { authorization: 'Bearer {{env.API_KEY}}' },
        expect: { jsonPath: 'result.echo', equals: '{{env.API_KEY}}' },
      } as Step],
      autoSubmit: true, createdAt: now, updatedAt: now,
    };
    storage.saveSite({ ...site, flows: [echoFlow, mismatchFlow] });
    const mismatchRun = await apiImpl.runFlow(null, site.id, mismatchFlow.id, { loginId: login.id });
    expect(mismatchRun.status === 'error', 'Mismatch-Lauf scheitert wie erwartet');
    const mismatchLog = JSON.stringify(mismatchRun.log) + (mismatchRun.errorMessage ?? '');
    expect(!mismatchLog.includes(SECRET_VALUE), `Fehlermeldung enthält das Secret NICHT (war: ${(mismatchRun.errorMessage ?? '').slice(0, 130)})`);
    expect(mismatchLog.includes(secrets.SECRET_VALUE_MASK), 'Fehlermeldung zeigt die Maskierung');
    expect(mismatchLog.includes('Erwartungsprüfung fehlgeschlagen'), 'Fehlerursache bleibt verständlich');

    // Parse-Fehler-Pfad: Der Server spiegelt das Secret als Klartext (kein
    // JSON) — der Antwort-Auszug in der Fehlermeldung muss maskiert werden.
    const plainFlow: Flow = {
      id: newId(), name: 'Plain-Flow', startUrl: `${mock.url}/`,
      steps: [{
        id: 'plain', type: 'apiRequest', method: 'GET',
        url: `${mock.url}/plaintext`,
        headers: { authorization: '{{env.API_KEY}}' },
        expect: { jsonPath: 'result.echo' },
      } as Step],
      autoSubmit: true, createdAt: now, updatedAt: now,
    };
    storage.saveSite({ ...site, flows: [echoFlow, mismatchFlow, plainFlow] });
    const plainRun = await apiImpl.runFlow(null, site.id, plainFlow.id, { loginId: login.id });
    expect(plainRun.status === 'error', 'Klartext-Antwort scheitert am JSON-Parsing');
    const plainLog = JSON.stringify(plainRun.log) + (plainRun.errorMessage ?? '');
    expect((plainRun.errorMessage ?? '').includes('kein JSON'), `Fehlerursache ist der JSON-Parsefehler (war: ${(plainRun.errorMessage ?? '').slice(0, 100)})`);
    expect(!plainLog.includes(SECRET_VALUE), 'Antwort-Auszug in der Fehlermeldung ist maskiert');

    // Extract-Pfad: Der Server spiegelt das Secret, der Flow extrahiert es —
    // die extract-Zusammenfassung darf weder den vollen Wert noch die
    // Teilmaskierung (erste 4 + letzte 2 Zeichen) des Secrets zeigen.
    const extractFlow: Flow = {
      id: newId(), name: 'Extract-Flow', startUrl: `${mock.url}/`,
      steps: [{
        id: 'extract', type: 'apiRequest', method: 'GET',
        url: `${mock.url}/echo`,
        headers: { authorization: '{{env.API_KEY}}' },
        expect: { jsonPath: 'result.state', equals: 'published' },
        extract: [{ key: 'echoed', jsonPath: 'result.echo' }],
      } as Step],
      autoSubmit: true, createdAt: now, updatedAt: now,
    };
    storage.saveSite({ ...site, flows: [echoFlow, mismatchFlow, plainFlow, extractFlow] });
    const extractRun = await apiImpl.runFlow(null, site.id, extractFlow.id, { loginId: login.id });
    expect(extractRun.status === 'success', `Extract-Lauf erfolgreich (${extractRun.errorMessage ?? extractRun.status})`);
    const extractLog = JSON.stringify(extractRun.log);
    expect(!extractLog.includes(SECRET_VALUE), 'extract-Zusammenfassung enthält das Secret NICHT vollständig');
    // Teilmaskierung verrät erste 4 Zeichen — auch das darf nicht vorkommen.
    expect(!extractLog.includes(SECRET_VALUE.slice(0, 4) + '…'), 'extract-Zusammenfassung zeigt keine Teilmaskierung des Secrets');
    expect(extractLog.includes(`echoed=${secrets.SECRET_VALUE_MASK}`), 'extract-Zusammenfassung zeigt die Vollmaskierung');
    // Unbeteiligte extrahierte Werte behalten die normale Teilmaskierung:
    // (state ist kurz genug und bleibt lesbar — hier indirekt über expect geprüft)

    // ------------------------------------------------------------------
    console.log('\n--- F: fehlendes Secret-Verhalten im Lauf ---');
    const missingFlow: Flow = {
      id: newId(), name: 'Missing-Flow', startUrl: `${mock.url}/`,
      steps: [{
        id: 'missing', type: 'apiRequest', method: 'GET',
        url: `${mock.url}/echo`,
        headers: { authorization: 'Bearer {{env.UNBEKANNTES_SECRET}}' },
      } as Step],
      autoSubmit: true, createdAt: now, updatedAt: now,
    };
    storage.saveSite({ ...site, flows: [echoFlow, mismatchFlow, plainFlow, missingFlow] });
    const echoCountBefore = mock.requests.filter((request) => request.url.includes('/echo')).length;
    const missingRun = await apiImpl.runFlow(null, site.id, missingFlow.id, { loginId: login.id });
    expect(missingRun.status === 'error', 'Lauf mit fehlendem Secret scheitert (apiRequest = harter Fehler)');
    expect((missingRun.errorMessage ?? '').includes('UNBEKANNTES_SECRET'), `Fehler benennt das fehlende Secret (war: ${missingRun.errorMessage ?? '-'})`);
    expect((missingRun.errorMessage ?? '').includes('Geheimnisse'), 'Fehler verweist auf die Einstellungen');
    const echoCountAfter = mock.requests.filter((request) => request.url.includes('/echo')).length;
    expect(echoCountAfter === echoCountBefore, 'kein Request mit ungelöstem Platzhalter abgesetzt');

    // ------------------------------------------------------------------
    console.log('\n--- G: custom-Benachrichtigung mit {{env.X}} ---');
    const notifyCfg = {
      onFailure: true,
      onSuccess: true,
      telegram: { enabled: false, botToken: '', chatId: '' },
      ntfy: { enabled: false, server: 'https://ntfy.sh', topic: '' },
      discord: { enabled: false, webhookUrl: '' },
      custom: {
        enabled: true,
        url: `${mock.url}/notify`,
        method: 'POST' as const,
        headers: { 'x-token': '{{env.API_KEY}}' },
        bodyTemplate: '{"key":"{{env.API_KEY}}","site":"{{run.site}}"}',
      },
    };
    captureWarnings();
    const notifyResults = await notifier.sendNotifications(notifyCfg, 'Text', 'Titel', {
      event: { siteName: 'S', flowName: 'F', status: 'success', durationMs: 1000 },
    });
    restoreWarnings();
    expect(notifyResults[0]?.ok === true, `custom-Versand mit env erfolgreich (${notifyResults[0]?.error ?? 'ok'})`);
    const notifyHit = findRequest(mock, '/notify');
    expect(notifyHit?.headers['x-token'] === SECRET_VALUE, `env-Wert kommt echt am Wire an (war: ${notifyHit?.headers['x-token'] ?? '-'})`);
    expect(!!notifyHit && notifyHit.body.includes(SECRET_VALUE), 'env-Wert im Body am Wire');
    expect(warnLog.length === 0, `keine Warnungen bei vorhandenem Secret (${warnLog.join(' | ')})`);

    // fehlendes Secret in der Benachrichtigung: bleibt stehen + Warnung
    captureWarnings();
    const missingNotifyCfg = {
      ...notifyCfg,
      custom: { ...notifyCfg.custom, bodyTemplate: '{"key":"{{env.GIBTS_NICHT}}"}' },
    };
    const missingNotifyResults = await notifier.sendNotifications(missingNotifyCfg, 'Text', 'Titel', {
      event: { siteName: 'S', flowName: 'F', status: 'success', durationMs: 1000 },
    });
    restoreWarnings();
    expect(missingNotifyResults[0]?.ok === true, 'Versand läuft trotz fehlendem Secret weiter (Notifier = nachsichtig)');
    const missingHit = mock.requests.filter((request) => request.url.includes('/notify')).pop();
    expect(!!missingHit && missingHit.body.includes('{{env.GIBTS_NICHT}}'), 'fehlender env-Platzhalter bleibt wörtlich stehen');
    expect(warningsWith('GIBTS_NICHT').length >= 1, `Warnung benennt das fehlende Secret (${warnLog.join(' | ')})`);
    expect(warningsWith('nicht in der Secrets-Verwaltung').length >= 1, 'Warnung erklärt die Ursache');

    // URL-Fehler maskiert: ein Secret als (ungültige) URL getippt
    const badUrlCfg = {
      ...notifyCfg,
      custom: { ...notifyCfg.custom, url: '{{env.API_KEY}}' },
    };
    const badUrlResults = await notifier.sendNotifications(badUrlCfg, 'Text', 'Titel', {
      event: { siteName: 'S', flowName: 'F', status: 'success', durationMs: 1000 },
    });
    expect(badUrlResults[0]?.ok === false, 'ungültige URL ist Ergebnisfehler');
    expect(!(badUrlResults[0]?.error ?? '').includes(SECRET_VALUE), `URL-Fehlermeldung maskiert das Secret (war: ${badUrlResults[0]?.error ?? '-'})`);
    expect((badUrlResults[0]?.error ?? '').includes(secrets.SECRET_VALUE_MASK), 'URL-Fehlermeldung zeigt die Maskierung');

    // ------------------------------------------------------------------
    console.log('\n--- H: IPC-Rundreise über apiImpl ---');
    const ipcList0 = await apiImpl.listSecrets();
    expect(Array.isArray(ipcList0), 'listSecrets über IPC liefert eine Liste');
    expect(!JSON.stringify(ipcList0).includes(SECRET_VALUE), 'IPC-listSecrets enthält keine Werte');
    const ipcList1 = await apiImpl.setSecret('ipc_test', 'ipc-geheim-wert');
    expect(ipcList1.some((entry) => entry.name === 'IPC_TEST'), 'setSecret normalisiert uppercase und liefert die Liste');
    expect(JSON.stringify(ipcList1).includes('ipc-geheim-wert') === false, 'setSecret-Antwort enthält keinen Wert');
    expect(secrets.getSecretValue('IPC_TEST') === 'ipc-geheim-wert', 'über IPC gesetzter Wert ist intern lesbar');
    const ipcList2 = await apiImpl.deleteSecret('IPC_TEST');
    expect(!ipcList2.some((entry) => entry.name === 'IPC_TEST'), 'deleteSecret entfernt und liefert die Liste');
    await expectRejects(() => apiImpl.setSecret('ungültig!', 'x'), 'IPC setSecret validiert den Namen');
    await expectRejects(() => apiImpl.setSecret('VALID', ''), 'IPC setSecret lehnt leere Werte ab');

    // ------------------------------------------------------------------
    console.log('\n--- I: Export-Scan behandelt {{env.X}} als sauber ---');
    const scanFlow: Flow = {
      id: 'scan-flow', name: 'Scan', startUrl: 'https://example.com', autoSubmit: false,
      createdAt: now, updatedAt: now,
      steps: [
        {
          id: 'clean', type: 'apiRequest', method: 'POST', url: 'https://example.com/api',
          headers: { authorization: 'Bearer {{env.API_KEY}}', 'x-api-key': '{{env.ANDERER_KEY}}' },
        } as Step,
        {
          id: 'dirty', type: 'apiRequest', method: 'POST', url: 'https://example.com/api',
          headers: { 'x-auth-token': 'harter-literaler-token-wert' },
        } as Step,
        {
          id: 'pwtype', type: 'type',
          target: { strategies: [{ kind: 'placeholder', value: 'Passwort', score: 90 }], label: 'Passwort' },
          source: { kind: 'fixed', value: '{{env.MEIN_PASSWORT}}' },
        } as Step,
      ],
    };
    const scanWarnings = transfer.scanFlowForSensitiveContent(scanFlow);
    expect(!scanWarnings.some((warning) => warning.includes('authorization')), '{{env.X}} im authorization-Header erzeugt KEINE Warnung');
    expect(!scanWarnings.some((warning) => warning.includes('x-api-key')), '{{env.X}} im x-api-key-Header erzeugt KEINE Warnung');
    expect(scanWarnings.some((warning) => warning.includes('x-auth-token')), 'harter literaler Token warnt weiterhin');
    expect(scanWarnings.some((warning) => warning.includes('{{env.…}}')), 'Warntext empfiehlt inzwischen die env-Geheimnisse');
    expect(!scanWarnings.some((warning) => warning.includes('Passwort')), '{{env.X}} als Passwort-Festwert erzeugt KEINE Warnung (Verweis, kein Klartext)');

    const cleanScanFlow: Flow = { ...scanFlow, steps: [scanFlow.steps[0]] };
    expect(transfer.scanFlowForSensitiveContent(cleanScanFlow).length === 0, 'reine env-Nutzung ist vollständig warnfrei');

    // Der Export selbst enthält nur den Verweis — nie einen Wert.
    const exportSite: Site = {
      id: 'export-site', name: 'Exportseite', baseUrl: 'https://example.com', loginUrl: 'https://example.com/login',
      createdAt: now, flows: [scanFlow],
    };
    const { file: exportFile } = transfer.buildSiteExportFile(exportSite);
    const exportText = JSON.stringify(exportFile);
    expect(exportText.includes('{{env.API_KEY}}'), 'Export enthält den env-Verweis');
    expect(!exportText.includes(SECRET_VALUE), 'Export enthält NIEMALS den Secret-Wert');

    // ------------------------------------------------------------------
    console.log('\n--- J: scrub im Lauf auch für cookie-Werte (Gleichbehandlung) ---');
    // cookie-Werte landen wie env-Werte im sensitiveValues-Sammelbecken —
    // die Gleichbehandlung, die die Spezifikation verlangt.
    const cookieAccessor = {
      ...apiAccessor,
      sensitiveValues: new Set<string>(),
      getSessionData: async () => ({ cookies: { session_tok: 'cookie-geheim-123456789' }, localStorage: {} }),
    };
    const cookieInterpolated = await interpolateTemplate('{{cookie.session_tok}}', cookieAccessor);
    expect(cookieInterpolated === 'cookie-geheim-123456789', 'cookie-Auflösung unverändert');
    expect(cookieAccessor.sensitiveValues.has('cookie-geheim-123456789'), 'cookie-Wert landet ebenfalls im Sammelbecken');
  } finally {
    restoreWarnings();
    secrets.configureSecretsCrypto(null);
    fs.rmSync(root, { recursive: true, force: true });
    await mock.close();
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  restoreWarnings();
  console.error('Secrets-Test abgestürzt:', err);
  process.exit(1);
});
