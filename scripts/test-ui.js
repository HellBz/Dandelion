/**
 * UI-Haupttest für MultiFile (Playwright Electron), angepasst an die
 * Formular-/Eintrags-Oberfläche und den 4-Schritte-Veröffentlichungs-Wizard.
 *
 * - nutzt die echte userData-Installation (%APPDATA%/MultiPublish) via args: ['.']
 * - verändert vorhandene Nutzerdaten möglichst nicht; notwendige Testobjekte
 *   bekommen ein UITEST-Präfix und werden am Ende wieder entfernt
 * - schreibt Screenshots + report.txt nach scripts/shots/
 *
 * Aufruf: node scripts/test-ui.js
 */

// WICHTIG: sonst startet Electron als reines Node!
delete process.env.ELECTRON_RUN_AS_NODE;

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const TEST_PREFIX = `UITEST-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}`;

// ---------------------------------------------------------------------------
// Hilfsmittel: Ergebnisse, Screenshots, Daten, Prozesszählung
// ---------------------------------------------------------------------------

const consoleMessages = []; // { type, text }
const pageErrors = []; // { text }
const results = []; // { check, ok, detail }

function check(name, ok, detail = '') {
  results.push({ check: name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function info(message) {
  console.log(`  [info] ${message}`);
}

let shotCounter = 0;
async function shot(win, name) {
  shotCounter += 1;
  const file = path.join(SHOTS, `${String(shotCounter).padStart(2, '0')}-${name}.png`);
  await win.screenshot({ path: file });
  console.log(`  [shot] ${path.basename(file)}`);
  return file;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Wartet kurz, bis React gerendert/Animationen durch sind. */
async function settle(ms = 450) {
  await sleep(ms);
}

function clip(text, max = 180) {
  const normalized = String(text ?? '').replace(/\s+/g, ' ').trim();
  return normalized.length > max ? `${normalized.slice(0, max)}…` : normalized;
}

/** Liest die relevanten Daten über die echte Preload-API des Renderers. */
async function readData(win) {
  return win.evaluate(async () => {
    // listForms absichtlich zuerst: Dort läuft die Migration alter Einträge.
    const forms = await window.multifile.listForms();
    const [datasets, sites, runs] = await Promise.all([
      window.multifile.listDatasets(),
      window.multifile.listSites(),
      window.multifile.listRuns(),
    ]);
    return { forms, datasets, sites, runs };
  });
}

/**
 * Zählt chrome.exe-Prozesse, deren Kommandozeile auf ein MultiPublish-Profil zeigt.
 * Das ist der eigentliche Browser der Automatisierung — der Electron-Prozess
 * selbst heißt nicht chrome.exe und wird daher nicht mitgezählt.
 */
function countMultifileChromeProcesses() {
  try {
    const psScript = [
      '$ProgressPreference = \'SilentlyContinue\';',
      '$items = @(Get-CimInstance Win32_Process -Filter "Name=\'chrome.exe\'" |',
      '  Where-Object { $_.CommandLine -and $_.CommandLine -like \'*multipublish*profiles*\' });',
      '[Console]::Out.Write($items.Count)',
    ].join(' ');
    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    const output = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { encoding: 'utf8', timeout: 10000, windowsHide: true },
    );
    const parsed = Number.parseInt(output.trim(), 10);
    return Number.isFinite(parsed) ? parsed : -1;
  } catch (err) {
    return -1;
  }
}

async function navTo(win, label, expectedTitle, timeout = 10000) {
  await win.locator('button.nav-item').filter({ hasText: label }).first().click();
  await win.locator('.page-title').filter({ hasText: expectedTitle }).first().waitFor({ timeout });
  await settle();
}

function fieldCountLabel(count) {
  return count === 1 ? '1 Feld' : `${count} Felder`;
}

function flowCountLabel(count) {
  return count === 1 ? '1 Ablauf' : `${count} Abläufe`;
}

function imageCount(dataset) {
  return dataset.files.filter((file) => file.kind === 'image').length;
}

function nonImageFileCount(dataset) {
  return dataset.files.filter((file) => file.kind !== 'image').length;
}

function customFieldName(key) {
  return key.slice('custom:'.length);
}

/** Spiegelt die Pflichtfeld-Logik des Veröffentlichungs-Wizards ausreichend genau. */
function isFieldValueMissing(field, dataset) {
  if (field.key === 'title') return dataset.title.trim().length === 0;
  if (field.key === 'shortDescription') return (dataset.shortDescription ?? '').trim().length === 0;
  if (field.key === 'description') return dataset.description.trim().length === 0;
  if (field.key === 'tags') return dataset.tags.length === 0;
  if (field.key === 'images') return imageCount(dataset) === 0;
  if (field.key === 'files') return nonImageFileCount(dataset) === 0;
  if (field.key.startsWith('custom:')) {
    const value = dataset.customFields[customFieldName(field.key)] ?? '';
    if (field.kind === 'tags') {
      return value.split(',').map((part) => part.trim()).filter(Boolean).length === 0;
    }
    return value.trim().length === 0;
  }
  return false;
}

function missingRequiredField(form, dataset) {
  if (!dataset || dataset.title.trim().length === 0) {
    return form.fields.find((field) => field.key === 'title') ?? { key: 'title', label: 'Titel' };
  }
  return form.fields.find((field) => field.required && field.key !== 'title' && isFieldValueMissing(field, dataset)) ?? null;
}

function entriesOfForm(data, formId) {
  return data.datasets
    .filter((entry) => entry.formId === formId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * Wählt möglichst ein vorhandenes, vollständiges Formular/Eintrag-Paar.
 * Bevorzugt wird das Standard-Formular; es wird nichts verändert.
 */
function chooseFormAndEntry(data) {
  const forms = [...data.forms];
  const formRank = (form) => (form.name === 'Standard-Formular' ? 0 : 1);
  forms.sort((a, b) => formRank(a) - formRank(b) || a.name.localeCompare(b.name, 'de-DE'));

  const incompleteCandidates = [];
  for (const form of forms) {
    const entries = entriesOfForm(data, form.id);
    for (const entry of entries) {
      const missing = missingRequiredField(form, entry);
      if (!missing) return { form, entry, complete: true };
      incompleteCandidates.push({ form, entry, complete: false, missing });
    }
  }

  if (incompleteCandidates.length > 0) {
    const first = incompleteCandidates[0];
    return { form: first.form, entry: first.entry, complete: false, missing: first.missing };
  }

  return { form: forms[0] ?? null, entry: null, complete: false };
}

function chooseSiteWithFlow(data) {
  const withFlows = data.sites.filter((site) => site.flows.length > 0);
  return (
    withFlows.find((site) => site.name === 'Test-Seite') ??
    withFlows.find((site) => site.flows.some((flow) => flow.steps.length > 0)) ??
    withFlows[0] ??
    null
  );
}

async function waitForCards(win, minimumCount, timeout = 8000) {
  await win.waitForFunction(
    (expected) => document.querySelectorAll('main .card.hoverable').length >= expected,
    minimumCount,
    { timeout },
  );
}

async function waitForPublishFormCards(win, minimumCount, timeout = 8000) {
  await win.waitForFunction(
    (expected) => document.querySelectorAll('.grid-3 > .card').length >= expected,
    minimumCount,
    { timeout },
  );
}

async function waitForModalGone(win, timeout = 6000) {
  await win.waitForSelector('.modal-backdrop', { state: 'detached', timeout }).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Fallback-Setup über die UI (nur wenn die erwarteten Testdaten fehlen)
// ---------------------------------------------------------------------------

async function createFormThroughUi(win, created) {
  const formName = `${TEST_PREFIX}-Formular`;
  info(`Kein Formular vorhanden — lege temporär "${formName}" an.`);

  await win.locator('button').filter({ hasText: '+ Neues Formular' }).first().click();
  await win.locator('.modal-title').filter({ hasText: 'Neues Formular anlegen' }).waitFor({ timeout: 5000 });
  await settle(250);
  await win.locator('.modal-body input.input').first().fill(formName);
  await win.locator('.modal-footer button').filter({ hasText: 'Formular anlegen' }).first().click();
  await waitForModalGone(win);
  await win.locator('.card').filter({ hasText: formName }).first().waitFor({ timeout: 8000 });

  const data = await readData(win);
  const form = data.forms.find((candidate) => candidate.name === formName);
  if (form) created.formIds.push(form.id);
  return { data, form };
}

async function createEntryThroughUi(win, form, created) {
  const entryTitle = `${TEST_PREFIX}-Eintrag`;
  info(`Kein nutzbarer Eintrag für "${form.name}" — lege temporär "${entryTitle}" an.`);

  const before = await readData(win);
  const beforeIds = new Set(before.datasets.map((entry) => entry.id));

  await win.locator('button').filter({ hasText: '+ Neuer Eintrag' }).first().click();
  await win.locator('.page-title').filter({ hasText: 'Eintrag bearbeiten' }).waitFor({ timeout: 8000 });
  await settle(500);

  let afterCreate = await readData(win);
  let entry = afterCreate.datasets.find((candidate) => !beforeIds.has(candidate.id) && candidate.formId === form.id)
    ?? afterCreate.datasets.find((candidate) => !beforeIds.has(candidate.id));

  if (!entry) {
    // Fallback für ältere Main-Prozess-Versionen ohne direkte formId beim Anlegen.
    entry = afterCreate.datasets
      .filter((candidate) => candidate.title === 'Neuer Eintrag')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  }
  if (!entry) throw new Error('Der neu angelegte Eintrag konnte in den gespeicherten Daten nicht gefunden werden.');
  if (!created.datasetIds.includes(entry.id)) created.datasetIds.push(entry.id);

  // Titel über die echte Oberfläche eintragen und speichern. Im Standard-Formular
  // ist das Titel-Feld das erste Textfeld; zusätzlich wird ein labelbasierter
  // Selektor verwendet, falls die Feldreihenfolge einmal anders ist.
  const titleInput = win.locator('.field:has-text("Titel") input.input').first();
  if (await titleInput.count()) {
    await titleInput.fill(entryTitle);
  } else {
    await win.locator('.card input.input').first().fill(entryTitle);
  }
  await settle(250);

  await win.locator('button').filter({ hasText: 'Eintrag speichern' }).first().click();
  await settle(1000);

  afterCreate = await readData(win);
  const persisted = afterCreate.datasets.find((candidate) => candidate.id === entry.id);
  if (!persisted || persisted.title !== entryTitle) {
    throw new Error(`Der temporäre Eintrag wurde nicht wie erwartet gespeichert (Titel: "${persisted?.title ?? 'fehlt'}").`);
  }

  // Falls das gewählte Formular weitere einfache Pflichtfelder hat, diese für
  // den temporären Eintrag ergänzen. Bild-/Datei-Pflichtfelder können ohne
  // echten Dateidialog nicht automatisch befüllt werden und werden später im
  // Wizard-Ergebnis sichtbar.
  const needsCompletion = missingRequiredField(form, persisted);
  if (needsCompletion && needsCompletion.key !== 'images' && needsCompletion.key !== 'files') {
    const completed = { ...persisted, customFields: { ...persisted.customFields } };
    for (const field of form.fields) {
      if (!field.required) continue;
      if (field.key === 'shortDescription' && !completed.shortDescription?.trim()) completed.shortDescription = `${TEST_PREFIX} Kurzbeschreibung`;
      if (field.key === 'description' && !completed.description.trim()) completed.description = `${TEST_PREFIX} Beschreibung`;
      if (field.key === 'tags' && completed.tags.length === 0) completed.tags = ['uitest'];
      if (field.key.startsWith('custom:') && !(completed.customFields[customFieldName(field.key)] ?? '').trim()) {
        completed.customFields[customFieldName(field.key)] = `${TEST_PREFIX} ${field.label}`;
      }
    }
    await win.evaluate(async (dataset) => window.multifile.updateDataset(dataset), completed);
  }

  await win.locator('button').filter({ hasText: '← Zurück' }).first().click();
  await win.locator('.card-title').filter({ hasText: 'Formular bearbeiten' }).waitFor({ timeout: 8000 });
  await settle();

  return { ...entry, title: entryTitle };
}

async function createSiteWithFlowThroughUi(win, created) {
  const siteName = `${TEST_PREFIX}-Seite`;
  const flowName = `${TEST_PREFIX}-Ablauf`;
  info(`Keine Seite mit Ablauf vorhanden — lege temporär "${siteName}" mit "${flowName}" an.`);

  await win.locator('button').filter({ hasText: '+ Neue Seite' }).first().click();
  await win.locator('.modal-title').filter({ hasText: 'Neue Seite anlegen' }).waitFor({ timeout: 5000 });
  const siteInputs = win.locator('.modal-body input.input');
  await siteInputs.nth(0).fill(siteName);
  await siteInputs.nth(1).fill('https://example.com');
  await siteInputs.nth(2).fill('https://example.com/login');
  await win.locator('.modal-footer button').filter({ hasText: 'Seite anlegen' }).first().click();
  await waitForModalGone(win);
  await win.locator('.card').filter({ hasText: siteName }).first().waitFor({ timeout: 8000 });

  let data = await readData(win);
  const site = data.sites.find((candidate) => candidate.name === siteName);
  if (!site) throw new Error('Die temporäre Test-Seite wurde nicht gespeichert.');
  if (!created.siteIds.includes(site.id)) created.siteIds.push(site.id);

  const siteIndex = data.sites.findIndex((candidate) => candidate.id === site.id);
  await waitForCards(win, siteIndex + 1);
  await win.locator('main .card.hoverable').nth(siteIndex).locator('button').filter({ hasText: 'Öffnen' }).first().click();
  await win.locator('.page-title').filter({ hasText: siteName }).first().waitFor({ timeout: 8000 });
  await settle();

  await win.locator('button').filter({ hasText: '+ Neuer Ablauf' }).first().click();
  await win.locator('.modal-title').filter({ hasText: 'Neuen Ablauf anlegen' }).waitFor({ timeout: 5000 });
  const flowInputs = win.locator('.modal-body input.input');
  await flowInputs.nth(0).fill(flowName);
  await flowInputs.nth(1).fill('https://example.com/upload');
  await win.locator('.modal-footer button').filter({ hasText: 'Ablauf erstellen' }).first().click();

  // Nach dem Erstellen öffnet sich direkt der Editor. Für den Haupttest genügt
  // ein leerer Ablauf als Ziel; es wird bewusst kein Browser und kein Lauf gestartet.
  await win.locator('.page-title').filter({ hasText: flowName }).waitFor({ timeout: 8000 });
  await settle();

  data = await readData(win);
  const updatedSite = data.sites.find((candidate) => candidate.id === site.id);
  const flow = updatedSite?.flows.find((candidate) => candidate.name === flowName);
  if (!updatedSite || !flow) throw new Error('Der temporäre Testablauf wurde nicht gespeichert.');
  created.flows.push({ siteId: updatedSite.id, flowId: flow.id, siteWillBeDeleted: true });

  return updatedSite;
}

async function cleanupCreated(win, created) {
  const cleanupPayload = {
    datasetIds: created.datasetIds,
    formIds: created.formIds,
    siteIds: created.siteIds,
    flows: created.flows.filter((item) => !item.siteWillBeDeleted),
  };

  if (
    cleanupPayload.datasetIds.length === 0 &&
    cleanupPayload.formIds.length === 0 &&
    cleanupPayload.siteIds.length === 0 &&
    cleanupPayload.flows.length === 0
  ) {
    return [];
  }

  return win.evaluate(async (payload) => {
    const problems = [];
    for (const datasetId of payload.datasetIds) {
      try {
        await window.multifile.deleteDataset(datasetId);
      } catch (err) {
        problems.push(`Eintrag ${datasetId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    for (const item of payload.flows) {
      try {
        await window.multifile.deleteFlow(item.siteId, item.flowId);
      } catch (err) {
        problems.push(`Ablauf ${item.flowId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    for (const formId of payload.formIds) {
      try {
        await window.multifile.deleteForm(formId);
      } catch (err) {
        problems.push(`Formular ${formId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    for (const siteId of payload.siteIds) {
      try {
        await window.multifile.deleteSite(siteId);
      } catch (err) {
        problems.push(`Seite ${siteId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return problems;
  }, cleanupPayload);
}

// ---------------------------------------------------------------------------
// Hauptablauf
// ---------------------------------------------------------------------------

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  // Alte Artefakte gezielt nur dieses Haupttests entfernen. Die Zusatztests
  // nutzen eigene Präfixe/Reportnamen und bleiben dadurch nebeneinander lesbar.
  for (const file of fs.readdirSync(SHOTS)) {
    if (/^\d{2}-.+\.png$/.test(file) || file === 'report.txt') fs.unlinkSync(path.join(SHOTS, file));
  }

  const created = { formIds: [], datasetIds: [], siteIds: [], flows: [] };
  let app = null;
  let win = null;
  let cleanupProblems = [];

  try {
    console.log('Starte Electron-App…');
    // HINWEIS: args ['.'] statt 'out/main/index.js', damit Electron package.json liest
    // und userData korrekt auf %APPDATA%/MultiPublish zeigt (sonst %APPDATA%/Electron!).
    app = await _electron.launch({
      args: ['.'],
      executablePath: electronPath,
      cwd: ROOT,
      timeout: 30000,
      env: { ...process.env, MF_DISABLE_TRAY: '1' },
    });

    win = await app.firstWindow();

    win.on('console', (msg) => {
      const entry = { type: msg.type(), text: msg.text() };
      consoleMessages.push(entry);
      if (msg.type() === 'error' || msg.type() === 'warning') {
        console.log(`  [console.${msg.type()}] ${msg.text().slice(0, 300)}`);
      }
    });
    win.on('pageerror', (err) => {
      pageErrors.push({ text: String(err) });
      console.log(`  [pageerror] ${String(err).slice(0, 300)}`);
    });

    // -----------------------------------------------------------------------
    // 1. Übersicht
    // -----------------------------------------------------------------------
    console.log('\n== 1. Übersicht ==');
    await win.waitForSelector('.page-title', { timeout: 20000 });
    await settle(900);
    const dashboardTitle = await win.textContent('.page-title').catch(() => null);
    check('Übersicht lädt mit Titel', !!dashboardTitle && dashboardTitle.includes('Übersicht'), `Titel: "${dashboardTitle}"`);
    const dashboardBody = (await win.textContent('body')) || '';
    check('Übersicht ist nicht leer', dashboardBody.trim().length > 50, `body-Länge: ${dashboardBody.trim().length}`);
    const navText = await win.locator('.app-nav').textContent().catch(() => '');
    check(
      'Navigation zeigt neue Hauptbereiche',
      ['Übersicht', 'Formulare', 'Seiten', 'Veröffentlichen', 'Verlauf'].every((label) => navText.includes(label)) &&
        !navText.includes('Datensätze'),
      clip(navText, 120),
    );
    await shot(win, 'uebersicht');

    // -----------------------------------------------------------------------
    // 2. Formulare: Übersicht und Migration/Standard-Formular
    // -----------------------------------------------------------------------
    console.log('\n== 2. Formulare ==');
    await navTo(win, 'Formulare', 'Formulare');
    await win.waitForSelector('.grid-2, .empty-state', { timeout: 10000 }).catch(() => undefined);
    await settle(400);

    let data = await readData(win);
    if (data.forms.length === 0) {
      const createdForm = await createFormThroughUi(win, created);
      data = createdForm.data;
      check('Formular kann angelegt werden, falls keines existiert', !!createdForm.form, createdForm.form?.name ?? 'kein Formular gefunden');
    }

    data = await readData(win);
    const standardForm = data.forms.find((form) => form.name === 'Standard-Formular');
    check(
      'Formularübersicht enthält ein Standard-Formular oder mindestens ein Formular',
      data.forms.length > 0,
      data.forms.length > 0
        ? `${data.forms.length} Formular(e): ${data.forms.map((form) => form.name).join(', ')}`
        : 'keine Formulare',
    );
    if (standardForm) info(`Standard-Formular vorhanden: ${standardForm.id}`);

    await shot(win, 'formulare-uebersicht');

    let chosen = chooseFormAndEntry(data);
    if (!chosen.form) throw new Error('Kein Formular verfügbar — der Test kann nicht fortgesetzt werden.');
    info(`Gewähltes Formular: ${chosen.form.name}; gewählter Eintrag: ${chosen.entry?.title ?? '(noch keiner)'}`);

    // Formular-Detail öffnen. Die Übersicht ist alphabetisch sortiert; ein
    // eindeutiger Kartenfilter ist robuster als ein harter Positionsindex.
    const sortedForms = [...data.forms].sort((a, b) => a.name.localeCompare(b.name, 'de-DE'));
    const sortedIndex = sortedForms.findIndex((form) => form.id === chosen.form.id);
    const formCards = win.locator('.grid-2 > article.card');
    if ((await formCards.count()) >= sortedForms.length && sortedIndex >= 0) {
      await formCards.nth(sortedIndex).locator('button').filter({ hasText: 'Öffnen' }).first().click();
    } else {
      await formCards.filter({ hasText: chosen.form.name }).first().locator('button').filter({ hasText: 'Öffnen' }).click();
    }

    await win.locator('.card-title').filter({ hasText: 'Formular bearbeiten' }).waitFor({ timeout: 10000 });
    await settle(700);
    await shot(win, 'formular-detail');

    // -----------------------------------------------------------------------
    // 3. Formular-Detail: Felder und Einträge
    // -----------------------------------------------------------------------
    console.log('\n== 3. Formular-Detail und Eintrag ==');
    const detailTitle = (await win.textContent('.page-title').catch(() => '')) || '';
    check('Formular-Detail öffnet mit Formularname', detailTitle.includes(chosen.form.name), `Titel: "${detailTitle}"`);

    const editorCard = win.locator('.card').filter({ hasText: 'Formular bearbeiten' }).first();
    const fieldLabels = await editorCard.locator('.step-item strong').allTextContents().catch(() => []);
    const missingLabels = chosen.form.fields.map((field) => field.label).filter((label) => !fieldLabels.includes(label));
    check(
      'Formular-Detail zeigt die Felder der Vorlage',
      fieldLabels.length >= chosen.form.fields.length && missingLabels.length === 0,
      `${fieldLabels.length}/${chosen.form.fields.length} Feldzeilen${missingLabels.length ? `, fehlt: ${missingLabels.join(', ')}` : ''}`,
    );

    const detailBody = (await win.textContent('body')) || '';
    check('Einträge-Bereich ist sichtbar', detailBody.includes('Gespeicherte Einträge'), 'Abschnitt "Gespeicherte Einträge"');

    let activeEntry = chosen.entry;
    if (!activeEntry) {
      activeEntry = await createEntryThroughUi(win, chosen.form, created);
      check('Eintrag kann für leeres Formular angelegt werden', !!activeEntry, activeEntry?.title ?? 'kein Eintrag');
      data = await readData(win);
    }

    if (activeEntry) {
      const entryTitle = activeEntry.title.trim() || 'Ohne Titel';
      const entryButton = win
        .locator('.card')
        .filter({ hasText: entryTitle })
        .locator('button')
        .filter({ hasText: 'Bearbeiten' })
        .first();
      await entryButton.waitFor({ timeout: 8000 });
      await entryButton.click();
      await win.locator('.page-title').filter({ hasText: 'Eintrag bearbeiten' }).waitFor({ timeout: 8000 });
      await settle(700);

      const entryEditorTitle = (await win.textContent('.page-title').catch(() => '')) || '';
      check('Eintrag-Editor lädt', entryEditorTitle.includes('Eintrag bearbeiten'), `Titel: "${entryEditorTitle}"`);
      const titleInput = win.locator('.field:has-text("Titel") input.input').first();
      const hasTitleInput = (await titleInput.count()) > 0;
      const expectsTitleInput = chosen.form.fields.some((field) => field.key === 'title');
      let titleValue = '';
      if (hasTitleInput) titleValue = await titleInput.inputValue().catch(() => '');
      // Seit leeren/ablauforientierten Formularen ist ein Titelfeld nicht mehr
      // implizit Pflicht: Der Editor darf es nur zeigen, wenn die Vorlage es hat.
      check(
        'Eintrag-Editor spiegelt die Titelfeld-Konfiguration',
        hasTitleInput === expectsTitleInput,
        expectsTitleInput ? `Wert: "${clip(titleValue, 80)}"` : 'Formular enthält bewusst kein Titel-Feld',
      );
      if (expectsTitleInput && activeEntry.title.trim()) {
        check('Titel-Feld zeigt den gespeicherten Eintragstitel', titleValue === activeEntry.title, `Wert: "${clip(titleValue, 80)}"`);
      }
      await shot(win, 'eintrag-editor');

      // Keine Änderung am vorhandenen Eintrag vornehmen. Direkt zurück zum Formular.
      await win.locator('button').filter({ hasText: '← Zurück' }).first().click();
      await win.locator('.card-title').filter({ hasText: 'Formular bearbeiten' }).waitFor({ timeout: 8000 });
      await settle();
      await shot(win, 'formular-eintraege');
    } else {
      check('Eintrag zum Ansehen vorhanden', false, 'kein Eintrag vorhanden/erstellbar');
    }

    // Aktuelle Daten neu einlesen, damit Publish exakt dasselbe Objekt wählt.
    data = await readData(win);
    chosen = chooseFormAndEntry(data);
    if (activeEntry) {
      const refreshedEntry = data.datasets.find((entry) => entry.id === activeEntry.id);
      if (refreshedEntry) {
        chosen = { form: data.forms.find((form) => form.id === refreshedEntry.formId) ?? chosen.form, entry: refreshedEntry, complete: !missingRequiredField(chosen.form, refreshedEntry) };
      }
    }

    // -----------------------------------------------------------------------
    // 4. Seiten: Liste + Detail, ohne Browser-Seiteneffekte
    // -----------------------------------------------------------------------
    console.log('\n== 4. Seiten ohne Browser-Start ==');
    const chromeBeforeSites = countMultifileChromeProcesses();
    info(`MultiFile-Chrome-Prozesse vor Seiten-Navigation: ${chromeBeforeSites}`);

    await navTo(win, 'Seiten', 'Seiten');
    await win.waitForSelector('main .card.hoverable, .empty-state', { timeout: 10000 }).catch(() => undefined);
    await settle(600);

    data = await readData(win);
    let targetSite = chooseSiteWithFlow(data);
    if (!targetSite) {
      targetSite = await createSiteWithFlowThroughUi(win, created);
      check('Seite mit Ablauf kann als Testdaten-Fallback angelegt werden', !!targetSite, targetSite?.name ?? 'fehlt');
      // Nach dem Fallback landet die App im Ablauf-Editor. Zurück auf die Seitenliste.
      await navTo(win, 'Seiten', 'Seiten');
      await settle(500);
      data = await readData(win);
    }

    targetSite = chooseSiteWithFlow(data) ?? targetSite;
    if (!targetSite) throw new Error('Keine Seite mit Ablauf verfügbar — Seiten- und Wizard-Test kann nicht fortgesetzt werden.');
    const targetFlow = targetSite.flows.find((flow) => flow.steps.length > 0) ?? targetSite.flows[0];
    info(`Gewählte Seite: ${targetSite.name}; gewählter Ablauf: ${targetFlow?.name ?? '(keiner)'}`);

    const sitesBody = (await win.textContent('body')) || '';
    check('Seitenliste zeigt vorhandene Test-Seiten', data.sites.length > 0 && data.sites.some((site) => sitesBody.includes(site.name)), `${data.sites.length} Seite(n)`);
    check(
      'Seitenliste nutzt die Bezeichnung "Abläufe"',
      sitesBody.includes('Ablauf') || sitesBody.includes('Abläufe'),
      flowCountLabel(targetSite.flows.length),
    );
    await shot(win, 'seiten-liste');

    const chromeAfterSiteList = countMultifileChromeProcesses();

    const siteIndex = data.sites.findIndex((site) => site.id === targetSite.id);
    await waitForCards(win, siteIndex + 1);
    await win.locator('main .card.hoverable').nth(siteIndex).locator('button').filter({ hasText: 'Öffnen' }).first().click();
    await win.locator('.page-title').filter({ hasText: targetSite.name }).first().waitFor({ timeout: 10000 });
    await settle(700);

    const siteDetailBody = (await win.textContent('body')) || '';
    check('Seiten-Detail lädt', ((await win.textContent('.page-title').catch(() => '')) || '').includes(targetSite.name), targetSite.name);
    check('Seiten-Detail zeigt den Bereich "Abläufe"', siteDetailBody.includes('Abläufe'), 'Abschnitt "Abläufe"');
    check('Seiten-Detail bietet "Neuer Ablauf" an', siteDetailBody.includes('+ Neuer Ablauf'), 'Button vorhanden');
    check('Gewählter Ablauf ist im Detail sichtbar', !!targetFlow && siteDetailBody.includes(targetFlow.name), targetFlow?.name ?? 'kein Ablauf');
    await shot(win, 'seite-detail-ablaeufe');

    const chromeAfterSiteDetail = countMultifileChromeProcesses();
    check(
      'Seiten-Navigation öffnet keine MultiFile-Chrome-Prozesse',
      chromeBeforeSites >= 0 && chromeAfterSiteList === chromeBeforeSites && chromeAfterSiteDetail === chromeBeforeSites,
      `vorher: ${chromeBeforeSites}, Liste: ${chromeAfterSiteList}, Detail: ${chromeAfterSiteDetail}`,
    );

    // -----------------------------------------------------------------------
    // 5. Veröffentlichen-Wizard bis Schritt 3/4 — niemals absenden
    // -----------------------------------------------------------------------
    console.log('\n== 5. Veröffentlichen-Wizard ==');
    await navTo(win, 'Veröffentlichen', 'Veröffentlichen');
    await win.waitForSelector('.grid-3, .empty-state', { timeout: 12000 }).catch(() => undefined);
    await settle(600);
    await shot(win, 'wizard-schritt-1');

    data = await readData(win);
    const publishForm = data.forms.find((form) => form.id === chosen.form?.id) ?? data.forms.find((form) => form.id === activeEntry?.formId) ?? chooseFormAndEntry(data).form;
    const publishEntry = data.datasets.find((entry) => entry.id === activeEntry?.id)
      ?? entriesOfForm(data, publishForm?.id ?? '').find((entry) => !missingRequiredField(publishForm, entry))
      ?? entriesOfForm(data, publishForm?.id ?? '')[0];
    const publishSite = data.sites.find((site) => site.id === targetSite.id) ?? chooseSiteWithFlow(data);
    const publishFlow = publishSite?.flows.find((flow) => flow.id === targetFlow?.id) ?? publishSite?.flows[0];

    check('Wizard Schritt 1 zeigt Formulare', data.forms.length > 0 && !!(await win.locator('.grid-3 > .card').count()), `${data.forms.length} Formular(e)`);
    check('Wizard Schritt 1 zeigt das gewählte Formular', !!publishForm && ((await win.textContent('body')) || '').includes(publishForm.name), publishForm?.name ?? 'fehlt');

    let wizardReached = 1;
    let wizardBlockReason = '';
    if (publishForm && publishEntry && publishSite && publishFlow) {
      const formIndex = data.forms.findIndex((form) => form.id === publishForm.id);
      await waitForPublishFormCards(win, formIndex + 1);
      await win.locator('.grid-3 > .card').nth(formIndex).click();
      await settle(400);
      await shot(win, 'wizard-formular-gewaehlt');

      await win.locator('button').filter({ hasText: 'Weiter →' }).first().click();
      await win.locator('.section-title').filter({ hasText: '2. Daten eingeben oder laden' }).waitFor({ timeout: 6000 });
      wizardReached = 2;
      await settle(600);

      const step2Body = (await win.textContent('body')) || '';
      check('Wizard Schritt 2 bietet gespeicherte Daten und Neueingabe an', step2Body.includes('Gespeicherte Daten laden') && step2Body.includes('Neu eingeben'), 'beide Datenmodi sichtbar');

      const savedRadio = win.locator('input[name="publish-data-mode"]').first();
      if ((await savedRadio.count()) && !(await savedRadio.isChecked().catch(() => false)) && !(await savedRadio.isDisabled().catch(() => true))) {
        await savedRadio.check();
        await settle(300);
      }

      const entrySelect = win.locator('select.select').first();
      await entrySelect.waitFor({ timeout: 6000 });
      await entrySelect.selectOption(publishEntry.id);
      await settle(500);
      const selectedEntryText = (await win.textContent('body')) || '';
      check('Wizard Schritt 2 lädt den gewählten Eintrag', selectedEntryText.includes(publishEntry.title.trim() || 'Ohne Titel'), publishEntry.title.trim() || 'Ohne Titel');
      await shot(win, 'wizard-schritt-2-daten');

      await win.locator('button').filter({ hasText: 'Weiter →' }).first().click();
      await settle(800);

      const step3Visible = (await win.locator('.section-title').filter({ hasText: '3. Ziele wählen' }).count()) > 0;
      if (step3Visible) {
        wizardReached = 3;
        const targetsBodyBefore = (await win.textContent('body')) || '';
        check('Wizard Schritt 3 zeigt die Test-Seite als Ziel', targetsBodyBefore.includes(publishSite.name), publishSite.name);
        check('Wizard Schritt 3 zeigt den Ablauf der Test-Seite', targetsBodyBefore.includes(publishFlow.name), publishFlow.name);
        await shot(win, 'wizard-schritt-3-ziele');

        const publishSiteIndex = data.sites.findIndex((site) => site.id === publishSite.id);
        const targetCheckbox = win.locator('input[type="checkbox"]').nth(publishSiteIndex);
        if ((await targetCheckbox.count()) && !(await targetCheckbox.isDisabled().catch(() => true))) {
          await targetCheckbox.check();
          await settle(400);
          await shot(win, 'wizard-ziel-gewaehlt');
          await win.locator('button').filter({ hasText: 'Weiter →' }).first().click();
          await settle(800);
        } else {
          wizardBlockReason = 'Ziel-Checkbox nicht gefunden oder deaktiviert';
        }

        const step4Visible = (await win.locator('.section-title').filter({ hasText: '4. Senden' }).count()) > 0;
        if (step4Visible) {
          wizardReached = 4;
          const step4Body = (await win.textContent('body')) || '';
          check('Wizard Schritt 4 zeigt die Senden-Zusammenfassung', step4Body.includes('Bereit zum Veröffentlichen?'), 'Schritt 4 sichtbar');
          check(
            'Wizard Schritt 4 enthält das gewählte Ziel',
            step4Body.includes(`${publishSite.name} — ${publishFlow.name}`),
            `${publishSite.name} — ${publishFlow.name}`,
          );
          const publishButton = win.locator('button').filter({ hasText: 'Jetzt veröffentlichen' }).first();
          check('Wizard Schritt 4 zeigt den Startbutton (wird NICHT geklickt)', (await publishButton.count()) > 0, 'kein Versand im Test');
          await shot(win, 'wizard-schritt-4-senden');
        } else {
          const bodyAfterTargets = (await win.textContent('body')) || '';
          wizardBlockReason = wizardBlockReason || clip(bodyAfterTargets.match(/Bitte[^.\n]*(?:\.|$)/)?.[0] ?? 'Schritt 4 wurde nicht erreicht', 180);
        }
      } else {
        const blockedBody = (await win.textContent('body')) || '';
        wizardBlockReason = clip(
          blockedBody.match(/Es fehlt noch[^.\n]*(?:\.|$)|Bitte[^.\n]*(?:\.|$)|ungespeicherte Änderungen[^.\n]*(?:\.|$)/)?.[0]
            ?? 'Schritt 3 wurde nicht erreicht',
          180,
        );
      }
    } else {
      wizardBlockReason = `unvollständige Testdaten: Formular=${!!publishForm}, Eintrag=${!!publishEntry}, Seite=${!!publishSite}, Ablauf=${!!publishFlow}`;
    }

    check('Wizard erreicht mindestens Schritt 3 (Ziele)', wizardReached >= 3, `erreicht: Schritt ${wizardReached}${wizardBlockReason ? `, Grund: ${wizardBlockReason}` : ''}`);
    check('Wizard erreicht Schritt 4 (Senden), ohne zu versenden', wizardReached === 4, `erreicht: Schritt ${wizardReached}${wizardBlockReason ? `, Grund: ${wizardBlockReason}` : ''}`);

    // -----------------------------------------------------------------------
    // 6. Verlauf
    // -----------------------------------------------------------------------
    console.log('\n== 6. Verlauf ==');
    await navTo(win, 'Verlauf', 'Verlauf');
    await settle(700);
    const historyBody = (await win.textContent('body')) || '';
    check(
      'Verlauf lädt',
      historyBody.includes('Verlauf') && (historyBody.includes('Zeitpunkt') || historyBody.includes('Noch keine Veröffentlichungen') || historyBody.includes('Keine Läufe')),
      `body-Länge: ${historyBody.trim().length}`,
    );
    await shot(win, 'verlauf');

    // -----------------------------------------------------------------------
    // 7. Zurück zur Übersicht
    // -----------------------------------------------------------------------
    console.log('\n== 7. Übersicht zum Abschluss ==');
    await navTo(win, 'Übersicht', 'Übersicht');
    await settle(800);
    await shot(win, 'uebersicht-abschluss');
  } catch (err) {
    console.error('\n!!! Testlauf abgebrochen mit Fehler:', err);
    check('Testlauf ohne Abbruch', false, clip(err instanceof Error ? err.stack ?? err.message : err, 300));
    if (win) {
      try {
        await shot(win, 'abbruch-zustand');
      } catch {
        // ignorieren
      }
    }
  }

  // -------------------------------------------------------------------------
  // Aufräumen temporärer Testdaten (nur Objekte, die dieser Lauf angelegt hat)
  // -------------------------------------------------------------------------
  if (win) {
    try {
      cleanupProblems = await cleanupCreated(win, created);
    } catch (err) {
      cleanupProblems = [clip(err instanceof Error ? err.message : err, 220)];
    }
    const createdCount = created.formIds.length + created.datasetIds.length + created.siteIds.length + created.flows.length;
    check(
      'Temporäre UITEST-Daten aufgeräumt',
      cleanupProblems.length === 0,
      createdCount === 0 ? 'keine temporären Daten angelegt' : cleanupProblems.length ? cleanupProblems.join('; ') : `${createdCount} Objekt(e) entfernt`,
    );
  }

  // -------------------------------------------------------------------------
  // Report schreiben
  // -------------------------------------------------------------------------
  const errors = consoleMessages.filter((message) => message.type === 'error');
  const warnings = consoleMessages.filter((message) => message.type === 'warning');
  check('0 Console-Errors', errors.length === 0, `${errors.length} gefunden`);
  check('0 PageErrors', pageErrors.length === 0, `${pageErrors.length} gefunden`);

  const passed = results.filter((result) => result.ok).length;
  const total = results.length;
  const failed = total - passed;

  const report = [
    '================================================================',
    'MultiFile UI-Testreport',
    `Datum: ${new Date().toISOString()}`,
    `Testpräfix: ${TEST_PREFIX}`,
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
    ...pageErrors.map((entry) => entry.text),
    '',
    `--- Cleanup-Probleme (${cleanupProblems.length}) ---`,
    ...cleanupProblems,
    '',
    `--- Alle Konsolennachrichten (${consoleMessages.length}) ---`,
    ...consoleMessages.map((message) => `[${message.type}] ${message.text}`),
  ].join('\n');

  fs.writeFileSync(path.join(SHOTS, 'report.txt'), report, 'utf-8');
  console.log(`\nReport geschrieben: scripts/shots/report.txt`);
  console.log(`Checks: ${passed}/${total} bestanden, ${failed} fehlgeschlagen`);
  console.log(`Konsolenfehler: ${errors.length}, Warnungen: ${warnings.length}, PageErrors: ${pageErrors.length}`);

  if (app) {
    await app.close().catch(() => undefined);
    console.log('App geschlossen. Fertig.');
  }

  if (failed > 0) {
    process.exitCode = 1;
  }
})().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
