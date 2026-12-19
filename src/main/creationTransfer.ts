import { randomUUID } from 'crypto';
import {
  CREATION_EXPORT_FORMAT,
  CREATION_EXPORT_VERSION,
  LEGACY_CREATION_EXPORT_FORMATS,
} from '@shared/types';
import type {
  CreationExportFile,
  CreationImportResult,
  Flow,
  FormFieldDef,
  FormTemplate,
  Site,
  Step,
} from '@shared/types';

/**
 * Export/Import von „Creations" (Seiten mit Abläufen, Formularvorlagen).
 *
 * Dieses Modul ist bewusst dialog- und electron-frei, damit es in Node-Tests
 * direkt geprüft werden kann. Die IPC-Schicht in api.ts kümmert sich um die
 * nativen Dateidialoge und ruft hier nur die reine Logik auf.
 *
 * Sicherheitsgrundsätze:
 *  - NIEMALS Logins, Cookies, Browser-Profile, Einträge oder Verlauf exportieren.
 *    Die Datenmodelle (Site/FormTemplate) enthalten solche Daten gar nicht —
 *    zusätzlich wird prophylaktisch jeder Objekt-Key entfernt, dessen Name auf
 *    cookies/localStorage/session/token hindeutet (Tiefensuche).
 *  - Feste Werte in type-/select-Schritten, deren Feldumgebung nach Passwort
 *    oder Token aussieht, erzeugen Warnhinweise — der Export wird nie blockiert.
 *  - Beim Import werden ALLE IDs neu generiert und Namenskonflikte mit dem
 *    Suffix „ (importiert)" aufgelöst.
 */

// ---------------------------------------------------------------------------
// Tiefen-Bereinigung: Keys entfernen, deren Name auf Zugangsdaten hindeutet
// ---------------------------------------------------------------------------

/**
 * Schlüsselnamen, die prophylaktisch entfernt werden. Platzhalter-Referenzen
 * der Art `{{cookie.name}}`/`{{localStorage.key}}` in Textwerten bleiben
 * absichtlich erhalten: Sie sind Teil der Ablauf-Definition (der Wert wird
 * erst zur Laufzeit aus dem lokalen Profil gelesen) und enthalten selbst
 * keine Zugangsdaten.
 */
const SENSITIVE_KEY_PATTERN = /cookie|localstorage|sessionstorage|session|token|secret/i;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** true, wenn der Wert nur aus Platzhalter-Referenzen besteht bzw. welche enthält */
function containsPlaceholderReference(value: unknown): boolean {
  return typeof value === 'string' && value.includes('{{');
}

/**
 * Entfernt rekursiv alle Objekt-Keys, deren Name auf Zugangsdaten hindeutet.
 * Ausnahme: String-Werte mit `{{…}}`-Platzhaltern — das sind Verweise auf das
 * lokale Profil, keine echten Secrets, und der Ablauf braucht sie.
 */
export function deepStripSensitiveKeys<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => deepStripSensitiveKeys(entry)) as T;
  }
  if (!isPlainObject(value)) return value;

  const result: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key) && !containsPlaceholderReference(entryValue)) {
      continue;
    }
    result[key] = deepStripSensitiveKeys(entryValue);
  }
  return result as T;
}

// ---------------------------------------------------------------------------
// Sicherheits-Scan: feste Werte, die nach Passwort/Token aussehen
// ---------------------------------------------------------------------------

/** Feld-Hinweise, die auf Zugangsdaten-Eingaben hindeuten */
const CREDENTIAL_HINT_PATTERN = /passw|passwort|kennwort|pwd|token|secret|geheim|api[-_]?key/i;

/**
 * Header-Namen, die typischerweise echte Zugangsdaten tragen. Hart codierte
 * Werte in diesen Headern sind im Gegensatz zu `{{…}}`-Platzhaltern echte
 * Secrets und gehören nicht in eine geteilte Datei.
 */
const CREDENTIAL_HEADER_PATTERN = /^(authorization|cookie|x-api-key|x-auth-token|x-access-token|proxy-authorization)$/i;

