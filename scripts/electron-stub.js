/** Minimaler Electron-Stub für Node-Tests der Flow-Engine (esbuild --alias) */
module.exports = {
  app: {
    getPath: (name) => {
      const path = require('path');
      const os = require('os');
      if (name === 'userData') return process.env.MF_TEST_USERDATA || path.join(os.tmpdir(), 'mf-test-userdata');
      return os.tmpdir();
    },
  },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: {},
  ipcMain: { handle: () => undefined },
  shell: { openPath: async () => '', openExternal: async () => undefined },
};
