"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// scripts/electron-stub.js
var require_electron_stub = __commonJS({
  "scripts/electron-stub.js"(exports2, module2) {
    "use strict";
    var loginItemState = { openAtLogin: false };
    var dialogState = { saveFilePath: null, openFilePaths: null };
    module2.exports = {
      app: {
        getPath: (name) => {
          const path3 = require("path");
          const os3 = require("os");
          if (name === "userData") return process.env.MF_TEST_USERDATA || path3.join(os3.tmpdir(), "mf-test-userdata");
          if (name === "appData") return process.env.MF_TEST_APPDATA || path3.join(os3.tmpdir(), "mf-test-appdata");
          return os3.tmpdir();
        },
        getLoginItemSettings: () => ({ ...loginItemState }),
        setLoginItemSettings: (settings) => {
          loginItemState.openAtLogin = settings.openAtLogin === true;
        }
      },
      BrowserWindow: { getAllWindows: () => [] },
      dialog: {
        showSaveDialog: async (_win, _opts) => dialogState.saveFilePath ? { canceled: false, filePath: dialogState.saveFilePath } : { canceled: true, filePath: void 0 },
        showOpenDialog: async (_win, _opts) => dialogState.openFilePaths && dialogState.openFilePaths.length > 0 ? { canceled: false, filePaths: [...dialogState.openFilePaths] } : { canceled: true, filePaths: [] }
      },
      /** Test-Hilfe: Dialog-Antworten setzen (null = Nutzer bricht ab) */
      __setDialog: (patch) => Object.assign(dialogState, patch),
      ipcMain: { handle: () => void 0 },
      shell: { openPath: async () => "", openExternal: async () => void 0 }
    };
  }
});

// scripts/test-autostart.ts
var fs2 = __toESM(require("fs"));
var os2 = __toESM(require("os"));
var path2 = __toESM(require("path"));

