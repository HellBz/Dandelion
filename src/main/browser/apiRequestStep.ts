import type { Dataset, Step } from '@shared/types';
import type { Page } from 'playwright-core';
import { builtinPlaceholderValue, interpolatePlaceholders, referencesSessionPlaceholders } from '../placeholders';
import { getSecretValue, scrubSecretValues, SECRET_VALUE_MASK } from '../secretsStore';
import { sessionManager } from './sessionManager';

/**
 * Ausführung von apiRequest-Schritten: HTTP-Aufrufe direkt aus dem Main-
 * Prozess, mit automatischem Fallback in den Browser-Kontext des Logins,
 * wenn eine Schutzschicht (z. B. Cloudflare) den direkten Aufruf blockiert.
 *
 * Platzhalter in url/headers/bodyTemplate/expect.equals:
 *   {{cookie.NAME}} / {{localStorage.KEY}} — aus dem Browser-Profil
 *   {{env.NAME}}       — Geheimnis aus der zentralen Secrets-Verwaltung
 *   {{field.X}}        — Eintragsfeld (wie bei type-Schritten)
 *   {{var.key}}        — zuvor per extract gelegter Wert
 *   {{uuid}} / {{unixtime}} / {{unixtimeMinus90d}} / {{unixtimeTodayUtc}}
 *
 * Geheimnisschutz: Aufgelöste env-/cookie-/localStorage-Werte werden über
 * den Accessor in sensitiveValues gesammelt und zusammen mit allen im
 * Secrets-Store bekannten Werten aus jedem Log-Text (Zusammenfassungen UND
 * Fehlermeldungen) vollmaskiert — Secrets landen niemals im Run-Log.
 */

export interface SessionDataAccessor {
  /** Liest (gecacht) Cookies + localStorage des aktuellen Login-Profils */
  getSessionData(): Promise<{ cookies: Record<string, string>; localStorage: Record<string, string> }>;
  /** Lauf-Kontext: per extract gelegte Werte */
  vars: Record<string, string>;
  /** Eintragsdaten für {{field.…}} (null bei eintragslosen Läufen) */
  dataset: Dataset | null;
  /** Liefert eine Browser-Page für den Fallback-Modus (lazy) */
  getFallbackPage(): Promise<Page>;
  /**
   * Sammelbecken für während der Interpolation aufgelöste sensitive Werte
   * (Cookies, localStorage, Secrets). Optional — der flowRunner legt es an,
   * direkte Test-Aufrufer dürfen es weglassen (dann schützt nur noch der
   * Secrets-Store selbst vor Wert-Leaks im Log).
   */
  sensitiveValues?: Set<string>;
}

export interface ApiRequestOutcome {
  status: number;
  /** 'direct' = node-fetch aus dem Main-Prozess, 'browser' = evaluate im Profil-Kontext */
  mode: 'direct' | 'browser';
  /** Geprüfter expect-Wert (für die Log-Zeile) */
  expectSummary?: string;
  /** Extrahierte Werte (für die Log-Zeile, bereits maskiert wo nötig) */
  extractedSummary?: string;
}

type ApiStep = Extract<Step, { type: 'apiRequest' }>;

const DATASET_REQUIRED =
  'Dieser Schritt braucht einen Eintrag — die Vorlage verwendet {{field.…}}, der Lauf hat aber keinen Eintrag.';

// ---------------------------------------------------------------------------
// jsonPath: einfache Dot-Notation mit optionalem [n]-Index,
// z. B. "result.checkinDays[0].checkinDay"
// ---------------------------------------------------------------------------

