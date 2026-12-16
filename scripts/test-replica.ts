/**
 * End-to-End-Test der Flow-Engine gegen die lokale Creality-Cloud-Replik.
 *
 * Ablauf:
 *  1. Replik-Server starten (scripts/replica/server.ts)
 *  2. Testdaten (3MF-Konfig, STL, Bilder) im Dataset-Ordner anlegen
 *  3. Einen kompletten Flow-Durchlauf mit der echten Engine (runFlow) — muss grün sein
 *  4. Schleife: 10 schnelle Durchläufe (jeder Lauf navigiert frisch = Reload)
 *     und zählen, wie viele grün sind
 *
 * Der Flow wird programmatisch gebaut (nicht aus echten Daten) und folgt dem
 * Creality-Standardpfad aus AGENTS.md:
 *  - 3MF in die obere Box input[accept=".3mf"] (datasetKind 'gcode')
 *  - STL in die untere Box input[accept*=".stl"] (datasetKind 'model')
 *  - warten bis beide Verarbeitungen durch sind, dann Weiter
 *  - Schritt 2: Titel, Kategorie (Tippen + Vorschlag klicken), Tags (Enter),
 *    Cover Web/App mit Cropper-Bestätigung, Galerie, Checkbox, Einreichen
 */
import * as fs from 'fs';
import * as path from 'path';
import type { Page } from 'playwright-core';
import { startReplicaServer } from './replica/server';
import { runFlow } from '../src/main/browser/flowRunner';
import { sessionManager } from '../src/main/browser/sessionManager';
import { storage } from '../src/main/storage';
import type { Dataset, ElementRef, ElementStrategy, Flow, PublishRun, Step } from '../src/shared/types';

// ---------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------

function cssRef(value: string, label: string, fallbacks: ElementStrategy[] = []): ElementRef {
  return {
    strategies: [{ kind: 'css', value, score: 80 }, ...fallbacks],
    label,
  };
}

/** Minimale JPEG-ähnliche Bytes — die Replik prüft nur den Upload, nicht den Inhalt */
function fakeJpeg(): Buffer {
  return Buffer.concat([
    Buffer.from('ffd8ffe000104a4649460001', 'hex'),
    Buffer.from('Replik-Testbild, kein echtes JPEG.'),
    Buffer.from('ffd9', 'hex'),
  ]);
}

function writeTestFiles(datasetId: string): void {
  const dir = storage.datasetDir(datasetId);
  // 3MF mit Slicer-Struktur (kein NO-SLICER-Marker -> wird akzeptiert)
  fs.writeFileSync(
    path.join(dir, 'druckconfig.3mf'),
    Buffer.concat([
      Buffer.from('504b0304', 'hex'), // ZIP-Magic wie bei echten 3MF
      Buffer.from('FAKE-SLICER-PROJECT Creality Print 5 — Druckeinstellungen: layer=0.2 infill=15%'),
    ]),
  );
  fs.writeFileSync(
    path.join(dir, 'testmodell.stl'),
    'solid testmodell\n  facet normal 0 0 0\n  endfacet\nendsolid testmodell\n',
  );
  fs.writeFileSync(path.join(dir, 'cover-web.jpg'), fakeJpeg());
  fs.writeFileSync(path.join(dir, 'cover-app.jpg'), fakeJpeg());
  fs.writeFileSync(path.join(dir, 'galerie-1.jpg'), fakeJpeg());
  fs.writeFileSync(path.join(dir, 'galerie-2.jpg'), fakeJpeg());
}

