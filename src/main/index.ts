import { app, BrowserWindow, Menu, shell } from 'electron';
import * as path from 'path';
import { migrateLegacyUserData } from './userDataMigration';
import { destroyTray, initTray, wireCloseToTray } from './tray';
import { APP_USER_MODEL_ID, BRAND_NAME, brandingAssetPath } from './branding';

const isDev = !!process.env.ELECTRON_RENDERER_URL;

// Der Produktname steuert unter Windows den produktiven Standard-userData-Pfad.
app.setName(BRAND_NAME);
const hasExplicitUserDataDir = app.commandLine.hasSwitch('user-data-dir')
  || process.argv.some((arg) => arg === '--user-data-dir' || arg.startsWith('--user-data-dir='));
if (!app.isPackaged && !hasExplicitUserDataDir) {
  // Dev- und Testinstanzen (npm run dev, electron .) dürfen Stefans produktive
  // Daten unter %APPDATA%/Dandelion niemals vermischen. Dieser Pfad wird deshalb
  // gesetzt, bevor Storage, Migration oder Electron selbst userData auswerten.
  // Ein explizit übergebener --user-data-dir bleibt dagegen unangetastet, damit
  // isolierte UI-Tests weiterhin eigene temporäre Profile benutzen können.
  // Gepackte Installationen behalten bewusst %APPDATA%/Dandelion.
  app.setPath('userData', path.join(app.getPath('appData'), `${BRAND_NAME}-dev`));
}
if (process.platform === 'win32') app.setAppUserModelId(APP_USER_MODEL_ID);

// Wird in startApp mit dem echten Settings-Zugriff verdrahtet — bis dahin
// konservativ „kein Close-to-Tray", damit die Migration nie blockiert wird.
let closeToTrayCheck: () => boolean = () => false;

function createWindow(): void {
  // Kein Standard-Menü (File/Edit/View/…) — die App führt sich selbst.
  // Tastenkürzel wie Kopieren/Einfügen in Textfeldern bleiben nativ erhalten.
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 600,
    title: BRAND_NAME,
    icon: brandingAssetPath('icon-256.png'),
    backgroundColor: '#0f1117',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  wireCloseToTray(win, () => closeToTrayCheck());

  // Keine neuen Fenster aus dem Renderer — externe Links ins System-Browserfenster
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  // Das App-Fenster darf nicht wegnavigieren
  win.webContents.on('will-navigate', (event) => event.preventDefault());

  if (isDev) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL!);
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

let shutdownRuntime: (() => void) | null = null;

async function startApp(): Promise<void> {
  // KRITISCH: Die Migration muss vor dem ersten Import/ Zugriff des Storage-
  // Moduls laufen. Deshalb werden api/storage/server hier bewusst dynamisch
  // geladen statt oben statisch zu importieren.
  // Die Bestandsmigration gehört ausschließlich zur produktiven Installation.
  // In ungepackten Dev-Instanzen würde sie sonst Altbestände aus MultiPublish
  // in das bewusst getrennte Dandelion-dev-Profil kopieren — genau die
  // Datenvermischung, die die Dev-Trennung verhindern soll.
  if (app.isPackaged) migrateLegacyUserData();

  const [
    { registerIpc },
    { initServerManager, shutdownServers },
    { sessionManager },
    { scheduleStartupJobs, startTimedScheduler, stopTimedScheduler },
    { loadSettings },
  ] = await Promise.all([
    import('./api'),
    import('./server/serverManager'),
    import('./browser/sessionManager'),
    import('./startupScheduler'),
    import('./server/settings'),
  ]);

  closeToTrayCheck = () => {
    // Testbetrieb: UI-Tests müssen die App vollständig beenden können —
    // der Tray-Hintergrundbetrieb würde Fenster-Schließen sonst nur verstecken
    // und den Einzelinstanz-Schutz für Folgestarts blockieren.
    if (process.env.MF_DISABLE_TRAY === '1') return false;
    try {
      return loadSettings().closeToTray;
    } catch {
      return false;
    }
  };

  shutdownRuntime = () => {
    // Keine neuen zeitgesteuerten Läufe mehr während des Shutdowns auslösen
    stopTimedScheduler();
    destroyTray();
    // Browser-Kontexte sauber schließen, damit Profile konsistent bleiben
    void sessionManager.closeAll();
    // Lokale Server sauber stoppen (Ports freigeben)
    void shutdownServers();
  };

  registerIpc();
  // Lokale API + MCP-Server gemäß den Einstellungen starten (falls aktiviert)
  initServerManager();
  if (process.env.MF_DISABLE_TRAY !== '1') void initTray();
  createWindow();
  // Startup-Jobs erst nach Fenster/Server-Initialisierung verzögert einreihen;
  // die Timer-Engine plant daily/weekly/interval unabhängig davon exakt neu.
  scheduleStartupJobs();
  startTimedScheduler();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

// Einzelinstanz: Durch den Tray-Betrieb läuft die App oft unsichtbar weiter —
// ein erneuter Klick aufs Icon darf keine zweite Instanz mit zweiter
// Timer-Engine starten (sonst feuern Zeitplan-Jobs doppelt).
const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (!win.isVisible()) win.show();
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    startApp().catch((err) => {
      console.error('App-Start fehlgeschlagen:', err);
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  shutdownRuntime?.();
});