export function getByJsonPath(data: unknown, path: string): unknown {
  let current: unknown = data;
  const segments = path.split('.').filter((segment) => segment.length > 0);
  for (const segment of segments) {
    if (current === null || current === undefined) return undefined;
    const match = /^([^[\]]+)((?:\[\d+\])*)$/.exec(segment);
    if (!match) return undefined;
    const [, key, indexPart] = match;
    if (typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
    if (indexPart) {
      for (const indexMatch of indexPart.matchAll(/\[(\d+)\]/g)) {
        if (!Array.isArray(current)) return undefined;
        current = current[Number(indexMatch[1])];
      }
    }
  }
  return current;
}

// ---------------------------------------------------------------------------
// Interpolation
// ---------------------------------------------------------------------------

function datasetFieldValue(dataset: Dataset | null, field: string): string {
  if (!dataset) throw new Error(DATASET_REQUIRED);
  if (field === 'tags') return dataset.tags.join(', ');
  if (field.startsWith('custom:')) return dataset.customFields[field.slice(7)] ?? '';
  return (dataset as unknown as Record<string, string>)[field] ?? '';
}

/**
 * Ersetzt alle {{…}}-Platzhalter. Session-Daten werden nur gelesen, wenn die
 * Vorlage sie auch referenziert (cookie./localStorage.) — so bleiben einfache
 * Aufrufe frei von Profil-Zugriffen. Fehlende Schlüssel sind ein harter
 * Fehler mit klarem Hinweis statt eines stillen Leerstrings.
 * Die eigentliche Ersetzungsmechanik liegt im gemeinsamen Modul
 * src/main/placeholders.ts (geteilt mit dem custom-Benachrichtigungskanal).
 */
export async function interpolateTemplate(template: string, accessor: SessionDataAccessor): Promise<string> {
  const session = referencesSessionPlaceholders(template) ? await accessor.getSessionData() : null;

  return interpolatePlaceholders(template, {
    unresolved: 'throw',
    resolve: (expr) => {
      const builtin = builtinPlaceholderValue(expr);
      if (builtin !== undefined) return builtin;

      const dot = expr.indexOf('.');
      const prefix = dot > 0 ? expr.slice(0, dot) : '';
      const name = dot > 0 ? expr.slice(dot + 1) : '';

      if (prefix === 'cookie') {
        const value = session?.cookies[name];
        if (value === undefined) throw new Error(`Cookie „${name}“ nicht im Browser-Profil gefunden`);
        if (value) accessor.sensitiveValues?.add(value);
        return value;
      }
      if (prefix === 'localStorage') {
        const value = session?.localStorage[name];
        if (value === undefined) throw new Error(`localStorage-Schlüssel „${name}“ nicht im Browser-Profil gefunden`);
        if (value) accessor.sensitiveValues?.add(value);
        return value;
      }
      if (prefix === 'env') {
        const value = getSecretValue(name);
        if (value === undefined) {
          throw new Error(
            `Geheimnis „${name}“ nicht gefunden — bitte in den Einstellungen unter „Geheimnisse“ anlegen.`,
          );
        }
        accessor.sensitiveValues?.add(value);
        return value;
      }
      if (prefix === 'field') {
        return datasetFieldValue(accessor.dataset, name);
      }
      if (prefix === 'var') {
        const value = accessor.vars[name];
        if (value === undefined) throw new Error(`Lauf-Variable „${name}“ nicht gefunden — wird sie vorher per extract gelegt?`);
        return value;
      }
      // undefined → der Kern wirft „Unbekannter Platzhalter" — unbekannte
      // Platzhalter bleiben so sichtbar statt still zu verschwinden.
      return undefined;
    },
  });
}

/** true, wenn irgendeine Vorlage des Schritts Session-Daten referenziert */
export function apiRequestNeedsSession(step: ApiStep): boolean {
  const texts = [step.url, step.bodyTemplate ?? '', ...Object.values(step.headers ?? {})];
  return texts.some((text) => referencesSessionPlaceholders(text));
}

// ---------------------------------------------------------------------------
// HTTP-Ausführung
// ---------------------------------------------------------------------------

interface RawResponse {
  status: number;
  contentType: string;
  bodyText: string;
}

/** Cloudflare-/Schutzschicht-Heuristik: HTML oder klassische Block-Status */
function looksBlocked(raw: RawResponse): boolean {
  if (raw.status === 403 || raw.status === 503) return true;
  return /text\/html/i.test(raw.contentType) && raw.bodyText.trimStart().startsWith('<');
}

async function directFetch(
  url: string,
  method: 'GET' | 'POST',
  headers: Record<string, string>,
  body: string | undefined,
  cookieHeader: string | undefined,
  userAgent: string,
): Promise<RawResponse> {
  const finalHeaders: Record<string, string> = {
    'user-agent': userAgent,
    ...headers,
  };
  if (cookieHeader && !Object.keys(finalHeaders).some((key) => key.toLowerCase() === 'cookie')) {
    finalHeaders['cookie'] = cookieHeader;
  }
  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: method === 'POST' ? (body ?? '') : undefined,
    redirect: 'follow',
  });
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    bodyText: await response.text(),
  };
}

