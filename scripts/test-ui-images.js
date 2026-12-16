/**
 * UI-Test für die Bildverwaltung im Eintrags-Editor (semantische Bildtypen).
 *
 * Prüft:
 * - Gruppierte Anzeige der Bilder nach Kategorie (Cover quer/hochkant, Galerie, Druckfoto)
 * - Platzhalter-Kacheln mit Dateinamen (solange kein Bilddaten-IPC existiert)
 * - Kategorie-Auswahl pro Bild inkl. Sofort-Speicherung im caption-Feld (role:<key>)
 * - Badge-Übersicht der Bildkategorien in der Eintragsliste des Formulars
 *
 * Legt ein UITEST-IMG-Formular mit einem Eintrag an und entfernt beides am Ende wieder.
 * Die Bilddateien existieren bewusst nur als Metadaten (keine echten Dateien) — für die
 * Platzhalter-Darstellung und die Kategorie-Logik reicht das, da keine Bildbytes gelesen werden.
 *
 * Aufruf: node scripts/test-ui-images.js
 */

delete process.env.ELECTRON_RUN_AS_NODE;

const fs = require('fs');
const path = require('path');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const STAMP = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const FORM_NAME = `UITEST-IMG-${STAMP}-Formular`;
const ENTRY_TITLE = `UITEST-IMG-${STAMP}-Eintrag`;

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

let shotCounter = 0;
async function shot(win, name) {
  shotCounter += 1;
  const file = path.join(SHOTS, `images-${String(shotCounter).padStart(2, '0')}-${name}.png`);
  await win.screenshot({ path: file });
  console.log(`  [shot] ${path.basename(file)}`);
}