// src/main/autostart.ts
var import_electron = __toESM(require_electron_stub());
var fs = __toESM(require("fs"));
var os = __toESM(require("os"));
var path = __toESM(require("path"));
var LINUX_DESKTOP_FILE_NAME = "dandelion.desktop";
function unavailable() {
  return { available: false, openAtLogin: false };
}
function defaultLinuxAutostartDir() {
  const xdgConfig = process.env.XDG_CONFIG_HOME;
  const base = xdgConfig && xdgConfig.trim().length > 0 ? xdgConfig : path.join(os.homedir(), ".config");
  return path.join(base, "autostart");
}
function linuxDesktopFilePath(env) {
  return path.join(env.autostartDir ?? defaultLinuxAutostartDir(), LINUX_DESKTOP_FILE_NAME);
}
function linuxExecutablePath(env) {
  if (env.executablePath) return env.executablePath;
  const appImage = process.env.APPIMAGE;
  if (appImage && appImage.trim().length > 0) return appImage;
  return process.execPath;
}
function quoteDesktopExec(executablePath) {
  return `"${executablePath.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
function linuxDesktopFileContent(env) {
  return [
    "[Desktop Entry]",
    "Type=Application",
    "Version=1.0",
    "Name=Dandelion",
    "Comment=Publish once. Spread everywhere.",
    `Exec=${quoteDesktopExec(linuxExecutablePath(env))}`,
    "Terminal=false",
    "Categories=Utility;",
    "X-GNOME-Autostart-enabled=true",
    ""
  ].join("\n");
}
function getLinuxAutostartStatus(env) {
  try {
    return { available: true, openAtLogin: fs.existsSync(linuxDesktopFilePath(env)) };
  } catch (err) {
    return {
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
function setLinuxAutostartEnabled(enabled, env) {
  try {
    const file = linuxDesktopFilePath(env);
    if (enabled) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, linuxDesktopFileContent(env), "utf-8");
    } else if (fs.existsSync(file)) {
      fs.rmSync(file, { force: true });
    }
    return getLinuxAutostartStatus(env);
  } catch (err) {
    return {
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
function withPlatform(status, platform) {
  return { ...status, platform };
}
function getAutostartStatus(provider = import_electron.app, platform = process.platform, linuxEnv = {}) {
  if (platform === "linux") return withPlatform(getLinuxAutostartStatus(linuxEnv), platform);
  if (platform !== "win32") return withPlatform(unavailable(), platform);
  try {
    return withPlatform({ available: true, openAtLogin: provider.getLoginItemSettings().openAtLogin === true }, platform);
  } catch (err) {
    return withPlatform({
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err)
    }, platform);
  }
}
function setAutostartEnabled(enabled, provider = import_electron.app, platform = process.platform, linuxEnv = {}) {
  if (platform === "linux") return withPlatform(setLinuxAutostartEnabled(enabled, linuxEnv), platform);
  if (platform !== "win32") return withPlatform(unavailable(), platform);
  try {
    provider.setLoginItemSettings({ openAtLogin: enabled });
    return getAutostartStatus(provider, platform);
  } catch (err) {
    return withPlatform({
      available: true,
      openAtLogin: false,
      error: err instanceof Error ? err.message : String(err)
    }, platform);
  }
}

// scripts/test-autostart.ts
var passed = 0;
var failed = 0;
function expect(condition, name) {
  if (condition) {
    passed++;
    console.log(`  \u2713 ${name}`);
  } else {
    failed++;
    console.log(`  \u2717 ${name}`);
  }
}
function makeProvider(initial = false) {
  const state = { openAtLogin: initial };
  return {
    state,
    getLoginItemSettings: () => ({ openAtLogin: state.openAtLogin }),
    setLoginItemSettings: (settings) => {
      state.openAtLogin = settings.openAtLogin === true;
    }
  };
}
async function main() {
  console.log("=== Autostart-Plattformtest (Windows / Linux-XDG / unbekannt) ===\n");
  const root = fs2.mkdtempSync(path2.join(os2.tmpdir(), "dandelion-autostart-"));
  try {
    console.log("--- Windows-Pfad (Login-Item-API) ---");
    const provider = makeProvider();
    const winInitial = getAutostartStatus(provider, "win32");
    expect(winInitial.available === true && winInitial.openAtLogin === false, "Windows: Startzustand verf\xFCgbar/aus");
    expect(winInitial.platform === "win32", "Windows: platform-Feld wird gesetzt");
    const winOn = setAutostartEnabled(true, provider, "win32");
    expect(winOn.openAtLogin === true && provider.state.openAtLogin === true, "Windows: Aktivierung schreibt in den Provider");
    const winOff = setAutostartEnabled(false, provider, "win32");
    expect(winOff.openAtLogin === false && provider.state.openAtLogin === false, "Windows: Deaktivierung schreibt in den Provider");
    const throwingProvider = {
      getLoginItemSettings: () => ({ openAtLogin: false }),
      setLoginItemSettings: () => {
        throw new Error("Registry gesperrt");
      }
    };
    const winError = setAutostartEnabled(true, throwingProvider, "win32");
    expect(winError.available === true && typeof winError.error === "string" && winError.error.includes("Registry"), "Windows: Provider-Fehler landet im error-Feld statt zu crashen");
    console.log("\n--- Linux-Pfad (XDG-Autostart) ---");
    const autostartDir = path2.join(root, "xdg-autostart");
    const linuxEnv = { autostartDir, executablePath: "/opt/Dandelion/dandelion" };
    const desktopFile = path2.join(autostartDir, "dandelion.desktop");
    const linuxInitial = getAutostartStatus(makeProvider(), "linux", linuxEnv);
    expect(linuxInitial.available === true && linuxInitial.openAtLogin === false, "Linux: ohne desktop-Datei verf\xFCgbar/aus");
    expect(linuxInitial.platform === "linux", "Linux: platform-Feld wird gesetzt");
    expect(!fs2.existsSync(autostartDir), "Linux: reiner Status legt kein Verzeichnis an");
    const linuxOn = setAutostartEnabled(true, makeProvider(), "linux", linuxEnv);
    expect(linuxOn.available === true && linuxOn.openAtLogin === true, "Linux: Aktivierung meldet openAtLogin=true");
    expect(fs2.existsSync(desktopFile), "Linux: dandelion.desktop wurde geschrieben");
    const content = fs2.readFileSync(desktopFile, "utf-8");
    expect(content.includes("[Desktop Entry]") && content.includes("Type=Application"), "Linux: desktop-Datei hat g\xFCltigen Kopf");
    expect(content.includes("Name=Dandelion"), "Linux: desktop-Datei tr\xE4gt den Markennamen");
    expect(content.includes('Exec="/opt/Dandelion/dandelion"'), "Linux: Exec-Zeile nutzt den injizierten Pfad (gequotet)");
    expect(content.includes("X-GNOME-Autostart-enabled=true"), "Linux: GNOME-Autostart-Flag gesetzt");
    expect(content.includes("Terminal=false"), "Linux: kein Terminal-Fenster");
    const linuxReread = getAutostartStatus(makeProvider(), "linux", linuxEnv);
    expect(linuxReread.openAtLogin === true, "Linux: Status liest Existenz der desktop-Datei erneut");
    const linuxOnAgain = setAutostartEnabled(true, makeProvider(), "linux", linuxEnv);
    expect(linuxOnAgain.openAtLogin === true && fs2.existsSync(desktopFile), "Linux: erneutes Aktivieren ist idempotent");
    const linuxOff = setAutostartEnabled(false, makeProvider(), "linux", linuxEnv);
    expect(linuxOff.openAtLogin === false && !fs2.existsSync(desktopFile), "Linux: Deaktivierung entfernt die desktop-Datei");
    const linuxOffAgain = setAutostartEnabled(false, makeProvider(), "linux", linuxEnv);
    expect(linuxOffAgain.openAtLogin === false && linuxOffAgain.error === void 0, "Linux: erneutes Deaktivieren ohne Datei ist kein Fehler");
    const appImageEnv = { autostartDir };
    const savedAppImage = process.env.APPIMAGE;
    process.env.APPIMAGE = "/home/user/Apps/Dandelion.AppImage";
    try {
      setAutostartEnabled(true, makeProvider(), "linux", appImageEnv);
      const appImageContent = fs2.readFileSync(desktopFile, "utf-8");
      expect(appImageContent.includes('Exec="/home/user/Apps/Dandelion.AppImage"'), "Linux: APPIMAGE hat Vorrang vor dem fl\xFCchtigen Mountpoint-execPath");
    } finally {
      if (savedAppImage === void 0) delete process.env.APPIMAGE;
      else process.env.APPIMAGE = savedAppImage;
    }
    const quotingEnv = { autostartDir, executablePath: '/opt/My Apps/dan"delion' };
    setAutostartEnabled(true, makeProvider(), "linux", quotingEnv);
    const quoted = fs2.readFileSync(desktopFile, "utf-8");
    expect(quoted.includes('Exec="/opt/My Apps/dan\\"delion"'), "Linux: Exec-Zeile escaped Anf\xFChrungszeichen XDG-konform");
    setAutostartEnabled(false, makeProvider(), "linux", quotingEnv);
    const blocker = path2.join(root, "blocker-file");
    fs2.writeFileSync(blocker, "bin keine verzeichnis");
    const brokenEnv = { autostartDir: path2.join(blocker, "unm\xF6glich"), executablePath: "/x" };
    const linuxError = setAutostartEnabled(true, makeProvider(), "linux", brokenEnv);
    expect(linuxError.available === true && typeof linuxError.error === "string", "Linux: Schreibfehler landet im error-Feld statt zu crashen");
    expect(linuxError.openAtLogin === false, "Linux: fehlgeschlagene Aktivierung meldet openAtLogin=false");
    console.log("\n--- Unbekannte Plattformen ---");
    for (const platform of ["darwin", "freebsd"]) {
      const status = getAutostartStatus(makeProvider(), platform);
      expect(status.available === false && status.openAtLogin === false && status.error === void 0, `${platform}: sauber nicht verf\xFCgbar`);
      const setResult = setAutostartEnabled(true, makeProvider(), platform);
      expect(setResult.available === false && setResult.openAtLogin === false, `${platform}: Aktivierung ist ein sauberer no-op`);
    }
  } finally {
    fs2.rmSync(root, { recursive: true, force: true });
  }
  console.log(`
=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}
main().catch((err) => {
  console.error("Autostart-Test abgest\xFCrzt:", err);
  process.exit(1);
});
