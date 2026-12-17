import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { storage } from '../storage';
import { loadSettings } from '../server/settings';
import { CAPTURE_SCRIPT_SOURCE } from './captureScript';

/**
 * Verwaltet pro Site+Login einen persistenten Chrome-Kontext.
 * Das Browser-Profil liegt normalerweise in userData/profiles/<siteId>/<loginId>.
 * Der migrierte Standard-Login älterer Installationen zeigt aus Kompatibilitäts-
 * gründen weiterhin auf das flache Verzeichnis userData/profiles/<siteId>.
 * Cookies und Login-Sessions bleiben so über App-Neustarts hinweg erhalten.
 *
 * Headless-Modus (Einstellung „Browser im Hintergrund ausführen"):
 *  - Läufe (newPage, nur vom flowRunner genutzt) starten den Browser
 *    unsichtbar, wenn die Einstellung aktiv ist UND der Browser nicht
 *    bereits läuft. Uploads und Login-Sessions funktionieren weiterhin,
 *    weil derselbe persistente Profil-Kontext verwendet wird — nur ohne
 *    sichtbares Fenster.
 *  - Login-Aufzeichnung, Recorder und Element-Picker (getPage) brauchen
 *    zwingend den sichtbaren Browser: Ist gerade ein unsichtbarer Kontext
 *    offen, wird er sauber geschlossen und sichtbar neu gestartet.
 *  - Umgekehrt gilt: Läuft der Browser bereits sichtbar, nutzt ein Lauf
 *    dieses Fenster einfach mit (ein laufender Kontext kann seinen Modus
 *    nicht wechseln — Chrome lässt kein zweites Profil auf demselben
 *    Verzeichnis zu).
 */

interface SiteSession {
  siteId: string;
  loginId: string;
  key: string;
  context: BrowserContext;
  pages: Set<Page>;
  /** true = Kontext wurde unsichtbar (headless) gestartet */
  headless: boolean;
}

interface ResolvedLoginProfile {
  loginId: string;
  profileDir: string;
}

/** Interner Pseudo-Login für alte Engine-/Testaufrufe ohne gespeicherte Site. */
const LEGACY_FALLBACK_LOGIN = 'legacy-flat-profile';

function sessionKey(siteId: string, loginId: string): string {
  return `${siteId}:${loginId}`;
}

function siteIdFromKey(key: string): string {
  const index = key.indexOf(':');
  return index >= 0 ? key.slice(0, index) : key;
}

const STEALTH_ARGS = [
  '--disable-blink-features=AutomationControlled',
  '--disable-features=AutomationControlled',
  '--no-first-run',
  '--no-default-browser-check',
  '--start-maximized',
];

