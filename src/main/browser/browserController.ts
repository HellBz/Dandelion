import type { BrowserContext, Page } from 'playwright-core';
import type { ElementRef, RecorderEvent } from '@shared/types';
import { sessionManager } from './sessionManager';
import { storage } from '../storage';
import { RECORDER_SCRIPT_SOURCE, PICKER_SCRIPT_SOURCE } from './recorderScript';
import { CAPTURE_SCRIPT_SOURCE } from './captureScript';

/**
 * Steuert Aufnahme-Sessions (Recorder) und Element-Picker.
 * Die Kommunikation aus der Seite läuft über zwei exposeBindings:
 *   __mfSend  -> Recorder-Events
 *   __mfPick  -> Picker-Ergebnis
 */

interface RecorderSession {
  siteId: string;
  events: RecorderEvent[];
  listeners: Array<() => void>;
  onEvent?: (ev: RecorderEvent) => void;
}

interface PickerSession {
  siteId: string;
  resolve: (ref: ElementRef | null) => void;
  timer: NodeJS.Timeout;
}

interface RawCapturePayload {
  kind: RecorderEvent['kind'];
  ref?: ElementRef | null;
  value?: string;
  key?: string;
  url?: string;
  frameChain?: { index: number; url: string }[];
}

const recorderSessions = new Map<string, RecorderSession>();
const pickerSessions = new Map<string, PickerSession>();
let bindingsRegistered = new WeakSet<BrowserContext>();

function parsePayload(raw: unknown): RawCapturePayload | null {
  try {
    if (typeof raw === 'string') return JSON.parse(raw) as RawCapturePayload;
    if (raw && typeof raw === 'object') return raw as RawCapturePayload;
  } catch { /* ignore */ }
  return null;
}

/** Prüft, ob ein Frame zur konfigurierten Site gehört (Schutz gegen gefälschte Events) */
function isExpectedOrigin(siteId: string, frameUrl: string | undefined): boolean {
  if (!frameUrl) return true; // ohne URL-Info nicht blockieren
  try {
    const site = storage.getSite(siteId);
    if (!site) return true;
    const baseHost = new URL(site.baseUrl).hostname.replace(/^www\./, '');
    const frameHost = new URL(frameUrl).hostname.replace(/^www\./, '');
    // exakte Domain oder Subdomain der Site erlaubt; about:/data:-Testseiten ebenfalls
    return (
      frameHost === baseHost ||
      frameHost.endsWith('.' + baseHost) ||
      frameUrl.startsWith('about:') ||
      frameUrl.startsWith('data:')
    );
  } catch {
    return true;
  }
}

/** Wird vom sessionManager für jeden neuen Kontext aufgerufen */
export async function registerBindings(context: BrowserContext, siteId: string): Promise<void> {
  if (bindingsRegistered.has(context)) return;
  bindingsRegistered.add(context);

  await context.exposeBinding('__mfSend', (source, raw: unknown) => {
    const session = recorderSessions.get(siteId);
    if (!session) return;
    if (!isExpectedOrigin(siteId, source.frame?.url())) return;
    const payload = parsePayload(raw);
    if (!payload || !payload.kind) return;

    const ev: RecorderEvent = {
      kind: payload.kind,
      target: payload.ref ?? undefined,
      value: payload.value,
      key: payload.key,
      url: payload.url ?? source.page?.url(),
      at: new Date().toISOString(),
    };
    session.events.push(ev);
    session.onEvent?.(ev);
  }).catch((err) => console.error('exposeBinding __mfSend fehlgeschlagen:', err));

  await context.exposeBinding('__mfPick', (_source, raw: unknown) => {
    const session = pickerSessions.get(siteId);
    if (!session) return;
    clearTimeout(session.timer);
    pickerSessions.delete(siteId);
    const payload = parsePayload(raw);
    if (!payload || (payload as { cancelled?: boolean }).cancelled) {
      session.resolve(null);
      return;
    }
    session.resolve((payload as unknown as { ref: ElementRef }).ref ?? null);
  }).catch((err) => console.error('exposeBinding __mfPick fehlgeschlagen:', err));
}

// ---------------------------------------------------------------------------
// Recorder
// ---------------------------------------------------------------------------

