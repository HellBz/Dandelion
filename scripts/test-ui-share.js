/**
 * Minimaler, schreibgeschützter UI-Smoke-Test für den Export/Import.
 * Startet die gebaute App (out/) gegen die echte Installation und prüft NUR,
 * ob die neuen Oberflächen-Elemente sichtbar sind. Es wird NICHTS angeklickt,
 * was einen Dialog öffnet oder Daten verändert — reine Navigation + Sichtprüfung.
 *
 * Aufruf: npm run build && node scripts/test-ui-share.js
 */
delete process.env.ELECTRON_RUN_AS_NODE;

const path = require('path');
const { _electron } = require('playwright-core');
const electronPath = require('electron');

const ROOT = path.resolve(__dirname, '..');

let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`); }
}

async function main() {
  console.log('=== UI-Smoke-Test: Export/Import (nur Sichtprüfung) ===\n');
  const app = await _electron.launch({
    executablePath: electronPath,
    args: [path.join(ROOT, 'out', 'main', 'index.js')],
    env: { ...process.env, MF_DISABLE_TRAY: '1' },
    timeout: 60_000,
  });
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(10_000);
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(1500);

    // --- Seiten-Übersicht: Importieren-Knopf -------------------------------
    console.log('--- Seiten-Übersicht ---');
    await page.locator('text=Seiten').first().click().catch(() => undefined);
    await page.waitForTimeout(600);
    const importBtnSites = page.locator('button:has-text("Importieren")');
    check('„Importieren"-Knopf in der Seiten-Übersicht sichtbar', await importBtnSites.count() >= 1);
    const importTitle = await importBtnSites.first().getAttribute('title').catch(() => null);
    check('Import-Knopf trägt erklärenden Tooltip', !!importTitle && importTitle.includes('MultiPublish-Exportdatei'), importTitle ?? 'kein title');

    // --- Seiten-Detail: Exportieren-Knopf ----------------------------------
    console.log('\n--- Seiten-Detail (Creality Cloud) ---');
    await page.locator('.card-title:has-text("Creality")').first().click();
    await page.waitForTimeout(1200);
    const exportBtn = page.locator('button:has-text("Exportieren")');
    check('„Exportieren"-Knopf in der Seiten-Detailansicht sichtbar', await exportBtn.count() >= 1);
    const exportTitle = await exportBtn.first().getAttribute('title').catch(() => null);
    check('Export-Knopf warnt im Tooltip vor Logins/Cookies (negativ: sie sind ausgeschlossen)', !!exportTitle && exportTitle.includes('ohne Logins'), exportTitle ?? 'kein title');

    // --- Formulare-Übersicht: Importieren-Knopf ----------------------------
    console.log('\n--- Formulare-Übersicht ---');
    await page.locator('text=Formulare').first().click();
    await page.waitForTimeout(800);
    const importBtnForms = page.locator('button:has-text("Importieren")');
    check('„Importieren"-Knopf in der Formular-Übersicht sichtbar', await importBtnForms.count() >= 1);

    // --- Formular-Detail: Exportieren-Knopf --------------------------------
    console.log('\n--- Formular-Detail ---');
    await page.locator('.card-title').first().click();
    await page.waitForTimeout(1000);
    const exportBtnForm = page.locator('button:has-text("Exportieren")');
    check('„Exportieren"-Knopf in der Formular-Detailansicht sichtbar', await exportBtnForm.count() >= 1);
    const formTitle = await exportBtnForm.first().getAttribute('title').catch(() => null);
    check('Formular-Export-Tooltip erklärt Ausschluss der Einträge', !!formTitle && formTitle.includes('ohne gespeicherte Einträge'), formTitle ?? 'kein title');
  } finally {
    await app.close().catch(() => undefined);
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('UI-Smoke-Test abgestürzt:', err && err.message ? err.message : err);
  process.exit(1);
});
