import { app, safeStorage } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import type { SecretMeta } from '@shared/types';

/**
 * Zentrale Secrets-Verwaltung: benannte Geheimnisse (wie Environment-
 * Variablen), die per {{env.NAME}}-Platzhalter überall nutzbar sind, wo
 * Platzhalter aufgelöst werden (apiRequest-Schritte, custom-Push-Kanal).
 *
 * Speicherung: data/secrets.json im userData-Verzeichnis. Die Werte liegen
 * NIEMALS im Klartext vor, solange das Betriebssystem Verschlüsselung
 * anbietet — in der echten App ist das Electron safeStorage (unter Windows
 * DPAPI, an das Windows-Konto gebunden).
 *
 * Architektur bewusst injizierbar: Die Crypto-Schnittstelle kommt entweder
 * aus electron.safeStorage (echte App, automatisch erkannt) oder wird per
 * configureSecretsCrypto gesetzt (Tests). Steht keine Verschlüsselung zur
 * Verfügung (z. B. Linux ohne Keyring), fällt der Store auf Klartext mit
 * einmaliger Warnung zurück — er darf unter keinen Umständen crashen.
 *
 * Dateiformat:
 *   { "version": 1, "secrets": { "NAME": { "value": "enc:<base64>" | "plain:<text>",
 *                                          "createdAt": iso, "updatedAt": iso } } }
 * Das Prefix pro Wert erlaubt Mischstände (z. B. nach einem Wechsel der
 * Keyring-Verfügbarkeit) und macht Klartext-Einträge jederzeit erkennbar.
 *
 * Sicherheitsgrundsätze:
 *  - listSecrets liefert NIE Werte, nur Metadaten (name, createdAt, updatedAt).
 *  - getSecretValue ist intern für die Platzhalter-Auflösung — nicht IPC-exponiert.
 *  - scrubSecrets maskiert alle bekannten Werte in Log-Texten, damit
 *    aufgelöste Secrets niemals in Run-Logs oder Fehlermeldungen landen.
 */

// ---------------------------------------------------------------------------
// Crypto-Schicht
// ---------------------------------------------------------------------------

export interface SecretsCrypto {
  encrypt(plain: string): string;
  decrypt(blob: string): string;
}

/** Injizierte Crypto (Tests); null = Auto-Erkennung über electron.safeStorage */
let injectedCrypto: SecretsCrypto | null = null;

/**
 * Setzt die Crypto-Implementierung explizit (Tests). Mit null wird wieder
 * auf die Auto-Erkennung (safeStorage, sonst Klartext-Fallback) zurückgeschaltet.
 */
export function configureSecretsCrypto(crypto: SecretsCrypto | null): void {
  injectedCrypto = crypto;
}

let plaintextWarningShown = false;
let decryptWarningShown = false;

function warnPlaintextOnce(): void {
  if (plaintextWarningShown) return;
  plaintextWarningShown = true;
  console.warn(
    '[secrets] Keine Verschlüsselung verfügbar (safeStorage.isEncryptionAvailable()=false) — ' +
      'Geheimnisse werden im Klartext in secrets.json gespeichert.',
  );
}

interface ActiveCrypto {
  crypto: SecretsCrypto | null;
  encrypted: boolean;
}

/** safeStorage als Crypto-Adapter — encrypt liefert Buffer, hier base64-kodiert */
function safeStorageCrypto(): SecretsCrypto | null {
  if (!safeStorage || typeof safeStorage.encryptString !== 'function') return null;
  return {
    encrypt: (plain) => safeStorage.encryptString(plain).toString('base64'),
    decrypt: (blob) => safeStorage.decryptString(Buffer.from(blob, 'base64')),
  };
}

/**
 * Ermittelt die wirksame Crypto. encrypted=false bedeutet Klartext-Fallback:
 * entweder weil safeStorage fehlt (Tests ohne Injektion) oder weil das
 * Betriebssystem keine Verschlüsselung anbietet.
 */
function activeCrypto(): ActiveCrypto {
  if (injectedCrypto) return { crypto: injectedCrypto, encrypted: true };
  const candidate = safeStorageCrypto();
  if (!candidate) return { crypto: null, encrypted: false };
  try {
    if (!safeStorage.isEncryptionAvailable()) return { crypto: null, encrypted: false };
  } catch {
    return { crypto: null, encrypted: false };
  }
  return { crypto: candidate, encrypted: true };
}