function stepTargetText(step: Step): string {
  if (!('target' in step) || !step.target) return '';
  const target = step.target;
  const parts: string[] = [];
  if (target.label) parts.push(target.label);
  if (target.textSnippet) parts.push(target.textSnippet);
  if (target.tagName) parts.push(target.tagName);
  for (const strategy of target.strategies ?? []) {
    parts.push(`${strategy.kind}=${strategy.value}`);
  }
  return parts.join(' ');
}

function looksLikeFixedSource(step: Step): step is Step & { source: { kind: 'fixed'; value: string } } {
  if (!('source' in step) || !step.source) return false;
  const source = step.source as { kind?: string; value?: unknown };
  return source.kind === 'fixed' && typeof source.value === 'string';
}

/**
 * Prüft einen Ablauf auf Inhalte, die vor dem Teilen entfernt werden sollten.
 * Liefert verständliche deutsche Warnhinweise — niemals blockierend.
 */
export function scanFlowForSensitiveContent(flow: Flow): string[] {
  const warnings: string[] = [];

  flow.steps.forEach((step, index) => {
    const position = `Schritt ${index + 1} im Ablauf „${flow.name}"`;

    // 1. Feste Eingabewerte in Feldern, die nach Passwort/Token aussehen.
    //    Platzhalter-Verweise ({{env.…}}/{{cookie.…}}) sind keine Klartext-
    //    Zugangsdaten — sie verweisen nur auf die lokale Verwaltung.
    if (looksLikeFixedSource(step) && step.source.value.trim().length > 0) {
      const context = `${stepTargetText(step)} ${step.note ?? ''}`;
      if (CREDENTIAL_HINT_PATTERN.test(context) && !containsPlaceholderReference(step.source.value)) {
        warnings.push(
          `${position}: fester Text in einem Feld, das nach Passwort/Token aussieht. ` +
          'Der Wert steht im Klartext in der Exportdatei — bitte vor dem Teilen entfernen.',
        );
      }
    }

    // 2. Hart codierte Zugangsdaten in API-Aufruf-Headern
    if (step.type === 'apiRequest' && step.headers) {
      for (const [header, value] of Object.entries(step.headers)) {
        if (!CREDENTIAL_HEADER_PATTERN.test(header)) continue;
        if (containsPlaceholderReference(value)) continue;
        if (typeof value === 'string' && value.trim().length >= 8) {
          warnings.push(
            `${position}: der Header „${header}" enthält einen fest eingetragenen Wert, ` +
            'der wie echte Zugangsdaten aussieht. Besser ein Geheimnis per {{env.…}}-Platzhalter ' +
            '(Einstellungen → Geheimnisse) oder einen {{cookie.…}}-Platzhalter verwenden.',
          );
        }
      }
    }

    // 3. Feste Dateipfade verraten lokale Ordnerstruktur (z. B. Benutzernamen)
    if (step.type === 'upload' && step.source.kind === 'fixedFiles' && step.source.paths.length > 0) {
      warnings.push(
        `${position}: feste Dateipfade (z. B. „${step.source.paths[0]}") verweisen auf den ` +
        'lokalen Rechner des Erstellers und funktionieren auf anderen Rechnern nicht.',
      );
    }
  });

  return warnings;
}

// ---------------------------------------------------------------------------
// Export-Dateien bauen
// ---------------------------------------------------------------------------

