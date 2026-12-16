/** Schnellprobe: unterscheidet sich der Viewport je nach headless-Einstellung? */
import { sessionManager } from '../src/main/browser/sessionManager';
import { saveSettings, loadSettings } from '../src/main/server/settings';

async function main() {
  const base = loadSettings();

  // 1) headless: true
  saveSettings({ ...base, headless: true });
  const p1 = await sessionManager.newPage('probe-headless-site');
  console.log('headless=true  → viewport:', JSON.stringify(p1.viewportSize()));
  await sessionManager.close('probe-headless-site');

  // 2) headless: false (Läufe nutzen dann den sichtbaren Modus, viewport null)
  saveSettings({ ...base, headless: false });
  const p2 = await sessionManager.newPage('probe-headless-site');
  console.log('headless=false → viewport:', JSON.stringify(p2.viewportSize()), '(null = Fenstergröße, sichtbarer Modus)');
  await sessionManager.close('probe-headless-site');

  saveSettings(base);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
