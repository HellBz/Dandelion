/**
 * Test der plattform-verzweigten Autostart-Verwaltung.
 *
 * Nachweis:
 *  - Windows: Login-Item-Provider rundreise, Fehler werden als Feld statt Crash gemeldet
 *  - Linux: XDG-desktop-Datei wird geschrieben/gelesen/gelöscht (injiziertes Testverzeichnis,
 *    niemals das echte ~/.config/autostart), APPIMAGE hat Vorrang vor execPath,
 *    Exec-Zeile ist XDG-konform gequotet, Schreibfehler landen im error-Feld
 *  - unbekannte Plattformen: sauber „nicht verfügbar", niemals ein Fehler
 *
 * Bauen:
 *   npx esbuild scripts/test-autostart.ts --bundle --platform=node --format=cjs \
 *     --outfile=scripts/test-autostart.js --alias:electron=./scripts/electron-stub.js --packages=external
 * Ausführen: node scripts/test-autostart.js
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { getAutostartStatus, setAutostartEnabled } from '../src/main/autostart';
import type { LoginItemSettingsProvider } from '../src/main/autostart';

let passed = 0;
let failed = 0;
function expect(condition: boolean, name: string): void {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`);
  }
}

function makeProvider(initial = false): LoginItemSettingsProvider & { state: { openAtLogin: boolean } } {
  const state = { openAtLogin: initial };
  return {
    state,
    getLoginItemSettings: () => ({ openAtLogin: state.openAtLogin }),
    setLoginItemSettings: (settings) => {
      state.openAtLogin = settings.openAtLogin === true;
    },
  };
}

async function main(): Promise<void> {
  console.log('=== Autostart-Plattformtest (Windows / Linux-XDG / unbekannt) ===\n');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dandelion-autostart-'));

  try {
    console.log('--- Windows-Pfad (Login-Item-API) ---');
    const provider = makeProvider();
    const winInitial = getAutostartStatus(provider, 'win32');
    expect(winInitial.available === true && winInitial.openAtLogin === false, 'Windows: Startzustand verfügbar/aus');
    expect(winInitial.platform === 'win32', 'Windows: platform-Feld wird gesetzt');
    const winOn = setAutostartEnabled(true, provider, 'win32');
    expect(winOn.openAtLogin === true && provider.state.openAtLogin === true, 'Windows: Aktivierung schreibt in den Provider');
    const winOff = setAutostartEnabled(false, provider, 'win32');
    expect(winOff.openAtLogin === false && provider.state.openAtLogin === false, 'Windows: Deaktivierung schreibt in den Provider');

    const throwingProvider: LoginItemSettingsProvider = {
      getLoginItemSettings: () => ({ openAtLogin: false }),
      setLoginItemSettings: () => {
        throw new Error('Registry gesperrt');
      },
    };
    const winError = setAutostartEnabled(true, throwingProvider, 'win32');
    expect(winError.available === true && typeof winError.error === 'string' && winError.error.includes('Registry'), 'Windows: Provider-Fehler landet im error-Feld statt zu crashen');

    console.log('\n--- Linux-Pfad (XDG-Autostart) ---');
    const autostartDir = path.join(root, 'xdg-autostart');
    const linuxEnv = { autostartDir, executablePath: '/opt/Dandelion/dandelion' };
    const desktopFile = path.join(autostartDir, 'dandelion.desktop');

    const linuxInitial = getAutostartStatus(makeProvider(), 'linux', linuxEnv);
    expect(linuxInitial.available === true && linuxInitial.openAtLogin === false, 'Linux: ohne desktop-Datei verfügbar/aus');
    expect(linuxInitial.platform === 'linux', 'Linux: platform-Feld wird gesetzt');
    expect(!fs.existsSync(autostartDir), 'Linux: reiner Status legt kein Verzeichnis an');

    const linuxOn = setAutostartEnabled(true, makeProvider(), 'linux', linuxEnv);
    expect(linuxOn.available === true && linuxOn.openAtLogin === true, 'Linux: Aktivierung meldet openAtLogin=true');
    expect(fs.existsSync(desktopFile), 'Linux: dandelion.desktop wurde geschrieben');
    const content = fs.readFileSync(desktopFile, 'utf-8');
    expect(content.includes('[Desktop Entry]') && content.includes('Type=Application'), 'Linux: desktop-Datei hat gültigen Kopf');
    expect(content.includes('Name=Dandelion'), 'Linux: desktop-Datei trägt den Markennamen');
    expect(content.includes('Exec="/opt/Dandelion/dandelion"'), 'Linux: Exec-Zeile nutzt den injizierten Pfad (gequotet)');
    expect(content.includes('X-GNOME-Autostart-enabled=true'), 'Linux: GNOME-Autostart-Flag gesetzt');
    expect(content.includes('Terminal=false'), 'Linux: kein Terminal-Fenster');

    const linuxReread = getAutostartStatus(makeProvider(), 'linux', linuxEnv);
    expect(linuxReread.openAtLogin === true, 'Linux: Status liest Existenz der desktop-Datei erneut');

    const linuxOnAgain = setAutostartEnabled(true, makeProvider(), 'linux', linuxEnv);
    expect(linuxOnAgain.openAtLogin === true && fs.existsSync(desktopFile), 'Linux: erneutes Aktivieren ist idempotent');

    const linuxOff = setAutostartEnabled(false, makeProvider(), 'linux', linuxEnv);
    expect(linuxOff.openAtLogin === false && !fs.existsSync(desktopFile), 'Linux: Deaktivierung entfernt die desktop-Datei');
    const linuxOffAgain = setAutostartEnabled(false, makeProvider(), 'linux', linuxEnv);
    expect(linuxOffAgain.openAtLogin === false && linuxOffAgain.error === undefined, 'Linux: erneutes Deaktivieren ohne Datei ist kein Fehler');

    // APPIMAGE-Vorrang: Ohne executablePath-Override muss die Umgebungsvariable
    // gewinnen, weil der Mountpoint-Pfad flüchtig ist.
    const appImageEnv = { autostartDir };
    const savedAppImage = process.env.APPIMAGE;
    process.env.APPIMAGE = '/home/user/Apps/Dandelion.AppImage';
    try {
      setAutostartEnabled(true, makeProvider(), 'linux', appImageEnv);
      const appImageContent = fs.readFileSync(desktopFile, 'utf-8');
      expect(appImageContent.includes('Exec="/home/user/Apps/Dandelion.AppImage"'), 'Linux: APPIMAGE hat Vorrang vor dem flüchtigen Mountpoint-execPath');
    } finally {
      if (savedAppImage === undefined) delete process.env.APPIMAGE;
      else process.env.APPIMAGE = savedAppImage;
    }

    // XDG-Quoting: Pfade mit Leerzeichen/Anführungszeichen werden escaped.
    const quotingEnv = { autostartDir, executablePath: '/opt/My Apps/dan"delion' };
    setAutostartEnabled(true, makeProvider(), 'linux', quotingEnv);
    const quoted = fs.readFileSync(desktopFile, 'utf-8');
    expect(quoted.includes('Exec="/opt/My Apps/dan\\"delion"'), 'Linux: Exec-Zeile escaped Anführungszeichen XDG-konform');
    setAutostartEnabled(false, makeProvider(), 'linux', quotingEnv);

    // Fehlerpfad: autostartDir hinter einer regulären Datei -> mkdir wirft,
    // das Ergebnis trägt den Fehler im error-Feld statt zu crashen.
    const blocker = path.join(root, 'blocker-file');
    fs.writeFileSync(blocker, 'bin keine verzeichnis');
    const brokenEnv = { autostartDir: path.join(blocker, 'unmöglich'), executablePath: '/x' };
    const linuxError = setAutostartEnabled(true, makeProvider(), 'linux', brokenEnv);
    expect(linuxError.available === true && typeof linuxError.error === 'string', 'Linux: Schreibfehler landet im error-Feld statt zu crashen');
    expect(linuxError.openAtLogin === false, 'Linux: fehlgeschlagene Aktivierung meldet openAtLogin=false');

    console.log('\n--- Unbekannte Plattformen ---');
    for (const platform of ['darwin', 'freebsd'] as const) {
      const status = getAutostartStatus(makeProvider(), platform);
      expect(status.available === false && status.openAtLogin === false && status.error === undefined, `${platform}: sauber nicht verfügbar`);
      const setResult = setAutostartEnabled(true, makeProvider(), platform);
      expect(setResult.available === false && setResult.openAtLogin === false, `${platform}: Aktivierung ist ein sauberer no-op`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  console.log(`\n=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Autostart-Test abgestürzt:', err);
  process.exit(1);
});