/** Entfernt Chromes Singleton-Sperrdateien aus einem Profil (nach Absturz) */
function clearProfileLocks(profileDir: string): void {
  try {
    const fs = require('fs') as typeof import('fs');
    const path = require('path') as typeof import('path');
    for (const name of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
      for (const base of [profileDir, path.join(profileDir, 'Default')]) {
        const p = path.join(base, name);
        try {
          if (fs.existsSync(p)) fs.rmSync(p, { force: true });
        } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
}

/** Ein noch nicht benutzter Tab: about:blank oder Chromes Neuer-Tab-Seite */
function isBlankPage(page: Page): boolean {
  try {
    const url = page.url();
    return url === 'about:blank' || url.startsWith('chrome://newtab') || url.startsWith('chrome://new-tab-page');
  } catch {
    return false;
  }
}

/** Rohdaten eines Profil-Auslesens — wird im API-Layer zu LoginSessionData geformt */
export interface SessionDataSnapshot {
  cookies: { name: string; value: string; domain: string; expires: number }[];
  localStorage: { key: string; value: string }[];
}

/** Wie lange ausgelesene Session-Daten als frisch gelten (Serienläufe!) */
const SESSION_DATA_CACHE_MS = 5 * 60_000;

/** Hook: wird für jeden neuen Browser-Kontext aufgerufen (für exposeBindings etc.) */
let contextInitHook: ((context: BrowserContext, siteId: string, loginId?: string) => Promise<void>) | null = null;

export function setContextInitHook(hook: (context: BrowserContext, siteId: string, loginId?: string) => Promise<void>): void {
  contextInitHook = hook;
}

class SessionManager {
  private sessions = new Map<string, SiteSession>();
  private launching = new Map<string, Promise<SiteSession>>();

  /**
   * Löst den gewünschten Login auf. Gespeicherte Sites erhalten bei Bedarf
   * automatisch ihren Standard-Login. Alte Low-Level-Tests ohne Site-Datensatz
   * fallen auf das frühere flache Profil zurück, damit die Engine-Kompatibilität
   * erhalten bleibt.
   */
  private resolveProfile(siteId: string, loginId?: string): ResolvedLoginProfile {
    if (loginId) {
      const explicit = storage.resolveLogin(siteId, loginId);
      if (!explicit) throw new Error(`Login nicht gefunden oder passt nicht zur Seite: ${loginId}`);
      return { loginId: explicit.id, profileDir: storage.loginProfileDir(explicit) };
    }
    const fallback = storage.resolveLogin(siteId);
    if (fallback) {
      return { loginId: fallback.id, profileDir: storage.loginProfileDir(fallback) };
    }
    return { loginId: LEGACY_FALLBACK_LOGIN, profileDir: storage.profileDir(siteId) };
  }

  private keyFor(siteId: string, loginId?: string): string {
    return sessionKey(siteId, this.resolveProfile(siteId, loginId).loginId);
  }

  isOpen(siteId: string, loginId?: string): boolean {
    return this.sessions.has(this.keyFor(siteId, loginId));
  }

  /** Für Statusanzeigen: IDs aller gerade offenen Login-Kontexte dieser Seite. */
  openLoginIds(siteId: string): string[] {
    return [...this.sessions.values()]
      .filter((session) => session.siteId === siteId)
      .map((session) => session.loginId);
  }

  /**
   * Öffnet (oder gibt zurück) den persistenten Browser-Kontext eines Logins —
   * für sichtbare Interaktionen (Login, Recorder, Picker). Ein evtl. laufender
   * unsichtbarer Kontext wird dafür sauber geschlossen und sichtbar neu gestartet.
   */
  async getContext(siteId: string, loginId?: string): Promise<BrowserContext> {
    return this.ensureContext(siteId, { forceVisible: true }, loginId);
  }

  /**
   * Zentrale Kontext-Beschaffung.
   * forceVisible   = sichtbarer Browser zwingend (Login/Recorder/Picker)
   * headlessOverride = pro-Lauf-Überschreibung der globalen Headless-Einstellung
   * forceHeadless  = unsichtbar erzwingen, egal was die Einstellung sagt
   *                  (reine Datenlese-Zugriffe, die kein Fenster aufpoppen dürfen)
   *
   * Sichtbarkeit gewinnt immer: Ein sichtbarer Kontext wird für alle Zwecke
   * wiederverwendet; ein unsichtbarer wird geschlossen und sichtbar neu
   * gestartet, sobald Sichtbarkeit gewünscht ist.
   */
  private async ensureContext(
    siteId: string,
    mode: { forceVisible?: boolean; headlessOverride?: boolean; forceHeadless?: boolean },
    loginId?: string,
  ): Promise<BrowserContext> {
    const profile = this.resolveProfile(siteId, loginId);
    const key = sessionKey(siteId, profile.loginId);

    const wantVisible = mode.forceVisible === true
      ? true
      : mode.forceHeadless === true
        ? false
        : (mode.headlessOverride ?? loadSettings().headless) === false;

    const existing = this.sessions.get(key);
    if (existing) {
      if (wantVisible && existing.headless) {
        // Sichtbarer Zugriff gewinnt: unsichtbaren Kontext sauber schließen.
        // (Ein evtl. gerade laufender unsichtbarer Run bricht dabei ab —
        //  bewusste Nutzer-Entscheidung, den Browser jetzt zu sehen.)
        await this.close(siteId, profile.loginId);
      } else {
        return existing.context;
      }
    }

    // Gleichzeitige Starts verhindern
    const pending = this.launching.get(key);
    if (pending) return (await pending).context;

    const headless = !wantVisible;
    const launchPromise = this.launch(siteId, profile, headless);
    this.launching.set(key, launchPromise);
    try {
      const session = await launchPromise;
      return session.context;
    } finally {
      this.launching.delete(key);
    }
  }

  private async launch(siteId: string, profile: ResolvedLoginProfile, headless: boolean): Promise<SiteSession> {
    const profileDir = profile.profileDir;

    const doLaunch = () =>
      chromium.launchPersistentContext(profileDir, {
        channel: 'chrome', // echtes installiertes Chrome verwenden
        headless,
        // Sichtbar: Fenstergröße statt festem Viewport (viewport: null).
        // Headless: kein Fenster vorhanden — deterministischer Viewport nötig,
        // damit Layout und Koordinaten-Fallbacks reproduzierbar bleiben.
        viewport: headless ? { width: 1600, height: 1000 } : null,
        ignoreDefaultArgs: ['--enable-automation'],
        args: STEALTH_ARGS,
        acceptDownloads: true,
        timeout: 20_000,
      });

    let context;
    try {
      context = await doLaunch();
    } catch (err) {
      // Nach abgestürzten Läufen können Chrome-Singleton-Sperren zurückbleiben.
      // Einmalig entfernen und erneut versuchen.
      const message = err instanceof Error ? err.message : String(err);
      if (/singleton|lock|in use|timeout/i.test(message)) {
        clearProfileLocks(profileDir);
        context = await doLaunch();
      } else {
        throw err;
      }
    }

    // Capture-Helpers in jede Seite/jeden Frame injizieren
    await context.addInitScript(CAPTURE_SCRIPT_SOURCE);

    // Externe Initialisierung (z. B. exposeBindings für Recorder/Picker)
    if (contextInitHook) {
      await contextInitHook(context, siteId, profile.loginId).catch((err) =>
        console.error('contextInitHook Fehler:', err),
      );
    }

    const key = sessionKey(siteId, profile.loginId);
    const session: SiteSession = { siteId, loginId: profile.loginId, key, context, pages: new Set(), headless };
    this.sessions.set(key, session);

    const trackPage = (page: Page) => {
      session.pages.add(page);
      page.on('close', () => session.pages.delete(page));
    };
    // WICHTIG: Chrome startet persistente Kontexte mit einem ersten leeren Tab.
    // Der 'page'-Event feuert nur fuer spaeter erstellte Pages — die beim Launch
    // bereits existierenden muessen explizit uebernommen werden, sonst denkt
    // getPage(), es gaebe keinen Tab, und erstellt unnoetig einen zweiten.
    for (const page of context.pages()) trackPage(page);
    context.on('page', trackPage);
    context.on('close', () => {
      if (this.sessions.get(key) === session) this.sessions.delete(key);
    });

    return session;
  }

  /** Gibt eine nutzbare Page zurück: bevorzugt einen leeren Tab, sonst die zuletzt offene */
  async getPage(siteId: string, loginId?: string): Promise<Page> {
    const context = await this.getContext(siteId, loginId);
    const session = this.sessions.get(this.keyFor(siteId, loginId))!;
    const open = [...session.pages].filter((p) => !p.isClosed());
    if (open.length > 0) {
      // Leere Tabs (about:blank / Neuer-Tab) zuerst wiederverwenden, statt
      // eine vom Nutzer geoeffnete Seite umzunavigieren.
      const blank = open.find((p) => isBlankPage(p));
      const page = blank ?? open[open.length - 1];
      await page.bringToFront().catch(() => undefined);
      return page;
    }
    return context.newPage();
  }

  /**
   * Neue, dedizierte Page für einen Run – stört den Nutzer-Tab nicht.
   * Einzigartig am Run-Pfad: Hier greift der Headless-Modus, sofern in den
   * Einstellungen aktiviert und der Browser nicht bereits läuft.
   * headlessOverride überschreibt die globale Einstellung pro Lauf.
   */
  async newPage(siteId: string, loginId?: string, opts?: { headlessOverride?: boolean }): Promise<Page> {
    const context = await this.ensureContext(siteId, { headlessOverride: opts?.headlessOverride }, loginId);
    const key = this.keyFor(siteId, loginId);
    const session = this.sessions.get(key);
    // Sonderfall frisch gestarteter Browser: Der einzige offene Tab ist der
    // leere Start-Tab — den wiederverwenden, statt ihn verwaist neben dem
    // Run-Tab liegen zu lassen.
    if (session) {
      const open = [...session.pages].filter((p) => !p.isClosed());
      // Der letzte leere Tab ist der „Keeper" und bleibt immer offen, damit
      // Windows den Chrome-Prozess nicht beendet, wenn ein Run-Tab geschlossen
      // wird. Leere Tabs nur wiederverwenden, wenn noch andere Tabs offen sind.
      if (open.length > 1) {
        const blank = open.find((p) => isBlankPage(p));
        if (blank) return blank;
      }
    }
    try {
      return await context.newPage();
    } catch (err) {
      // Wenn der letzte Tab geschlossen wird, beendet Windows den ganzen
      // Chrome-Prozess — der Kontext ist dann halbtot. Session verwerfen und
      // einmalig mit frischem Kontext erneut versuchen.
      const message = err instanceof Error ? err.message : String(err);
      if (/new tab|closed|crash|target/i.test(message)) {
        this.sessions.delete(key);
        const fresh = await this.ensureContext(siteId, { headlessOverride: opts?.headlessOverride }, loginId);
        return fresh.newPage();
      }
      throw err;
    }
  }

  async close(siteId: string, loginId?: string): Promise<void> {
    const key = this.keyFor(siteId, loginId);
    const session = this.sessions.get(key);
    if (session) {
      await session.context.close().catch(() => undefined);
      this.sessions.delete(key);
    }
  }

  /** Schließt alle Login-Kontexte einer Seite (z. B. vor dem Löschen). */
  async closeAllForSite(siteId: string): Promise<void> {
    const keys = [...this.sessions.keys()].filter((key) => siteIdFromKey(key) === siteId);
    for (const key of keys) {
      const session = this.sessions.get(key);
      if (session) await this.close(session.siteId, session.loginId);
    }
  }

  async closeAll(): Promise<void> {
    const sessions = [...this.sessions.values()];
    for (const session of sessions) {
      await this.close(session.siteId, session.loginId);
    }
  }

  // -------------------------------------------------------------------------
  // Session-Daten lesen (Cookies + localStorage) — Grundlage der apiRequest-
  // Schritte und der Session-Daten-Anzeige. Läuft ohne sichtbares Fenster:
   // Ist kein Kontext offen, wird ein unsichtbarer nur für die Lesezeit
  // gestartet und danach wieder geschlossen. Ergebnisse werden 5 Minuten
  // gecacht, damit Serienläufe das Profil nicht pro Request neu booten.
  // -------------------------------------------------------------------------

  private sessionDataCache = new Map<string, { at: number; data: SessionDataSnapshot }>();
  private sessionDataPending = new Map<string, Promise<SessionDataSnapshot>>();

  /**
   * Liest Cookies und localStorage des Profils eines Logins.
   * Nutzt einen bereits offenen Kontext (jeden Modus) oder startet kurzzeitig
   * einen unsichtbaren. Wirft bei harten Fehlern (Profil startet nicht,
   * Seite nicht erreichbar) — Aufrufer entscheiden über die Darstellung.
   */
  async readSessionData(siteId: string, loginId: string | undefined, baseUrl: string): Promise<SessionDataSnapshot> {
    const profile = this.resolveProfile(siteId, loginId);
    const key = sessionKey(siteId, profile.loginId);

    const cached = this.sessionDataCache.get(key);
    if (cached && Date.now() - cached.at < SESSION_DATA_CACHE_MS) return cached.data;

    const pending = this.sessionDataPending.get(key);
    if (pending) return pending;

    const readPromise = this.readSessionDataUncached(siteId, profile, baseUrl);
    this.sessionDataPending.set(key, readPromise);
    try {
      const data = await readPromise;
      this.sessionDataCache.set(key, { at: Date.now(), data });
      return data;
    } finally {
      this.sessionDataPending.delete(key);
    }
  }

  /** Cache-Eintrag verwerfen (z. B. nach einem frischen Login). */
  invalidateSessionData(siteId: string, loginId?: string): void {
    try {
      this.sessionDataCache.delete(this.keyFor(siteId, loginId));
    } catch { /* unbekannte Logins dürfen hier nichts kaputtmachen */ }
  }

  private async readSessionDataUncached(
    siteId: string,
    profile: ResolvedLoginProfile,
    baseUrl: string,
  ): Promise<SessionDataSnapshot> {
    const key = sessionKey(siteId, profile.loginId);
    const alreadyOpen = this.sessions.has(key) || this.launching.has(key);

    const context = await this.ensureContext(siteId, { forceHeadless: true }, profile.loginId);
    const snapshot: SessionDataSnapshot = { cookies: [], localStorage: [] };

    const cookies = await context.cookies(baseUrl);
    snapshot.cookies = cookies.map((cookie) => ({
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      expires: cookie.expires,
    }));

    // localStorage existiert nur im Origin-Kontext einer echten Seite.
    // Dafür wird ein eigener kleiner Tab geöffnet und danach wieder
    // geschlossen — Nutzer-Tabs werden nicht umnavigiert.
    let page: Page | null = null;
    try {
      page = await context.newPage();
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 20_000 });
      snapshot.localStorage = await page.evaluate(() => {
        const entries: { key: string; value: string }[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key !== null) entries.push({ key, value: localStorage.getItem(key) ?? '' });
        }
        return entries;
      });
    } finally {
      if (page) await page.close().catch(() => undefined);
      // Nur schließen, wenn der Kontext eigens für diesen Lesevorgang
      // gestartet wurde — fremde (Nutzer-/Lauf-)Kontexte bleiben offen.
      // Zusätzlicher Schutz vor der seltenen Überlappung mit einem gerade
      // startenden Lauf: Hat der Kontext inzwischen nicht-leere Tabs
      // (ein Lauf navigiert seine Seite sofort), bleibt er ebenfalls offen.
      if (!alreadyOpen) {
        const session = this.sessions.get(key);
        const busyPages = session
          ? [...session.pages].filter((p) => !p.isClosed() && !isBlankPage(p)).length
          : 0;
        if (busyPages === 0) {
          await this.close(siteId, profile.loginId).catch(() => undefined);
        }
      }
    }

    return snapshot;
  }

  /**
   * Heuristik: gilt die Session als eingeloggt?
   * WICHTIG: Darf niemals den Browser starten (Seiteneffekt!) — wenn der
   * Kontext nicht läuft, wird nur das Profil-Verzeichnis auf eine
   * Cookie-Datenbank geprüft. Das ist keine Garantie, aber ein Indikator.
   */
  async hasSessionCookies(siteId: string, baseUrl: string, loginId?: string): Promise<boolean> {
    try {
      const profile = this.resolveProfile(siteId, loginId);
      const session = this.sessions.get(sessionKey(siteId, profile.loginId));
      if (session) {
        const cookies = await session.context.cookies(baseUrl);
        return cookies.length > 0;
      }
      // Browser geschlossen: Dateisystem-Heuristik auf dem Profil
      const fs = await import('fs');
      const path = await import('path');
      const candidates = [
        path.join(profile.profileDir, 'Default', 'Network', 'Cookies'),
        path.join(profile.profileDir, 'Default', 'Cookies'),
      ];
      return candidates.some((p) => {
        try {
          return fs.existsSync(p) && fs.statSync(p).size > 4096;
        } catch {
          return false;
        }
      });
    } catch {
      return false;
    }
  }
}

export const sessionManager = new SessionManager();
