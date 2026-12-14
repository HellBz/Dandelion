/**
 * Test der Element-Auflösung: baut eine Testseite mit typischen Formularelementen
 * und prüft, ob resolveElement sie über verschiedene Strategien findet.
 */
import { chromium } from 'playwright-core';
import * as os from 'os';
import * as path from 'path';
import { resolveElement } from '../src/main/browser/elementResolver';
import type { ElementRef } from '../src/shared/types';

const TEST_HTML = `
<!doctype html><html><body>
  <label for="title-input">Modellname</label>
  <input id="title-input" name="title" placeholder="Name deines Modells" />
  <textarea data-testid="desc-field" placeholder="Beschreibung"></textarea>
  <select name="category"><option value="a">Tier</option><option value="b">Werkzeug</option></select>
  <input type="checkbox" id="agree" name="agree" />
  <input type="file" style="display:none" id="hidden-file" />
  <div class="upload-zone">Dateien hierher ziehen</div>
  <button type="button" class="css-x9f2ab dynamic-1234567">Veröffentlichen</button>
  <button type="button">Weiter</button>
  <div role="button" aria-label="Schließen">×</div>
</body></html>
`;

function makeRef(strategies: ElementRef['strategies'], tagName?: string, textSnippet?: string): ElementRef {
  return { strategies, tagName, textSnippet };
}

async function main() {
  const profileDir = path.join(os.tmpdir(), 'mf-resolver-test-' + Date.now());
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chrome',
    headless: false,
    viewport: null,
    args: ['--no-first-run'],
  });
  const page = await context.newPage();
  await page.goto('data:text/html;charset=utf-8,' + encodeURIComponent(TEST_HTML));

  let passed = 0, failed = 0;

  async function test(name: string, ref: ElementRef, expectTag?: string) {
    try {
      const hit = await resolveElement(page, ref, 3000);
      const tag = await hit.locator.evaluate((el) => el.tagName);
      if (expectTag && tag !== expectTag) {
        console.log(`✗ ${name}: gefunden aber falsches Tag ${tag} (erwartet ${expectTag})`);
        failed++;
      } else {
        console.log(`✓ ${name} (via ${hit.strategy.kind}, ${hit.matchCount} Treffer)`);
        passed++;
      }
    } catch (err) {
      console.log(`✗ ${name}: ${err instanceof Error ? err.message.split('\n')[0] : err}`);
      failed++;
    }
  }

  // 1. per testId (höchste Priorität)
  await test('testId', makeRef([
    { kind: 'testId', value: 'desc-field', score: 95 },
  ]), 'TEXTAREA');

  // 2. per id
  await test('id', makeRef([
    { kind: 'id', value: 'title-input', score: 90 },
  ]), 'INPUT');

  // 3. per name
  await test('name', makeRef([
    { kind: 'name', value: 'category', score: 82 },
  ]), 'SELECT');

  // 4. per label-Text
  await test('label', makeRef([
    { kind: 'label', value: 'Modellname', score: 70 },
    { kind: 'css', value: 'wrong > selector', score: 40 },
  ]), 'INPUT');

  // 5. per Button-Text (trotz dynamischer Klassen)
  await test('button-text', makeRef([
    { kind: 'text', value: 'Veröffentlichen', score: 62 },
  ], 'BUTTON'), 'BUTTON');

  // 6. per role+aria-label
  await test('role+name', makeRef([
    { kind: 'role', value: JSON.stringify({ role: 'button', name: 'Schließen' }), score: 68 },
  ]), 'DIV');

  // 7. Fallback: erste Strategie kaputt, zweite greift
  await test('fallback-chain', makeRef([
    { kind: 'id', value: 'gibts-nicht', score: 90 },
    { kind: 'placeholder', value: 'Beschreibung', score: 72 },
  ]), 'TEXTAREA');

  // 8. Nicht vorhandenes Element muss sauber fehlschlagen
  try {
    await resolveElement(page, makeRef([{ kind: 'id', value: 'phantom', score: 90 }]), 1500);
    console.log('✗ negative-test: hätte fehlschlagen müssen');
    failed++;
  } catch {
    console.log('✓ negative-test (sauberer Fehler bei fehlendem Element)');
    passed++;
  }

  console.log(`\nErgebnis: ${passed} bestanden, ${failed} fehlgeschlagen`);
  await context.close();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('TESTLAUF ABGEBROCHEN:', err);
  process.exit(1);
});
