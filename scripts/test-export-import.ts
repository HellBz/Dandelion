/**
 * Rundreise-Test für den Creation-Export/Import.
 *
 * Ablauf:
 *  1. Stefans echte Daten (sites.json/forms.json/logins.json aus %APPDATA%/Dandelion,
 *     mit Fallback auf den Altbestand %APPDATA%/MultiPublish)
 *     werden NUR GELESEN und in ein Temp-Verzeichnis kopiert — alle Schritte danach
 *     arbeiten ausschließlich auf der Kopie, das echte Profil bleibt unangetastet.
 *  2. Export der echten Creality-Site über apiImpl.exportSite (Dialoge per Stub)
 *  3. Datei-Inhalt prüfen: Format, IDs bleiben erhalten, keine Login/Cookie-Daten
 *  4. Import in einen FRISCHEN Datenstand: neue IDs, gleiche Struktur
 *  5. Import in den Originalbestand über apiImpl.importCreation: Namenskonflikt
 *     wird mit „ (importiert)" aufgelöst, erneut neue IDs
 *  6. Sicherheits-Scan mit synthetischer Seite (Passwort-Feld, harter Token,
 *     Metadaten-Müll) — Warnungen + Tiefen-Bereinigung
 *  7. Formular-Rundreise
 *  8. Validierungsfehler: deutsche Fehlermeldungen
 *
 * Bauen:
 *   npx esbuild scripts/test-export-import.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-export-import.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-export-import.js
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import type { Flow, Site, Step } from '../src/shared/types';
import type * as ApiModule from '../src/main/api';
import type * as StorageModule from '../src/main/storage';
import type * as TransferModule from '../src/main/creationTransfer';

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
function expectThrows(fn: () => unknown, needle: string, name: string): void {
  try {
    fn();
    expect(false, `${name} (kein Fehler geworfen)`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    expect(message.includes(needle), `${name} (Fehlertext: „${message.slice(0, 90)}")`);
  }
}

/** Sammelt alle Objekt-Keys, die nach Zugangsdaten aussehen und KEIN Platzhalter sind */
function findSensitiveKeyViolations(value: unknown, trail = '$'): string[] {
  const violations: string[] = [];
  if (Array.isArray(value)) {
    value.forEach((entry, index) => violations.push(...findSensitiveKeyViolations(entry, `${trail}[${index}]`)));
    return violations;
  }
  if (typeof value !== 'object' || value === null) return violations;
  for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
    const location = `${trail}.${key}`;
    if (/cookie|localstorage|sessionstorage|session|token|secret/i.test(key)) {
      const isPlaceholder = typeof entryValue === 'string' && entryValue.includes('{{');
      if (!isPlaceholder) violations.push(location);
    }
    violations.push(...findSensitiveKeyViolations(entryValue, location));
  }
  return violations;
}

function stepsFingerprint(steps: Step[]): string {
  // Strukturvergleich ohne IDs: Typen + Selektoren + Quellen müssen den Rundreise
  // unverändert überstehen.
  return JSON.stringify(steps.map((step) => {
    const clone = { ...(step as unknown as Record<string, unknown>) };
    delete clone.id;
    return clone;
  }));
}