function buildDataset(datasetId: string): Dataset {
  const now = new Date().toISOString();
  return {
    id: datasetId,
    title: 'Replik-Testwürfel v3',
    description: 'Ein Testmodell für die lokale Replik.',
    shortDescription: 'Testwürfel',
    tags: ['3ddruck', 'testwuerfel', 'replik'],
    files: [
      { file: 'druckconfig.3mf', originalName: 'druckconfig.3mf', kind: 'gcode' },
      { file: 'testmodell.stl', originalName: 'testmodell.stl', kind: 'model' },
      { file: 'cover-web.jpg', originalName: 'cover-web.jpg', kind: 'image' },
      { file: 'cover-app.jpg', originalName: 'cover-app.jpg', kind: 'image' },
      { file: 'galerie-1.jpg', originalName: 'galerie-1.jpg', kind: 'image' },
      { file: 'galerie-2.jpg', originalName: 'galerie-2.jpg', kind: 'image' },
    ],
    customFields: {
      kategorie: 'kunst',
    },
    createdAt: now,
    updatedAt: now,
  };
}

function buildFlow(startUrl: string, datasetDir: string): Flow {
  const now = new Date().toISOString();
  const coverWeb = path.join(datasetDir, 'cover-web.jpg');
  const coverApp = path.join(datasetDir, 'cover-app.jpg');

  const steps: Step[] = [
    // ---- Schritt 1 des Wizards: Uploads ----
    {
      id: 'up-3mf',
      type: 'upload',
      note: 'Druckkonfiguration (3MF) in obere Box',
      target: cssRef('input[accept=".3mf"]', '3MF-Input obere Box'),
      source: { kind: 'datasetKind', fileKind: 'gcode' },
      slotName: 'Druckkonfiguration',
    },
    {
      id: 'up-stl',
      type: 'upload',
      note: 'STL in untere Box (Modelldateien)',
      target: cssRef('input[accept*=".stl"]', 'Modelldateien-Input'),
      source: { kind: 'datasetKind', fileKind: 'model' },
      slotName: 'Modelldateien',
    },
    // warten bis BEIDE Verarbeitungen durch sind (Fortschrittsbalken weg, is-done gesetzt)
    {
      id: 'wait-3mf-done',
      type: 'waitFor',
      note: '3MF-Verarbeitung abgeschlossen',
      target: cssRef('.print-config-box .file-item.is-done', '3MF verarbeitet'),
    },
    {
      id: 'wait-stl-done',
      type: 'waitFor',
      note: 'STL-Verarbeitung abgeschlossen',
      target: cssRef('.model-files-box .file-item.is-done', 'STL verarbeitet'),
    },
    { id: 'wait-settle', type: 'wait', ms: 400 },
    {
      id: 'click-weiter',
      type: 'click',
      note: 'Weiter zu Schritt 2',
      target: cssRef('.step-one-btn.submit', 'Weiter-Button', [
        { kind: 'text', value: 'Weiter', score: 55 },
      ]),
    },

    // ---- Schritt 2 des Wizards: Informationen ----
    {
      id: 'type-title',
      type: 'type',
      note: 'Modellname',
      target: cssRef('input[placeholder*="Modellnamen"]', 'Modellname-Input', [
        { kind: 'placeholder', value: 'Bitte gib den Modellnamen ein', score: 70 },
      ]),
      source: { kind: 'datasetField', field: 'title' },
      clearFirst: true,
    },
    {
      id: 'type-category',
      type: 'type',
      note: 'Kategorie tippen (Vorschläge erscheinen)',
      target: cssRef('input[placeholder*="Kategorie"]', 'Kategorie-Input'),
      source: { kind: 'datasetField', field: 'custom:kategorie' },
      clearFirst: true,
    },
    {
      id: 'click-category-suggestion',
      type: 'click',
      note: 'Ersten Kategorie-Vorschlag wählen',
      target: cssRef('li.el-cascader__suggestion-item', 'Kategorie-Vorschlag'),
    },
    {
      id: 'type-tags',
      type: 'type',
      note: 'Tags mit Enter',
      target: cssRef('input[placeholder*="Stichwort"]', 'Tags-Input'),
      source: { kind: 'datasetField', field: 'tags', transform: { tagMode: 'enter' } },
    },
    {
      id: 'up-cover-web',
      type: 'upload',
      note: 'Titelbild Web (4:3)',
      target: cssRef('.cover-box-web input.el-upload__input', 'Cover-Web-Input'),
      source: { kind: 'fixedFiles', paths: [coverWeb] },
      slotName: 'Titelbild Web',
    },
    {
      id: 'confirm-cropper-web',
      type: 'click',
      note: 'Cropper für Web-Cover bestätigen',
      target: cssRef('button.creality-button-comp.base-confirm-btn', 'Cropper bestätigen'),
    },
    {
      id: 'up-cover-app',
      type: 'upload',
      note: 'Titelbild App (3:4)',
      target: cssRef('.cover-box-app input.el-upload__input', 'Cover-App-Input'),
      source: { kind: 'fixedFiles', paths: [coverApp] },
      slotName: 'Titelbild App',
    },
    {
      id: 'confirm-cropper-app',
      type: 'click',
      note: 'Cropper für App-Cover bestätigen',
      target: cssRef('button.creality-button-comp.base-confirm-btn', 'Cropper bestätigen'),
    },
    {
      id: 'up-gallery',
      type: 'upload',
      note: 'Galeriebilder',
      target: cssRef('.gallery-box input.el-upload__input', 'Galerie-Input'),
      source: { kind: 'datasetImages' },
      slotName: 'Galerie',
    },
    {
      id: 'click-agreement',
      type: 'click',
      note: 'Urheberrechts-Checkbox über Label aktivieren',
      target: cssRef('label.agreement-checkbox', 'Urheberrechts-Label'),
    },
    {
      id: 'click-submit',
      type: 'click',
      note: 'Einreichen (finale Veröffentlichung)',
      target: cssRef('.step-two-btn .submit', 'Einreichen-Button'),
      isSubmit: true,
    },
    { id: 'capture-url', type: 'captureUrl', resultKey: 'resultUrl' },
    {
      id: 'assert-success',
      type: 'assertText',
      note: 'Erfolgsseite prüfen',
      target: cssRef('.success-title', 'Erfolgs-Titel'),
      source: { kind: 'fixed', value: 'erfolgreich veröffentlicht' },
    },
  ];

  return {
    id: 'replica-flow',
    name: 'Creality-Replik Veröffentlichung',
    startUrl,
    steps,
    autoSubmit: true,
    createdAt: now,
    updatedAt: now,
  };
}