async function browserFetch(
  page: Page,
  url: string,
  method: 'GET' | 'POST',
  headers: Record<string, string>,
  body: string | undefined,
): Promise<RawResponse> {
  // Der Fetch läuft im Seiten-Kontext: Cookies (inkl. Cloudflare-Clearance)
  // und Browser-Fingerprint gelten automatisch. Die Seite muss sich auf
  // derselben Origin befinden, sonst greifen CORS-Schranken.
  const targetOrigin = new URL(url).origin;
  if (!page.url().startsWith(targetOrigin)) {
    await page.goto(targetOrigin, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    // Cloudflare-Clearance braucht manchmal einen Moment nach dem ersten Laden.
    await page.waitForTimeout(1500);
  }
  return page.evaluate(
    async (args) => {
      const response = await fetch(args.url, {
        method: args.method,
        headers: args.headers,
        body: args.method === 'POST' ? args.body ?? '' : undefined,
        credentials: 'include',
      });
      return {
        status: response.status,
        contentType: response.headers.get('content-type') ?? '',
        bodyText: await response.text(),
      };
    },
    { url, method, headers, body: body ?? '' },
  );
}

/** User-Agent, der zu den gespeicherten Profil-Cookies (Cloudflare!) passt */
const BROWSER_LIKE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';

function headerEntries(interpolated: Record<string, string>): [string, string][] {
  return Object.entries(interpolated).filter(([key, value]) => key.trim() && value !== undefined);
}

/**
 * Maskiert sensitive Werte in Log-Texten: alle Secrets aus dem Store plus
 * die im Lauf gesammelten cookie./localStorage./env-Werte des Accessors.
 * Greift bei Zusammenfassungen wie bei Fehlermeldungen — niemals Secrets im Run-Log.
 */
function scrubForLog(text: string, accessor: SessionDataAccessor): string {
  return scrubSecretValues(text, accessor.sensitiveValues);
}

/**
 * Führt einen apiRequest-Schritt aus:
 *  1. Platzhalter in URL/Headers/Body interpolieren
 *  2. direkter fetch aus dem Main-Prozess
 *  3. bei Cloudflare-typischer Blockade: Fallback im Browser-Kontext
 *  4. JSON parsen, expect prüfen, extract in den Lauf-Kontext legen
 *
 * Der Wrapper maskiert in jedem Fall (Erfolg wie Fehler) sensitive Werte
 * in den Log-Texten — Netzwerkfehler können z. B. die URL mit einem
 * interpolierten Secret in der Query enthalten.
 */
export async function executeApiRequestStep(
  step: ApiStep,
  accessor: SessionDataAccessor,
  siteId: string,
  loginId: string | undefined,
): Promise<ApiRequestOutcome> {
  try {
    const outcome = await executeApiRequestStepUnchecked(step, accessor, siteId, loginId);
    return {
      ...outcome,
      expectSummary: outcome.expectSummary ? scrubForLog(outcome.expectSummary, accessor) : undefined,
      extractedSummary: outcome.extractedSummary ? scrubForLog(outcome.extractedSummary, accessor) : undefined,
    };
  } catch (err) {
    if (err instanceof Error) {
      const scrubbed = scrubForLog(err.message, accessor);
      if (scrubbed !== err.message) throw new Error(scrubbed);
    }
    throw err;
  }
}

async function executeApiRequestStepUnchecked(
  step: ApiStep,
  accessor: SessionDataAccessor,
  siteId: string,
  loginId: string | undefined,
): Promise<ApiRequestOutcome> {
  const url = await interpolateTemplate(step.url, accessor);

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(step.headers ?? {})) {
    headers[key] = await interpolateTemplate(value, accessor);
  }
  const body = step.bodyTemplate !== undefined && step.bodyTemplate !== ''
    ? await interpolateTemplate(step.bodyTemplate, accessor)
    : step.method === 'POST'
      ? '{}'
      : undefined;

  // Cookies des Profils liefert der direct-Modus selbst mit, wenn der Nutzer
  // keinen eigenen cookie-Header gesetzt hat — die meisten Seiten-APIs prüfen
  // neben Auth-Headern auch die Session-Cookies (inkl. Cloudflare-Clearance).
  let cookieHeader: string | undefined;
  if (apiRequestNeedsSession(step)) {
    const session = await accessor.getSessionData();
    cookieHeader = Object.entries(session.cookies)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
  }

  let raw: RawResponse;
  let mode: 'direct' | 'browser' = 'direct';
  let directError: string | null = null;
  try {
    raw = await directFetch(url, step.method, headers, body, cookieHeader, BROWSER_LIKE_UA);
  } catch (err) {
    directError = err instanceof Error ? err.message : String(err);
    raw = { status: 0, contentType: '', bodyText: '' };
  }

  if (directError || looksBlocked(raw)) {
    // Fallback: im Browser-Kontext des Logins ausführen. Dort gelten Cookies
    // und Cloudflare-Clearance des Profils automatisch.
    try {
      const page = await accessor.getFallbackPage();
      const browserRaw = await browserFetch(page, url, step.method, headers, body);
      if (!looksBlocked(browserRaw) || directError) {
        raw = browserRaw;
        mode = 'browser';
      }
    } catch (fallbackErr) {
      if (directError) {
        throw new Error(
          `Netzwerkfehler: ${directError} — Browser-Fallback ebenfalls fehlgeschlagen: ${fallbackErr instanceof Error ? fallbackErr.message : fallbackErr}`,
        );
      }
      // Direkte Antwort war blockiert, Fallback schlug fehl — die Blockade melden.
    }
  }

  if (raw.status === 0) {
    throw new Error(directError ?? 'Keine Antwort erhalten');
  }

  let json: unknown = null;
  let parseError = false;
  try {
    json = JSON.parse(raw.bodyText);
  } catch {
    parseError = true;
  }

  const expectsJson = step.expect !== undefined || (step.extract ?? []).length > 0;
  if (parseError && expectsJson) {
    const excerpt = raw.bodyText.replace(/\s+/g, ' ').slice(0, 160);
    throw new Error(
      `HTTP ${raw.status}: Antwort ist kein JSON${looksBlocked(raw) ? ' (vermutlich Cloudflare-/Schutzseite)' : ''}: „${excerpt}“`,
    );
  }

  // ---- expect prüfen -------------------------------------------------------
  let expectSummary: string | undefined;
  if (step.expect) {
    const actual = getByJsonPath(json, step.expect.jsonPath);
    if (step.expect.equals !== undefined) {
      const wanted = await interpolateTemplate(step.expect.equals, accessor);
      if (String(actual) !== wanted) {
        throw new Error(
          `Erwartungsprüfung fehlgeschlagen (HTTP ${raw.status}): ${step.expect.jsonPath} ist „${String(actual)}“, erwartet „${wanted}“`,
        );
      }
      expectSummary = `${step.expect.jsonPath}=${String(actual)} ✓`;
    } else {
      if (!actual) {
        throw new Error(`Erwartungsprüfung fehlgeschlagen (HTTP ${raw.status}): ${step.expect.jsonPath} fehlt oder ist leer`);
      }
      expectSummary = `${step.expect.jsonPath} vorhanden ✓`;
    }
  }

  // ---- extract in den Lauf-Kontext -----------------------------------------
  const extracted: string[] = [];
  for (const rule of step.extract ?? []) {
    const value = getByJsonPath(json, rule.jsonPath);
    if (value === undefined || value === null) {
      throw new Error(`extract „${rule.key}“: Pfad „${rule.jsonPath}“ nicht in der Antwort gefunden (HTTP ${raw.status})`);
    }
    accessor.vars[rule.key] = typeof value === 'object' ? JSON.stringify(value) : String(value);
    extracted.push(`${rule.key}=${maskExtractedForLog(accessor.vars[rule.key], accessor)}`);
  }

  return {
    status: raw.status,
    mode,
    expectSummary,
    extractedSummary: extracted.length > 0 ? extracted.join(' · ') : undefined,
  };
}

