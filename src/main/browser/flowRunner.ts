import type { Page } from 'playwright-core';
import type {
  Dataset,
  ElementRef,
  FileSource,
  Flow,
  PublishRun,
  RunFlowOptions,
  Step,
  StepLogEntry,
  ValueSource,
} from '@shared/types';
import { stepUsesDataset } from '@shared/flowUtils';
import { clickByCoords, coordsStrategy, ElementNotFoundError, resolveElement } from './elementResolver';
import { sessionManager } from './sessionManager';
import { executeApiRequestStep, type SessionDataAccessor } from './apiRequestStep';
import { storage, newId } from '../storage';

export class RunAbortedError extends Error {
  constructor() {
    super('aborted');
    this.name = 'RunAbortedError';
  }
}

export interface RunCallbacks {
  onUpdate(run: PublishRun): void;
  /** Nutzereingabe anfordern; Promise resolved mit dem Wert */
  requestInput(runId: string, promptLabel: string): Promise<string>;
  /** Warten auf Nutzerbestätigung; resolved mit 'click' (automatisch klicken) oder 'skip' (Nutzer hat selbst geklickt) */
  waitForUserConfirm(runId: string, message: string): Promise<'click' | 'skip'>;
}

interface ActiveRun {
  run: PublishRun;
  aborted: boolean;
}

const activeRuns = new Map<string, ActiveRun>();

export function abortRun(runId: string): void {
  const ar = activeRuns.get(runId);
  if (ar) ar.aborted = true;
}

const DATASET_REQUIRED_STEP_ERROR =
  'Dieser Schritt braucht einen Eintrag — dieser Ablauf verwendet Eintragsdaten, wurde aber ohne Eintrag gestartet.';

function requireDatasetForStep(dataset: Dataset | null): Dataset {
  if (!dataset) throw new Error(DATASET_REQUIRED_STEP_ERROR);
  return dataset;
}