// ---------------------------------------------------------------------------
// Datei-Zugriff (gleiches Muster wie storage.ts: tmp+rename, Backup bei Korruption)
// ---------------------------------------------------------------------------

interface SecretEntry {
  value: string;
  createdAt: string;
  updatedAt: string;
}

interface SecretsFile {
  version: 1;
  secrets: Record<string, SecretEntry>;
}

function secretsFilePath(): string {
  return path.join(app.getPath('userData'), 'data', 'secrets.json');
}

function readSecretsFile(): Record<string, SecretEntry> {
  const file = secretsFilePath();
  try {
    if (!fs.existsSync(file)) return {};
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as SecretsFile;
    if (!parsed || typeof parsed !== 'object' || !parsed.secrets || typeof parsed.secrets !== 'object') {
      return {};
    }
    const result: Record<string, SecretEntry> = {};
    for (const [name, entry] of Object.entries(parsed.secrets)) {
      if (
        entry &&
        typeof entry === 'object' &&
        typeof (entry as SecretEntry).value === 'string' &&
        typeof (entry as SecretEntry).createdAt === 'string' &&
        typeof (entry as SecretEntry).updatedAt === 'string'
      ) {
        result[name] = entry as SecretEntry;
      }
    }
    return result;
  } catch (err) {
    const backup = file + '.broken-' + Date.now();
    try {
      fs.copyFileSync(file, backup);
    } catch {
      /* ignore */
    }
    console.error('[secrets] Korrupte secrets.json, Backup nach', backup, err);
    return {};
  }
}

function writeSecretsFile(secrets: Record<string, SecretEntry>): void {
  const file = secretsFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  const payload: SecretsFile = { version: 1, secrets };
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmp, file);
}

// ---------------------------------------------------------------------------
// Wert-Kodierung: enc:<base64> verschlüsselt, plain:<text> als Fallback
// ---------------------------------------------------------------------------

const ENC_PREFIX = 'enc:';
const PLAIN_PREFIX = 'plain:';

function encodeValue(plain: string): string {
  const { crypto, encrypted } = activeCrypto();
  if (!encrypted || !crypto) {
    warnPlaintextOnce();
    return PLAIN_PREFIX + plain;
  }
  try {
    return ENC_PREFIX + crypto.encrypt(plain);
  } catch (err) {
    // encryptString wirft z. B. wenn die Keychain zwischenzeitlich weg ist —
    // lieber Klartext speichern als den Vorgang scheitern zu lassen.
    console.warn('[secrets] Verschlüsselung fehlgeschlagen, Klartext-Fallback:', err instanceof Error ? err.message : err);
    warnPlaintextOnce();
    return PLAIN_PREFIX + plain;
  }
}