/** Basis-URL der Seite für Fallback-Navigation/Session-Zugriff ermitteln */
export function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

/** Hilfszugang zum sessionManager für apiRequest-Runner (Cache-Verwaltung) */
export function invalidateLoginSessionData(siteId: string, loginId?: string): void {
  sessionManager.invalidateSessionData(siteId, loginId);
}

/**
 * Maskierung fürs Run-Log: Kurze Werte (Serien, Zähler) bleiben lesbar,
 * lange Werte (Tokens o. Ä.) werden auf erste 4 + … + letzte 2 Zeichen
 * gekürzt — niemals vollständige Secrets im Log.
 */
function maskForLog(value: string): string {
  if (value.length <= 24) return value;
  return `${value.slice(0, 4)}…${value.slice(-2)}`;
}

/**
 * Extrahierte Server-Werte fürs Log: Enthält der Wert ein bekanntes Secret
 * (Store oder Lauf-Kontext, z. B. weil die API es zurückspiegelt), wird er
 * vollständig maskiert — sonst würde maskForLog trotzdem die ersten/letzten
 * Zeichen des Secrets zeigen. Andere Werte bekommen die übliche Teilmaskierung.
 */
function maskExtractedForLog(value: string, accessor: SessionDataAccessor): string {
  if (scrubSecretValues(value, accessor.sensitiveValues) !== value) return SECRET_VALUE_MASK;
  return maskForLog(value);
}