function resolveValue(source: ValueSource, dataset: Dataset | null, promptValue?: string): string {
  switch (source.kind) {
    case 'fixed':
      return source.value;
    case 'prompt':
      return promptValue ?? '';
    case 'datasetField': {
      const entry = requireDatasetForStep(dataset);
      const t = source.transform ?? {};
      let raw: string;
      if (source.field === 'tags') {
        let tags = entry.tags.map((tag) =>
          t.hashtagPrefix ? (tag.startsWith('#') ? tag : '#' + tag) : tag.replace(/^#/, ''),
        );
        if (t.tagMode === 'enter' || t.tagMode === 'space') {
          // wird vom Aufrufer separat behandelt – hier kommagetrennt als Fallback
          raw = tags.join(' ');
        } else {
          raw = tags.join(', ');
        }
      } else if (source.field.startsWith('custom:')) {
        raw = entry.customFields[source.field.slice(7)] ?? '';
      } else {
        raw = (entry as unknown as Record<string, string>)[source.field] ?? '';
      }
      if (t.singleLine) raw = raw.replace(/\s*\n\s*/g, ' ');
      if (t.maxLength && raw.length > t.maxLength) raw = raw.slice(0, t.maxLength);
      return raw;
    }
  }
}

/** Bildrolle aus dem caption-Feld lesen — Format „role:<rolle> …" wie in EntryForm kodiert.
 * Bilder ohne role-Praefix gelten als Galerie (Altbestand). */
function imageRoleOfCaption(caption?: string): 'coverWide' | 'coverTall' | 'gallery' | 'print' {
  if (caption) {
    const m = /^role:(coverWide|coverTall|gallery|print)/.exec(caption.trim());
    if (m) return m[1] as 'coverWide' | 'coverTall' | 'gallery' | 'print';
  }
  return 'gallery';
}

function resolveFiles(source: FileSource, dataset: Dataset | null): string[] {
  if (source.kind === 'fixedFiles') return source.paths;
  const entry = requireDatasetForStep(dataset);
  const base = (f: string) => storage.datasetFilePath(entry.id, f);
  switch (source.kind) {
    case 'datasetImages':
      return entry.files.filter((f) => f.kind === 'image').map((f) => base(f.file));
    case 'datasetFiles':
      return entry.files.filter((f) => f.kind !== 'image').map((f) => base(f.file));
    case 'datasetKind':
      return entry.files.filter((f) => f.kind === source.fileKind).map((f) => base(f.file));
    case 'datasetImageRole':
      return entry.files
        .filter((f) => f.kind === 'image' && imageRoleOfCaption(f.caption) === source.role)
        .map((f) => base(f.file));
  }
}

function logStep(
  run: PublishRun,
  step: Step,
  index: number,
  status: StepLogEntry['status'],
  startedAt: number,
  message?: string,
): void {
  run.log.push({
    stepId: step.id,
    stepIndex: index,
    stepType: step.type,
    status,
    message,
    at: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
  });
}

interface PageMessage {
  text: string;
  tone: 'info' | 'warning' | 'error';
}

/**
 * Liest sichtbare Toast-/Notification-Texte der Zielseite aus.
 * Bewusst rein lesend: Jeder Fehler wird ignoriert, damit die eigentliche
 * Automatisierung nie durch die Log-Beobachtung beeinflusst wird.
 */
async function readPageMessages(page: Page): Promise<PageMessage[]> {
  try {
    return await page.evaluate(() => {
      type Tone = 'info' | 'warning' | 'error';
      const selectors = [
        '.el-message',
        '.el-notification',
        '.el-message-box',
        '[class*="toast"]',
        '[class*="Toast"]',
      ];
      const selector = selectors.join(',');
      const messages: { text: string; tone: Tone }[] = [];
      const seen = new Set<string>();

      const isVisible = (el: Element): boolean => {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
          return false;
        }
        if (Number(style.opacity) === 0) return false;
        return el.getClientRects().length > 0;
      };

      for (const el of Array.from(document.querySelectorAll(selector))) {
        const classText = el.getAttribute('class') ?? '';
        const containerLike = /container|wrapper|group/i.test(classText);

        // Reine Sammel-Container nicht als eine einzige Riesenmeldung lesen,
        // wenn sie einzelne Toast-Elemente enthalten (z. B. Toastify).
        if (containerLike && el.querySelector(selector)) continue;

        // Bei verschachtelten Toast-Strukturen nur die äußerste Box nehmen,
        // sonst landen dieselben Texte mehrfach im Log. Container sind die
        // Ausnahme: Dort ist erst das Kind die eigentliche Meldung.
        const parentHit = el.parentElement?.closest(selector);
        if (parentHit) {
          const parentClass = parentHit.getAttribute('class') ?? '';
          if (!/container|wrapper|group/i.test(parentClass)) continue;
        }
        if (!isVisible(el)) continue;

        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (!text || seen.has(text)) continue;
        seen.add(text);

        const tone: Tone = /error|danger/i.test(classText)
          ? 'error'
          : /warn/i.test(classText)
            ? 'warning'
            : 'info';
        messages.push({ text: text.slice(0, 500), tone });
      }

      return messages;
    });
  } catch {
    return [];
  }
}

function formatPageMessages(messages: PageMessage[]): string | undefined {
  if (messages.length === 0) return undefined;
  const parts = messages.map((message) => {
    const label = message.tone === 'error' ? 'Fehler' : message.tone === 'warning' ? 'Warnung' : 'Hinweis';
    return `${label}: ${message.text}`;
  });
  return `Seitenmeldung${messages.length === 1 ? '' : 'en'}: ${parts.join(' | ')}`;
}

function shouldReadPageMessages(step: Step): boolean {
  return (
    step.type === 'upload' ||
    step.type === 'wait' ||
    step.type === 'waitFor' ||
    (step.type === 'click' && step.isSubmit === true)
  );
}

/** Tippt Text React/Vue-kompatibel ein: erst fill, bei Mismatch Tastatur */
async function typeIntoElement(
  page: Page,
  ref: ElementRef,
  text: string,
  clearFirst: boolean,
  timeout: number,
): Promise<void> {
  const resolved = await resolveElement(page, ref, timeout);
  const loc = resolved.locator;
  await loc.scrollIntoViewIfNeeded().catch(() => undefined);
  await loc.click({ timeout: 5000 }).catch(() => undefined);

  if (clearFirst) {
    await loc.fill('');
  }
  await loc.fill(text);

  const readBack = await loc.inputValue().catch(() => null);
  if (readBack !== null && readBack !== text) {
    // Fallback: echte Tastatureingabe (manche Frameworks ignorieren fill)
    await loc.click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Delete');
    await loc.pressSequentially(text, { delay: 5 });
  }
}

