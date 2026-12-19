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
  try {
    const icon = await app.getFileIcon(process.execPath, { size: 'small' });
    if (!icon.isEmpty()) return icon;
  } catch { /* fällt durch */ }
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
    tray = new Tray(await trayIcon());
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

/**
 * Verdrahtet das Close-to-Tray-Verhalten auf dem Hauptfenster.
 * Muss nach der Fenstererstellung aufgerufen werden.
 */
export function wireCloseToTray(win: BrowserWindow, isEnabled: () => boolean): void {
  win.on('close', (event) => {
    if (quitting || !isEnabled()) return;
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
