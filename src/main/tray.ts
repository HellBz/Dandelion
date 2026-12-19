import { app, BrowserWindow, Menu, nativeImage, Tray } from 'electron';
import { BRAND_NAME, brandingAssetPath } from './branding';

/**
 * System-Tray: Wenn „Beim Schließen im Hintergrund weiterlaufen" aktiv ist,
 * versteckt das Schließen des Fensters die App nur in den Tray statt sie zu
 * beenden — die Zeitplan-Engine läuft dann weiter. Das echte Beenden geht
 * jederzeit über das Tray-Menü.
 *
 * Die Menü-Texte sind bewusst deutsch: Der Main-Prozess hat keine eigene
 * i18n-Infrastruktur und die Tray-Menüs folgen der Systemsprache nicht.
 */

let tray: Tray | null = null;
let quitting = false;

export function isRealQuit(): boolean {
  return quitting;
}

async function trayIcon(): Promise<Electron.NativeImage> {
  // Das freistehende Pusteblumen-Motiv bleibt auch in 16 px auf dem
  // Windows-Tray-Hintergrund erkennbar; die Squircle-Version würde dort
  // dagegen fast mit dem dunklen Hintergrund verschmelzen.
  const branded = nativeImage.createFromPath(brandingAssetPath('tray-32.png'));
  if (!branded.isEmpty()) return branded;
  // app.getFileIcon existiert nur unter Windows/macOS — unter Linux wirft oder
  // ignoriert die Implementierung den Aufruf je nach Version, darum gar nicht
  // erst versuchen. Dort greift im Fehlerfall das leere Bild und der Tray
  // wird gar nicht erst erzeugt (graceful degradation, siehe initTray).
  if (process.platform === 'win32' || process.platform === 'darwin') {
    try {
      const icon = await app.getFileIcon(process.execPath, { size: 'small' });
      if (!icon.isEmpty()) return icon;
    } catch { /* fällt durch */ }
  }
  return nativeImage.createEmpty();
}

function mainWindow(): BrowserWindow | null {
  const wins = BrowserWindow.getAllWindows();
  return wins.length > 0 ? wins[0] : null;
}

function showMainWindow(): void {
  const win = mainWindow();
  if (!win) return;
  if (!win.isVisible()) win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
}

export async function initTray(): Promise<void> {
  if (tray) return;
  try {
    // Viele Linux-Desktops (u. a. GNOME ohne AppIndicator-Erweiterung) haben
    // kein funktionsfähiges System-Tray. new Tray wirft dort oder erzeugt ein
    // unsichtbares Icon — beides darf den App-Start niemals gefährden.
    const icon = await trayIcon();
    if (icon.isEmpty() && process.platform === 'linux') {
      console.warn('Tray: kein nutzbares Icon unter Linux — Tray wird übersprungen.');
      return;
    }
    tray = new Tray(icon);
    tray.setToolTip(BRAND_NAME);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: `${BRAND_NAME} öffnen`, click: showMainWindow },
      { type: 'separator' },
      {
        label: 'Beenden',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]));
    tray.on('double-click', showMainWindow);
  } catch (err) {
    console.error('Tray konnte nicht erstellt werden:', err);
    tray = null;
  }
}

/** true, wenn ein lebendes Tray-Icon existiert (sonst ist Close-to-Tray sinnlos). */
export function hasTray(): boolean {
  return tray !== null;
}

/**
 * Verdrahtet das Close-to-Tray-Verhalten auf dem Hauptfenster.
 * Muss nach der Fenstererstellung aufgerufen werden.
 *
 * Graceful degradation: Existiert kein Tray (z. B. Linux-Desktop ohne
 * Benachrichtigungsfeld), wird das Fenster beim Schließen NICHT versteckt —
 * die App würde sonst unsichtbar und ohne Tray-Menü unerreichbar weiterlaufen.
 * In dem Fall endet der Schließen-Klick wie üblich im echten Beenden.
 */
export function wireCloseToTray(win: BrowserWindow, isEnabled: () => boolean): void {
  win.on('close', (event) => {
    if (quitting || !isEnabled() || !hasTray()) return;
    event.preventDefault();
    win.hide();
  });
}

export function destroyTray(): void {
  if (!tray) return;
  try {
    tray.destroy();
  } catch { /* bereits weg */ }
  tray = null;
}