// ---------------------------------------------------------------------------
// Replik-Selbsttest: prüft die Negativ-Pfade (Toast-Blockaden, NO-SLICER),
// die im grünen Flow nicht vorkommen. Kategorie/Tags/Cropper werden indirekt
// durch die grünen Durchläufe bewiesen.
// ---------------------------------------------------------------------------

/** Wartet auf einen Toast und liest seinen Text — nie null, bei Timeout leer */
async function readToast(page: Page, selector: string): Promise<string> {
  try {
    await page.waitForSelector(selector, { timeout: 2500 });
    return (await page.locator(selector).first().textContent()) ?? '';
  } catch {
    return '';
  }
}

async function replicaSelfCheck(startUrl: string, datasetDir: string): Promise<boolean> {
  console.log('=== Replik-Selbsttest (Negativ-Pfade) ===');
  let pass = 0;
  let fail = 0;
  const check = (name: string, ok: boolean, detail = '') => {
    if (ok) {
      pass++;
      console.log(`  ✓ ${name}`);
    } else {
      fail++;
      console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
    }
  };

  // NO-SLICER-Testdatei vorbereiten
  const noSlicer = path.join(datasetDir, 'noslicer.3mf');
  fs.writeFileSync(noSlicer, 'NO-SLICER reine Modelldatei ohne Druckeinstellungen');

  const page = await sessionManager.newPage('replica-test-site');
  try {
    await page.goto(startUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);

    // 1. Weiter ohne Uploads muss mit Toast blockiert werden
    await page.locator('.step-one-btn.submit').first().click();
    const toastText = await readToast(page, '.el-message');
    check(
      'Weiter ohne Uploads blockiert mit Toast „Bitte Druckeinstellungen hinzufügen"',
      toastText.includes('Druckeinstellungen'),
      `Toast war: "${toastText.slice(0, 60)}"`,
    );

    // 2. NO-SLICER-3MF wird abgelehnt (Fehlermeldung der echten Plattform).
    //    :has-text zielt exakt auf den neuen Toast — der erste kann noch sichtbar sein.
    await page.locator('input[accept=".3mf"]').first().setInputFiles(noSlicer);
    const rejectText = await readToast(page, '.el-message--error:has-text("Maschinenmodelle")');
    check(
      'NO-SLICER-3MF abgelehnt mit Toast „keine Maschinenmodelle"',
      rejectText.includes('Maschinenmodelle'),
      `Toast war: "${rejectText.slice(0, 60)}"`,
    );
    const itemCount = await page.locator('.print-config-box .file-item').count();
    check('Abgelehnte Datei erzeugt keinen Datei-Eintrag', itemCount === 0, `count=${itemCount}`);

    // 3. Toasts verschwinden nach ca. 3s
    await page.waitForTimeout(3400);
    const remaining = await page.locator('.el-message').count();
    check('Toasts verschwinden nach ~3s wieder', remaining === 0, `übrig=${remaining}`);

    // 4. Einreichen-Button ist ohne Checkbox deaktiviert
    const disabled = await page.evaluate(
      () => (document.getElementById('submit-btn') as HTMLButtonElement | null)?.disabled ?? null,
    );
    check('Einreichen-Button initial deaktiviert', disabled === true, `disabled=${disabled}`);

    // 5. Versteckte Checkbox im Element-Plus-Stil (unsichtbar, nur Label klickbar)
    const cbInvisible = await page.evaluate(() => {
      const cb = document.querySelector('input.el-checkbox__original') as HTMLElement | null;
      if (!cb) return null;
      const r = cb.getBoundingClientRect();
      const style = window.getComputedStyle(cb);
      return r.width === 0 && Number(style.opacity) === 0;
    });
    check('Checkbox-Input unsichtbar wie bei Element Plus', cbInvisible === true, `Ergebnis=${cbInvisible}`);
  } catch (err) {
    fail++;
    console.log(`  ✗ Selbsttest abgebrochen: ${err instanceof Error ? err.message.slice(0, 120) : err}`);
  } finally {
    await page.close().catch(() => undefined);
  }

  console.log(`  Selbsttest: ${pass} bestanden, ${fail} fehlgeschlagen\n`);
  return fail === 0;
}