function buildExportFile(kind: 'site' | 'form', name: string, warnings: string[]): CreationExportFile {
  return {
    format: CREATION_EXPORT_FORMAT,
    version: CREATION_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    kind,
    name,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

/** Baut die vollständige Exportdatei einer Seite inkl. Warnungen, tiefen-bereinigt. */
export function buildSiteExportFile(site: Site): { file: CreationExportFile; warnings: string[] } {
  const warnings: string[] = [];
  for (const flow of site.flows) {
    warnings.push(...scanFlowForSensitiveContent(flow));
  }

  const exportSite: Site = deepStripSensitiveKeys({
    id: site.id,
    name: site.name,
    baseUrl: site.baseUrl,
    loginUrl: site.loginUrl,
    createdAt: site.createdAt,
    flows: site.flows,
    notes: site.notes,
  });

  const file = buildExportFile('site', site.name, warnings);
  file.site = exportSite;
  return { file, warnings };
}

/** Baut die vollständige Exportdatei eines Formulars. */
export function buildFormExportFile(form: FormTemplate): { file: CreationExportFile; warnings: string[] } {
  const exportForm: FormTemplate = deepStripSensitiveKeys({
    id: form.id,
    name: form.name,
    description: form.description,
    fields: form.fields,
    createdAt: form.createdAt,
    updatedAt: form.updatedAt,
  });

  const file = buildExportFile('form', form.name, []);
  file.form = exportForm;
  return { file, warnings: [] };
}

export function serializeCreationExport(file: CreationExportFile): string {
  return JSON.stringify(file, null, 2);
}

// ---------------------------------------------------------------------------
// Import: Validierung der Exportdatei (verständliche deutsche Fehlertexte)
// ---------------------------------------------------------------------------

const STEP_TYPES = new Set([
  'navigate', 'click', 'type', 'press', 'upload', 'select', 'check',
  'waitFor', 'wait', 'captureUrl', 'extractText', 'assertText', 'expectNavigation', 'apiRequest',
]);

function fail(message: string): never {
  throw new Error(message);
}

function validateTarget(target: unknown, where: string): void {
  if (!isPlainObject(target)) fail(`${where}: das Zielelement fehlt oder ist ungültig.`);
  if (!Array.isArray(target.strategies)) {
    fail(`${where}: dem Zielelement fehlt die Strategie-Liste.`);
  }
}

function validateStep(step: unknown, index: number, flowName: string): void {
  const where = `Schritt ${index + 1} im Ablauf „${flowName}"`;
  if (!isPlainObject(step)) fail(`${where} ist ungültig (kein Objekt).`);
  const type = step.type;
  if (typeof type !== 'string' || !STEP_TYPES.has(type)) {
    fail(`${where} hat einen unbekannten Typ${typeof type === 'string' ? ` („${type}")` : ''}.`);
  }

  switch (type) {
    case 'navigate':
      if (typeof step.url !== 'string' || !step.url.trim()) fail(`${where}: die Navigations-URL fehlt.`);
      break;
    case 'click':
    case 'waitFor':
    case 'check':
      validateTarget(step.target, where);
      break;
    case 'type':
    case 'select':
    case 'assertText':
      validateTarget(step.target, where);
      if (!isPlainObject(step.source) || typeof step.source.kind !== 'string') {
        fail(`${where}: die Wertquelle fehlt oder ist ungültig.`);
      }
      break;
    case 'press':
      if (typeof step.key !== 'string' || !step.key.trim()) fail(`${where}: die Taste fehlt.`);
      break;
    case 'upload':
      validateTarget(step.target, where);
      if (!isPlainObject(step.source) || typeof step.source.kind !== 'string') {
        fail(`${where}: die Dateiquelle fehlt oder ist ungültig.`);
      }
      break;
    case 'wait':
      if (typeof step.ms !== 'number' || !Number.isFinite(step.ms)) fail(`${where}: die Wartezeit fehlt.`);
      break;
    case 'captureUrl':
      if (typeof step.resultKey !== 'string' || !step.resultKey.trim()) {
        fail(`${where}: der Ergebnisname fehlt.`);
      }
      break;
    case 'extractText':
      validateTarget(step.target, where);
      if (typeof step.resultKey !== 'string' || !step.resultKey.trim()) {
        fail(`${where}: der Ergebnisname fehlt.`);
      }
      break;
    case 'apiRequest':
      if (step.method !== 'GET' && step.method !== 'POST') fail(`${where}: die HTTP-Methode ist ungültig.`);
      if (typeof step.url !== 'string' || !step.url.trim()) fail(`${where}: die URL fehlt.`);
      break;
    case 'expectNavigation':
      break;
  }
}

function validateFlow(flow: unknown, index: number): void {
  const position = `Ablauf ${index + 1}`;
  if (!isPlainObject(flow)) fail(`${position} ist ungültig (kein Objekt).`);
  const name = typeof flow.name === 'string' && flow.name.trim() ? flow.name : position;
  if (typeof flow.name !== 'string' || !flow.name.trim()) fail(`${position} hat keinen Namen.`);
  if (typeof flow.startUrl !== 'string' || !flow.startUrl.trim()) {
    fail(`Der Ablauf „${name}" hat keine Start-URL.`);
  }
  if (!Array.isArray(flow.steps)) {
    fail(`Der Ablauf „${name}" hat keine gültige Schrittliste.`);
  }
  flow.steps.forEach((step, stepIndex) => validateStep(step, stepIndex, name));
}

function validateSitePayload(site: unknown): void {
  if (!isPlainObject(site)) fail('Die Seitendaten in der Exportdatei sind ungültig.');
  if (typeof site.name !== 'string' || !site.name.trim()) fail('Der Seite in der Exportdatei fehlt der Name.');
  if (typeof site.baseUrl !== 'string' || !site.baseUrl.trim()) {
    fail('Der Seite in der Exportdatei fehlt die Basis-URL.');
  }
  // Die Login-URL ist bewusst kein Pflichtfeld: Eigene Exporte enthalten sie
  // immer, aber handgeschriebene Dateien nach dem Formatgerüst dürfen sie
  // weglassen — der Import fällt dann auf die Basis-URL als Anmeldeseite zurück.
  if (!Array.isArray(site.flows)) fail('Der Seite in der Exportdatei fehlt die Ablauf-Liste.');
  site.flows.forEach((flow, index) => validateFlow(flow, index));
}

function validateFormPayload(form: unknown): void {
  if (!isPlainObject(form)) fail('Die Formulardaten in der Exportdatei sind ungültig.');
  if (typeof form.name !== 'string' || !form.name.trim()) fail('Dem Formular in der Exportdatei fehlt der Name.');
  if (!Array.isArray(form.fields)) fail('Dem Formular in der Exportdatei fehlt die Feldliste.');
  form.fields.forEach((field: unknown, index: number) => {
    if (!isPlainObject(field) ||
        typeof field.key !== 'string' || !field.key.trim() ||
        typeof field.kind !== 'string' || !field.kind.trim() ||
        typeof field.label !== 'string' || !field.label.trim()) {
      fail(`Feld ${index + 1} des Formulars ist unvollständig (Schlüssel, Art oder Name fehlt).`);
    }
  });
}

/**
 * Liest und validiert eine Exportdatei. Wirft verständliche deutsche
 * Fehlermeldungen bei Format-, Versions- oder Schema-Problemen.
 */
export function parseCreationExport(text: string): CreationExportFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail('Die Datei ist keine gültige JSON-Datei und kann nicht importiert werden.');
  }
  if (!isPlainObject(parsed)) fail('Die Datei enthält kein gültiges Dandelion-Export-Objekt.');

  const format = parsed.format;
  const isAcceptedFormat =
    format === CREATION_EXPORT_FORMAT ||
    (typeof format === 'string' && (LEGACY_CREATION_EXPORT_FORMATS as readonly string[]).includes(format));
  if (!isAcceptedFormat) {
    fail('Die Datei ist kein Dandelion-Export (die erwartete Format-Kennung fehlt).');
  }
  if (parsed.version !== CREATION_EXPORT_VERSION) {
    fail(
      `Die Export-Version ${typeof parsed.version === 'number' || typeof parsed.version === 'string' ? `„${String(parsed.version)}" ` : ''}` +
      `wird nicht unterstützt — erwartet wird Version ${CREATION_EXPORT_VERSION}. ` +
      'Die Datei stammt möglicherweise aus einer neueren Programmversion.',
    );
  }

  const kind = parsed.kind;
  if (kind !== 'site' && kind !== 'form') {
    fail('Die Exportdatei hat keinen gültigen Inhaltstyp („site" oder „form").');
  }
  if (typeof parsed.name !== 'string' || !parsed.name.trim()) {
    fail('Der Exportdatei fehlt der Name des Inhalts.');
  }
  if (kind === 'site') {
    if (parsed.site === undefined) fail('Die Exportdatei enthält keine Seitendaten.');
    validateSitePayload(parsed.site);
  } else {
    if (parsed.form === undefined) fail('Die Exportdatei enthält keine Formulardaten.');
    validateFormPayload(parsed.form);
  }

  return parsed as unknown as CreationExportFile;
}

// ---------------------------------------------------------------------------
// Import: IDs neu generieren, Namenskonflikte auflösen, speichern
// ---------------------------------------------------------------------------

/** Minimaler Storage-Vertrag — so bleibt das Modell ohne Electron testbar. */
export interface CreationImportStore {
  listSites(): Site[];
  saveSite(site: Site): Site;
  ensureDefaultLogin(siteId: string): unknown;
  listForms(): FormTemplate[];
  saveForm(form: FormTemplate): FormTemplate;
}

function uniqueImportName(wanted: string, taken: Set<string>): string {
  let candidate = wanted;
  while (taken.has(candidate.trim().toLowerCase())) {
    candidate = `${candidate} (importiert)`;
  }
  return candidate;
}

/**
 * Vergibt für alle IDs im Baum frische UUIDs. Referenzen innerhalb des Exports
 * sind namensbasiert (z. B. Formularfeld-Namen in Wertquellen) und überleben
 * dadurch automatisch; die ID-Tabelle wird trotzdem geführt, damit künftige
 * Referenzen zentral umgeschrieben werden können.
 */
function remapIds<T>(value: T, idMap: Map<string, string>): T {
  if (Array.isArray(value)) {
    return value.map((entry) => remapIds(entry, idMap)) as T;
  }
  if (!isPlainObject(value)) return value;

  const result: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(value)) {
    if (key === 'id' && typeof entryValue === 'string' && entryValue) {
      const mapped = idMap.get(entryValue) ?? randomUUID();
      idMap.set(entryValue, mapped);
      result[key] = mapped;
      continue;
    }
    result[key] = remapIds(entryValue, idMap);
  }
  return result as T;
}

function rescanWarnings(file: CreationExportFile): string[] {
  const warnings = new Set<string>();
  // Mitgeführte Warnungen werden tolerant übernommen — handgebastelte Dateien
  // mit Unsinn in diesem Feld dürfen den Import nicht zum Absturz bringen.
  if (Array.isArray(file.warnings)) {
    for (const carried of file.warnings) {
      if (typeof carried === 'string' && carried.trim()) warnings.add(carried);
    }
  }
  if (file.site) {
    for (const flow of file.site.flows) {
      for (const warning of scanFlowForSensitiveContent(flow)) warnings.add(warning);
    }
  }
  return [...warnings];
}

/**
 * Importiert eine bereits validierte Exportdatei in den übergebenen Datenstand.
 * Vergibt alle IDs neu, löst Namenskonflikte mit „ (importiert)" auf und legt
 * für Seiten einen frischen (leeren) Standard-Login an — die Anmeldung erfolgt
 * anschließend wie bei jeder neuen Seite einmal im Browser.
 */
export function importCreationPayload(file: CreationExportFile, store: CreationImportStore): CreationImportResult {
  const now = new Date().toISOString();
  const idMap = new Map<string, string>();

  if (file.kind === 'site') {
    const source = file.site as Site;
    const remapped = remapIds(source, idMap);
    const takenNames = new Set(store.listSites().map((site) => site.name.trim().toLowerCase()));
    const site: Site = {
      id: remapped.id,
      name: uniqueImportName(remapped.name, takenNames),
      baseUrl: remapped.baseUrl,
      loginUrl: typeof remapped.loginUrl === 'string' && remapped.loginUrl.trim() ? remapped.loginUrl : remapped.baseUrl,
      createdAt: now,
      flows: remapped.flows.map((flow) => ({ ...flow, createdAt: now, updatedAt: now })),
      notes: remapped.notes,
    };
    const saved = store.saveSite(site);
    store.ensureDefaultLogin(saved.id);
    return { kind: 'site', name: saved.name, id: saved.id, warnings: rescanWarnings(file) };
  }

  const source = file.form as FormTemplate;
  const remapped = remapIds(source, idMap);
  const takenNames = new Set(store.listForms().map((form) => form.name.trim().toLowerCase()));
  const form: FormTemplate = {
    id: remapped.id,
    name: uniqueImportName(remapped.name, takenNames),
    description: remapped.description,
    fields: remapped.fields.map((field) => ({ ...field }) as FormFieldDef),
    createdAt: now,
    updatedAt: now,
  };
  const saved = store.saveForm(form);
  return { kind: 'form', name: saved.name, id: saved.id, warnings: rescanWarnings(file) };
}
