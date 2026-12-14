/**
 * Test des Recorders: simuliert Nutzeraktionen per CDP (isTrusted=true)
 * und prüft, ob die Aufzeichnung sie als Events erfasst.
 */
import * as path from 'path';
import * as os from 'os';
import { sessionManager, setContextInitHook } from '../src/main/browser/sessionManager';
import { registerBindings, startRecording, stopRecording } from '../src/main/browser/browserController';

const TEST_PAGE = `
<!doctype html><html><head><meta charset="utf-8"></head><body>
  <button id="btn1">Erster Button</button>
  <input id="inp" placeholder="Titel eingeben" />
  <select id="sel"><option value="">--</option><option value="a">Kategorie A</option></select>
  <input type="checkbox" id="chk" />
  <button id="btn2">Zweiter</button>
</body></html>
`;

async function main() {
  setContextInitHook(registerBindings);

  const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(TEST_PAGE);
  await startRecording('test-rec-site', url);

  const page = await sessionManager.getPage('test-rec-site');
  await page.waitForTimeout(500);

  // Nutzeraktionen simulieren
  await page.click('#btn1');
  await page.click('#inp');
  await page.keyboard.type('Mein Testtitel');
  await page.waitForTimeout(1200); // debounce abwarten
  await page.selectOption('#sel', 'a');
  await page.check('#chk');
  await page.click('#btn2');
  await page.waitForTimeout(1200);

  const events = await stopRecording('test-rec-site');
  console.log('--- Aufgezeichnete Events ---');
  for (const ev of events) {
    const t = ev.target ? `${ev.target.tagName}${ev.target.textSnippet ? ' "' + ev.target.textSnippet + '"' : ''}` : '-';
    console.log(`  ${ev.kind.padEnd(8)} ${t.padEnd(30)} ${ev.value ?? ''} ${ev.key ?? ''}`);
  }

  const kinds = events.map((e) => e.kind);
  let failed = 0;
  const expect = (cond: boolean, name: string) => {
    console.log(cond ? `✓ ${name}` : `✗ ${name}`);
    if (!cond) failed++;
  };

  expect(kinds.filter((k) => k === 'click').length >= 2, 'mind. 2 Klicks erfasst');
  expect(events.some((e) => e.kind === 'type' && e.value === 'Mein Testtitel'), 'Texteingabe erfasst mit Wert');
  expect(events.some((e) => e.kind === 'select' && e.value === 'Kategorie A'), 'Select erfasst');
  expect(events.some((e) => e.kind === 'check' && e.value === 'true'), 'Checkbox erfasst');
  expect(events.every((e) => !e.target || (e.target.strategies?.length ?? 0) >= 3), 'alle Refs haben >= 3 Strategien');

  // Nachbearbeitung: Klick auf Input vor type-Event sollte entfernt sein
  const clickOnInput = events.filter((e) => e.kind === 'click' && e.target?.tagName === 'INPUT' && e.target.textSnippet === '');
  expect(clickOnInput.length === 0, 'Klick-Vorlauf auf Textinput entfernt (Nachbearbeitung)');

  console.log(failed === 0 ? 'RECORDER-TEST BESTANDEN' : `${failed} FEHLER`);
  await sessionManager.closeAll();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('TESTLAUF ABGEBROCHEN:', err);
  process.exit(1);
});
