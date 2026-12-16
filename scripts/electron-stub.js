/** Minimaler Electron-Stub für Node-Tests der Flow-Engine (esbuild --alias) */
const loginItemState = { openAtLogin: false };
module.exports = {
  app: {
    getPath: (name) => {
      const path = require('path');
      const os = require('os');
      if (name === 'userData') return process.env.MF_TEST_USERDATA || path.join(os.tmpdir(), 'mf-test-userdata');
      if (name === 'appData') return process.env.MF_TEST_APPDATA || path.join(os.tmpdir(), 'mf-test-appdata');
      return os.tmpdir();
    },
    getLoginItemSettings: () => ({ ...loginItemState }),
    setLoginItemSettings: (settings) => {
      loginItemState.openAtLogin = settings.openAtLogin === true;
    },
  },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: () => undefined },
  shell: { openPath: async () => '', openExternal: async () => undefined },
};
