/**
 * Ergänzender UI-Test für MultiFile (Playwright Electron), aktualisiert für
 * Formulare/Einträge und die "Abläufe"-Benennung.
 *
 * Abgedeckt werden Bereiche, die test-ui.js bewusst nur oberflächlich streift:
 * - Formular-Anlage-Dialog (nur öffnen/prüfen, ohne etwas anzulegen)
 * - "Seite bearbeiten"-Dialog (nur öffnen, dann abbrechen)
 * - Ablauf-Editor: Schritte, Testlauf-Panel, Löschdialog und Validierung
 * - keine Browser-/Recorder-/Testlauf-Starts und kein echter Versand
 *
 * Vorhandene Nutzerdaten werden nicht verändert. Falls für einen eigenständigen
 * Lauf gar keine geeigneten Daten existieren, werden UITEST-Objekte per API
 * vorbereitet und am Ende wieder entfernt.
 *
 * Aufruf: node scripts/test-ui-extra.js
 */

delete process.env.ELECTRON_RUN_AS_NODE;

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const TEST_PREFIX = `UITEST-EXTRA-${new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}`;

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
  const file = path.join(SHOTS, `extra-${String(shotCounter).padStart(2, '0')}-${name}.png`);
  await win.screenshot({ path: file });
  console.log(`  [shot] ${path.basename(file)}`);
}

async function readData(win) {
  return win.evaluate(async () => {
    const forms = await window.multifile.listForms();
    const [datasets, sites, runs] = await Promise.all([
      window.multifile.listDatasets(),
      window.multifile.listSites(),
      window.multifile.listRuns(),
    ]);
    return { forms, datasets, sites, runs };
  });
}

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
  } catch {
    return -1;
  }
}

async function navTo(win, label, expectedTitle, timeout = 10000) {
  await win.locator('button.nav-item').filter({ hasText: label }).first().click();
  await win.locator('.page-title').filter({ hasText: expectedTitle }).first().waitFor({ timeout });
  await settle();
}

async function waitForCards(win, minimumCount, timeout = 8000) {
  await win.waitForFunction(
    (expected) => document.querySelectorAll('main .card.hoverable').length >= expected,
    minimumCount,
    { timeout },
  );
}

async function waitForModalGone(win, timeout = 6000) {
  await win.waitForSelector('.modal-backdrop', { state: 'detached', timeout }).catch(() => undefined);
}

function pickSiteAndFlow(data) {
  const candidates = [];
  for (const site of data.sites) {
    for (const flow of site.flows) {
      candidates.push({ site, flow });
    }
  }
  return (
    candidates.find(({ site, flow }) => site.name === 'Test-Seite' && flow.steps.length > 0) ??
    candidates.find(({ flow }) => flow.steps.length > 0) ??
    candidates.find(({ site }) => site.name === 'Test-Seite') ??
    candidates[0] ??
    null
  );
}

/**
 * Stellt sicher, dass mindestens ein Eintrag und eine Seite mit einem Ablauf
 * mit Schritten existieren. Nur wenn nichts Geeignetes da ist, werden temporäre
 * UITEST-Objekte erzeugt. Bestehende Nutzerobjekte werden niemals ergänzt oder
 * umkonfiguriert.
 */
