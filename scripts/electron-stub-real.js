/** Electron-Stub, der den ECHTEN userData-Pfad nutzt (für Live-Tests mit echten Profilen) */
const path = require('path');
const os = require('os');
module.exports = {
  app: {
    getPath: (name) => {
      if (name === 'userData') return path.join(os.homedir(), 'AppData', 'Roaming', 'MultiPublish');
      return os.tmpdir();
    },
  },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: () => undefined },
  shell: { openPath: async () => '', openExternal: async () => undefined },
};