// ---------------------------------------------------------------------------
// Testlauf
// ---------------------------------------------------------------------------

interface RunOutcome {
  run: PublishRun;
  green: boolean;
}

function evaluate(run: PublishRun): boolean {
  if (run.status !== 'success') return false;
  const url = run.captured.resultUrl ?? run.resultUrl ?? '';
  return url.includes('/model-detail/test-');
}

async function main() {
  const datasetId = 'replica-test-dataset';
  writeTestFiles(datasetId);
  const dataset = buildDataset(datasetId);
  const datasetDir = storage.datasetDir(datasetId);

  const server = await startReplicaServer(0);
  const startUrl = `${server.url}/de/create-model`;
  console.log(`Replik-Server läuft: ${startUrl}`);

  const flow = buildFlow(startUrl, datasetDir);
  console.log(`Flow: ${flow.name} (${flow.steps.length} Schritte)\n`);

  // WICHTIG — Keeper-Tab: runFlow schließt seinen Tab nach jedem erfolgreichen
  // Lauf. Wenn das der LETZTE Tab des persistenten Chrome ist, beendet sich der
  // komplette Browser-Prozess (Windows-Verhalten) und der nächste Lauf schlägt
  // mit „Failed to open a new tab" fehl. Ein dauerhaft geöffneter, NICHT leerer
  // Tab (about:blank würde von newPage wiederverwendet!) hält den Browser am
  // Leben — so wie bei Stefan eh immer eigene Tabs offen sind.
  // getPage (nicht newPage) nimmt den leeren Start-Tab von Chrome und macht ihn
  // zum Keeper — so existiert genau ein Extra-Tab statt zwei.
  const keeperPage = await sessionManager.getPage('replica-test-site');
  await keeperPage.goto(`${server.url}/model-detail/keeper-tab`, { waitUntil: 'domcontentloaded' });

  // ---- 0) Replik-Selbsttest: Negativ-Pfade (blockiert/weist ab wie das Original) ----
  const selfOk = await replicaSelfCheck(startUrl, datasetDir);
  if (!selfOk) {
    console.log('Abbruch: Replik-Selbsttest fehlgeschlagen — Replik bildet das Original nicht korrekt nach.');
    await sessionManager.closeAll().catch(() => undefined);
    await server.close();
    process.exit(1);
  }

  const cbs = (verbose: boolean) => ({
    onUpdate: (() => {
      let printed = 0;
      return (r: PublishRun) => {
        if (!verbose) return;
        while (printed < r.log.length) {
          const l = r.log[printed++];
          const name = `${l.stepIndex + 1}:${l.stepType}`;
          console.log(
            `  [${l.status}] Schritt ${name}${l.message ? ' — ' + l.message.slice(0, 140) : ''} (${l.durationMs ?? '?'}ms)`,
          );
        }
      };
    })(),
    requestInput: async () => 'test',
    waitForUserConfirm: async () => 'click' as const,
  });

  // ---- 1) Ein kompletter Durchlauf, ausführlich — MUSS grün sein ----
  console.log('=== Vollständiger Referenz-Durchlauf ===');
  const first = await runFlow(dataset, 'replica-test-site', flow, { autoSubmit: true, stepTimeoutMs: 10_000 }, cbs(true));
  const firstRun: RunOutcome = { run: first, green: evaluate(first) };
  console.log(`Endstatus: ${first.status}`);
  console.log(`Ergebnis-URL: ${first.captured.resultUrl ?? first.resultUrl ?? '(keine)'}`);
  if (first.errorMessage) console.log(`FEHLER: ${first.errorMessage}`);
  console.log(firstRun.green ? '>>> Referenz-Durchlauf GRÜN\n' : '>>> Referenz-Durchlauf ROT\n');

  if (!firstRun.green) {
    console.log('Abbruch: Referenz-Durchlauf nicht grün — Schleife übersprungen.');
    await sessionManager.closeAll().catch(() => undefined);
    await server.close();
    process.exit(1);
  }

  // ---- 2) Schleife: 10 schnelle Durchläufe (jeder navigiert frisch = Reload) ----
  const LOOPS = Number(process.env.REPLICA_LOOPS || 10);
  console.log(`=== Schleife: ${LOOPS} schnelle Durchläufe ===`);
  let green = 0;
  const results: boolean[] = [];
  for (let i = 1; i <= LOOPS; i++) {
    const started = Date.now();
    const run = await runFlow(dataset, 'replica-test-site', flow, { autoSubmit: true, stepTimeoutMs: 8_000 }, cbs(false));
    const ok = evaluate(run);
    if (ok) green++;
    results.push(ok);
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (ok) {
      console.log(`  Lauf ${i}/${LOOPS}: GRÜN (${secs}s) — ${run.captured.resultUrl ?? run.resultUrl ?? ''}`);
    } else {
      console.log(`  Lauf ${i}/${LOOPS}: ROT (${secs}s) — Status ${run.status}: ${run.errorMessage?.slice(0, 160) ?? '?'}`);
    }
  }

  console.log('\n=== ERGEBNIS ===');
  console.log(`Referenz-Durchlauf: ${firstRun.green ? 'GRÜN' : 'ROT'}`);
  console.log(`Schleife: ${green}/${LOOPS} grün  [${results.map((r) => (r ? '+' : '-')).join(' ')}]`);

  await sessionManager.closeAll().catch(() => undefined);
  await server.close();
  process.exit(firstRun.green && green === Number(process.env.REPLICA_LOOPS || 10) ? 0 : 1);
}

main().catch((err) => {
  console.error('TESTLAUF ABGEBROCHEN:', err);
  process.exit(1);
});
