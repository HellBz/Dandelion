import type { Frame, Locator, Page } from 'playwright-core';
import type { ElementRef, ElementStrategy } from '@shared/types';

export interface ResolvedElement {
  locator: Locator;
  strategy: ElementStrategy;
  frame: Frame;
  matchCount: number;
}

export class ElementNotFoundError extends Error {
  constructor(
    public readonly ref: ElementRef,
    public readonly tried: { strategy: ElementStrategy; error?: string; count?: number }[],
  ) {
    super(
      `Element nicht gefunden: ${ref.label ?? ref.tagName ?? 'unbekannt'} ` +
        `(${tried.length} Strategien versucht)`,
    );
  }
}

function locatorForStrategy(frame: Frame, s: ElementStrategy): Locator | null {
  try {
    switch (s.kind) {
      case 'testId':
        return frame.getByTestId(s.value);
      case 'id':
        return frame.locator(`#${cssEscape(s.value)}`);
      case 'name':
        return frame.locator(`[name="${escapeAttr(s.value)}"]`);
      case 'placeholder':
        return frame.getByPlaceholder(s.value, { exact: true });
      case 'label':
        return frame.getByLabel(s.value, { exact: false });
      case 'text':
        return frame.getByText(s.value, { exact: true });
      case 'role': {
        const parsed = JSON.parse(s.value) as { role: string; name: string };
        return frame.getByRole(parsed.role as never, { name: parsed.name, exact: true });
      }
      case 'css':
      case 'cssClasses':
        return frame.locator(`css=${s.value}`);
      case 'xpath':
        return frame.locator(`xpath=${s.value}`);
      case 'coords':
        return null; // Koordinaten werden separat behandelt
    }
  } catch {
    return null;
  }
}

function cssEscape(s: string): string {
  return s.replace(/[^a-zA-Z0-9_-]/g, (c) => '\\' + c);
}

function escapeAttr(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Prüft optional, ob das gefundene Element zu den Aufnahme-Hints passt */
async function validateHints(locator: Locator, ref: ElementRef): Promise<boolean> {
  try {
    if (ref.tagName) {
      const tag = await locator.evaluate((el) => el.tagName).catch(() => null);
      if (tag && tag !== ref.tagName) {
        // SPAN/DIV-Toleranz: Text-Container können verschachtelt sein
        const flexible = ['SPAN', 'DIV'];
        if (!(flexible.includes(ref.tagName) && flexible.includes(String(tag)))) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return true;
  }
}

async function tryStrategyInFrame(
  frame: Frame,
  ref: ElementRef,
  s: ElementStrategy,
  perStrategyTimeout: number,
): Promise<ResolvedElement | null> {
  const loc = locatorForStrategy(frame, s);
  if (!loc) return null;

  try {
    await loc.first().waitFor({ state: 'attached', timeout: perStrategyTimeout });
  } catch {
    return null;
  }

  const count = await loc.count();
  if (count === 0) return null;

  // Sichtbare Treffer bevorzugen
  let chosen: Locator = loc.first();
  if (count > 1) {
    for (let i = 0; i < Math.min(count, 10); i++) {
      const cand = loc.nth(i);
      if (await cand.isVisible().catch(() => false)) {
        chosen = cand;
        break;
      }
    }
  }

  if (!(await validateHints(chosen, ref))) return null;

  return { locator: chosen, strategy: s, frame, matchCount: count };
}

/** Ordnet Frames so, dass der per frameChain aufgezeichnete Zielframe zuerst kommt */
function orderFramesByChain(page: Page, ref: ElementRef): Frame[] {
  const frames = page.frames();
  const main = page.mainFrame();
  const rest = frames.filter((f) => f !== main);

  const chain = ref.frameChain;
  if (!chain || chain.length === 0) {
    return [main, ...rest];
  }

  // Index-Kette vom Hauptframe abwärts verfolgen
  let target: Frame | null = null;
  try {
    let current: Frame | null = main;
    for (const hop of chain) {
      if (!current) break;
      const kids: Frame[] = current.childFrames();
      if (hop.index < 0 || hop.index >= kids.length) {
        current = null;
        break;
      }
      current = kids[hop.index];
    }
    target = current;
  } catch {
    target = null;
  }

  const ordered: Frame[] = [];
  if (target && target !== main) ordered.push(target);
  ordered.push(main);
  for (const f of rest) {
    if (f !== target) ordered.push(f);
  }
  return ordered;
}

/**
 * Findet ein Element anhand seines Fingerabdrucks. Versucht alle Strategien
 * in Score-Reihenfolge, zuerst im Hauptframe, dann in iframes.
 */
export async function resolveElement(
  page: Page,
  ref: ElementRef,
  timeoutMs = 8000,
): Promise<ResolvedElement> {
  const sorted = [...ref.strategies].sort((a, b) => b.score - a.score);
  const tried: { strategy: ElementStrategy; error?: string; count?: number }[] = [];
  const frames = page.frames();
  const perStrategyTimeout = Math.max(400, Math.floor(timeoutMs / Math.max(sorted.length, 1) / frames.length));

  const deadline = Date.now() + timeoutMs;

  // Frame-Reihenfolge: wenn beim Aufnehmen eine frameChain gespeichert wurde,
  // den Zielframe zuerst versuchen (typisch: Formulare in iframes)
  const orderedFrames = orderFramesByChain(page, ref);

  for (const frame of orderedFrames) {
    for (const s of sorted) {
      if (s.kind === 'coords') continue;
      if (Date.now() > deadline) break;
      try {
        const hit = await tryStrategyInFrame(frame, ref, s, Math.min(perStrategyTimeout, Math.max(300, deadline - Date.now())));
        if (hit) return hit;
        tried.push({ strategy: s });
      } catch (err) {
        tried.push({ strategy: s, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  // Letzter Ausweg: Koordinatenstrategie separat signalisieren (Caller entscheidet)
  throw new ElementNotFoundError(ref, tried);
}

/** Koordinaten-Fallback: klickt an die aufgezeichnete Position (skaliert auf aktuelle Fenstergröße) */
export async function clickByCoords(page: Page, coordsValue: string): Promise<void> {
  const c = JSON.parse(coordsValue) as { x: number; y: number; vw: number; vh: number };
  // viewport:null-Modus liefert oft keine viewportSize — echte Fenstergröße aus der Seite lesen
  let vp = page.viewportSize();
  if (!vp) {
    vp = await page
      .evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }))
      .catch(() => ({ width: c.vw, height: c.vh }));
  }
  const scaleX = vp.width / c.vw;
  const scaleY = vp.height / c.vh;
  await page.mouse.click(Math.round(c.x * scaleX), Math.round(c.y * scaleY));
}

export function coordsStrategy(ref: ElementRef): ElementStrategy | undefined {
  return ref.strategies.find((s) => s.kind === 'coords');
}