async function main(): Promise<void> {
  console.log('=== Dandelion Export/Import-Rundreise ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mf-export-test-'));
  const sourceDir = path.join(root, 'source-userdata');
  const freshDir = path.join(root, 'fresh-userdata');
  const exportDir = path.join(root, 'exports');
  fs.mkdirSync(path.join(sourceDir, 'data'), { recursive: true });
  fs.mkdirSync(exportDir, { recursive: true });

  // --- Stefans echte Daten NUR LESEN und in die Test-Kopie übernehmen -------
  const realData = path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish', 'data');
  if (!fs.existsSync(path.join(realData, 'sites.json'))) {
    console.error('Keine echten Daten unter %APPDATA%/MultiPublish/data gefunden — Test nicht möglich.');
    process.exit(1);
  }
  for (const file of ['sites.json', 'forms.json', 'logins.json', 'datasets.json']) {
    const source = path.join(realData, file);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(sourceDir, 'data', file));
  }
  console.log('echte Daten gelesen (nur Kopie angelegt, Original unverändert)');

  process.env.MF_TEST_USERDATA = sourceDir;

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const electronStub = require('electron') as { __setDialog: (patch: { saveFilePath?: string | null; openFilePaths?: string[] | null }) => void };
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { storage, Storage } = require('../src/main/storage') as typeof StorageModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { apiImpl } = require('../src/main/api') as typeof ApiModule;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const transfer = require('../src/main/creationTransfer') as typeof TransferModule;

  try {
    const realSites = storage.listSites();
    const creality = realSites.find((site) => site.name === 'Creality Cloud');
    expect(!!creality, 'echte Creality-Cloud-Seite in den Daten gefunden');
    if (!creality) throw new Error('Creality-Site fehlt');

    // ------------------------------------------------------------------
    console.log('\n--- A: Export der echten Creality-Site ---');
    const exportFile = path.join(exportDir, 'creality-export');  // bewusst OHNE Endung
    electronStub.__setDialog({ saveFilePath: exportFile });
    const exportResult = await apiImpl.exportSite(creality.id);
    expect(exportResult !== null, 'exportSite liefert ein Ergebnis (Dialog nicht abgebrochen)');
    expect(!!exportResult && exportResult.filePath.endsWith('.dandelion.json'), `Endung .dandelion.json wird erzwungen (${exportResult?.filePath ?? '-'})`);
    expect(!!exportResult && fs.existsSync(exportResult.filePath), 'Exportdatei existiert auf der Platte');
    expect(Array.isArray(exportResult?.warnings), 'Ergebnis trägt eine (ggf. leere) Warnliste');
    if (!exportResult) throw new Error('Export abgebrochen');

    const rawText = fs.readFileSync(exportResult.filePath, 'utf-8');
    const parsedRaw = JSON.parse(rawText) as {
      format?: string; version?: number; kind?: string; name?: string; exportedAt?: string;
      warnings?: string[]; site?: Site;
    };
    expect(parsedRaw.format === 'dandelion-export', 'Format-Kennung stimmt');
    expect(parsedRaw.version === 1, 'Version ist 1');
    expect(parsedRaw.kind === 'site', 'kind ist „site"');
    expect(parsedRaw.name === 'Creality Cloud', 'Name steht im Kopf der Datei');
    expect(typeof parsedRaw.exportedAt === 'string' && !Number.isNaN(Date.parse(parsedRaw.exportedAt)), 'exportedAt ist ein ISO-Zeitstempel');

    const exportedSite = parsedRaw.site as Site;
    expect(exportedSite.id === creality.id, 'IDs bleiben im Export erhalten (Seiten-ID identisch)');
    expect(exportedSite.flows.length === creality.flows.length, `alle ${creality.flows.length} Abläufe sind im Export`);
    const flowStepsEqual = creality.flows.every((flow) => {
      const exportedFlow = exportedSite.flows.find((candidate) => candidate.id === flow.id);
      return !!exportedFlow && exportedFlow.steps.length === flow.steps.length;
    });
    expect(flowStepsEqual, 'Schritt-Zahlen aller Abläufe stimmen überein');
    expect(exportedSite.loginUrl === creality.loginUrl, 'Login-URL ist im Export enthalten (nur eine URL, keine Zugangsdaten)');

    // --- Datenschutz-Härtetest: nichts Privates darf in der Datei stehen -----
    console.log('\n--- A2: Keine Zugangsdaten/Profile/Logins im Export ---');
    const violations = findSensitiveKeyViolations(JSON.parse(rawText));
    expect(violations.length === 0, `keine sensitiven Keys ohne Platzhalter im Export${violations.length ? ` — gefunden: ${violations.slice(0, 3).join(', ')}` : ''}`);
    expect(rawText.includes('{{cookie.model_token}}'), 'Platzhalter-Verweise ({{cookie.…}}) bleiben erhalten — der Ablauf braucht sie');
    expect(!rawText.includes('profilePath'), 'keine Profil-Pfade im Export');
    expect(!rawText.includes('Standard-Login'), 'keine Login-Namen im Export');
    const realLogins = JSON.parse(fs.readFileSync(path.join(sourceDir, 'data', 'logins.json'), 'utf-8')) as { name: string }[];
    const leakedLogin = realLogins.find((login) => login.name.length > 3 && rawText.includes(login.name));
    expect(!leakedLogin, `kein einziger echte Login-Name in der Datei${leakedLogin ? ` — LECK: ${leakedLogin.name}` : ''}`);

    // ------------------------------------------------------------------
    console.log('\n--- B: Import in einen FRISCHEN Datenstand ---');
    process.env.MF_TEST_USERDATA = freshDir;  // der Stub liest die Variable beim Konstruktor-Zeitpunkt
    const freshStorage = new Storage();
    const parsedFile = transfer.parseCreationExport(rawText);
    const importResult = transfer.importCreationPayload(parsedFile, freshStorage);
    expect(importResult.kind === 'site', 'Import meldet kind „site"');
    expect(importResult.name === 'Creality Cloud', 'kein Namenskonflikt im frischen Stand — Name bleibt');
    expect(importResult.id !== creality.id, 'die importierte Seite bekommt eine NEUE ID');

    const importedSites = freshStorage.listSites();
    expect(importedSites.length === 1, 'frischer Stand enthält genau eine Seite');
    const imported = importedSites[0];
    expect(imported.flows.length === creality.flows.length, 'Ablauf-Anzahl überlebt die Rundreise');
    const allIdsFresh = new Set<string>();
    let structureOk = true;
    let idsAllNew = true;
    let idsUnique = true;
    for (const originalFlow of creality.flows) {
      const importedFlow = imported.flows.find((candidate) => candidate.name === originalFlow.name);
      if (!importedFlow) { structureOk = false; break; }
      if (importedFlow.id === originalFlow.id) idsAllNew = false;
      if (allIdsFresh.has(importedFlow.id)) idsUnique = false;
      allIdsFresh.add(importedFlow.id);
      if (stepsFingerprint(importedFlow.steps) !== stepsFingerprint(originalFlow.steps)) structureOk = false;
      for (let i = 0; i < originalFlow.steps.length; i++) {
        if (importedFlow.steps[i].id === originalFlow.steps[i].id) idsAllNew = false;
        if (allIdsFresh.has(importedFlow.steps[i].id)) idsUnique = false;
        allIdsFresh.add(importedFlow.steps[i].id);
      }
    }
    expect(structureOk, 'Schritt-Struktur (Typen, Selektoren, Quellen) ist nach der Rundreise identisch');
    expect(idsAllNew, 'ALLE IDs (Seite, Abläufe, Schritte) wurden neu generiert');
    expect(idsUnique, 'alle neuen IDs sind eindeutig');
    expect(imported.id !== creality.id && imported.loginUrl === creality.loginUrl && imported.baseUrl === creality.baseUrl, 'Fachdaten bleiben, IDs nicht');
    const freshLogins = freshStorage.listLogins().filter((login) => login.siteId === imported.id);
    expect(freshLogins.length === 1, 'frischer (leerer) Standard-Login wird für die importierte Seite angelegt');

    // ------------------------------------------------------------------
    console.log('\n--- C: Import in den Originalbestand (Namenskonflikt) über die API ---');
    electronStub.__setDialog({ openFilePaths: [exportResult.filePath] });
    const collision1 = await apiImpl.importCreation();
    expect(!!collision1 && collision1.kind === 'site', 'API-Import meldet eine Seite');
    expect(collision1?.name === 'Creality Cloud (importiert)', `Namenskonflikt wird mit Suffix gelöst („${collision1?.name ?? '-'}")`);
    expect(!!collision1 && collision1.id !== creality.id, 'Kollisions-Import vergibt ebenfalls neue ID');
    const collision2 = await apiImpl.importCreation();
    expect(collision2?.name === 'Creality Cloud (importiert) (importiert)', 'wiederholter Import bleibt eindeutig benannt');
    expect(storage.listSites().length === realSites.length + 2, 'Originalbestand plus zwei Importe liegen sauber nebeneinander');
    const originalAfter = storage.getSite(creality.id);
    expect(!!originalAfter && originalAfter.flows.length === creality.flows.length, 'die Original-Seite bleibt unverändert');

    // ------------------------------------------------------------------
    console.log('\n--- D: Sicherheits-Scan und Tiefen-Bereinigung (synthetisch) ---');
    const now = new Date().toISOString();
    const evilFlow: Flow = {
      id: 'evil-flow', name: 'Böser Ablauf', startUrl: 'https://example.com', autoSubmit: false,
      createdAt: now, updatedAt: now,
      steps: [
        {
          id: 's1', type: 'type',
          target: { strategies: [{ kind: 'placeholder', value: 'Passwort eingeben', score: 90 }], label: 'Passwort' },
          source: { kind: 'fixed', value: 'geheim123' },
        },
        {
          id: 's2', type: 'type',
          target: { strategies: [{ kind: 'css', value: 'input[name="title"]', score: 80 }], label: 'Titel' },
          source: { kind: 'fixed', value: 'Ganz normaler Titel' },
        },
        {
          id: 's3', type: 'apiRequest', method: 'POST', url: 'https://example.com/api',
          headers: {
            authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9-echt',
            'x-xsrf-token': '{{cookie.xsrf}}',
          },
        },
        {
          id: 's4', type: 'upload',
          target: { strategies: [{ kind: 'css', value: 'input[type=file]', score: 80 }] },
          source: { kind: 'fixedFiles', paths: ['C:\\Users\\stefa\\secret\\modell.stl'] },
        },
      ],
    };
    // Simuliert versehentlich mitgeschleppte Metadaten (z. B. aus einem Handpatche)
    const pollutedFlow = { ...evilFlow, cookies: { model_token: 'echtes-geheimnis' }, sessionData: 'abc' } as unknown as Flow;
    const evilSite: Site = {
      id: 'evil-site', name: 'Testseite', baseUrl: 'https://example.com', loginUrl: 'https://example.com/login',
      createdAt: now, flows: [pollutedFlow],
    };
    const { file: evilExport, warnings } = transfer.buildSiteExportFile(evilSite);
    expect(warnings.some((warning) => warning.includes('Passwort')), 'Passwort-artiger Festwert erzeugt eine Warnung');
    expect(!warnings.some((warning) => warning.includes('Titel')), 'normaler Festwert erzeugt KEINE Warnung');
    expect(warnings.some((warning) => warning.includes('authorization')), 'hart codierter Authorization-Header erzeugt eine Warnung');
    expect(warnings.some((warning) => warning.includes('Dateipfade')), 'feste Dateipfade erzeugen eine Warnung');
    const evilText = JSON.stringify(evilExport);
    expect(!evilText.includes('echtes-geheimnis'), 'mitgeschleppte cookie-Metadaten werden entfernt');
    expect(!evilText.includes('sessionData'), 'session-Keys werden entfernt');
    expect(evilText.includes('{{cookie.xsrf}}'), 'Platzhalter-Header bleiben trotz token im Key-Namen erhalten');
    expect(evilText.includes('geheim123'), 'WARNUNG statt Zensur: der Festwert selbst bleibt erhalten (Nutzer wird gewarnt, nicht blockiert)');
    expect(Array.isArray(evilExport.warnings) && evilExport.warnings.length === warnings.length, 'Warnungen stehen auch in der Exportdatei');

    // ------------------------------------------------------------------
    console.log('\n--- E: Formular-Rundreise ---');
    const forms = storage.listForms();
    const standardForm = forms.find((form) => form.name === 'Standard-Formular') ?? forms[0];
    expect(!!standardForm, 'ein Formular existiert in den echten Daten');
    const formExportPath = path.join(exportDir, 'formular-export.dandelion.json');
    electronStub.__setDialog({ saveFilePath: formExportPath });
    const formExportResult = await apiImpl.exportForm(standardForm.id);
    expect(!!formExportResult && fs.existsSync(formExportResult.filePath), 'Formular-Export schreibt eine Datei');
    expect(formExportResult?.warnings.length === 0, 'Formular-Exporte haben keine Sicherheitswarnungen');

    const formParsed = transfer.parseCreationExport(fs.readFileSync(formExportResult!.filePath, 'utf-8'));
    expect(formParsed.kind === 'form', 'Formular-Export hat kind „form"');
    // frischer Stand: eigener Unterordner, damit keine Altlasten stören
    process.env.MF_TEST_USERDATA = path.join(root, 'fresh-forms-userdata');
    const freshFormStoreClean = new Storage();
    const formImport = transfer.importCreationPayload(formParsed, freshFormStoreClean);
    expect(formImport.kind === 'form', 'Formular-Import meldet kind „form"');
    expect(formImport.id !== standardForm.id, 'importiertes Formular bekommt neue ID');
    const importedForm = freshFormStoreClean.listForms().find((form) => form.id === formImport.id);
    expect(!!importedForm, 'importiertes Formular liegt im Storage');
    expect(!!importedForm && JSON.stringify(importedForm.fields) === JSON.stringify(standardForm.fields), 'Feldliste des Formulars überlebt die Rundreise exakt');
    expect(!!importedForm && importedForm.name === standardForm.name, 'kein Konflikt im frischen Stand — Formularname bleibt');

    // ------------------------------------------------------------------
    console.log('\n--- F: Validierung mit deutschen Fehlermeldungen ---');
    expectThrows(() => transfer.parseCreationExport('das ist kein json'), 'JSON', 'kaputte JSON-Datei');
    expectThrows(() => transfer.parseCreationExport('{"format":"fremdformat"}'), 'Dandelion-Export', 'fremdes Format');
    expectThrows(() => transfer.parseCreationExport(JSON.stringify({ format: 'dandelion-export', version: 99, kind: 'site', name: 'x' })), 'Version', 'unbekannte Version');
    expectThrows(() => transfer.parseCreationExport(JSON.stringify({ format: 'dandelion-export', version: 1, kind: 'site', name: 'x' })), 'Seitendaten', 'fehlende Seitendaten');
    expectThrows(() => transfer.parseCreationExport(JSON.stringify({
      format: 'dandelion-export', version: 1, kind: 'site', name: 'x',
      site: { name: 'S', baseUrl: 'https://x.de', loginUrl: 'https://x.de/login', flows: [{ name: 'F', startUrl: 'https://x.de', steps: [{ type: 'navigate' }] }] },
    })), 'Schritt 1', 'Schemafehler nennt den Schritt');
    expectThrows(() => transfer.parseCreationExport(JSON.stringify({
      format: 'dandelion-export', version: 1, kind: 'site', name: 'x',
      site: { name: 'S', baseUrl: 'https://x.de', loginUrl: 'https://x.de/login', flows: [{ name: 'F', startUrl: 'https://x.de', steps: [{ type: 'teleport' }] }] },
    })), 'unbekannten Typ', 'unbekannter Schritt-Typ wird gemeldet');
    // Altdateien aus der MultiPublish-Zeit müssen weiterhin importierbar bleiben.
    const validMinimal = transfer.parseCreationExport(JSON.stringify({
      format: 'multipublish-export', version: 1, kind: 'form', name: 'Mini',
      form: { name: 'Mini', fields: [] },
    }));
    expect(validMinimal.kind === 'form', 'Legacy-Format multipublish-export wird weiterhin akzeptiert');

    // Handgeschriebene Dateien nach dem Formatgerüst dürfen die Login-URL weglassen
    const noLoginUrl = transfer.parseCreationExport(JSON.stringify({
      format: 'dandelion-export', version: 1, kind: 'site', name: 'Handgemacht',
      site: { name: 'Handgemacht', baseUrl: 'https://example.com', flows: [] },
    }));
    process.env.MF_TEST_USERDATA = path.join(root, 'fresh-handmade-userdata');
    const handmadeStore = new Storage();
    const handmadeImport = transfer.importCreationPayload(noLoginUrl, handmadeStore);
    const handmadeSite = handmadeStore.getSite(handmadeImport.id);
    expect(!!handmadeSite && handmadeSite.loginUrl === 'https://example.com', 'fehlende Login-URL fällt auf die Basis-URL zurück');

    // Abbruch des Dialogs bleibt still (null)
    electronStub.__setDialog({ saveFilePath: null });
    const canceled = await apiImpl.exportSite(creality.id);
    expect(canceled === null, 'Abbruch des Speicherdialogs liefert null');
    electronStub.__setDialog({ openFilePaths: null });
    const canceledImport = await apiImpl.importCreation();
    expect(canceledImport === null, 'Abbruch des Öffnendialogs liefert null');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Export/Import-Test abgestürzt:', err);
  process.exit(1);
});
