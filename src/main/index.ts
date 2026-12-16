import { app, BrowserWindow, Menu, shell } from 'electron';
import * as path from 'path';
import { registerIpc } from './api';
import { sessionManager } from './browser/sessionManager';
import { initServerManager, shutdownServers } from './server/serverManager';

const isDev = !!process.env.ELECTRON_RENDERER_URL;

function createWindow(): void {
  // Kein Standard-Menü (File/Edit/View/…) — die App führt sich selbst.
  // Tastenkürzel wie Kopieren/Einfügen in Textfeldern bleiben nativ erhalten.
  Menu.setApplicationMenu(null);

  const win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 600,
    title: 'MultiPublish',
    backgroundColor: '#0f1117',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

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

app.whenReady().then(() => {
  registerIpc();
  // Lokale API + MCP-Server gemäß den Einstellungen starten (falls aktiviert)
  initServerManager();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  // Browser-Kontexte sauber schließen, damit Profile konsistent bleiben
  void sessionManager.closeAll();
  // Lokale Server sauber stoppen (Ports freigeben)
  void shutdownServers();
});