async function navTo(win, label, expectedTitle, timeout = 10000) {
  await win.locator('button.nav-item').filter({ hasText: label }).first().click();
  await win.locator('.page-title').filter({ hasText: expectedTitle }).first().waitFor({ timeout });
  await settle();
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const file of fs.readdirSync(SHOTS)) {
    if ((file.startsWith('images-') && file.endsWith('.png')) || file === 'report-images.txt') {
      fs.unlinkSync(path.join(SHOTS, file));
    }
  }

  const created = { formIds: [], datasetIds: [] };
  let app = null;
  let win = null;
  let cleanupProblems = [];

  try {
    console.log('Starte Electron-App für Bildverwaltungs-UI-Test…');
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
    // Der Dirty-Guard nutzt window.confirm — ungespeicherte Testeingaben
    // werden beim Verlassen bewusst verworfen (Dialog akzeptieren).
    win.on('dialog', (dialog) => {
      console.log(`  [dialog] ${dialog.message().slice(0, 80)}`);
      void dialog.accept();
    });

    await win.waitForSelector('.page-title', { timeout: 20000 });
    await settle(700);

    // -----------------------------------------------------------------------
    // 1. Testdaten per API vorbereiten: Formular + Eintrag mit 4 Bildern
    //    (coverWide + coverTall sind schon zugeordnet, zwei Bilder ohne caption
    //    gelten automatisch als Galerie)
    // -----------------------------------------------------------------------
    console.log('\n== 1. Testdaten anlegen ==');
    const ids = await win.evaluate(
      async ({ formName, entryTitle }) => {
        const form = await window.multifile.createForm({
          name: formName,
          description: 'Temporäres Testformular für die Bildverwaltung',
          fields: [
            { key: 'title', kind: 'text', label: 'Titel', required: true },
            { key: 'images', kind: 'images', label: 'Bilder' },
          ],
        });
        let entry = await window.multifile.createDataset({
          formId: form.id,
          title: entryTitle,
          description: '',
          tags: [],
          files: [],
          customFields: {},
        });
        if (entry.formId !== form.id) {
          entry = await window.multifile.updateDataset({ ...entry, formId: form.id });
        }
        entry = await window.multifile.updateDataset({
          ...entry,
          files: [
            { file: 'cover-quer.jpg', originalName: 'cover-quer.jpg', kind: 'image', caption: 'role:coverWide' },
            { file: 'cover-hochkant.png', originalName: 'cover-hochkant.png', kind: 'image', caption: 'role:coverTall' },
            { file: 'galerie-erste.jpg', originalName: 'galerie-erste.jpg', kind: 'image' },
            { file: 'umzusortieren.jpg', originalName: 'umzusortieren.jpg', kind: 'image' },
          ],
        });
        return { formId: form.id, datasetId: entry.id };
      },
      { formName: FORM_NAME, entryTitle: ENTRY_TITLE },
    );
    created.formIds.push(ids.formId);
    created.datasetIds.push(ids.datasetId);
    info(`Formular ${ids.formId}, Eintrag ${ids.datasetId}`);
    check('Testdaten angelegt (Formular + Eintrag mit 4 Bildern)', !!ids.formId && !!ids.datasetId);

    // -----------------------------------------------------------------------
    // 2. Zum Eintrags-Editor navigieren
    // -----------------------------------------------------------------------
    console.log('\n== 2. Eintrags-Editor öffnen ==');
    await navTo(win, 'Formulare', 'Formulare');
    await settle(500);
    await win.locator('.card').filter({ hasText: FORM_NAME }).first().click();
    await win.locator('.page-title').filter({ hasText: FORM_NAME }).waitFor({ timeout: 8000 });
    await settle(500);
    await win
      .locator('.card')
      .filter({ hasText: ENTRY_TITLE })
      .locator('button')
      .filter({ hasText: 'Bearbeiten' })
      .first()
      .click();
    await win.locator('.page-title').filter({ hasText: 'Eintrag bearbeiten' }).waitFor({ timeout: 8000 });
    await settle(600);

    // -----------------------------------------------------------------------
    // 3. Gruppierte Anzeige prüfen
    // -----------------------------------------------------------------------
    console.log('\n== 3. Gruppierte Bildanzeige prüfen ==');

    const groupTitles = await win.locator('.image-role-group-title').allTextContents();
    check(
      'Alle vier Kategorie-Überschriften werden angezeigt',
      groupTitles.join('|') === 'Cover quer (4:3)|Cover hochkant (3:4)|Galerie|Druckfoto',
      groupTitles.join(' / '),
    );

    const groups = win.locator('.image-role-group');
    const countInGroup = async (index) => groups.nth(index).locator('.image-card').count();
    const counts = [await countInGroup(0), await countInGroup(1), await countInGroup(2), await countInGroup(3)];
    check(
      'Bilder sind korrekt gruppiert (1 Cover quer, 1 Cover hochkant, 2 Galerie, 0 Druckfoto)',
      counts.join(',') === '1,1,2,0',
      counts.join(' / '),
    );

    const coverWideCard = groups.nth(0).locator('.image-card').first();
    check(
      'Cover-quer-Kachel zeigt den Dateinamen',
      (await coverWideCard.locator('.image-card-name').textContent()) === 'cover-quer.jpg',
    );

    check(
      'Leere Druckfoto-Gruppe zeigt einen Erklärtext',
      (await groups.nth(3).locator('.image-role-group-empty').count()) === 1,
    );

    const placeholderCount = await win.locator('.image-thumb-placeholder').count();
    check('Platzhalter-Kacheln werden angezeigt (noch kein Bilddaten-IPC)', placeholderCount === 4, `${placeholderCount} Platzhalter`);

    const placeholderText = (await win.locator('.image-thumb-placeholder').first().textContent()) || '';
    check('Platzhalter enthält Icon und Dateinamen', placeholderText.includes('cover-quer.jpg'), placeholderText.trim().slice(0, 80));

    const editorText = (await win.locator('.app-main').textContent()) || '';
    check(
      'Hinweis auf fehlende echte Vorschaubilder wird angezeigt',
      editorText.includes('Vorschaubilder folgen'),
    );

    await shot(win, 'editor-gruppiert');

    // Select-Werte der Kacheln prüfen
    const firstSelectValue = await coverWideCard.locator('select.image-card-select').inputValue();
    check('Cover-quer-Kachel hat „coverWide“ voreingestellt', firstSelectValue === 'coverWide', firstSelectValue);

    // -----------------------------------------------------------------------
    // 4. Kategorie-Wechsel an einem Bild (wird sofort gespeichert)
    // -----------------------------------------------------------------------
    console.log('\n== 4. Kategorie-Wechsel per Auswahl ==');
    const galerieGroup = groups.nth(2);
    const moveCard = galerieGroup.locator('.image-card').filter({ hasText: 'umzusortieren.jpg' }).first();
    await moveCard.locator('select.image-card-select').selectOption('print');
    await settle(900);

    const afterMoveCounts = [await countInGroup(0), await countInGroup(1), await countInGroup(2), await countInGroup(3)];
    check(
      'Nach dem Wechsel liegt das Bild in der Druckfoto-Gruppe (1/1/1/1)',
      afterMoveCounts.join(',') === '1,1,1,1',
      afterMoveCounts.join(' / '),
    );
    await shot(win, 'editor-nach-kategoriewechsel');

    const savedCaption = await win.evaluate(async (datasetId) => {
      const datasets = await window.multifile.listDatasets();
      const entry = datasets.find((candidate) => candidate.id === datasetId);
      const file = entry?.files.find((candidate) => candidate.file === 'umzusortieren.jpg');
      return file?.caption ?? null;
    }, ids.datasetId);
    check('Kategorie wird im caption-Feld als „role:print“ gespeichert', savedCaption === 'role:print', String(savedCaption));

    // Ungespeicherte Texteingaben dürfen durch die Sofort-Speicherung der Rolle
    // nicht verworfen oder mit-persistiert werden.
    console.log('\n== 5. Text-Dirty-State bleibt beim Kategoriewechsel erhalten ==');
    await win.locator('input.input').first().fill(`${ENTRY_TITLE}-geändert`);
    await settle(400);
    const dirtyBadgeVisible = (await win.locator('.badge').filter({ hasText: 'Ungespeichert' }).count()) > 0;
    check('Texteingabe erzeugt weiterhin den Ungespeichert-Zustand', dirtyBadgeVisible);

    const printCard = groups.nth(3).locator('.image-card').first();
    await printCard.locator('select.image-card-select').selectOption('gallery');
    await settle(900);

    const titleStillThere = await win.locator('input.input').first().inputValue();
    check(
      'Ungespeicherter Titel bleibt nach dem Kategoriewechsel im Formular erhalten',
      titleStillThere === `${ENTRY_TITLE}-geändert`,
    );

    const persistedTitle = await win.evaluate(async (datasetId) => {
      const datasets = await window.multifile.listDatasets();
      return datasets.find((candidate) => candidate.id === datasetId)?.title ?? '';
    }, ids.datasetId);
    check(
      'Ungespeicherter Titel wurde NICHT mit-persistiert',
      persistedTitle === ENTRY_TITLE,
      `in DB: „${persistedTitle}“`,
    );

    const movedBackCaption = await win.evaluate(async (datasetId) => {
      const datasets = await window.multifile.listDatasets();
      const entry = datasets.find((candidate) => candidate.id === datasetId);
      const file = entry?.files.find((candidate) => candidate.file === 'umzusortieren.jpg');
      return file?.caption ?? null;
    }, ids.datasetId);
    check('Rückwechsel nach Galerie speichert „role:gallery“', movedBackCaption === 'role:gallery', String(movedBackCaption));

    // -----------------------------------------------------------------------
    // 6. Badge-Übersicht auf der Formular-Detailseite
    // -----------------------------------------------------------------------
    console.log('\n== 6. Badge-Übersicht im Formular ==');
    await win.locator('button.btn.ghost').filter({ hasText: '← Zurück' }).first().click();
    // Der Dirty-Guard (window.confirm) wird über den dialog-Handler akzeptiert,
    // die ungespeicherte Titeländerung wird also verworfen.
    await settle(900);
    const entryCard = win.locator('.card').filter({ hasText: ENTRY_TITLE }).first();
    const badgeTexts = await entryCard.locator('.badge').allTextContents();
    const joined = badgeTexts.join('|');
    check(
      'Eintragsliste zeigt Kategorie-Badges (Cover quer ×1, Cover hochkant ×1, Galerie ×2)',
      joined.includes('Cover quer ×1') && joined.includes('Cover hochkant ×1') && joined.includes('Galerie ×2'),
      joined,
    );
    await shot(win, 'formular-eintragsliste-badges');

    // -----------------------------------------------------------------------
    // 7. Entfernen-Button an einer Kachel
    // -----------------------------------------------------------------------
    console.log('\n== 7. Bild entfernen ==');
    await entryCard.locator('button').filter({ hasText: 'Bearbeiten' }).first().click();
    await win.locator('.page-title').filter({ hasText: 'Eintrag bearbeiten' }).waitFor({ timeout: 8000 });
    await settle(600);
    const coverGroup = win.locator('.image-role-group').nth(0);
    await coverGroup.locator('.image-card-remove').first().click();
    await settle(800);
    const remaining = await win.locator('.image-role-group').nth(0).locator('.image-card').count();
    check('Entfernen-Button an der Kachel entfernt das Bild', remaining === 0, `${remaining} Kacheln in Cover quer`);
    const filesAfterRemove = await win.evaluate(async (datasetId) => {
      const datasets = await window.multifile.listDatasets();
      const entry = datasets.find((candidate) => candidate.id === datasetId);
      return entry?.files.map((file) => file.file) ?? [];
    }, ids.datasetId);
    check(
      'Datei ist auch im gespeicherten Eintrag entfernt',
      !filesAfterRemove.includes('cover-quer.jpg') && filesAfterRemove.length === 3,
      filesAfterRemove.join(', '),
    );
    await shot(win, 'editor-nach-entfernen');
  } catch (err) {
    check('Testlauf ohne schwerwiegenden Fehler', false, err instanceof Error ? err.message : String(err));
    if (win) await shot(win, 'fehlerzustand').catch(() => undefined);
  } finally {
    // Aufräumen: Testformular + Eintrag entfernen
    if (win) {
      cleanupProblems = await win
        .evaluate(async (payload) => {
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
        }, created)
        .catch(() => ['Auswertung im Renderer fehlgeschlagen']);
    }
    if (app) await app.close().catch(() => undefined);
  }

  // -------------------------------------------------------------------------
  // Bericht
  // -------------------------------------------------------------------------
  const failures = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failures.length}/${results.length} Prüfungen bestanden.`);
  if (cleanupProblems.length > 0) {
    console.log('Achtung, Aufräumen unvollständig:');
    for (const problem of cleanupProblems) console.log(`  - ${problem}`);
  }
  const report = [
    `Bildverwaltungs-UI-Test ${new Date().toISOString()}`,
    '',
    ...results.map((result) => `${result.ok ? 'PASS' : 'FAIL'}  ${result.check}${result.detail ? ` — ${result.detail}` : ''}`),
    '',
    `bestanden: ${results.length - failures.length}/${results.length}`,
    `cleanup-probleme: ${cleanupProblems.length}`,
    `page-errors: ${pageErrors.length}`,
    ...pageErrors.map((text) => `  pageerror: ${text.slice(0, 200)}`),
  ].join('\n');
  fs.writeFileSync(path.join(SHOTS, 'report-images.txt'), report, 'utf-8');

  process.exit(failures.length > 0 ? 1 : 0);
})();