function decodeValue(stored: string): string | undefined {
  if (stored.startsWith(PLAIN_PREFIX)) return stored.slice(PLAIN_PREFIX.length);
  if (!stored.startsWith(ENC_PREFIX)) {
    // Alt-/Fremdformat: großzügig als Klartext lesen statt zu crashen.
    return stored;
  }
  const blob = stored.slice(ENC_PREFIX.length);
  const { crypto } = activeCrypto();
  if (!crypto) {
    if (!decryptWarningShown) {
      decryptWarningShown = true;
      console.warn('[secrets] Verschlüsselter Wert kann nicht gelesen werden — keine Crypto verfügbar.');
    }
    return undefined;
  }
  try {
    return crypto.decrypt(blob);
  } catch {
    // z. B. DPAPI-Blob eines anderen Windows-Kontos oder Test-Crypto-Mismatch:
    // Der Wert ist unlesbar, aber das darf niemals crashen — wie „nicht vorhanden" behandeln.
    if (!decryptWarningShown) {
      decryptWarningShown = true;
      console.warn('[secrets] Mindestens ein Geheimnis konnte nicht entschlüsselt werden (anderes Konto/anderer Rechner?).');
    }
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Namensregeln: A-Z0-9_ — uppercase wird erzwungen (Eingabe normalisiert)
// ---------------------------------------------------------------------------

const SECRET_NAME_PATTERN = /^[A-Z0-9_]{1,64}$/;
const MAX_SECRET_VALUE_LENGTH = 8192;

export function normalizeSecretName(name: string): string {
  return name.trim().toUpperCase();
}

function assertValidSecretName(name: string): string {
  const normalized = normalizeSecretName(name);
  if (!SECRET_NAME_PATTERN.test(normalized)) {
    throw new Error(
      'Ungültiger Geheimnis-Name: erlaubt sind nur Großbuchstaben A–Z, Ziffern 0–9 und Unterstrich (maximal 64 Zeichen).',
    );
  }
  return normalized;
}

// ---------------------------------------------------------------------------
// Öffentliche API
// ---------------------------------------------------------------------------

/** Listet alle Geheimnisse — NIE Werte, nur Metadaten, nach Name sortiert. */
export function listSecrets(): SecretMeta[] {
  const all = readSecretsFile();
  return Object.entries(all)
    .map(([name, entry]) => ({ name, createdAt: entry.createdAt, updatedAt: entry.updatedAt }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Legt ein Geheimnis an oder ersetzt seinen Wert. Der Name wird uppercase
 * normalisiert; Gleichnamiges wird überschrieben (Update-Pfad der Oberfläche).
 */
export function setSecret(name: string, value: string): SecretMeta {
  const normalized = assertValidSecretName(name);
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('Der Wert darf nicht leer sein — zum Entfernen bitte das Geheimnis löschen.');
  }
  if (value.length > MAX_SECRET_VALUE_LENGTH) {
    throw new Error(`Der Wert ist zu lang (maximal ${MAX_SECRET_VALUE_LENGTH} Zeichen).`);
  }
  const all = readSecretsFile();
  const now = new Date().toISOString();
  const existing = all[normalized];
  const entry: SecretEntry = {
    value: encodeValue(value),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  all[normalized] = entry;
  writeSecretsFile(all);
  return { name: normalized, createdAt: entry.createdAt, updatedAt: entry.updatedAt };
}

/** Entfernt ein Geheimnis. Idempotent: ein unbekannter Name ist kein Fehler. */
export function deleteSecret(name: string): void {
  const normalized = normalizeSecretName(name);
  const all = readSecretsFile();
  if (!(normalized in all)) return;
  delete all[normalized];
  writeSecretsFile(all);
}

/**
 * Interner Klartext-Zugriff für die Platzhalter-Auflösung.
 * Liefert undefined, wenn das Secret fehlt oder nicht entschlüsselt werden
 * kann — niemals werfen, damit die Auflösung selbst entscheiden kann
 * (harter Fehler bei apiRequest, stehen bleiben bei Benachrichtigungen).
 */
export function getSecretValue(name: string): string | undefined {
  const normalized = normalizeSecretName(name);
  const entry = readSecretsFile()[normalized];
  if (!entry) return undefined;
  return decodeValue(entry.value);
}

// ---------------------------------------------------------------------------
// Maskierung: Secrets dürfen niemals in Run-Logs/Fehlermeldungen landen
// ---------------------------------------------------------------------------

/** Vollmaskierung — im Gegensatz zur Vorschau-Kürzung bleibt hier nichts lesbar */
export const SECRET_VALUE_MASK = '••••••';

/**
 * Werte kürzer als 4 Zeichen werden nicht maskiert: Das Ersetzen sehr kurzer
 * Zeichenfolgen würde Log-Zeilen unleserlich verstückeln (jede Ziffer/jedes
 * Kürzel käme massenhaft vor), und der Informationsgehalt so kurzer „Secrets"
 * ist ohnehin marginal. Echte Tokens/Keys sind praktisch immer deutlich länger.
 */
const MIN_SCRUB_LENGTH = 4;

/**
 * Ersetzt alle Vorkommen gespeicherter Secret-Werte (plus optionaler
 * Zusatzwerte, z. B. im Lauf aufgelöste Cookies) im übergebenen Text durch
 * die Vollmaskierung. Liest die Werte frisch — nach dem Löschen eines
 * Secrets wird sofort nicht mehr maskiert.
 */
export function scrubSecretValues(text: string, extraValues?: Iterable<string>): string {
  let result = text;
  const values: string[] = [];
  for (const entry of Object.values(readSecretsFile())) {
    const plain = decodeValue(entry.value);
    if (plain !== undefined) values.push(plain);
  }
  if (extraValues) {
    for (const value of extraValues) values.push(value);
  }
  // Längste Werte zuerst: Ist ein Secret Präfix eines anderen, wird sonst
  // zuerst das kürzere ersetzt und der Rest des längeren bliebe lesbar.
  values.sort((a, b) => b.length - a.length);
  for (const value of values) {
    if (value.length < MIN_SCRUB_LENGTH) continue;
    if (result.includes(value)) {
      result = result.split(value).join(SECRET_VALUE_MASK);
    }
  }
  return result;
}