/** Tippt Tags einzeln mit Enter/Space-Trennung */
async function typeTags(
  page: Page,
  ref: ElementRef,
  tags: string[],
  mode: 'enter' | 'space',
  timeout: number,
): Promise<void> {
  const resolved = await resolveElement(page, ref, timeout);
  const loc = resolved.locator;
  await loc.click({ timeout: 5000 });
  for (const tag of tags) {
    await loc.pressSequentially(tag, { delay: 8 });
    await page.keyboard.press(mode === 'enter' ? 'Enter' : 'Space');
    await page.waitForTimeout(150);
  }
}

/** Findet das eigentliche input[type=file], auch wenn auf die Dropzone gezeigt wurde */
async function resolveFileInput(page: Page, ref: ElementRef, timeout: number) {
  const resolved = await resolveElement(page, ref, timeout);
  const tag = await resolved.locator.evaluate((el) => el.tagName).catch(() => '');
  const type = await resolved.locator.getAttribute('type').catch(() => null);

  if (tag === 'INPUT' && type === 'file') {
    return resolved.locator;
  }

  // 1. verschachteltes file-input?
  const nested = resolved.locator.locator('input[type="file"]');
  if ((await nested.count()) > 0) return nested.first();

  // 2. benachbartes file-input im gleichen Container?
  const sibling = resolved.locator.locator('xpath=ancestor::*[self::div or self::label or self::form][1]//input[@type="file"]');
  if ((await sibling.count().catch(() => 0)) > 0) return sibling.first();

  // 3. irgendein sichtbares/unsichtbares file-input auf der Seite?
  const anyInput = resolved.frame.locator('input[type="file"]');
  const count = await anyInput.count().catch(() => 0);
  if (count > 0) {
    // bevorzuge sichtbare oder zuletzt eingefügte
    for (let i = 0; i < count; i++) {
      if (await anyInput.nth(i).isVisible().catch(() => false)) return anyInput.nth(i);
    }
    return anyInput.first();
  }

  throw new Error('Kein Datei-Upload-Feld (input[type=file]) gefunden');
}

export const DEFAULT_INTERACTION_TIMEOUT_MS = 5 * 60_000;

/**
 * Begrenzt Input-/Confirm-Rückfragen. Ohne diese Grenze könnte eine einzelne
 * unbeantwortete Rückfrage — besonders bei automatisch gestarteten Läufen —
 * die serielle Ausführung für immer blockieren. Die Originale Promise bleibt
 * nach einem Timeout unschädlich bestehen; der Run ist dann bereits als
 * fehlgeschlagen beendet und die Main-API räumt ihre Pending-Maps auf.
 */
function withInteractionTimeout<T>(promise: Promise<T>, timeoutMs: number, description: string): Promise<T> {
  const timeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_INTERACTION_TIMEOUT_MS;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const seconds = Math.max(1, Math.round(timeout / 1000));
      reject(new Error(`Keine Antwort auf ${description} innerhalb von ${seconds} Sekunden`));
    }, timeout);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export interface RunOptions extends RunFlowOptions {
  stepTimeoutMs?: number;
}

