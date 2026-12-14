/**
 * Vertiefter, optionaler UI-Test für die neue Formularverwaltung.
 *
 * Im Gegensatz zu test-ui.js legt dieser Test bewusst ein komplett temporäres
 * Formular mit eigenem Textfeld und einem Eintrag an. Beide Objekte tragen ein
 * eindeutiges UITEST-FORMS-Präfix und werden über die echte Oberfläche wieder
 * gelöscht. Dadurch werden Anlage-, Bearbeitungs-, Speicher- und Löschwege
 * getestet, ohne vorhandene Nutzerdaten anzufassen.
 *
 * Aufruf: node scripts/test-ui-forms.js
 */

delete process.env.ELECTRON_RUN_AS_NODE;

const fs = require('fs');
const path = require('path');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const STAMP = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const FORM_NAME = `UITEST-FORMS-${STAMP}-Formular`;
const ENTRY_TITLE = `UITEST-FORMS-${STAMP}-Eintrag`;
const CUSTOM_FIELD = `Material-${STAMP.slice(-6)}`;

const consoleMessages = [];
const pageErrors = [];
const results = [];

function check(name, ok, detail = '') {
  results.push({ check: name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function info(message) {
  console.log(`  [info] ${message}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function settle(ms = 400) {
  await sleep(ms);
}

function clip(text, max = 180) {
  const normalized = String(text ?? '').replace(/\s+/g, ' ').trim();
  return normalized.length > max ? `${normalized.slice(0, max)}…` : normalized;
}

let shotCounter = 0;
async function shot(win, name) {
  shotCounter += 1;
  const file = path.join(SHOTS, `forms-${String(shotCounter).padStart(2, '0')}-${name}.png`);
  await win.screenshot({ path: file });
  console.log(`  [shot] ${path.basename(file)}`);
}

async function readData(win) {
  return win.evaluate(async () => {
    const forms = await window.multifile.listForms();
    const datasets = await window.multifile.listDatasets();
    return { forms, datasets };
  });
}

async function navTo(win, label, expectedTitle, timeout = 10000) {
  await win.locator('button.nav-item').filter({ hasText: label }).first().click();
  await win.locator('.page-title').filter({ hasText: expectedTitle }).first().waitFor({ timeout });
  await settle();
}

async function waitForModalGone(win, timeout = 6000) {
  await win.waitForSelector('.modal-backdrop', { state: 'detached', timeout }).catch(() => undefined);
}

function removeId(list, id) {
  const index = list.indexOf(id);
  if (index >= 0) list.splice(index, 1);
}

async function cleanupCreated(win, created) {
  if (created.datasetIds.length === 0 && created.formIds.length === 0) return [];
  return win.evaluate(async (payload) => {
    const problems = [];
    for (const datasetId of payload.datasetIds) {
      try {
        await window.multifile.deleteDataset(datasetId);
      } catch (err) {
        problems.push(`Eintrag ${datasetId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    for (const formId of payload.formIds) {
      try {
        await window.multifile.deleteForm(formId);
      } catch (err) {
        problems.push(`Formular ${formId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return problems;
  }, created);
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  // Nur eigene Formular-Artefakte entfernen; Haupt- und Extra-Reports bleiben erhalten.
  for (const file of fs.readdirSync(SHOTS)) {
    if ((file.startsWith('forms-') && file.endsWith('.png')) || file === 'report-forms.txt') {
      fs.unlinkSync(path.join(SHOTS, file));
    }
  }

  const created = { formIds: [], datasetIds: [] };
  let app = null;
  let win = null;
  let cleanupProblems = [];

  try {
    console.log('Starte Electron-App für Formular-UI-Test…');
    app = await _electron.launch({
      args: ['.'],
      executablePath: electronPath,
      cwd: ROOT,
      timeout: 30000,
    });
    win = await app.firstWindow();

    win.on('console', (msg) => {
      consoleMessages.push({ type: msg.type(), text: msg.text() });
      if (msg.type() === 'error' || msg.type() === 'warning') {
        console.log(`  [console.${msg.type()}] ${msg.text().slice(0, 250)}`);
      }
    });
    win.on('pageerror', (err) => {
      pageErrors.push(String(err));
      console.log(`  [pageerror] ${String(err).slice(0, 250)}`);
    });

    await win.waitForSelector('.page-title', { timeout: 20000 });
    await settle(700);

    // -----------------------------------------------------------------------
    // 1. Neues Formular mit Validierung und eigenem Textfeld anlegen
    // -----------------------------------------------------------------------
    console.log('\n== 1. Formular anlegen ==');
    await navTo(win, 'Formulare', 'Formulare');
    await settle(500);

    await win.locator('button').filter({ hasText: '+ Neues Formular' }).first().click();
    await win.locator('.modal-title').filter({ hasText: 'Neues Formular anlegen' }).waitFor({ timeout: 5000 });
    await settle(300);

    // Leerer Name muss validiert werden.
    await win.locator('.modal-footer button').filter({ hasText: 'Formular anlegen' }).first().click();
    await settle(350);
    const validationText = (await win.locator('.modal').textContent().catch(() => '')) || '';
    check('Leerer Formularname wird validiert', validationText.includes('Bitte gib dem Formular einen Namen.'), 'Validierungsmeldung sichtbar');
    await shot(win, 'formular-name-validierung');

    const initialFieldRows = await win.locator('.modal .step-item').count();
    check('Neues Formular startet mit den sechs Standardfeldern', initialFieldRows === 6, `${initialFieldRows} Felder`);

    // Duplikatprüfung im eigenen Feld: "Titel" existiert schon als Standardfeld.
    const customInput = win.locator('.modal input[placeholder="Name des eigenen Textfelds"]');
    await customInput.fill('Titel');
    await win.locator('.modal button').filter({ hasText: '+ Hinzufügen' }).first().click();
    await settle(300);
    const duplicateText = (await win.locator('.modal').textContent().catch(() => '')) || '';
    check('Doppeltes eigenes Feld wird validiert', duplicateText.includes('Es gibt bereits ein Feld mit dem Namen'), 'Duplikat-Hinweis sichtbar');

    // Jetzt ein eindeutiges eigenes Textfeld ergänzen.
    await customInput.fill(CUSTOM_FIELD);
    await win.locator('.modal button').filter({ hasText: '+ Hinzufügen' }).first().click();
    await settle(400);
    const rowsAfterCustom = await win.locator('.modal .step-item').count();
    check('Eigenes Textfeld wird dem Formular hinzugefügt', rowsAfterCustom === initialFieldRows + 1, `${initialFieldRows} → ${rowsAfterCustom}`);

    await win.locator('.modal-body input.input').first().fill(FORM_NAME);
    const createDescription = `Temporäres Testformular ${STAMP}`;
    await win.locator('.modal-body textarea.textarea').first().fill(createDescription);
    await settle(250);
    await shot(win, 'formular-anlegen-ausgefuellt');
    await win.locator('.modal-footer button').filter({ hasText: 'Formular anlegen' }).first().click();
    await waitForModalGone(win);
    await win.locator('.card').filter({ hasText: FORM_NAME }).first().waitFor({ timeout: 8000 });
    await settle(500);

    let data = await readData(win);
    const form = data.forms.find((candidate) => candidate.name === FORM_NAME);
    check('Temporäres Formular erscheint nach dem Anlegen in der Übersicht', !!form, FORM_NAME);
    if (!form) throw new Error('Temporäres Formular wurde nicht gespeichert.');
    created.formIds.push(form.id);
    check(
      'Eigenes Textfeld ist in der gespeicherten Vorlage enthalten',
      form.fields.some((field) => field.key === `custom:${CUSTOM_FIELD}` && field.label === CUSTOM_FIELD),
      `${form.fields.length} Felder`,
    );

    // -----------------------------------------------------------------------
    // 2. Formular-Detail bearbeiten und speichern
    // -----------------------------------------------------------------------
    console.log('\n== 2. Formular bearbeiten ==');
    await win.locator('.card').filter({ hasText: FORM_NAME }).first().locator('button').filter({ hasText: 'Öffnen' }).click();
    await win.locator('.card-title').filter({ hasText: 'Formular bearbeiten' }).waitFor({ timeout: 8000 });
    await settle(600);

    const detailText = (await win.textContent('body')) || '';
    check('Formular-Detail zeigt das eigene Textfeld', detailText.includes(CUSTOM_FIELD), CUSTOM_FIELD);
    check('Formular-Detail zeigt den Einträge-Bereich', detailText.includes('Gespeicherte Einträge'), 'Abschnitt sichtbar');

    const editedDescription = `${createDescription} — bearbeitet`;
    const formEditorCard = win.locator('.card').filter({ hasText: 'Formular bearbeiten' }).first();
    await formEditorCard.locator('textarea.textarea').first().fill(editedDescription);
    await settle(250);
    await win.locator('button').filter({ hasText: 'Formular speichern' }).first().click();
    await settle(900);
    data = await readData(win);
    const updatedForm = data.forms.find((candidate) => candidate.id === form.id);
    check('Formular-Beschreibung kann gespeichert werden', updatedForm?.description === editedDescription, clip(updatedForm?.description ?? '', 120));
    await shot(win, 'formular-detail-gespeichert');

    // -----------------------------------------------------------------------
    // 3. Eintrag über die echte Oberfläche anlegen, ausfüllen und speichern
    // -----------------------------------------------------------------------
    console.log('\n== 3. Eintrag anlegen und ausfüllen ==');
    const beforeEntryData = await readData(win);
    const beforeEntryIds = new Set(beforeEntryData.datasets.map((entry) => entry.id));

    await win.locator('button').filter({ hasText: '+ Neuer Eintrag' }).first().click();
    await win.locator('.page-title').filter({ hasText: 'Eintrag bearbeiten' }).waitFor({ timeout: 8000 });
    await settle(600);

    data = await readData(win);
    const entry = data.datasets.find((candidate) => !beforeEntryIds.has(candidate.id));
    check('Neuer Eintrag wird angelegt und der Editor geöffnet', !!entry, entry?.id ?? 'kein neuer Eintrag gefunden');
    if (!entry) throw new Error('Der neue temporäre Eintrag wurde nicht gefunden.');
    created.datasetIds.push(entry.id);

    await win.locator('.field:has-text("Titel") input.input').first().fill(ENTRY_TITLE);
    await win.locator('.field:has-text("Kurzbeschreibung") input.input').first().fill('Kurzbeschreibung des UI-Tests');
    await win.locator('.field:has-text("Beschreibung") textarea.textarea').first().fill('Ausführliche Beschreibung\nmit zweiter Zeile.');

    const tagInput = win.locator('input[placeholder*="Tag eingeben"]').first();
    await tagInput.fill('uitest');
    await tagInput.press('Enter');
    await tagInput.fill('formular');
    await tagInput.press('Enter');
    await settle(300);

    await win.locator(`.field:has-text("${CUSTOM_FIELD}") input.input`).first().fill('PLA, 0,2 mm Schicht');
    await settle(300);

    const tagChipCount = await win.locator('.tag-chip').count();
    check('Tags werden im Eintrag als Chips angezeigt', tagChipCount === 2, `${tagChipCount} Chips`);
    check('Eigenes Textfeld ist im Eintrag-Editor vorhanden', ((await win.textContent('body')) || '').includes(CUSTOM_FIELD), CUSTOM_FIELD);
    await shot(win, 'eintrag-ausgefuellt');

    await win.locator('button').filter({ hasText: 'Eintrag speichern' }).first().click();
    await settle(1100);
    data = await readData(win);
    const savedEntry = data.datasets.find((candidate) => candidate.id === entry.id);
    check('Eintrag-Titel wurde gespeichert', savedEntry?.title === ENTRY_TITLE, savedEntry?.title ?? 'fehlt');
    check('Eintrag-Tags wurden gespeichert', !!savedEntry && savedEntry.tags.includes('uitest') && savedEntry.tags.includes('formular'), savedEntry?.tags.join(', ') ?? 'keine Tags');
    check(
      'Eigenes Feld wurde im Eintrag gespeichert',
      savedEntry?.customFields?.[CUSTOM_FIELD] === 'PLA, 0,2 mm Schicht',
      savedEntry?.customFields?.[CUSTOM_FIELD] ?? 'fehlt',
    );
    check('Eintrag ist mit dem temporären Formular verknüpft', savedEntry?.formId === form.id, `formId: ${savedEntry?.formId ?? 'fehlt'}`);
    await shot(win, 'eintrag-gespeichert');

    // Zurück im Formular muss der Eintrag gelistet sein.
    await win.locator('button').filter({ hasText: '← Zurück' }).first().click();
    await win.locator('.card-title').filter({ hasText: 'Formular bearbeiten' }).waitFor({ timeout: 8000 });
    await settle(600);
    check('Gespeicherter Eintrag erscheint in der Einträge-Liste', ((await win.textContent('body')) || '').includes(ENTRY_TITLE), ENTRY_TITLE);
    await shot(win, 'formular-mit-eintrag');

    // -----------------------------------------------------------------------
    // 4. Löschschutz des Formulars und anschließendes vollständiges Aufräumen
    // -----------------------------------------------------------------------
    console.log('\n== 4. Löschschutz und Aufräumen über die UI ==');
    await win.locator('button').filter({ hasText: '← Zurück' }).first().click();
    await win.locator('.page-title').filter({ hasText: 'Formulare' }).waitFor({ timeout: 8000 });
    await settle(500);

    // Solange ein Eintrag verknüpft ist, muss das Löschen des Formulars abgelehnt werden.
    await win.locator('.card').filter({ hasText: FORM_NAME }).first().locator('button').filter({ hasText: 'Löschen' }).click();
    await win.locator('.modal-title').filter({ hasText: 'Formular löschen' }).waitFor({ timeout: 5000 });
    await settle(250);
    await shot(win, 'formular-loeschen-dialog');
    await win.locator('.modal-footer button').filter({ hasText: 'Löschen' }).first().click();
    await settle(900);
    const deleteBlockedText = (await win.textContent('body')) || '';
    check('Formular mit verknüpftem Eintrag kann nicht gelöscht werden', deleteBlockedText.includes('Das Formular konnte nicht gelöscht werden'), 'Fehlermeldung sichtbar');
    data = await readData(win);
    check('Formular bleibt nach abgelehntem Löschen erhalten', data.forms.some((candidate) => candidate.id === form.id), FORM_NAME);

    // Eintrag über die UI löschen.
    await win.locator('.card').filter({ hasText: FORM_NAME }).first().locator('button').filter({ hasText: 'Öffnen' }).click();
    await win.locator('.card-title').filter({ hasText: 'Formular bearbeiten' }).waitFor({ timeout: 8000 });
    await settle(500);
    await win.locator('.card').filter({ hasText: ENTRY_TITLE }).first().locator('button').filter({ hasText: 'Löschen' }).click();
    await win.locator('.modal-title').filter({ hasText: 'Eintrag löschen' }).waitFor({ timeout: 5000 });
    await settle(250);
    await shot(win, 'eintrag-loeschen-dialog');
    await win.locator('.modal-footer button').filter({ hasText: 'Löschen' }).first().click();
    await waitForModalGone(win);
    await settle(900);
    data = await readData(win);
    const entryDeleted = !data.datasets.some((candidate) => candidate.id === entry.id);
    check('Eintrag kann über die UI gelöscht werden', entryDeleted, ENTRY_TITLE);
    if (entryDeleted) removeId(created.datasetIds, entry.id);

    // Jetzt ist das Formular frei und kann ebenfalls über die UI gelöscht werden.
    await win.locator('button').filter({ hasText: '← Zurück' }).first().click();
    await win.locator('.page-title').filter({ hasText: 'Formulare' }).waitFor({ timeout: 8000 });
    await settle(500);
    await win.locator('.card').filter({ hasText: FORM_NAME }).first().locator('button').filter({ hasText: 'Löschen' }).click();
    await win.locator('.modal-title').filter({ hasText: 'Formular löschen' }).waitFor({ timeout: 5000 });
    await settle(250);
    await win.locator('.modal-footer button').filter({ hasText: 'Löschen' }).first().click();
    await waitForModalGone(win);
    await settle(900);
    data = await readData(win);
    const formDeleted = !data.forms.some((candidate) => candidate.id === form.id);
    check('Formular kann nach dem Eintrag über die UI gelöscht werden', formDeleted, FORM_NAME);
    if (formDeleted) removeId(created.formIds, form.id);
    await shot(win, 'formulare-nach-aufräumen');
  } catch (err) {
    console.error('\nFehler im Formular-Test:', err);
    check('Formular-Testlauf ohne Abbruch', false, clip(err instanceof Error ? err.stack ?? err.message : err, 300));
    if (win) {
      try {
        await shot(win, 'abbruch-zustand');
      } catch {
        // ignorieren
      }
    }
  }

  if (win) {
    try {
      cleanupProblems = await cleanupCreated(win, created);
    } catch (err) {
      cleanupProblems = [clip(err instanceof Error ? err.message : err, 220)];
    }
    const remainingCount = created.datasetIds.length + created.formIds.length;
    check(
      'Restliche temporäre UITEST-FORMS-Daten aufgeräumt',
      cleanupProblems.length === 0,
      remainingCount === 0
        ? 'bereits vollständig über die UI gelöscht'
        : cleanupProblems.length
          ? cleanupProblems.join('; ')
          : `${remainingCount} Objekt(e) per API entfernt`,
    );
  }

  const errors = consoleMessages.filter((message) => message.type === 'error');
  const warnings = consoleMessages.filter((message) => message.type === 'warning');
  check('0 Console-Errors im Formular-Test', errors.length === 0, `${errors.length} gefunden`);
  check('0 PageErrors im Formular-Test', pageErrors.length === 0, `${pageErrors.length} gefunden`);

  const passed = results.filter((result) => result.ok).length;
  const total = results.length;
  const failed = total - passed;

  const report = [
    '================================================================',
    'MultiFile UI-Formular-Testreport',
    `Datum: ${new Date().toISOString()}`,
    `Formular: ${FORM_NAME}`,
    `Eintrag: ${ENTRY_TITLE}`,
    '================================================================',
    '',
    `Ergebnis: ${passed}/${total} Checks bestanden (${failed} fehlgeschlagen)`,
    '',
    '--- Verifikationen ---',
    ...results.map((result) => `${result.ok ? 'PASS' : 'FAIL'}  ${result.check}${result.detail ? ` — ${result.detail}` : ''}`),
    '',
    `--- Konsolenfehler (${errors.length}) ---`,
    ...errors.map((entry) => `[error] ${entry.text}`),
    '',
    `--- Konsolenwarnungen (${warnings.length}) ---`,
    ...warnings.map((entry) => `[warning] ${entry.text}`),
    '',
    `--- Page-Errors / unhandled exceptions (${pageErrors.length}) ---`,
    ...pageErrors.map(String),
    '',
    `--- Cleanup-Probleme (${cleanupProblems.length}) ---`,
    ...cleanupProblems,
    '',
    `--- Alle Konsolennachrichten (${consoleMessages.length}) ---`,
    ...consoleMessages.map((message) => `[${message.type}] ${message.text}`),
  ].join('\n');

  fs.writeFileSync(path.join(SHOTS, 'report-forms.txt'), report, 'utf-8');
  console.log(`\nReport geschrieben: scripts/shots/report-forms.txt`);
  console.log(`Checks: ${passed}/${total} bestanden, ${failed} fehlgeschlagen`);
  console.log(`Konsolenfehler: ${errors.length}, Warnungen: ${warnings.length}, PageErrors: ${pageErrors.length}`);

  if (app) {
    await app.close().catch(() => undefined);
    console.log('App geschlossen. Formular-Test fertig.');
  }

  if (failed > 0) process.exitCode = 1;
})().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
