import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { storage } from '../storage';
import { CAPTURE_SCRIPT_SOURCE } from './captureScript';

/**
 * Verwaltet pro Site einen persistenten Chrome-Kontext.
 * Das Browser-Profil liegt in userData/profiles/<siteId> – Cookies und
 * Login-Sessions bleiben so über App-Neustarts hinweg erhalten.
 */

interface SiteSession {
  siteId: string;
  context: BrowserContext;
  pages: Set<Page>;
}

const STEALTH_ARGS = [
  '--disable-blink-features=AutomationControlled',
  '--disable-features=AutomationControlled',
  '--no-first-run',
  '--no-default-browser-check',
  '--start-maximized',
];

/** Hook: wird für jeden neuen Browser-Kontext aufgerufen (für exposeBindings etc.) */
let contextInitHook: ((context: BrowserContext, siteId: string) => Promise<void>) | null = null;

export function setContextInitHook(hook: (context: BrowserContext, siteId: string) => Promise<void>): void {
  contextInitHook = hook;
}

class SessionManager {
  private sessions = new Map<string, SiteSession>();
  private launching = new Map<string, Promise<SiteSession>>();

  isOpen(siteId: string): boolean {
    return this.sessions.has(siteId);
  }

  /**
   * Öffnet (oder gibt zurück) den persistenten Browser-Kontext einer Site.
   */
  async getContext(siteId: string): Promise<BrowserContext> {
    const existing = this.sessions.get(siteId);
    if (existing) return existing.context;

    // Gleichzeitige Starts verhindern
    const pending = this.launching.get(siteId);
    if (pending) return (await pending).context;

    const launchPromise = this.launch(siteId);
    this.launching.set(siteId, launchPromise);
    try {
      const session = await launchPromise;
      return session.context;
    } finally {
      this.launching.delete(siteId);
    }
  }

  private async launch(siteId: string): Promise<SiteSession> {
    const profileDir = storage.profileDir(siteId);

    const context = await chromium.launchPersistentContext(profileDir, {
      channel: 'chrome', // echtes installiertes Chrome verwenden
      headless: false,
      viewport: null, // Fenstergröße statt festem Viewport
      ignoreDefaultArgs: ['--enable-automation'],
      args: STEALTH_ARGS,
      acceptDownloads: true,
    });

    // Capture-Helpers in jede Seite/jeden Frame injizieren
    await context.addInitScript(CAPTURE_SCRIPT_SOURCE);

    // Externe Initialisierung (z. B. exposeBindings für Recorder/Picker)
    if (contextInitHook) {
      await contextInitHook(context, siteId).catch((err) =>
        console.error('contextInitHook Fehler:', err),
      );
    }

    const session: SiteSession = { siteId, context, pages: new Set() };
    this.sessions.set(siteId, session);

    context.on('page', (page) => {
      session.pages.add(page);
      page.on('close', () => session.pages.delete(page));
    });
    context.on('close', () => {
      this.sessions.delete(siteId);
    });

    return session;
  }

  /** Gibt eine nutzbare Page zurück: erste offene oder neue */
  async getPage(siteId: string): Promise<Page> {
    const context = await this.getContext(siteId);
    const session = this.sessions.get(siteId)!;
    const open = [...session.pages].filter((p) => !p.isClosed());
    if (open.length > 0) {
      const page = open[open.length - 1];
      await page.bringToFront().catch(() => undefined);
      return page;
    }
    return context.newPage();
  }

  /** Neue, dedizierte Page für einen Run – stört den Nutzer-Tab nicht */
  async newPage(siteId: string): Promise<Page> {
    const context = await this.getContext(siteId);
    return context.newPage();
  }

  async close(siteId: string): Promise<void> {
    const session = this.sessions.get(siteId);
    if (session) {
      await session.context.close().catch(() => undefined);
      this.sessions.delete(siteId);
    }
  }

  async closeAll(): Promise<void> {
    for (const siteId of [...this.sessions.keys()]) {
      await this.close(siteId);
    }
  }

  /**
   * Heuristik: gilt die Session als eingeloggt?
   * Pragmatischer Test: es gibt dauerhafte Cookies für die Basis-Domain.
   * Das ist keine Garantie, aber ein guter Indikator – die UI zeigt
   * den Status daher als "unbekannt/vermutlich" an.
   */
  async hasSessionCookies(siteId: string, baseUrl: string): Promise<boolean> {
    try {
      const context = await this.getContext(siteId);
      const cookies = await context.cookies(baseUrl);
      return cookies.length > 0;
    } catch {
      return false;
    }
  }
}

export const sessionManager = new SessionManager();
