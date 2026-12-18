/** Minimaler Electron-Stub für Node-Tests der Flow-Engine (esbuild --alias) */
const loginItemState = { openAtLogin: false };
// Tests koennen Dialog-Antworten ueber __setDialog vorab festlegen.
// Standardmaessig brechen beide Dialoge ab (cancelled), wie ein weggeklickter Dialog.
const dialogState = { saveFilePath: null, openFilePaths: null };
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
  dialog: {
    showSaveDialog: async (_win, _opts) =>
      dialogState.saveFilePath
        ? { canceled: false, filePath: dialogState.saveFilePath }
        : { canceled: true, filePath: undefined },
    showOpenDialog: async (_win, _opts) =>
      dialogState.openFilePaths && dialogState.openFilePaths.length > 0
        ? { canceled: false, filePaths: [...dialogState.openFilePaths] }
        : { canceled: true, filePaths: [] },
  },
  /** Test-Hilfe: Dialog-Antworten setzen (null = Nutzer bricht ab) */
  __setDialog: (patch) => Object.assign(dialogState, patch),
  ipcMain: { handle: () => undefined },
  shell: { openPath: async () => '', openExternal: async () => undefined },
};
