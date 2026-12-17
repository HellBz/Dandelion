/**
 * Gezielter Smoke-Test in der echten Electron-App:
 * leeres Formular + eintragsloser Testlauf über die sichtbare Oberfläche.
 * Nutzt einen lokalen Mini-HTTP-Server und räumt alle UITEST-Daten wieder weg.
 */
delete process.env.ELECTRON_RUN_AS_NODE;
const http = require('http');
const path = require('path');
const { _electron } = require('playwright-core');
const electronPath = require('electron');
const ROOT = path.resolve(__dirname, '..');
const PREFIX = `UITEST-ENTRYLESS-${Date.now()}`;
let pass = 0, fail = 0;
function check(name, ok, detail = '') {
  if (ok) pass++; else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = http.createServer((req, res) => {
    if ((req.url || '').startsWith('/done')) {
      res.end('<html><body><h1>Fertig</h1></body></html>');
    } else {
      res.end('<html><body><button id="save" onclick="location.href=\'/done\'">Speichern</button></body></html>');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let app, win;
  const ids = { form: null, dataset: null, site: null, flows: [] };
  try {
    app = await _electron.launch({ args: ['.'], executablePath: electronPath, cwd: ROOT, timeout: 30000 });
    win = await app.firstWindow();
    await win.locator('button.nav-item').first().waitFor({ timeout: 15000 });

    // Leeres Formular und Eintrag über die echte API anlegen; die Oberfläche
    // muss beides anschließend ohne Pflichtfeld- oder Speicher-Sperre zeigen.
    const seed = await win.evaluate(async (prefix) => {
      const form = await window.multifile.createForm({ name: `${prefix}-Formular`, fields: [] });
      const dataset = await window.multifile.createDataset({ formId: form.id, title: `${prefix}-Eintrag`, description: '', tags: [], files: [], customFields: {} });
      return { formId: form.id, datasetId: dataset.id };
    }, PREFIX);
    ids.form = seed.formId; ids.dataset = seed.datasetId;

    await win.locator('button.nav-item').filter({ hasText: 'Formulare' }).click();
    await win.locator('.card').filter({ hasText: `${PREFIX}-Formular` }).first().locator('button').filter({ hasText: 'Öffnen' }).click();
    await win.locator('.page-title').filter({ hasText: `${PREFIX}-Formular` }).waitFor({ timeout: 8000 });
    const body1 = await win.textContent('body');
    check('leeres Formular zeigt erklärenden Hinweis statt Fehler', body1.includes('erlaubt für reine Abläufe'));
    await win.locator('.card').filter({ hasText: `${PREFIX}-Eintrag` }).first().locator('button').filter({ hasText: 'Bearbeiten' }).click();
    await win.locator('.page-title').filter({ hasText: 'Eintrag bearbeiten' }).waitFor({ timeout: 8000 });
    const saveButton = win.locator('button').filter({ hasText: 'Eintrag speichern' }).first();
    check('Speichern ist bei feldlos-em Formular nicht gesperrt', await saveButton.isEnabled());
    await saveButton.click();
    await sleep(600);
    const body2 = await win.textContent('body');
    check('feldloser Eintrag speichert ohne Pflichtfeldfehler', !body2.includes('Bitte fülle das Pflichtfeld'));

    // Mini-Site + reiner Klickflow direkt seeden; Ausführung selbst läuft über UI.
    const flowIds = await win.evaluate(async ({ prefix, base }) => {
      const site = await window.multifile.createSite({ name: `${prefix}-Site`, baseUrl: base, loginUrl: `${base}/checkin` });
      const now = new Date().toISOString();
      const target = { strategies: [{ kind: 'css', value: '#save', score: 90 }], tagName: 'BUTTON' };
      const clickFlow = { id: crypto.randomUUID(), name: `${prefix}-Klick`, startUrl: `${base}/checkin`, autoSubmit: true, steps: [{ id: 'click', type: 'click', isSubmit: true, target }], createdAt: now, updatedAt: now };
      const dataFlow = { id: crypto.randomUUID(), name: `${prefix}-Daten`, startUrl: `${base}/checkin`, autoSubmit: true, steps: [{ id: 'type', type: 'type', target, source: { kind: 'datasetField', field: 'title' } }], createdAt: now, updatedAt: now };
      await window.multifile.saveFlow(site.id, clickFlow);
      await window.multifile.saveFlow(site.id, dataFlow);
      return { siteId: site.id, clickId: clickFlow.id, dataId: dataFlow.id };
    }, { prefix: PREFIX, base });
    ids.site = flowIds.siteId; ids.flows = [flowIds.clickId, flowIds.dataId];

    // Daten-Flow ohne Eintrag: UI darf nicht stumm sein.
    await win.locator('button.nav-item').filter({ hasText: 'Seiten' }).click();
    await win.locator('.card').filter({ hasText: `${PREFIX}-Site` }).first().locator('button').filter({ hasText: 'Öffnen' }).click();
    await win.locator('.card').filter({ hasText: `${PREFIX}-Daten` }).first().locator('button').filter({ hasText: 'Bearbeiten' }).click();
    await win.locator('button').filter({ hasText: 'Testlauf' }).first().click();
    await win.locator('select.select').last().selectOption({ label: '— Kein Eintrag —' });
    await win.locator('button').filter({ hasText: 'Testlauf starten' }).first().click();
    await sleep(300);
    const body3 = await win.textContent('body');
    check('Daten-Flow ohne Eintrag erklärt den blockierten Start', body3.includes('braucht Eintragsdaten'));

    // Reiner Klickflow ohne Eintrag: Start über UI bis zum Erfolg.
    await win.locator('button').filter({ hasText: '← Zurück' }).first().click();
    await win.locator('.card').filter({ hasText: `${PREFIX}-Klick` }).first().locator('button').filter({ hasText: 'Bearbeiten' }).click();
    await win.locator('button').filter({ hasText: 'Testlauf' }).first().click();
    await win.locator('select.select').last().selectOption({ label: '— Kein Eintrag —' });
    await win.locator('button').filter({ hasText: 'Testlauf starten' }).first().click();
    await win.locator('body').filter({ hasText: 'Erfolgreich' }).first().waitFor({ timeout: 25000 }).catch(() => undefined);
    const body4 = await win.textContent('body');
    check('eintragsloser Klick-Testlauf läuft über UI erfolgreich', body4.includes('Erfolgreich'), body4.includes('Erfolgreich') ? 'Status sichtbar' : 'kein Erfolgstatus');
    check('Log-Panel zeigt Schrittausgabe', body4.includes('Schritt 1'));
  } catch (err) {
    check('Smoke-Test ohne Abbruch', false, err.message);
  } finally {
    if (win) {
      await win.evaluate(async (ids) => {
        const runs = await window.multifile.listRuns();
        for (const run of runs.filter((r) => ids.flows.includes(r.flowId))) await window.multifile.deleteRun(run.id).catch(() => undefined);
        if (ids.site) await window.multifile.deleteSite(ids.site).catch(() => undefined);
        if (ids.dataset) await window.multifile.deleteDataset(ids.dataset).catch(() => undefined);
        if (ids.form) await window.multifile.deleteForm(ids.form).catch(() => undefined);
      }, ids).catch(() => undefined);
    }
    if (app) await app.close().catch(() => undefined);
    server.close();
  }
  console.log(`\nErgebnis: ${pass} bestanden, ${fail} fehlgeschlagen`);
  process.exit(fail ? 1 : 0);
}
main();