export async function startRecording(
  siteId: string,
  startUrl: string,
  onEvent?: (ev: RecorderEvent) => void,
): Promise<void> {
  await stopRecordingInternal(siteId, false);

  const page = await sessionManager.getPage(siteId);

  const session: RecorderSession = { siteId, events: [], listeners: [], onEvent };
  recorderSessions.set(siteId, session);

  // Navigationen der Hauptseite als Events aufzeichnen — Handler bleiben
  // benannt referenziert, damit sie beim Stoppen sauber abgemeldet werden
  const navHandlers = new Map<Page, (frame: unknown) => void>();
  const trackNav = (p: Page) => {
    const frameHandler = (frame: unknown) => {
      if (frame !== p.mainFrame()) return;
      const s = recorderSessions.get(siteId);
      if (!s || p.isClosed()) return;
      const ev: RecorderEvent = { kind: 'navigate', url: p.url(), at: new Date().toISOString() };
      s.events.push(ev);
      s.onEvent?.(ev);
    };
    navHandlers.set(p, frameHandler);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    p.on('framenavigated', frameHandler as any);
  };

  const context = page.context();
  trackNav(page);
  context.on('page', trackNav);
  session.listeners.push(() => context.off('page', trackNav));
  session.listeners.push(() => {
    for (const [p, handler] of navHandlers) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      p.off('framenavigated', handler as any);
    }
    navHandlers.clear();
  });

  // Recorder-Skript in die aktuelle Seite injizieren (Init-Skript greift erst nach Navigation)
  await context.addInitScript(RECORDER_SCRIPT_SOURCE).catch(() => undefined);
  await page.evaluate(RECORDER_SCRIPT_SOURCE).catch(() => undefined);
  // in allen offenen Frames ebenfalls
  for (const frame of page.frames()) {
    if (frame !== page.mainFrame()) {
      await frame.evaluate(CAPTURE_SCRIPT_SOURCE + '\n' + RECORDER_SCRIPT_SOURCE).catch(() => undefined);
    }
  }

  if (startUrl && page.url() !== startUrl) {
    await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => undefined);
  }
  await page.bringToFront().catch(() => undefined);
}

async function stopRecordingInternal(siteId: string, cleanup: boolean): Promise<RecorderEvent[]> {
  const session = recorderSessions.get(siteId);
  if (!session) return [];
  recorderSessions.delete(siteId);
  for (const off of session.listeners) {
    try { off(); } catch { /* ignore */ }
  }
  if (cleanup) {
    // Marker im Browser entfernen (beim nächsten Laden ohnehin weg)
    const pages = sessionManager.isOpen(siteId) ? [await sessionManager.getPage(siteId)] : [];
    for (const p of pages) {
      await p.evaluate('window.__mfRecorderActive = false').catch(() => undefined);
    }
  }
  return postProcessEvents(session.events);
}

export async function stopRecording(siteId: string): Promise<RecorderEvent[]> {
  return stopRecordingInternal(siteId, true);
}

/**
 * Räumt die Roh-Events auf:
 *  - Klick auf Texteingabe direkt vor Type-Event auf gleichem Element -> Klick fliegt raus
 *  - Doppelte Klicks innerhalb von 400ms auf gleichem Element -> einer bleibt
 */
function postProcessEvents(events: RecorderEvent[]): RecorderEvent[] {
  const out: RecorderEvent[] = [];
  const key = (t?: ElementRef) =>
    t ? `${t.tagName}|${t.textSnippet}|${t.strategies[0]?.value ?? ''}` : '';

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const next = events[i + 1];

    if (
      ev.kind === 'click' &&
      next &&
      (next.kind === 'type' || next.kind === 'check' || next.kind === 'select') &&
      key(ev.target) === key(next.target) &&
      ev.target &&
      ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName ?? '')
    ) {
      continue; // Klick auf Eingabeelement ist durch das Folge-Event abgedeckt
    }
    const prev = out[out.length - 1];
    if (
      ev.kind === 'click' &&
      prev?.kind === 'click' &&
      key(prev.target) === key(ev.target) &&
      new Date(ev.at).getTime() - new Date(prev.at).getTime() < 400
    ) {
      continue; // Doppelklick-Noise
    }
    out.push(ev);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Picker
// ---------------------------------------------------------------------------

export async function pickElement(siteId: string, url?: string): Promise<ElementRef | null> {
  // bestehenden Picker abbrechen
  const existing = pickerSessions.get(siteId);
  if (existing) {
    clearTimeout(existing.timer);
    existing.resolve(null);
    pickerSessions.delete(siteId);
  }

  const page = await sessionManager.getPage(siteId);

  if (url && page.url() !== url) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => undefined);
    await page.waitForTimeout(600);
  }
  await page.bringToFront().catch(() => undefined);

  return new Promise<ElementRef | null>((resolve) => {
    const timer = setTimeout(() => {
      pickerSessions.delete(siteId);
      resolve(null);
    }, 180_000);

    pickerSessions.set(siteId, { siteId, resolve, timer });

    const cancel = () => {
      const sess = pickerSessions.get(siteId);
      if (!sess) return;
      clearTimeout(sess.timer);
      pickerSessions.delete(siteId);
      sess.resolve(null);
    };
    page.once('close', cancel);
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) cancel();
    });

    page.evaluate(PICKER_SCRIPT_SOURCE).catch(() => {
      cancel();
    });
  });
}