export async function runFlow(
  dataset: Dataset | null,
  siteId: string,
  flow: Flow,
  opts: RunOptions,
  cb: RunCallbacks,
): Promise<PublishRun> {
  const login = storage.resolveLogin(siteId, opts.loginId);
  const run: PublishRun = {
    id: newId(),
    ...(dataset ? { datasetId: dataset.id, datasetTitle: dataset.title } : {}),
    siteId,
    siteName: '',
    flowId: flow.id,
    flowName: flow.name,
    loginId: login?.id,
    loginName: login?.name,
    status: 'running',
    startedAt: new Date().toISOString(),
    captured: {},
    log: [],
  };
  const state: ActiveRun = { run, aborted: false };
  activeRuns.set(run.id, state);

  const stepTimeout = opts.stepTimeoutMs ?? 10_000;
  const interactionTimeout = opts.interactionTimeoutMs ?? DEFAULT_INTERACTION_TIMEOUT_MS;
  const autoSubmit = opts.autoSubmit ?? flow.autoSubmit;
  let lastSubmitAt = 0;
  let lastSubmitUrl = '';
  let lastSubmitLogEntry: StepLogEntry | null = null;

  let page: Page | null = null;

  // Browser-Lazy-Logik: Besteht der Ablauf nur aus apiRequest-Schritten,
  // wird gar kein Chrome gestartet. Erst wenn ein API-Schritt auf eine
  // Cloudflare-artige Blockade stößt, holt sich der Fallback eine Seite.
  const needsBrowser = flow.steps.some((step) => !step.disabled && step.type !== 'apiRequest');

  // ---- apiRequest-Lauf-Kontext ---------------------------------------------
  const runVars: Record<string, string> = {};
  // Sammelbecken für während des Laufs aufgelöste sensitive Werte — die
  // apiRequest-Ausführung maskiert sie in allen Log-Texten (Secret-Schutz).
  const sensitiveValues = new Set<string>();
  let sessionDataPromise: Promise<{ cookies: Record<string, string>; localStorage: Record<string, string> }> | null = null;
  const apiAccessor: SessionDataAccessor = {
    vars: runVars,
    dataset,
    sensitiveValues,
    getSessionData: () => {
      if (!sessionDataPromise) {
        sessionDataPromise = (async () => {
          const site = storage.getSite(siteId);
          const baseUrl = site?.baseUrl || flow.startUrl || 'https://';
          const snapshot = await sessionManager.readSessionData(siteId, opts.loginId, baseUrl);
          const cookies: Record<string, string> = {};
          for (const cookie of snapshot.cookies) cookies[cookie.name] = cookie.value;
          const localStorageData: Record<string, string> = {};
          for (const entry of snapshot.localStorage) localStorageData[entry.key] = entry.value;
          return { cookies, localStorage: localStorageData };
        })();
        // Ein fehlgeschlagener Lesevorgang darf nicht für den ganzen Lauf kleben bleiben.
        sessionDataPromise.catch(() => {
          sessionDataPromise = null;
        });
      }
      return sessionDataPromise;
    },
    getFallbackPage: async () => {
      if (page && !page.isClosed()) return page;
      page = await sessionManager.newPage(siteId, opts.loginId, { headlessOverride: opts.headlessOverride });
      page.setDefaultTimeout(stepTimeout);
      return page;
    },
  };

  const update = () => {
    storage.saveRun(run);
    cb.onUpdate({ ...run, log: [...run.log] });
  };

  try {
    // Den neuen Lauf sofort sichtbar machen, bevor Browser/Seite geladen werden.
    // Dadurch zeigt die Oberfläche unmittelbar einen aktiven Lauf statt nur
    // einem lokalen „starte…“-Zustand ohne Log-Ausgabe.
    update();
    if (needsBrowser) {
      page = await sessionManager.newPage(siteId, opts.loginId, { headlessOverride: opts.headlessOverride });
      page.setDefaultTimeout(stepTimeout);
    }
    if (login) storage.touchLogin(login.id);

    // zur Start-URL navigieren
    if (flow.startUrl && page) {
      await page.goto(flow.startUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch((err) => {
        run.log.push({
          stepId: 'nav',
          stepIndex: -1,
          stepType: 'navigate',
          status: 'error',
          message: `Navigation fehlgeschlagen: ${err.message}`,
          at: new Date().toISOString(),
        });
      });
      await page.waitForTimeout(800);
    }

    for (let i = 0; i < flow.steps.length; i++) {
      const step = flow.steps[i];
      const stepStart = Date.now();

      if (state.aborted) {
        run.status = 'aborted';
        run.finishedAt = new Date().toISOString();
        update();
        return run;
      }
      if (step.disabled) {
        logStep(run, step, i, 'skipped', stepStart, 'deaktiviert');
        update();
        continue;
      }

      try {
        const stepResult = await executeStep(page, step, dataset, run, {
          autoSubmit,
          stepTimeout: step.optional ? Math.min(stepTimeout, 4000) : stepTimeout,
          requestInput: (label) => withInteractionTimeout(
            cb.requestInput(run.id, label),
            interactionTimeout,
            `die Eingabeaufforderung „${label}“`,
          ),
          waitForUserConfirm: (msg) => {
            run.status = 'waiting_user';
            update();
            return withInteractionTimeout(
              cb.waitForUserConfirm(run.id, msg),
              interactionTimeout,
              'die Bestätigungspause',
            ).then((mode) => {
              if (state.aborted) throw new RunAbortedError();
              if (run.status === 'waiting_user') run.status = 'running';
              update();
              return mode;
            });
          },
          isAborted: () => state.aborted,
          api: apiAccessor,
          siteId,
          loginId: opts.loginId,
        });

        if (step.type === 'click' && step.isSubmit && page) {
          lastSubmitAt = Date.now();
          lastSubmitUrl = page.url();
        }

        const messageParts: string[] = [];
        if (step.type === 'upload') {
          const count = stepResult?.filesUploaded;
          const fileCount = count === undefined ? undefined : count === 1 ? '1 Datei' : `${count} Dateien`;
          if (step.slotName) {
            messageParts.push(`Upload-Slot „${step.slotName}“${fileCount ? `: ${fileCount}` : ''}`);
          } else if (fileCount) {
            messageParts.push(`${fileCount} hochgeladen`);
          }
        }
        if (step.type === 'apiRequest' && stepResult?.apiRequest) {
          const outcome = stepResult.apiRequest;
          messageParts.push(
            `HTTP ${outcome.status} (${outcome.mode === 'direct' ? 'direkt' : 'Browser-Kontext'})` +
              (outcome.expectSummary ? ` · ${outcome.expectSummary}` : '') +
              (outcome.extractedSummary ? ` · ${outcome.extractedSummary}` : ''),
          );
        }
        if (page && shouldReadPageMessages(step)) {
          const pageMessage = formatPageMessages(await readPageMessages(page));
          if (pageMessage) messageParts.push(pageMessage);
        }

        logStep(run, step, i, 'ok', stepStart, messageParts.length > 0 ? messageParts.join(' · ') : undefined);
        if (step.type === 'click' && step.isSubmit) {
          lastSubmitLogEntry = run.log[run.log.length - 1] ?? null;
        }
        update();
      } catch (err) {
        if (err instanceof RunAbortedError) {
          run.status = 'aborted';
          run.finishedAt = new Date().toISOString();
          update();
          return run;
        }
        // Koordinaten-Fallback bei Klicks
        if (step.type === 'click' && err instanceof ElementNotFoundError && page) {
          const coords = coordsStrategy(step.target);
          if (coords) {
            try {
              await clickByCoords(page, coords.value);
              logStep(run, step, i, 'ok', stepStart, 'per Koordinaten-Fallback');
              update();
              continue;
            } catch { /* fällt durch zum Fehler */ }
          }
        }

        let message = err instanceof Error ? err.message : String(err);
        if (page) {
          const pageMessage = formatPageMessages(await readPageMessages(page));
          if (pageMessage) message = `${message} · ${pageMessage}`;
        }
        if (step.type === 'upload' && step.slotName) {
          message = `Upload-Slot „${step.slotName}“: ${message}`;
        }
        if (step.optional) {
          logStep(run, step, i, 'skipped', stepStart, `optional, Fehler: ${message}`);
          update();
          continue;
        }
        logStep(run, step, i, 'error', stepStart, message);
        run.status = 'error';
        run.errorStepIndex = i;
        run.errorMessage = `Schritt ${i + 1} (${step.type}${step.note ? ': ' + step.note : ''}): ${message}`;
        run.finishedAt = new Date().toISOString();
        update();
        return run;
      }
    }

    if (run.status !== 'waiting_user') {
      // Nach dem finalen Absenden kurz warten: Viele Seiten leiten erst mit
      // etwas Verzögerung auf die Detailseite weiter. Wenn zwischen Klick und
      // Flow-Ende schon Zeit vergangen ist, wird nur die Restzeit ergänzt.
      if (lastSubmitAt > 0 && page) {
        // Auf die Weiterleitung pollen statt blind zu warten: Sobald sich die
        // URL aendert, ist das Ziel erreicht und es geht sofort weiter. So
        // bleibt der Lauf schnell, aber auch langsame Weiterleitungen (bis
        // 6s nach dem Absenden) werden noch erfasst.
        const deadline = lastSubmitAt + 6000;
        while (Date.now() < deadline) {
          let current = '';
          try {
            current = page.url();
          } catch {
            break;
          }
          if (current && lastSubmitUrl && current !== lastSubmitUrl) break;
          await page.waitForTimeout(250).catch(() => undefined);
        }

        // Manche Fehler (z. B. Server-Antworten nach dem Einreichen) erscheinen
        // erst während dieser Weiterleitungszeit. Sie werden nachträglich an
        // den Submit-Logeintrag angehängt.
        const pageMessage = formatPageMessages(await readPageMessages(page));
        if (pageMessage && lastSubmitLogEntry && !lastSubmitLogEntry.message?.includes(pageMessage)) {
          lastSubmitLogEntry.message = lastSubmitLogEntry.message
            ? `${lastSubmitLogEntry.message} · ${pageMessage}`
            : pageMessage;
        }
      }
      // Die Zielseite steht nach erfolgreichem Absenden oft bereits auf der
      // Detailseite. Diese URL ist das wertvollste Ergebnis des Laufs.
      // Bei Browser-losen apiRequest-Läufen gibt es sie naturgemäß nicht.
      if (page) {
        try {
          run.resultUrl = page.url();
        } catch {
          // Seite bereits geschlossen — dann gibt es keine Ergebnis-URL.
        }
      }
      run.status = 'success';
    }
    run.finishedAt = new Date().toISOString();
    update();
    return run;
  } catch (err) {
    run.status = 'error';
    run.errorMessage = err instanceof Error ? err.message : String(err);
    run.finishedAt = new Date().toISOString();
    update();
    return run;
  } finally {
    activeRuns.delete(run.id);
    if (page && !opts.keepOpen && run.status === 'success') {
      // bei Erfolg Tab offen lassen? Nein: nur bei keepOpen. Fehlerfall bleibt offen zur Inspektion.
      await page.close().catch(() => undefined);
    }
  }
}

interface StepContext {
  autoSubmit: boolean;
  stepTimeout: number;
  requestInput(promptLabel: string): Promise<string>;
  waitForUserConfirm(message: string): Promise<'click' | 'skip'>;
  isAborted(): boolean;
  /** Zugang für apiRequest-Schritte: Session-Daten, Lauf-Variablen, Fallback-Page */
  api: SessionDataAccessor;
  siteId: string;
  loginId?: string;
}

interface StepExecutionResult {
  filesUploaded?: number;
  apiRequest?: import('./apiRequestStep').ApiRequestOutcome;
}

async function executeStep(
  pageOrNull: Page | null,
  step: Step,
  dataset: Dataset | null,
  run: PublishRun,
  ctx: StepContext,
): Promise<StepExecutionResult | undefined> {
  // Datenbedürftige Schritte schon vor jeder Selektor-Auflösung stoppen:
  // Bei einem eintragslosen Lauf ist immer der fehlende Eintrag die Ursache,
  // nicht zufällig ein (eventuell zusätzlich) fehlendes Zielelement.
  if (!dataset && stepUsesDataset(step)) throw new Error(DATASET_REQUIRED_STEP_ERROR);

  // apiRequest braucht keinen Browser — der einzige Schritttyp, der auch
  // ohne Page auskommt. Alle anderen holen sich hier ihre garantierte Page.
  if (step.type === 'apiRequest') {
    const outcome = await executeApiRequestStep(step, ctx.api, ctx.siteId, ctx.loginId);
    // extract-Werte zusätzlich in die Ergebnisliste des Laufs spiegeln,
    // damit sie im Verlauf und in der Testlauf-Ansicht sichtbar werden.
    for (const rule of step.extract ?? []) {
      if (ctx.api.vars[rule.key] !== undefined) run.captured[rule.key] = ctx.api.vars[rule.key];
    }
    return { apiRequest: outcome };
  }

  if (!pageOrNull) throw new Error('Interner Fehler: Browser-Schritt ohne Browser-Seite');
  const page = pageOrNull;

  switch (step.type) {
    case 'navigate': {
      await page.goto(step.url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForTimeout(500);
      return;
    }

    case 'click': {
      if (step.isSubmit && !ctx.autoSubmit) {
        const mode = await ctx.waitForUserConfirm(
          'Letzter Schritt: Prüfe im Browser, ob alles stimmt. Dann automatisch absenden lassen – oder selbst im Browser absenden.',
        );
        if (mode === 'skip') return; // Nutzer hat selbst im Browser abgesendet
      }
      if (ctx.isAborted()) throw new RunAbortedError();
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      await resolved.locator.scrollIntoViewIfNeeded().catch(() => undefined);
      await page.waitForTimeout(150);
      await resolved.locator.click({ timeout: ctx.stepTimeout });
      await page.waitForTimeout(400);
      return;
    }

    case 'type': {
      let promptValue: string | undefined;
      if (step.source.kind === 'prompt') {
        promptValue = await ctx.requestInput(step.source.promptLabel);
      }
      // Tags im enter/space-Modus gesondert
      if (
        step.source.kind === 'datasetField' &&
        step.source.field === 'tags' &&
        (step.source.transform?.tagMode === 'enter' || step.source.transform?.tagMode === 'space')
      ) {
        const entry = requireDatasetForStep(dataset);
        const prefix = step.source.transform?.hashtagPrefix;
        const tags = entry.tags.map((t) => (prefix ? (t.startsWith('#') ? t : '#' + t) : t.replace(/^#/, '')));
        await typeTags(page, step.target, tags, step.source.transform!.tagMode!, ctx.stepTimeout);
        return;
      }
      const text = resolveValue(step.source, dataset, promptValue);
      await typeIntoElement(page, step.target, text, step.clearFirst ?? true, ctx.stepTimeout);
      return;
    }

    case 'press': {
      if (step.target) {
        const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
        await resolved.locator.press(step.key, { timeout: ctx.stepTimeout });
      } else {
        await page.keyboard.press(step.key);
      }
      return;
    }

    case 'upload': {
      const files = resolveFiles(step.source, dataset);
      if (files.length === 0) {
        const kindText = step.source.kind === 'datasetKind' ? ` der Art „${step.source.fileKind}“` : '';
        throw new Error(`Keine Dateien${kindText} im Eintrag für diesen Upload`);
      }
      const input = await resolveFileInput(page, step.target, ctx.stepTimeout);
      await input.setInputFiles(files);
      await page.waitForTimeout(800);
      return { filesUploaded: files.length };
    }

    case 'select': {
      let promptValue: string | undefined;
      if (step.source.kind === 'prompt') {
        promptValue = await ctx.requestInput(step.source.promptLabel);
      }
      const value = resolveValue(step.source, dataset, promptValue);
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      try {
        await resolved.locator.selectOption({ label: value }, { timeout: 4000 });
      } catch {
        await resolved.locator.selectOption({ value }, { timeout: 4000 });
      }
      return;
    }

    case 'check': {
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      await resolved.locator.setChecked(step.checked, { timeout: ctx.stepTimeout });
      return;
    }

    case 'waitFor': {
      await resolveElement(page, step.target, step.timeoutMs ?? ctx.stepTimeout * 2);
      return;
    }

    case 'wait': {
      await page.waitForTimeout(step.ms);
      return;
    }

    case 'expectNavigation': {
      const before = page.url();
      await page.waitForURL((url) => url.toString() !== before, {
        timeout: step.timeoutMs ?? 15_000,
      });
      return;
    }

    case 'captureUrl': {
      run.captured[step.resultKey] = page.url();
      return;
    }

    case 'extractText': {
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      const text = await resolved.locator.textContent();
      run.captured[step.resultKey] = (text ?? '').trim();
      return;
    }

    case 'assertText': {
      const expected = resolveValue(step.source, dataset);
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      const text = ((await resolved.locator.textContent()) ?? '').trim();
      if (!text.includes(expected.slice(0, 40))) {
        throw new Error(`Textprüfung fehlgeschlagen: erwartet "${expected.slice(0, 60)}", gefunden "${text.slice(0, 60)}"`);
      }
      return;
    }
  }
}