async function ensureSuitableData(win, created) {
  let data = await readData(win);

  let entry = data.datasets.find((candidate) => candidate.title.trim().length > 0) ?? data.datasets[0] ?? null;
  if (!entry) {
    let form = data.forms.find((candidate) => candidate.name === 'Standard-Formular') ?? data.forms[0] ?? null;
    if (!form) {
      form = await win.evaluate(async (name) => {
        return window.multifile.createForm({
          name,
          description: 'Temporäres Formular für den erweiterten UI-Test',
          fields: [{ key: 'title', kind: 'text', label: 'Titel', required: true }],
        });
      }, `${TEST_PREFIX}-Formular`);
      created.formIds.push(form.id);
      info(`Temporäres Formular angelegt: ${form.name}`);
    }

    const entryTitle = `${TEST_PREFIX}-Eintrag`;
    entry = await win.evaluate(
      async ({ formId, title }) => {
        const createdEntry = await window.multifile.createDataset({
          formId,
          title,
          description: 'Temporärer Eintrag für den erweiterten UI-Test',
          tags: ['uitest'],
          files: [],
          customFields: {},
        });
        if (createdEntry.formId === formId) return createdEntry;
        return window.multifile.updateDataset({ ...createdEntry, formId });
      },
      { formId: form.id, title: entryTitle },
    );
    created.datasetIds.push(entry.id);
    info(`Temporärer Eintrag angelegt: ${entry.title}`);
    data = await readData(win);
  }

  let picked = pickSiteAndFlow(data);
  if (!picked || picked.flow.steps.length === 0) {
    const siteName = `${TEST_PREFIX}-Seite`;
    const flowName = `${TEST_PREFIX}-Ablauf`;
    const now = new Date().toISOString();

    const createdSite = await win.evaluate(
      async ({ siteName: name, flowName: flowLabel, createdAt }) => {
        const site = await window.multifile.createSite({
          name,
          baseUrl: 'https://example.com',
          loginUrl: 'https://example.com/login',
        });
        const flow = {
          id: crypto.randomUUID(),
          name: flowLabel,
          startUrl: 'https://example.com/upload',
          steps: [
            { id: crypto.randomUUID(), type: 'navigate', url: 'https://example.com/upload' },
            { id: crypto.randomUUID(), type: 'wait', ms: 1000 },
          ],
          autoSubmit: false,
          createdAt,
          updatedAt: createdAt,
        };
        const updatedSite = await window.multifile.saveFlow(site.id, flow);
        return { site, updatedSite, flow };
      },
      { siteName, flowName, createdAt: now },
    );

    created.siteIds.push(createdSite.site.id);
    info(`Temporäre Seite mit Ablauf angelegt: ${siteName} / ${flowName}`);
    data = await readData(win);
    picked = {
      site: data.sites.find((site) => site.id === createdSite.site.id) ?? createdSite.updatedSite,
      flow: createdSite.flow,
    };
  }

  data = await readData(win);
  const refreshedSite = data.sites.find((site) => site.id === picked.site.id) ?? picked.site;
  const refreshedFlow = refreshedSite.flows.find((flow) => flow.id === picked.flow.id) ?? picked.flow;
  const refreshedEntry = data.datasets.find((candidate) => candidate.id === entry.id) ?? entry;
  return { data, site: refreshedSite, flow: refreshedFlow, entry: refreshedEntry };
}

async function cleanupCreated(win, created) {
  if (created.datasetIds.length === 0 && created.formIds.length === 0 && created.siteIds.length === 0 && created.loginIds.length === 0) return [];
  return win.evaluate(async (payload) => {
    const problems = [];
    for (const loginId of payload.loginIds) {
      try {
        await window.multifile.deleteLogin(loginId);
      } catch (err) {
        problems.push(`Login ${loginId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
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
    for (const siteId of payload.siteIds) {
      try {
        await window.multifile.deleteSite(siteId);
      } catch (err) {
        problems.push(`Seite ${siteId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return problems;
  }, created);
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  // Nur eigene Extra-Artefakte entfernen; Haupt- und Formular-Reports bleiben erhalten.
  for (const file of fs.readdirSync(SHOTS)) {
    if ((file.startsWith('extra-') && file.endsWith('.png')) || file === 'report-extra.txt') {
      fs.unlinkSync(path.join(SHOTS, file));
    }
  }

  const created = { formIds: [], datasetIds: [], siteIds: [], loginIds: [] };
  let app = null;
  let win = null;
  let cleanupProblems = [];

  try {
    console.log('Starte Electron-App für Extra-UI-Test…');
    app = await _electron.launch({
      args: ['.'],
      executablePath: electronPath,
      cwd: ROOT,
      timeout: 30000,
      env: { ...process.env, MF_DISABLE_TRAY: '1' },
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

    const chromeAtStart = countMultifileChromeProcesses();
    info(`MultiFile-Chrome-Prozesse zu Beginn: ${chromeAtStart}`);

    const prepared = await ensureSuitableData(win, created);
    const { site, flow, entry } = prepared;
    info(`Verwende Seite "${site.name}", Ablauf "${flow.name}" und Eintrag "${entry.title || 'Ohne Titel'}".`);

    // -----------------------------------------------------------------------
    // 1. Formular-Anlage-Dialog prüfen, ohne etwas zu speichern
    // -----------------------------------------------------------------------
    console.log('\n== 1. Formular-Anlage-Dialog ==');
    const formsBefore = (await readData(win)).forms.length;
    await navTo(win, 'Formulare', 'Formulare');
    await settle(400);
    await win.locator('button').filter({ hasText: '+ Neues Formular' }).first().click();
    await win.locator('.modal-title').filter({ hasText: 'Neues Formular anlegen' }).waitFor({ timeout: 5000 });
    await settle(350);

    const createFormModalText = (await win.locator('.modal').textContent().catch(() => '')) || '';
    check('Formular-Dialog öffnet sich', createFormModalText.includes('Neues Formular anlegen'), 'Modal sichtbar');
    check(
      'Formular-Dialog zeigt Standardfelder',
      ['Titel', 'Kurzbeschreibung', 'Beschreibung', 'Tags', 'Bilder'].every((part) => createFormModalText.includes(part)),
      'Titel/Kurzbeschreibung/Beschreibung/Tags/Bilder',
    );
    check(
      'Formular-Dialog bietet eigene Textfelder an',
      createFormModalText.includes('Eigenes Textfeld hinzufügen'),
      'Abschnitt vorhanden',
    );
    await shot(win, 'formular-anlegen-dialog');
    await win.locator('.modal-footer button').filter({ hasText: 'Abbrechen' }).first().click();
    await waitForModalGone(win);
    await settle(300);
    const formsAfterCancel = (await readData(win)).forms.length;
    check('Abbrechen des Formular-Dialogs erzeugt kein Formular', formsAfterCancel === formsBefore, `vorher ${formsBefore}, nachher ${formsAfterCancel}`);

    // -----------------------------------------------------------------------
    // 2. Seite öffnen und Bearbeiten-Dialog ohne Änderung schließen
    // -----------------------------------------------------------------------
    console.log('\n== 2. Seiten-Detail und Bearbeiten-Dialog ==');
    await navTo(win, 'Seiten', 'Seiten');
    await settle(600);

    const dataForSites = await readData(win);
    const siteIndex = dataForSites.sites.findIndex((candidate) => candidate.id === site.id);
    check('Zielseite ist in der Seitenliste vorhanden', siteIndex >= 0, site.name);
    await waitForCards(win, siteIndex + 1);
    await win.locator('main .card.hoverable').nth(siteIndex).locator('button').filter({ hasText: 'Öffnen' }).first().click();
    await win.locator('.page-title').filter({ hasText: site.name }).first().waitFor({ timeout: 8000 });
    await settle(600);

    const detailBody = (await win.textContent('body')) || '';
    check('Seiten-Detail zeigt "Abläufe"-Bereich', detailBody.includes('Abläufe'), 'Abschnitt sichtbar');
    check('Seiten-Detail zeigt Button "+ Neuer Ablauf"', detailBody.includes('+ Neuer Ablauf'), 'Button sichtbar');

    const siteBeforeEdit = JSON.stringify({ name: site.name, baseUrl: site.baseUrl, loginUrl: site.loginUrl });
    await win.locator('.page-header button').filter({ hasText: 'Bearbeiten' }).first().click();
    await win.locator('.modal-title').filter({ hasText: 'Seite bearbeiten' }).waitFor({ timeout: 5000 });
    await settle(300);
    const editInputs = win.locator('.modal-body input.input');
    const editName = await editInputs.nth(0).inputValue().catch(() => '');
    const editBaseUrl = await editInputs.nth(1).inputValue().catch(() => '');
    check('Seite-bearbeiten-Dialog ist vorbefüllt', editName === site.name && editBaseUrl === site.baseUrl, `Name="${editName}", Basis="${editBaseUrl}"`);
    await shot(win, 'seite-bearbeiten-dialog');
    await win.locator('.modal-footer button').filter({ hasText: 'Abbrechen' }).first().click();
    await waitForModalGone(win);
    await settle(350);
    const siteAfterCancel = (await readData(win)).sites.find((candidate) => candidate.id === site.id);
    const siteAfterEdit = JSON.stringify({ name: siteAfterCancel?.name, baseUrl: siteAfterCancel?.baseUrl, loginUrl: siteAfterCancel?.loginUrl });
    check('Abbrechen des Seiten-Dialogs verändert keine Daten', siteAfterEdit === siteBeforeEdit, 'Werte unverändert');

    // -----------------------------------------------------------------------
    // 2b. Login-Verwaltung: anlegen, umbenennen und wieder löschen.
    // Kein Browser-Login — nur die Verwaltungsoberfläche und IPC-Persistierung.
    // -----------------------------------------------------------------------
    console.log('\n== 2b. Login-Verwaltung ==');
    const loginCard = win.locator('.card').filter({ has: win.locator('.card-title').filter({ hasText: 'Logins' }) }).first();
    await loginCard.waitFor({ timeout: 6000 });
    const originalLoginName = `${TEST_PREFIX}-Login`;
    const renamedLoginName = `${TEST_PREFIX}-Login umbenannt`;

    await loginCard.locator('button').filter({ hasText: 'Neuer Login' }).first().click();
    await win.locator('.modal-title').filter({ hasText: 'Login erstellen' }).waitFor({ timeout: 5000 });
    await win.locator('.modal-body input.input').first().fill(originalLoginName);
    await shot(win, 'login-anlegen-dialog');
    await win.locator('.modal-footer button').filter({ hasText: 'Speichern' }).first().click();
    await waitForModalGone(win);
    await settle(500);
    const createdLogin = await win.evaluate(async ({ siteId, name }) => {
      const all = await window.multifile.listLogins(siteId);
      return all.find((login) => login.name === name) ?? null;
    }, { siteId: site.id, name: originalLoginName });
    check('Neuer Login erscheint nach dem Anlegen', !!createdLogin, originalLoginName);
    if (createdLogin) created.loginIds.push(createdLogin.id);
    check('Neuer Login ist nicht der Standard-Login', createdLogin?.isDefault === false, `isDefault=${createdLogin?.isDefault}`);

    if (createdLogin) {
      const createdRow = loginCard.locator('.flex-between').filter({ hasText: originalLoginName }).first();
      await createdRow.locator('button').filter({ hasText: 'Bearbeiten' }).first().click();
      await win.locator('.modal-title').filter({ hasText: 'Login umbenennen' }).waitFor({ timeout: 5000 });
      await win.locator('.modal-body input.input').first().fill(renamedLoginName);
      await win.locator('.modal-footer button').filter({ hasText: 'Speichern' }).first().click();
      await waitForModalGone(win);
      await settle(500);
      const renamedLogin = await win.evaluate(async (loginId) => {
        const all = await window.multifile.listLogins();
        return all.find((login) => login.id === loginId) ?? null;
      }, createdLogin.id);
      check('Login kann umbenannt werden', renamedLogin?.name === renamedLoginName, `Name="${renamedLogin?.name}"`);

      const renamedRow = loginCard.locator('.flex-between').filter({ hasText: renamedLoginName }).first();
      await renamedRow.locator('button').filter({ hasText: 'Löschen' }).first().click();
      await win.locator('.modal-title').filter({ hasText: 'Login löschen' }).waitFor({ timeout: 5000 });
      await shot(win, 'login-loeschen-dialog');
      await win.locator('.modal-footer button.btn.danger').filter({ hasText: 'Löschen' }).first().click();
      await waitForModalGone(win);
      await settle(600);
      const deletedLogin = await win.evaluate(async (loginId) => {
        const all = await window.multifile.listLogins();
        return all.find((login) => login.id === loginId) ?? null;
      }, createdLogin.id);
      check('Login kann wieder gelöscht werden', deletedLogin === null, 'nicht mehr in listLogins');
      if (!deletedLogin) created.loginIds = created.loginIds.filter((id) => id !== createdLogin.id);
    }

    // -----------------------------------------------------------------------
    // 3. Ablauf-Editor, Testlauf-Panel und Schrittaktionen
    // -----------------------------------------------------------------------
    console.log('\n== 3. Ablauf-Editor und Testlauf ==');
    // Nicht grob über hasText suchen: Die Informations- und Login-Verwaltungskarten
    // enthalten ebenfalls das Wort „Login“. Ablaufkarten stehen im unteren
    // Abläufe-Abschnitt; bei mehreren Treffern ist daher die letzte passende
    // Karte der Ablauf, nicht die Login-Verwaltung.
    // Exakter Text-Match: Seit es den Ablauf „Täglicher Check-in (API)" gibt,
    // würde ein Teilstring-Match auf „Täglicher Check-in" beide Karten treffen
    // und .last() den falschen (API-)Ablauf öffnen.
    const flowTitle = win.getByText(flow.name, { exact: true }).first();
    const flowCard = win.locator('.card').filter({ has: flowTitle }).last();
    await flowCard.locator('button').filter({ hasText: 'Bearbeiten' }).first().click();
    await win.locator('.page-title').filter({ hasText: flow.name }).waitFor({ timeout: 8000 });
    await settle(800);

    const editorBody = (await win.textContent('body')) || '';
    check('Ablauf-Editor lädt', editorBody.includes(flow.name) && editorBody.includes('Schritte'), `Ablauf: ${flow.name}`);
    check('Aufzeichnungsbereich ist sichtbar (wird nicht gestartet)', editorBody.includes('Browser-Ablauf aufzeichnen'), 'Recorder-Panel vorhanden');
    check('Schrittliste enthält vorhandene Schritte', (await win.locator('.step-item').count()) >= flow.steps.length, `${await win.locator('.step-item').count()} sichtbar / ${flow.steps.length} gespeichert`);

    // Testlauf-Panel: Bei Abläufen mit Schritten ist es meist schon offen,
    // sonst einmal aufklappen. Auf keinen Fall den Testlauf starten.
    let entrySelect = win.locator('.field:has-text("Eintrag wählen") select.select').first();
    if ((await entrySelect.count()) === 0) {
      const expand = win.locator('button').filter({ hasText: 'Ausklappen' }).first();
      if ((await expand.count()) > 0) await expand.click();
      else await win.locator('.page-header button').filter({ hasText: 'Testlauf' }).first().click();
      await settle(600);
      entrySelect = win.locator('.field:has-text("Eintrag wählen") select.select').first();
    }
    await entrySelect.waitFor({ timeout: 6000 });
    await win.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await settle(400);
    const testPanelText = (await win.textContent('body')) || '';
    const optionTexts = await entrySelect.locator('option').allTextContents().catch(() => []);
    check('Testlauf-Panel kann geöffnet werden', testPanelText.includes('Testlauf') && testPanelText.includes('Eintrag wählen'), 'Eintrag wählen sichtbar');
    check('Testlauf-Panel verwendet die Bezeichnung "Eintrag"', testPanelText.includes('Eintrag wählen') && !testPanelText.includes('Datensatz wählen'), 'kein "Datensatz wählen"');
    check('Testlauf-Panel enthält den vorbereiteten/vorhandenen Eintrag', optionTexts.some((text) => text.includes(entry.title || 'Ohne Titel')), clip(optionTexts.join(' | '), 140));
    check('Testlauf-Startbutton ist sichtbar, wird aber nicht geklickt', testPanelText.includes('Testlauf starten'), 'kein Browser-Start im Test');
    await shot(win, 'testlauf-panel-eintraege');

    // Löschdialog eines Schritts nur öffnen und abbrechen.
    const stepCountBeforeDeleteDialog = await win.locator('.step-item').count();
    await win.locator('.step-item button').filter({ hasText: 'Löschen' }).first().click();
    await win.locator('.modal-title').filter({ hasText: 'Schritt löschen' }).waitFor({ timeout: 5000 });
    await settle(300);
    await shot(win, 'schritt-loeschen-dialog');
    check('Schritt-Löschen öffnet einen Bestätigungsdialog', true, 'Dialog sichtbar');
    await win.locator('.modal-footer button').filter({ hasText: 'Abbrechen' }).first().click();
    await waitForModalGone(win);
    await settle(500);
    const stepCountAfterDeleteCancel = await win.locator('.step-item').count();
    check('Abbrechen des Löschdialogs verändert die Schrittliste nicht', stepCountAfterDeleteCancel === stepCountBeforeDeleteDialog, `${stepCountBeforeDeleteDialog} → ${stepCountAfterDeleteCancel}`);

    // Existierenden Schritt im Bearbeitungsmodal ansehen, ohne zu speichern.
    await win.locator('.step-item button').filter({ hasText: 'Bearbeiten' }).first().click();
    await win.locator('.modal-title').filter({ hasText: 'Schritt bearbeiten' }).waitFor({ timeout: 5000 });
    await settle(350);
    const editStepModalText = (await win.locator('.modal').textContent().catch(() => '')) || '';
    check('Bearbeiten-Dialog eines vorhandenen Schritts öffnet', editStepModalText.includes('Schritt bearbeiten'), 'Modal sichtbar');
    check('Schritt-Bearbeitung enthält Notiz- und Optionsfelder', editStepModalText.includes('Notiz') && editStepModalText.includes('Bei Fehler überspringen'), 'Notiz/Optionen sichtbar');
    await shot(win, 'schritt-bearbeiten-dialog');
    await win.locator('.modal-footer button').filter({ hasText: 'Abbrechen' }).first().click();
    await waitForModalGone(win);
    await settle(350);

    // Neuen Klick-Schritt ohne Zielelement speichern → Validierung muss greifen.
    const stepCountBeforeValidation = await win.locator('.step-item').count();
    await win.locator('.page-header button').filter({ hasText: '+ Schritt' }).first().click();
    await win.waitForSelector('.modal .fe-step-type-choice', { timeout: 5000 });
    await settle(300);
    const typeCount = await win.locator('.modal .fe-step-type-choice').count();
    check('Schritt-Typ-Auswahl zeigt alle Typen', typeCount >= 10, `${typeCount} Typen`);
    await shot(win, 'schritt-typ-auswahl');
    await win.locator('.modal .fe-step-type-choice').filter({ hasText: 'Klick' }).first().click();
    await win.locator('.modal-title').filter({ hasText: 'Neuer Schritt' }).waitFor({ timeout: 5000 });
    await settle(350);
    await win.locator('.modal-footer button').filter({ hasText: 'Schritt speichern' }).first().click();
    await settle(500);
    const validationText = (await win.locator('.modal').textContent().catch(() => '')) || '';
    check(
      'Klick-Schritt ohne Zielelement wird validiert',
      validationText.includes('Bitte wähle für diesen Schritt zuerst ein Zielelement'),
      clip(validationText, 160),
    );
    await shot(win, 'schritt-klick-validierung');
    await win.locator('.modal-footer button').filter({ hasText: 'Abbrechen' }).first().click();
    await waitForModalGone(win);
    await settle(500);
    const stepCountAfterValidation = await win.locator('.step-item').count();
    check('Validierungsabbruch erzeugt keinen neuen Schritt', stepCountAfterValidation === stepCountBeforeValidation, `${stepCountBeforeValidation} → ${stepCountAfterValidation}`);

    const chromeAfterEditor = countMultifileChromeProcesses();
    check(
      'Extra-Test öffnet keine MultiFile-Chrome-Prozesse',
      chromeAtStart >= 0 && chromeAfterEditor === chromeAtStart,
      `vorher: ${chromeAtStart}, nachher: ${chromeAfterEditor}`,
    );

    // Vor dem eventuellen Löschen temporärer Objekte auf eine neutrale Seite gehen.
    await navTo(win, 'Übersicht', 'Übersicht');
    await settle(500);
  } catch (err) {
    console.error('\nFehler im Extra-Test:', err);
    check('Extra-Testlauf ohne Abbruch', false, clip(err instanceof Error ? err.stack ?? err.message : err, 300));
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
    const createdCount = created.formIds.length + created.datasetIds.length + created.siteIds.length + created.loginIds.length;
    check(
      'Temporäre UITEST-Daten des Extra-Tests aufgeräumt',
      cleanupProblems.length === 0,
      createdCount === 0 ? 'keine temporären Daten angelegt' : cleanupProblems.length ? cleanupProblems.join('; ') : `${createdCount} Objekt(e) entfernt`,
    );
  }

  const errors = consoleMessages.filter((message) => message.type === 'error');
  const warnings = consoleMessages.filter((message) => message.type === 'warning');
  check('0 Console-Errors im Extra-Test', errors.length === 0, `${errors.length} gefunden`);
  check('0 PageErrors im Extra-Test', pageErrors.length === 0, `${pageErrors.length} gefunden`);

  const passed = results.filter((result) => result.ok).length;
  const total = results.length;
  const failed = total - passed;

  const report = [
    '================================================================',
    'MultiFile UI-Extra-Testreport',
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
    ...pageErrors.map(String),
    '',
    `--- Cleanup-Probleme (${cleanupProblems.length}) ---`,
    ...cleanupProblems,
    '',
    `--- Alle Konsolennachrichten (${consoleMessages.length}) ---`,
    ...consoleMessages.map((message) => `[${message.type}] ${message.text}`),
  ].join('\n');

  fs.writeFileSync(path.join(SHOTS, 'report-extra.txt'), report, 'utf-8');
  console.log(`\nReport geschrieben: scripts/shots/report-extra.txt`);
  console.log(`Checks: ${passed}/${total} bestanden, ${failed} fehlgeschlagen`);
  console.log(`Konsolenfehler: ${errors.length}, Warnungen: ${warnings.length}, PageErrors: ${pageErrors.length}`);

  if (app) {
    await app.close().catch(() => undefined);
    console.log('App geschlossen. Extra-Test fertig.');
  }

  if (failed > 0) process.exitCode = 1;
})().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
