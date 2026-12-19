"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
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
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// scripts/electron-stub.js
var require_electron_stub = __commonJS({
  "scripts/electron-stub.js"(exports2, module2) {
    "use strict";
    var loginItemState = { openAtLogin: false };
    var dialogState = { saveFilePath: null, openFilePaths: null };
    module2.exports = {
      app: {
        getPath: (name) => {
          const path8 = require("path");
          const os3 = require("os");
          if (name === "userData") return process.env.MF_TEST_USERDATA || path8.join(os3.tmpdir(), "mf-test-userdata");
          if (name === "appData") return process.env.MF_TEST_APPDATA || path8.join(os3.tmpdir(), "mf-test-appdata");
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

// src/shared/types.ts
var BUILT_IN_LANGUAGE_CODES, DEFAULT_NOTIFICATION_SETTINGS, DEFAULT_SETTINGS, CREATION_EXPORT_FORMAT, LEGACY_CREATION_EXPORT_FORMATS, CREATION_EXPORT_VERSION, CREATION_EXPORT_EXTENSION;
var init_types = __esm({
  "src/shared/types.ts"() {
    "use strict";
    BUILT_IN_LANGUAGE_CODES = [
      "de",
      "en",
      "es",
      "fr",
      "it",
      "pt",
      "nl",
      "pl",
      "cs",
      "sk",
      "tr",
      "ru",
      "uk",
      "zh-CN",
      "ja",
      "ko",
      "sv",
      "da",
      "fi",
      "el"
    ];
    DEFAULT_NOTIFICATION_SETTINGS = {
      onFailure: true,
      onSuccess: false,
      telegram: { enabled: false, botToken: "", chatId: "" },
      ntfy: { enabled: false, server: "https://ntfy.sh", topic: "" },
      discord: { enabled: false, webhookUrl: "" },
      custom: { enabled: false, url: "", method: "POST" }
    };
    DEFAULT_SETTINGS = {
      apiEnabled: false,
      apiKey: "",
      apiPort: 4173,
      mcpEnabled: false,
      mcpPort: 4174,
      headless: false,
      closeToTray: true,
      notifications: DEFAULT_NOTIFICATION_SETTINGS
    };
    CREATION_EXPORT_FORMAT = "dandelion-export";
    LEGACY_CREATION_EXPORT_FORMATS = ["multipublish-export"];
    CREATION_EXPORT_VERSION = 1;
    CREATION_EXPORT_EXTENSION = ".dandelion.json";
  }
});

// src/main/storage.ts
var storage_exports = {};
__export(storage_exports, {
  Storage: () => Storage,
  newId: () => newId,
  storage: () => storage
});
function newId() {
  return (0, import_crypto.randomUUID)();
}
var import_electron, fs, path, import_crypto, Storage, storage;
var init_storage = __esm({
  "src/main/storage.ts"() {
    "use strict";
    import_electron = __toESM(require_electron_stub());
    fs = __toESM(require("fs"));
    path = __toESM(require("path"));
    import_crypto = require("crypto");
    init_types();
    Storage = class {
      root;
      dataDir;
      datasetsDir;
      profilesDir;
      languagesDir;
      constructor() {
        this.root = import_electron.app.getPath("userData");
        this.dataDir = path.join(this.root, "data");
        this.datasetsDir = path.join(this.root, "datasets");
        this.profilesDir = path.join(this.root, "profiles");
        this.languagesDir = path.join(this.root, "languages");
        for (const d of [this.dataDir, this.datasetsDir, this.profilesDir, this.languagesDir]) {
          fs.mkdirSync(d, { recursive: true });
        }
      }
      readJson(file, fallback) {
        try {
          if (!fs.existsSync(file)) return fallback;
          return JSON.parse(fs.readFileSync(file, "utf-8"));
        } catch (err) {
          const backup = file + ".broken-" + Date.now();
          try {
            fs.copyFileSync(file, backup);
          } catch {
          }
          console.error("Korrupte JSON-Datei, Backup nach", backup, err);
          return fallback;
        }
      }
      writeJson(file, data) {
        const tmp = file + ".tmp";
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
        fs.renameSync(tmp, file);
      }
      // ---- Sites -------------------------------------------------------------
      get sitesFile() {
        return path.join(this.dataDir, "sites.json");
      }
      listSites() {
        return this.readJson(this.sitesFile, []);
      }
      getSite(id) {
        return this.listSites().find((s) => s.id === id);
      }
      saveSite(site) {
        const sites = this.listSites();
        const i = sites.findIndex((s) => s.id === site.id);
        if (i >= 0) sites[i] = site;
        else sites.push(site);
        this.writeJson(this.sitesFile, sites);
        return site;
      }
      deleteSite(id) {
        this.writeJson(this.sitesFile, this.listSites().filter((s) => s.id !== id));
        if (fs.existsSync(this.loginsFile)) {
          this.writeJson(this.loginsFile, this.listLogins().filter((login) => login.siteId !== id));
        }
        const profile = this.profileDir(id);
        if (fs.existsSync(profile)) fs.rmSync(profile, { recursive: true, force: true });
      }
      profileDir(siteId) {
        return path.join(this.profilesDir, siteId);
      }
      // ---- Logins ------------------------------------------------------------
      get loginsFile() {
        return path.join(this.dataDir, "logins.json");
      }
      /**
       * Liest alle Logins und führt beim ersten Kontakt die Alt-Migration durch:
       * Jede bereits vorhandene Seite erhält einen „Standard-Login“, der explizit
       * auf das frühere flache Profil profiles/<siteId> zeigt. Das Verzeichnis wird
       * bewusst nicht verschoben, weil Chrome sonst die bestehende Session verliert.
       */
      listLogins() {
        const hadFile = fs.existsSync(this.loginsFile);
        const logins = this.readJson(this.loginsFile, []);
        if (hadFile) return logins;
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const migrated = this.listSites().map((site) => ({
          id: (0, import_crypto.randomUUID)(),
          siteId: site.id,
          name: "Standard-Login",
          createdAt: now,
          profilePath: site.id,
          isDefault: true
        }));
        this.writeJson(this.loginsFile, migrated);
        return migrated;
      }
      listLoginsForSite(siteId) {
        return this.listLogins().filter((login) => login.siteId === siteId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      }
      getLogin(id) {
        return this.listLogins().find((login) => login.id === id);
      }
      saveLogin(login) {
        const all = this.listLogins();
        const i = all.findIndex((entry) => entry.id === login.id);
        if (i >= 0) all[i] = login;
        else all.push(login);
        this.writeJson(this.loginsFile, all);
        return login;
      }
      /**
       * Stellt den Standard-Login einer Seite sicher. Neben der Alt-Migration deckt
       * das auch Sites ab, die intern direkt über storage.saveSite entstanden sind.
       * Neu erzeugte Logins nutzen den verschachtelten Standard-Pfad.
       */
      ensureDefaultLogin(siteId) {
        const site = this.getSite(siteId);
        if (!site) return void 0;
        const existing = this.listLoginsForSite(siteId);
        if (existing.length > 0) return existing.find((login2) => login2.isDefault) ?? existing[0];
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const login = {
          id: (0, import_crypto.randomUUID)(),
          siteId,
          name: "Standard-Login",
          createdAt: now,
          isDefault: true
        };
        const all = this.listLogins();
        all.push(login);
        this.writeJson(this.loginsFile, all);
        return login;
      }
      getDefaultLogin(siteId) {
        return this.ensureDefaultLogin(siteId);
      }
      resolveLogin(siteId, loginId) {
        if (loginId) {
          const login = this.getLogin(loginId);
          return login && login.siteId === siteId ? login : void 0;
        }
        return this.getDefaultLogin(siteId);
      }
      touchLogin(id) {
        const login = this.getLogin(id);
        if (!login) return;
        login.lastUsedAt = (/* @__PURE__ */ new Date()).toISOString();
        this.saveLogin(login);
      }
      /** Physisches Profil-Verzeichnis eines Logins, traversal-sicher aufgelöst. */
      loginProfileDir(login) {
        const relative = login.profilePath ?? `${login.siteId}/${login.id}`;
        if (path.isAbsolute(relative)) throw new Error("Ung\xFCltiger Profil-Pfad");
        const normalized = path.normalize(relative);
        if (normalized === ".." || normalized.startsWith(`..${path.sep}`)) {
          throw new Error("Ung\xFCltiger Profil-Pfad");
        }
        const root = path.resolve(this.profilesDir);
        const resolved = path.resolve(root, normalized);
        if (resolved !== root && !resolved.startsWith(root + path.sep)) {
          throw new Error("Ung\xFCltiger Profil-Pfad");
        }
        return resolved;
      }
      /**
       * Löscht Login-Datensatz und Profil. Beim migrierten flachen Standard-Profil
       * darf nicht einfach profiles/<siteId> rekursiv entfernt werden, weil dort
       * inzwischen auch die Unterordner anderer Logins liegen können.
       */
      deleteLogin(id) {
        const all = this.listLogins();
        const login = all.find((entry) => entry.id === id);
        if (!login) return;
        const remaining = all.filter((entry) => entry.id !== id);
        if (login.isDefault) {
          const candidates = remaining.filter((entry) => entry.siteId === login.siteId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          if (candidates[0]) candidates[0].isDefault = true;
        }
        this.writeJson(this.loginsFile, remaining);
        try {
          const profile = this.loginProfileDir(login);
          const siteRoot = path.resolve(this.profileDir(login.siteId));
          if (!fs.existsSync(profile)) return;
          if (path.resolve(profile) !== siteRoot) {
            fs.rmSync(profile, { recursive: true, force: true });
            return;
          }
          const preserve = new Set(
            remaining.filter((entry) => entry.siteId === login.siteId).map((entry) => {
              try {
                return path.basename(this.loginProfileDir(entry));
              } catch {
                return "";
              }
            })
          );
          for (const entry of fs.readdirSync(siteRoot)) {
            if (preserve.has(entry)) continue;
            fs.rmSync(path.join(siteRoot, entry), { recursive: true, force: true });
          }
        } catch (err) {
          console.error("Login-Profil konnte nicht vollst\xE4ndig gel\xF6scht werden:", err);
        }
      }
      // ---- Formulare (Vorlagen) ----------------------------------------------
      get formsFile() {
        return path.join(this.dataDir, "forms.json");
      }
      listForms() {
        const forms = this.readJson(this.formsFile, []);
        if (forms.length === 0) {
          const datasets = this.listDatasets();
          const needsMigration = datasets.length > 0 && datasets.some((d) => !d.formId);
          if (needsMigration) {
            const standard = this.createStandardForm();
            for (const ds of datasets) {
              if (!ds.formId) {
                ds.formId = standard.id;
                this.saveDataset(ds);
              }
            }
            return [standard];
          }
        }
        return forms;
      }
      /** Das Standard-Formular mit allen Standardfeldern (für Migration und als Startpunkt) */
      createStandardForm() {
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const form = {
          id: (0, import_crypto.randomUUID)(),
          name: "Standard-Formular",
          description: "Alle Felder \u2014 gut als Startpunkt zum Anpassen",
          fields: [
            { key: "title", kind: "text", label: "Titel", required: true },
            { key: "shortDescription", kind: "text", label: "Kurzbeschreibung" },
            { key: "description", kind: "longtext", label: "Beschreibung" },
            { key: "tags", kind: "tags", label: "Tags" },
            { key: "images", kind: "images", label: "Bilder" },
            { key: "files", kind: "files", label: "Dateien (STL, 3MF, G-Code)" }
          ],
          createdAt: now,
          updatedAt: now
        };
        this.saveForm(form);
        return form;
      }
      getForm(id) {
        return this.listForms().find((f) => f.id === id);
      }
      saveForm(form) {
        const all = this.readJson(this.formsFile, []);
        const i = all.findIndex((f) => f.id === form.id);
        form.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        if (i >= 0) all[i] = form;
        else all.push(form);
        this.writeJson(this.formsFile, all);
        return form;
      }
      deleteForm(id) {
        const forms = this.readJson(this.formsFile, []);
        this.writeJson(this.formsFile, forms.filter((f) => f.id !== id));
      }
      // ---- Datasets ----------------------------------------------------------
      get datasetsFile() {
        return path.join(this.dataDir, "datasets.json");
      }
      listDatasets() {
        return this.readJson(this.datasetsFile, []);
      }
      getDataset(id) {
        return this.listDatasets().find((d) => d.id === id);
      }
      saveDataset(ds) {
        const all = this.listDatasets();
        const i = all.findIndex((d) => d.id === ds.id);
        ds.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        if (i >= 0) all[i] = ds;
        else all.push(ds);
        this.writeJson(this.datasetsFile, all);
        return ds;
      }
      deleteDataset(id) {
        this.writeJson(this.datasetsFile, this.listDatasets().filter((d) => d.id !== id));
        const dir = this.datasetDirSafe(id);
        if (dir && fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
      }
      /** IDs müssen UUID-artig sein — sonst wird nichts angelegt (Traversal-Schutz) */
      assertValidId(id) {
        if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
          throw new Error("Ung\xFCltige ID");
        }
      }
      datasetDirSafe(id) {
        try {
          this.assertValidId(id);
          return path.join(this.datasetsDir, id);
        } catch {
          return null;
        }
      }
      datasetDir(id) {
        this.assertValidId(id);
        const dir = path.join(this.datasetsDir, id);
        fs.mkdirSync(dir, { recursive: true });
        return dir;
      }
      /** Kopiert eine externe Datei in den Dataset-Ordner, gibt den neuen Dateinamen zurück */
      importFileIntoDataset(datasetId, sourcePath) {
        const dir = this.datasetDir(datasetId);
        const base = path.basename(sourcePath);
        let target = base;
        let n = 1;
        while (fs.existsSync(path.join(dir, target))) {
          const ext = path.extname(base);
          target = `${path.basename(base, ext)}-${n++}${ext}`;
        }
        fs.copyFileSync(sourcePath, path.join(dir, target));
        return target;
      }
      /** Dateinamen werden flach im Dataset-Ordner gespeichert — keine Pfadbestandteile erlaubt */
      assertPlainFileName(file) {
        if (!file || file !== path.basename(file) || file.startsWith(".")) {
          throw new Error("Ung\xFCltiger Dateiname");
        }
      }
      removeFileFromDataset(datasetId, file) {
        this.assertPlainFileName(file);
        const p = path.join(this.datasetDir(datasetId), file);
        if (fs.existsSync(p)) fs.rmSync(p, { force: true });
      }
      datasetFilePath(datasetId, file) {
        this.assertPlainFileName(file);
        return path.join(this.datasetDir(datasetId), file);
      }
      // ---- Eigene Sprachpakete -----------------------------------------------
      /** Sprachcodes werden zugleich Dateinamen — deshalb streng und traversal-sicher validieren. */
      assertValidLanguageCode(code) {
        const normalized = code.trim().toLowerCase();
        if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized) || normalized.length > 64) {
          throw new Error("Ung\xFCltiger Sprachcode");
        }
        return normalized;
      }
      normalizeLanguagePackage(input) {
        if (!input || typeof input !== "object") throw new Error("Ung\xFCltiges Sprachpaket");
        const name = typeof input.name === "string" ? input.name.trim() : "";
        if (!name || name.length > 100) throw new Error("Ung\xFCltiger Sprachname");
        const code = this.assertValidLanguageCode(typeof input.code === "string" ? input.code : "");
        if (BUILT_IN_LANGUAGE_CODES.some((builtIn) => builtIn.toLowerCase() === code)) {
          throw new Error("Eingebaute Sprachcodes k\xF6nnen nicht \xFCberschrieben werden");
        }
        if (!input.keys || typeof input.keys !== "object" || Array.isArray(input.keys)) {
          throw new Error("Ung\xFCltige \xDCbersetzungsliste");
        }
        const keys = {};
        for (const [key, value] of Object.entries(input.keys)) {
          if (typeof key !== "string" || key.length > 160 || typeof value !== "string") {
            throw new Error("Ung\xFCltige \xDCbersetzungsliste");
          }
          keys[key] = value;
        }
        return { name, code, keys };
      }
      languageFile(code) {
        return path.join(this.languagesDir, `${this.assertValidLanguageCode(code)}.json`);
      }
      listCustomLanguages() {
        if (!fs.existsSync(this.languagesDir)) return [];
        const result = [];
        for (const file of fs.readdirSync(this.languagesDir)) {
          if (!file.endsWith(".json")) continue;
          const fullPath = path.join(this.languagesDir, file);
          try {
            const parsed = JSON.parse(fs.readFileSync(fullPath, "utf-8"));
            const normalized = this.normalizeLanguagePackage(parsed);
            if (path.basename(file, ".json") !== normalized.code) {
              console.error("Sprachpaket ignoriert (Dateiname/Code passen nicht zusammen):", file);
              continue;
            }
            result.push(normalized);
          } catch (err) {
            console.error("Sprachpaket konnte nicht gelesen werden:", file, err);
          }
        }
        return result.sort((a, b) => a.name.localeCompare(b.name, "de") || a.code.localeCompare(b.code));
      }
      saveCustomLanguage(language) {
        const normalized = this.normalizeLanguagePackage(language);
        this.writeJson(this.languageFile(normalized.code), normalized);
        return normalized;
      }
      deleteCustomLanguage(code) {
        const file = this.languageFile(code);
        if (fs.existsSync(file)) fs.rmSync(file, { force: true });
      }
      // ---- Runs --------------------------------------------------------------
      get runsFile() {
        return path.join(this.dataDir, "runs.json");
      }
      listRuns() {
        return this.readJson(this.runsFile, []);
      }
      saveRun(run) {
        const all = this.listRuns();
        const i = all.findIndex((r) => r.id === run.id);
        if (i >= 0) all[i] = run;
        else all.unshift(run);
        this.writeJson(this.runsFile, all.slice(0, 500));
        return run;
      }
      deleteRun(id) {
        this.writeJson(this.runsFile, this.listRuns().filter((r) => r.id !== id));
      }
    };
    storage = new Storage();
  }
});

// src/main/server/settings.ts
var settings_exports = {};
__export(settings_exports, {
  loadSettings: () => loadSettings,
  onSettingsChanged: () => onSettingsChanged,
  regenerateApiKey: () => regenerateApiKey,
  saveSettings: () => saveSettings,
  updateSettings: () => updateSettings
});
function settingsFile() {
  return path2.join(storage.dataDir, "settings.json");
}
function sanitizePort(value, fallback) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) return fallback;
  return n;
}
function asString(value, fallback) {
  return typeof value === "string" ? value : fallback;
}
function normalizeHeaders(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return void 0;
  const headers = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof key === "string" && key.trim() && typeof value === "string") {
      headers[key.trim()] = value;
    }
  }
  return Object.keys(headers).length > 0 ? headers : void 0;
}
function normalizeNotifications(raw) {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const telegram = r.telegram && typeof r.telegram === "object" ? r.telegram : void 0;
  const ntfy = r.ntfy && typeof r.ntfy === "object" ? r.ntfy : void 0;
  const discord = r.discord && typeof r.discord === "object" ? r.discord : void 0;
  const custom = r.custom && typeof r.custom === "object" ? r.custom : void 0;
  return {
    onFailure: r.onFailure !== false,
    onSuccess: r.onSuccess === true,
    telegram: {
      enabled: telegram?.enabled === true,
      botToken: asString(telegram?.botToken, ""),
      chatId: asString(telegram?.chatId, "")
    },
    ntfy: {
      enabled: ntfy?.enabled === true,
      server: asString(ntfy?.server, DEFAULT_NOTIFICATION_SETTINGS.ntfy.server) || DEFAULT_NOTIFICATION_SETTINGS.ntfy.server,
      topic: asString(ntfy?.topic, ""),
      token: typeof ntfy?.token === "string" && ntfy.token ? ntfy.token : void 0
    },
    discord: {
      enabled: discord?.enabled === true,
      webhookUrl: asString(discord?.webhookUrl, "")
    },
    custom: {
      enabled: custom?.enabled === true,
      url: asString(custom?.url, ""),
      method: custom?.method === "PUT" ? "PUT" : "POST",
      headers: normalizeHeaders(custom?.headers),
      bodyTemplate: typeof custom?.bodyTemplate === "string" && custom.bodyTemplate ? custom.bodyTemplate : void 0,
      loginSiteId: typeof custom?.loginSiteId === "string" && custom.loginSiteId ? custom.loginSiteId : void 0,
      loginId: typeof custom?.loginId === "string" && custom.loginId ? custom.loginId : void 0
    }
  };
}
function normalize2(raw) {
  const r = raw ?? {};
  return {
    apiEnabled: r.apiEnabled === true,
    apiKey: typeof r.apiKey === "string" ? r.apiKey : "",
    apiPort: sanitizePort(r.apiPort, DEFAULT_SETTINGS.apiPort),
    mcpEnabled: r.mcpEnabled === true,
    mcpPort: sanitizePort(r.mcpPort, DEFAULT_SETTINGS.mcpPort),
    headless: r.headless === true,
    closeToTray: r.closeToTray !== false,
    notifications: normalizeNotifications(r.notifications)
  };
}
function loadSettings() {
  try {
    const file = settingsFile();
    if (!fs2.existsSync(file)) return normalize2({});
    const raw = JSON.parse(fs2.readFileSync(file, "utf-8"));
    return normalize2(raw);
  } catch (err) {
    console.error("settings.json konnte nicht gelesen werden, verwende Standardwerte:", err);
    return normalize2({});
  }
}
function saveSettings(settings) {
  const file = settingsFile();
  const tmp = file + ".tmp";
  fs2.writeFileSync(tmp, JSON.stringify(settings, null, 2), "utf-8");
  fs2.renameSync(tmp, file);
  return settings;
}
function onSettingsChanged(listener) {
  listeners.push(listener);
}
function notifySettingsChanged(settings) {
  for (const listener of listeners) {
    try {
      listener(settings);
    } catch (err) {
      console.error("Fehler in Einstellungs-Listener:", err);
    }
  }
}
function updateSettings(patch) {
  const current = loadSettings();
  const mergedNotifications = patch.notifications ? {
    ...current.notifications,
    ...patch.notifications,
    telegram: { ...current.notifications.telegram, ...patch.notifications.telegram },
    ntfy: { ...current.notifications.ntfy, ...patch.notifications.ntfy },
    discord: { ...current.notifications.discord, ...patch.notifications.discord },
    custom: { ...current.notifications.custom, ...patch.notifications.custom }
  } : current.notifications;
  const next = normalize2({ ...current, ...patch, notifications: mergedNotifications });
  if (patch.apiPort !== void 0 && sanitizePort(patch.apiPort, -1) === -1) {
    throw new Error("Ung\xFCltiger API-Port (erlaubt: 1024\u201365535)");
  }
  if (patch.mcpPort !== void 0 && sanitizePort(patch.mcpPort, -1) === -1) {
    throw new Error("Ung\xFCltiger MCP-Port (erlaubt: 1024\u201365535)");
  }
  if ((next.apiEnabled || next.mcpEnabled) && !next.apiKey) {
    next.apiKey = (0, import_crypto2.randomUUID)();
  }
  if (next.apiEnabled && next.mcpEnabled && next.apiPort === next.mcpPort) {
    throw new Error("API- und MCP-Port d\xFCrfen nicht identisch sein.");
  }
  const saved = saveSettings(next);
  notifySettingsChanged(saved);
  return saved;
}
function regenerateApiKey() {
  const current = loadSettings();
  const saved = saveSettings({ ...current, apiKey: (0, import_crypto2.randomUUID)() });
  notifySettingsChanged(saved);
  return saved;
}
var fs2, path2, import_crypto2, listeners;
var init_settings = __esm({
  "src/main/server/settings.ts"() {
    "use strict";
    fs2 = __toESM(require("fs"));
    path2 = __toESM(require("path"));
    import_crypto2 = require("crypto");
    init_types();
    init_storage();
    listeners = [];
  }
});

// src/main/browser/captureScript.ts
var CAPTURE_SCRIPT_SOURCE;
var init_captureScript = __esm({
  "src/main/browser/captureScript.ts"() {
    "use strict";
    CAPTURE_SCRIPT_SOURCE = `
(function () {
  if (window.__mf) return;

  function isDynamicish(str) {
    if (!str) return true;
    // typische generierte IDs/Klassen: lange Hex-/Zufallssegmente, uuid-artig, emotion/styled css-xxxx
    if (/^[0-9a-f]{8,}$/i.test(str)) return true;
    if (/[0-9a-f]{8}-[0-9a-f]{4}/i.test(str)) return true;
    if (/^(css|sc|jsx|ember|svelte|ng)-[a-z0-9]+$/i.test(str)) return true;
    if (/^[a-z]+_[0-9a-z]{6,}$/i.test(str)) return true;
    if (/\\d{5,}/.test(str)) return true;
    return false;
  }

  function visibleText(el) {
    var t = (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    if (!t && el.getAttribute) {
      t = el.getAttribute('aria-label') || el.getAttribute('title') || '';
    }
    return t.slice(0, 120);
  }

  function isVisible(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function cssEscapeIdent(s) {
    if (window.CSS && CSS.escape) return CSS.escape(s);
    return s.replace(/[^a-zA-Z0-9_-]/g, '\\\\$&');
  }

  function buildCssPath(el) {
    var parts = [];
    var node = el;
    var depth = 0;
    while (node && node.nodeType === 1 && depth < 6) {
      var part = node.tagName.toLowerCase();
      var stableClasses = [];
      if (node.classList) {
        for (var i = 0; i < node.classList.length; i++) {
          var c = node.classList[i];
          if (!isDynamicish(c) && c.length < 40) stableClasses.push(c);
          if (stableClasses.length >= 2) break;
        }
      }
      for (var j = 0; j < stableClasses.length; j++) {
        part += '.' + cssEscapeIdent(stableClasses[j]);
      }
      // Eindeutigkeit unter Geschwistern herstellen
      var parent = node.parentElement;
      if (parent) {
        var sameTag = [];
        for (var k = 0; k < parent.children.length; k++) {
          if (parent.children[k].tagName === node.tagName) sameTag.push(parent.children[k]);
        }
        if (sameTag.length > 1) {
          var idx = sameTag.indexOf(node) + 1;
          part += ':nth-of-type(' + idx + ')';
        }
      }
      parts.unshift(part);
      // Abbruch, wenn ein Vorfahre eine stabile ID hat
      if (parent && parent.id && !isDynamicish(parent.id)) {
        parts.unshift('#' + cssEscapeIdent(parent.id));
        break;
      }
      node = parent;
      depth++;
    }
    return parts.join(' > ');
  }

  function buildXPath(el) {
    var parts = [];
    var node = el;
    var depth = 0;
    while (node && node.nodeType === 1 && depth < 8) {
      var part = node.tagName.toLowerCase();
      if (node.id && !isDynamicish(node.id)) {
        parts.unshift('//' + part + '[@id="' + node.id + '"]');
        return parts.join('/');
      }
      var parent = node.parentElement;
      if (parent) {
        var idx = 1;
        for (var sib = node.previousElementSibling; sib; sib = sib.previousElementSibling) {
          if (sib.tagName === node.tagName) idx++;
        }
        part += '[' + idx + ']';
      }
      parts.unshift(part);
      node = parent;
      depth++;
    }
    return '/' + parts.join('/');
  }

  function findLabelText(el) {
    // aria-label
    var al = el.getAttribute && el.getAttribute('aria-label');
    if (al) return al.slice(0, 80);
    // verkn\xFCpftes label[for]
    if (el.id) {
      try {
        var lbl = document.querySelector('label[for="' + cssEscapeIdent(el.id) + '"]');
        if (lbl) return visibleText(lbl).slice(0, 80);
      } catch (e) {}
    }
    // umschlie\xDFendes label
    var p = el.parentElement;
    var depth = 0;
    while (p && depth < 4) {
      if (p.tagName === 'LABEL') return visibleText(p).slice(0, 80);
      p = p.parentElement;
      depth++;
    }
    return '';
  }

  function roleOf(el) {
    var explicit = el.getAttribute && el.getAttribute('role');
    if (explicit) return explicit;
    var map = {
      BUTTON: 'button', A: 'link', SELECT: 'combobox', TEXTAREA: 'textbox',
      INPUT: null, H1: 'heading', H2: 'heading', H3: 'heading', IMG: 'img'
    };
    var r = map[el.tagName];
    if (el.tagName === 'INPUT') {
      var t = (el.getAttribute('type') || 'text').toLowerCase();
      if (t === 'button' || t === 'submit') return 'button';
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
      return 'textbox';
    }
    return r || null;
  }

  function buildRef(el) {
    if (!el || el.nodeType !== 1) return null;
    var strategies = [];
    var tag = el.tagName;
    var text = visibleText(el);

    // data-testid & Co.
    var testAttrs = ['data-testid', 'data-test', 'data-cy', 'data-qa', 'data-test-id'];
    for (var i = 0; i < testAttrs.length; i++) {
      var v = el.getAttribute && el.getAttribute(testAttrs[i]);
      if (v) {
        strategies.push({ kind: 'testId', value: v, score: 95 });
        break;
      }
    }

    // id
    if (el.id && !isDynamicish(el.id)) {
      strategies.push({ kind: 'id', value: el.id, score: 90 });
    }

    // name
    var nm = el.getAttribute && el.getAttribute('name');
    if (nm) strategies.push({ kind: 'name', value: nm, score: 82 });

    // cssClasses: tag + stabile Klassen \u2014 sprachunabh\xE4ngig (keine sichtbaren
    // Texte!) und robust gegen\xFCber Layout-Verschiebungen (keine Positionen).
    if (el.classList) {
      var cls = [];
      for (var ci = 0; ci < el.classList.length; ci++) {
        var cn = el.classList[ci];
        if (!isDynamicish(cn) && cn.length < 40) cls.push(cn);
        if (cls.length >= 3) break;
      }
      if (cls.length > 0) {
        var sel = tag.toLowerCase();
        for (var cj = 0; cj < cls.length; cj++) sel += '.' + cssEscapeIdent(cls[cj]);
        strategies.push({ kind: 'cssClasses', value: sel, score: 75 });
      }
    }

    // placeholder
    var ph = el.getAttribute && el.getAttribute('placeholder');
    if (ph) strategies.push({ kind: 'placeholder', value: ph, score: 72 });

    // label
    var lt = findLabelText(el);
    if (lt) strategies.push({ kind: 'label', value: lt, score: 70 });

    // text (f\xFCr klickbare Elemente)
    if (text && (tag === 'BUTTON' || tag === 'A' || roleOf(el) === 'button' || tag === 'SUMMARY' || tag === 'SPAN' || tag === 'DIV')) {
      if (text.length <= 60) {
        strategies.push({ kind: 'text', value: text, score: tag === 'SPAN' || tag === 'DIV' ? 45 : 62 });
      }
    }

    // role + name kombiniert (als json)
    var role = roleOf(el);
    if (role) {
      var accName = el.getAttribute && (el.getAttribute('aria-label') || '') || text;
      if (accName && accName.length <= 60) {
        strategies.push({ kind: 'role', value: JSON.stringify({ role: role, name: accName }), score: 68 });
      }
    }

    // css + xpath immer als Fallback
    try { strategies.push({ kind: 'css', value: buildCssPath(el), score: 40 }); } catch (e) {}
    try { strategies.push({ kind: 'xpath', value: buildXPath(el), score: 35 }); } catch (e) {}

    // Koordinaten als allerletzter Ausweg
    var rect = el.getBoundingClientRect();
    strategies.push({
      kind: 'coords',
      value: JSON.stringify({
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
        vw: window.innerWidth,
        vh: window.innerHeight
      }),
      score: 10
    });

    // Sortieren absteigend nach score
    strategies.sort(function (a, b) { return b.score - a.score; });

    return {
      strategies: strategies,
      tagName: tag,
      textSnippet: text.slice(0, 60),
      label: (tag === 'BUTTON' ? 'Button' : tag === 'INPUT' ? 'Eingabefeld' : tag === 'SELECT' ? 'Dropdown' : tag === 'TEXTAREA' ? 'Textfeld' : tag) + (text ? ' "' + text.slice(0, 40) + '"' : ''),
      frameChain: describeFrameChain()
    };
  }

  function describeFrameChain() {
    // Index dieses Frames im Parent, zur sp\xE4teren Wiederfindung
    try {
      if (window === window.top) return [];
      var chain = [];
      var w = window;
      while (w !== w.top) {
        var frames = w.parent.frames;
        var idx = -1;
        for (var i = 0; i < frames.length; i++) {
          if (frames[i] === w) { idx = i; break; }
        }
        var url = '';
        try { url = w.location.href; } catch (e) {}
        chain.unshift({ index: idx, url: url });
        w = w.parent;
      }
      return chain;
    } catch (e) {
      return [];
    }
  }

  window.__mf = {
    buildRef: buildRef,
    visibleText: visibleText,
    isVisible: isVisible,
    frameChain: describeFrameChain,
    version: 1
  };
})();
`;
  }
});

// src/main/browser/sessionManager.ts
var sessionManager_exports = {};
__export(sessionManager_exports, {
  sessionManager: () => sessionManager,
  setContextInitHook: () => setContextInitHook
});
function sessionKey(siteId, loginId) {
  return `${siteId}:${loginId}`;
}
function siteIdFromKey(key) {
  const index = key.indexOf(":");
  return index >= 0 ? key.slice(0, index) : key;
}
function clearProfileLocks(profileDir) {
  try {
    const fs8 = require("fs");
    const path8 = require("path");
    for (const name of ["SingletonLock", "SingletonSocket", "SingletonCookie"]) {
      for (const base of [profileDir, path8.join(profileDir, "Default")]) {
        const p = path8.join(base, name);
        try {
          if (fs8.existsSync(p)) fs8.rmSync(p, { force: true });
        } catch {
        }
      }
    }
  } catch {
  }
}
function isBlankPage(page) {
  try {
    const url = page.url();
    return url === "about:blank" || url.startsWith("chrome://newtab") || url.startsWith("chrome://new-tab-page");
  } catch {
    return false;
  }
}
function setContextInitHook(hook) {
  contextInitHook = hook;
}
var import_playwright_core, LEGACY_FALLBACK_LOGIN, STEALTH_ARGS, SESSION_DATA_CACHE_MS, contextInitHook, SessionManager, sessionManager;
var init_sessionManager = __esm({
  "src/main/browser/sessionManager.ts"() {
    "use strict";
    import_playwright_core = require("playwright-core");
    init_storage();
    init_settings();
    init_captureScript();
    LEGACY_FALLBACK_LOGIN = "legacy-flat-profile";
    STEALTH_ARGS = [
      "--disable-blink-features=AutomationControlled",
      "--disable-features=AutomationControlled",
      "--no-first-run",
      "--no-default-browser-check",
      "--start-maximized"
    ];
    SESSION_DATA_CACHE_MS = 5 * 6e4;
    contextInitHook = null;
    SessionManager = class {
      sessions = /* @__PURE__ */ new Map();
      launching = /* @__PURE__ */ new Map();
      /**
       * Löst den gewünschten Login auf. Gespeicherte Sites erhalten bei Bedarf
       * automatisch ihren Standard-Login. Alte Low-Level-Tests ohne Site-Datensatz
       * fallen auf das frühere flache Profil zurück, damit die Engine-Kompatibilität
       * erhalten bleibt.
       */
      resolveProfile(siteId, loginId) {
        if (loginId) {
          const explicit = storage.resolveLogin(siteId, loginId);
          if (!explicit) throw new Error(`Login nicht gefunden oder passt nicht zur Seite: ${loginId}`);
          return { loginId: explicit.id, profileDir: storage.loginProfileDir(explicit) };
        }
        const fallback = storage.resolveLogin(siteId);
        if (fallback) {
          return { loginId: fallback.id, profileDir: storage.loginProfileDir(fallback) };
        }
        return { loginId: LEGACY_FALLBACK_LOGIN, profileDir: storage.profileDir(siteId) };
      }
      keyFor(siteId, loginId) {
        return sessionKey(siteId, this.resolveProfile(siteId, loginId).loginId);
      }
      isOpen(siteId, loginId) {
        return this.sessions.has(this.keyFor(siteId, loginId));
      }
      /** Für Statusanzeigen: IDs aller gerade offenen Login-Kontexte dieser Seite. */
      openLoginIds(siteId) {
        return [...this.sessions.values()].filter((session) => session.siteId === siteId).map((session) => session.loginId);
      }
      /**
       * Öffnet (oder gibt zurück) den persistenten Browser-Kontext eines Logins —
       * für sichtbare Interaktionen (Login, Recorder, Picker). Ein evtl. laufender
       * unsichtbarer Kontext wird dafür sauber geschlossen und sichtbar neu gestartet.
       */
      async getContext(siteId, loginId) {
        return this.ensureContext(siteId, { forceVisible: true }, loginId);
      }
      /**
       * Zentrale Kontext-Beschaffung.
       * forceVisible   = sichtbarer Browser zwingend (Login/Recorder/Picker)
       * headlessOverride = pro-Lauf-Überschreibung der globalen Headless-Einstellung
       * forceHeadless  = unsichtbar erzwingen, egal was die Einstellung sagt
       *                  (reine Datenlese-Zugriffe, die kein Fenster aufpoppen dürfen)
       *
       * Sichtbarkeit gewinnt immer: Ein sichtbarer Kontext wird für alle Zwecke
       * wiederverwendet; ein unsichtbarer wird geschlossen und sichtbar neu
       * gestartet, sobald Sichtbarkeit gewünscht ist.
       */
      async ensureContext(siteId, mode, loginId) {
        const profile = this.resolveProfile(siteId, loginId);
        const key = sessionKey(siteId, profile.loginId);
        const wantVisible = mode.forceVisible === true ? true : mode.forceHeadless === true ? false : (mode.headlessOverride ?? loadSettings().headless) === false;
        const existing = this.sessions.get(key);
        if (existing) {
          if (wantVisible && existing.headless) {
            await this.close(siteId, profile.loginId);
          } else {
            return existing.context;
          }
        }
        const pending = this.launching.get(key);
        if (pending) return (await pending).context;
        const headless = !wantVisible;
        const launchPromise = this.launch(siteId, profile, headless);
        this.launching.set(key, launchPromise);
        try {
          const session = await launchPromise;
          return session.context;
        } finally {
          this.launching.delete(key);
        }
      }
      async launch(siteId, profile, headless) {
        const profileDir = profile.profileDir;
        const doLaunch = () => import_playwright_core.chromium.launchPersistentContext(profileDir, {
          channel: "chrome",
          // echtes installiertes Chrome verwenden
          headless,
          // Sichtbar: Fenstergröße statt festem Viewport (viewport: null).
          // Headless: kein Fenster vorhanden — deterministischer Viewport nötig,
          // damit Layout und Koordinaten-Fallbacks reproduzierbar bleiben.
          viewport: headless ? { width: 1600, height: 1e3 } : null,
          ignoreDefaultArgs: ["--enable-automation"],
          args: STEALTH_ARGS,
          acceptDownloads: true,
          timeout: 2e4
        });
        let context;
        try {
          context = await doLaunch();
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (/singleton|lock|in use|timeout/i.test(message)) {
            clearProfileLocks(profileDir);
            context = await doLaunch();
          } else {
            throw err;
          }
        }
        await context.addInitScript(CAPTURE_SCRIPT_SOURCE);
        if (contextInitHook) {
          await contextInitHook(context, siteId, profile.loginId).catch(
            (err) => console.error("contextInitHook Fehler:", err)
          );
        }
        const key = sessionKey(siteId, profile.loginId);
        const session = { siteId, loginId: profile.loginId, key, context, pages: /* @__PURE__ */ new Set(), headless };
        this.sessions.set(key, session);
        const trackPage = (page) => {
          session.pages.add(page);
          page.on("close", () => session.pages.delete(page));
        };
        for (const page of context.pages()) trackPage(page);
        context.on("page", trackPage);
        context.on("close", () => {
          if (this.sessions.get(key) === session) this.sessions.delete(key);
        });
        return session;
      }
      /** Gibt eine nutzbare Page zurück: bevorzugt einen leeren Tab, sonst die zuletzt offene */
      async getPage(siteId, loginId) {
        const context = await this.getContext(siteId, loginId);
        const session = this.sessions.get(this.keyFor(siteId, loginId));
        const open = [...session.pages].filter((p) => !p.isClosed());
        if (open.length > 0) {
          const blank = open.find((p) => isBlankPage(p));
          const page = blank ?? open[open.length - 1];
          await page.bringToFront().catch(() => void 0);
          return page;
        }
        return context.newPage();
      }
      /**
       * Neue, dedizierte Page für einen Run – stört den Nutzer-Tab nicht.
       * Einzigartig am Run-Pfad: Hier greift der Headless-Modus, sofern in den
       * Einstellungen aktiviert und der Browser nicht bereits läuft.
       * headlessOverride überschreibt die globale Einstellung pro Lauf.
       */
      async newPage(siteId, loginId, opts) {
        const context = await this.ensureContext(siteId, { headlessOverride: opts?.headlessOverride }, loginId);
        const key = this.keyFor(siteId, loginId);
        const session = this.sessions.get(key);
        if (session) {
          const open = [...session.pages].filter((p) => !p.isClosed());
          if (open.length > 1) {
            const blank = open.find((p) => isBlankPage(p));
            if (blank) return blank;
          }
        }
        try {
          return await context.newPage();
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (/new tab|closed|crash|target/i.test(message)) {
            this.sessions.delete(key);
            const fresh = await this.ensureContext(siteId, { headlessOverride: opts?.headlessOverride }, loginId);
            return fresh.newPage();
          }
          throw err;
        }
      }
      async close(siteId, loginId) {
        const key = this.keyFor(siteId, loginId);
        const session = this.sessions.get(key);
        if (session) {
          await session.context.close().catch(() => void 0);
          this.sessions.delete(key);
        }
      }
      /** Schließt alle Login-Kontexte einer Seite (z. B. vor dem Löschen). */
      async closeAllForSite(siteId) {
        const keys = [...this.sessions.keys()].filter((key) => siteIdFromKey(key) === siteId);
        for (const key of keys) {
          const session = this.sessions.get(key);
          if (session) await this.close(session.siteId, session.loginId);
        }
      }
      async closeAll() {
        const sessions = [...this.sessions.values()];
        for (const session of sessions) {
          await this.close(session.siteId, session.loginId);
        }
      }
      // -------------------------------------------------------------------------
      // Session-Daten lesen (Cookies + localStorage) — Grundlage der apiRequest-
      // Schritte und der Session-Daten-Anzeige. Läuft ohne sichtbares Fenster:
      // Ist kein Kontext offen, wird ein unsichtbarer nur für die Lesezeit
      // gestartet und danach wieder geschlossen. Ergebnisse werden 5 Minuten
      // gecacht, damit Serienläufe das Profil nicht pro Request neu booten.
      // -------------------------------------------------------------------------
      sessionDataCache = /* @__PURE__ */ new Map();
      sessionDataPending = /* @__PURE__ */ new Map();
      /**
       * Liest Cookies und localStorage des Profils eines Logins.
       * Nutzt einen bereits offenen Kontext (jeden Modus) oder startet kurzzeitig
       * einen unsichtbaren. Wirft bei harten Fehlern (Profil startet nicht,
       * Seite nicht erreichbar) — Aufrufer entscheiden über die Darstellung.
       */
      async readSessionData(siteId, loginId, baseUrl) {
        const profile = this.resolveProfile(siteId, loginId);
        const key = sessionKey(siteId, profile.loginId);
        const cached = this.sessionDataCache.get(key);
        if (cached && Date.now() - cached.at < SESSION_DATA_CACHE_MS) return cached.data;
        const pending = this.sessionDataPending.get(key);
        if (pending) return pending;
        const readPromise = this.readSessionDataUncached(siteId, profile, baseUrl);
        this.sessionDataPending.set(key, readPromise);
        try {
          const data = await readPromise;
          this.sessionDataCache.set(key, { at: Date.now(), data });
          return data;
        } finally {
          this.sessionDataPending.delete(key);
        }
      }
      /** Cache-Eintrag verwerfen (z. B. nach einem frischen Login). */
      invalidateSessionData(siteId, loginId) {
        try {
          this.sessionDataCache.delete(this.keyFor(siteId, loginId));
        } catch {
        }
      }
      async readSessionDataUncached(siteId, profile, baseUrl) {
        const key = sessionKey(siteId, profile.loginId);
        const alreadyOpen = this.sessions.has(key) || this.launching.has(key);
        const context = await this.ensureContext(siteId, { forceHeadless: true }, profile.loginId);
        const snapshot = { cookies: [], localStorage: [] };
        const cookies = await context.cookies(baseUrl);
        snapshot.cookies = cookies.map((cookie) => ({
          name: cookie.name,
          value: cookie.value,
          domain: cookie.domain,
          expires: cookie.expires
        }));
        let page = null;
        try {
          page = await context.newPage();
          await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 2e4 });
          snapshot.localStorage = await page.evaluate(() => {
            const entries = [];
            for (let i = 0; i < localStorage.length; i++) {
              const key2 = localStorage.key(i);
              if (key2 !== null) entries.push({ key: key2, value: localStorage.getItem(key2) ?? "" });
            }
            return entries;
          });
        } finally {
          if (page) await page.close().catch(() => void 0);
          if (!alreadyOpen) {
            const session = this.sessions.get(key);
            const busyPages = session ? [...session.pages].filter((p) => !p.isClosed() && !isBlankPage(p)).length : 0;
            if (busyPages === 0) {
              await this.close(siteId, profile.loginId).catch(() => void 0);
            }
          }
        }
        return snapshot;
      }
      /**
       * Heuristik: gilt die Session als eingeloggt?
       * WICHTIG: Darf niemals den Browser starten (Seiteneffekt!) — wenn der
       * Kontext nicht läuft, wird nur das Profil-Verzeichnis auf eine
       * Cookie-Datenbank geprüft. Das ist keine Garantie, aber ein Indikator.
       */
      async hasSessionCookies(siteId, baseUrl, loginId) {
        try {
          const profile = this.resolveProfile(siteId, loginId);
          const session = this.sessions.get(sessionKey(siteId, profile.loginId));
          if (session) {
            const cookies = await session.context.cookies(baseUrl);
            return cookies.length > 0;
          }
          const fs8 = await import("fs");
          const path8 = await import("path");
          const candidates = [
            path8.join(profile.profileDir, "Default", "Network", "Cookies"),
            path8.join(profile.profileDir, "Default", "Cookies")
          ];
          return candidates.some((p) => {
            try {
              return fs8.existsSync(p) && fs8.statSync(p).size > 4096;
            } catch {
              return false;
            }
          });
        } catch {
          return false;
        }
      }
    };
    sessionManager = new SessionManager();
  }
});

// src/shared/flowUtils.ts
function apiRequestUsesDataset(step) {
  const texts = [step.url];
  if (step.bodyTemplate) texts.push(step.bodyTemplate);
  if (step.headers) texts.push(...Object.values(step.headers));
  return texts.some((text) => /\{\{\s*field\./.test(text));
}
function stepUsesDataset(step) {
  switch (step.type) {
    case "type":
    case "select":
    case "assertText":
      return step.source.kind === "datasetField";
    case "upload":
      return step.source.kind !== "fixedFiles";
    case "apiRequest":
      return apiRequestUsesDataset(step);
    default:
      return false;
  }
}
var init_flowUtils = __esm({
  "src/shared/flowUtils.ts"() {
    "use strict";
  }
});

// src/main/browser/elementResolver.ts
function locatorForStrategy(frame, s) {
  try {
    switch (s.kind) {
      case "testId":
        return frame.getByTestId(s.value);
      case "id":
        return frame.locator(`#${cssEscape(s.value)}`);
      case "name":
        return frame.locator(`[name="${escapeAttr(s.value)}"]`);
      case "placeholder":
        return frame.getByPlaceholder(s.value, { exact: true });
      case "label":
        return frame.getByLabel(s.value, { exact: false });
      case "text":
        return frame.getByText(s.value, { exact: true });
      case "role": {
        const parsed = JSON.parse(s.value);
        return frame.getByRole(parsed.role, { name: parsed.name, exact: true });
      }
      case "css":
      case "cssClasses":
        return frame.locator(`css=${s.value}`);
      case "xpath":
        return frame.locator(`xpath=${s.value}`);
      case "coords":
        return null;
    }
  } catch {
    return null;
  }
}
function cssEscape(s) {
  return s.replace(/[^a-zA-Z0-9_-]/g, (c) => "\\" + c);
}
function escapeAttr(s) {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}
async function validateHints(locator, ref) {
  try {
    if (ref.tagName) {
      const tag = await locator.evaluate((el) => el.tagName).catch(() => null);
      if (tag && tag !== ref.tagName) {
        const flexible = ["SPAN", "DIV"];
        if (!(flexible.includes(ref.tagName) && flexible.includes(String(tag)))) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return true;
  }
}
async function tryStrategyInFrame(frame, ref, s, perStrategyTimeout) {
  const loc = locatorForStrategy(frame, s);
  if (!loc) return null;
  try {
    await loc.first().waitFor({ state: "attached", timeout: perStrategyTimeout });
  } catch {
    return null;
  }
  const count = await loc.count();
  if (count === 0) return null;
  let chosen = loc.first();
  if (count > 1) {
    for (let i = 0; i < Math.min(count, 10); i++) {
      const cand = loc.nth(i);
      if (await cand.isVisible().catch(() => false)) {
        chosen = cand;
        break;
      }
    }
  }
  if (!await validateHints(chosen, ref)) return null;
  return { locator: chosen, strategy: s, frame, matchCount: count };
}
function orderFramesByChain(page, ref) {
  const frames = page.frames();
  const main2 = page.mainFrame();
  const rest = frames.filter((f) => f !== main2);
  const chain = ref.frameChain;
  if (!chain || chain.length === 0) {
    return [main2, ...rest];
  }
  let target = null;
  try {
    let current = main2;
    for (const hop of chain) {
      if (!current) break;
      const kids = current.childFrames();
      if (hop.index < 0 || hop.index >= kids.length) {
        current = null;
        break;
      }
      current = kids[hop.index];
    }
    target = current;
  } catch {
    target = null;
  }
  const ordered = [];
  if (target && target !== main2) ordered.push(target);
  ordered.push(main2);
  for (const f of rest) {
    if (f !== target) ordered.push(f);
  }
  return ordered;
}
async function resolveElement(page, ref, timeoutMs = 8e3) {
  const sorted = [...ref.strategies].sort((a, b) => b.score - a.score);
  const tried = [];
  const frames = page.frames();
  const perStrategyTimeout = Math.max(400, Math.floor(timeoutMs / Math.max(sorted.length, 1) / frames.length));
  const deadline = Date.now() + timeoutMs;
  const orderedFrames = orderFramesByChain(page, ref);
  for (const frame of orderedFrames) {
    for (const s of sorted) {
      if (s.kind === "coords") continue;
      if (Date.now() > deadline) break;
      try {
        const hit = await tryStrategyInFrame(frame, ref, s, Math.min(perStrategyTimeout, Math.max(300, deadline - Date.now())));
        if (hit) return hit;
        tried.push({ strategy: s });
      } catch (err) {
        tried.push({ strategy: s, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }
  throw new ElementNotFoundError(ref, tried);
}
async function clickByCoords(page, coordsValue) {
  const c = JSON.parse(coordsValue);
  let vp = page.viewportSize();
  if (!vp) {
    vp = await page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight })).catch(() => ({ width: c.vw, height: c.vh }));
  }
  const scaleX = vp.width / c.vw;
  const scaleY = vp.height / c.vh;
  await page.mouse.click(Math.round(c.x * scaleX), Math.round(c.y * scaleY));
}
function coordsStrategy(ref) {
  return ref.strategies.find((s) => s.kind === "coords");
}
var ElementNotFoundError;
var init_elementResolver = __esm({
  "src/main/browser/elementResolver.ts"() {
    "use strict";
    ElementNotFoundError = class extends Error {
      constructor(ref, tried) {
        super(
          `Element nicht gefunden: ${ref.label ?? ref.tagName ?? "unbekannt"} (${tried.length} Strategien versucht)`
        );
        this.ref = ref;
        this.tried = tried;
      }
    };
  }
});

// src/main/placeholders.ts
function builtinPlaceholderValue(expr) {
  if (expr === "uuid") return (0, import_crypto3.randomUUID)();
  if (expr === "unixtime") return String(Math.floor(Date.now() / 1e3));
  if (expr === "unixtimeMinus90d") return String(Math.floor(Date.now() / 1e3) - 90 * 86400);
  if (expr === "unixtimeTodayUtc") return String(Math.floor(Date.now() / 864e5) * 86400);
  return void 0;
}
function interpolatePlaceholders(template, options) {
  return template.replace(PLACEHOLDER_PATTERN, (match, expr) => {
    const value = options.resolve(expr);
    if (value !== void 0) return value;
    if (options.unresolved === "keep") {
      options.onUnresolved?.(expr);
      return match;
    }
    throw new Error(`Unbekannter Platzhalter \u201E{{${expr}}}\u201C`);
  });
}
function referencesSessionPlaceholders(template) {
  return /\{\{\s*(cookie|localStorage)\./.test(template);
}
var import_crypto3, PLACEHOLDER_PATTERN;
var init_placeholders = __esm({
  "src/main/placeholders.ts"() {
    "use strict";
    import_crypto3 = require("crypto");
    PLACEHOLDER_PATTERN = /\{\{\s*([^{}\s]+)\s*\}\}/g;
  }
});

// src/main/secretsStore.ts
function warnPlaintextOnce() {
  if (plaintextWarningShown) return;
  plaintextWarningShown = true;
  console.warn(
    "[secrets] Keine Verschl\xFCsselung verf\xFCgbar (safeStorage.isEncryptionAvailable()=false) \u2014 Geheimnisse werden im Klartext in secrets.json gespeichert."
  );
}
function safeStorageCrypto() {
  if (!import_electron2.safeStorage || typeof import_electron2.safeStorage.encryptString !== "function") return null;
  return {
    encrypt: (plain) => import_electron2.safeStorage.encryptString(plain).toString("base64"),
    decrypt: (blob) => import_electron2.safeStorage.decryptString(Buffer.from(blob, "base64"))
  };
}
function activeCrypto() {
  if (injectedCrypto) return { crypto: injectedCrypto, encrypted: true };
  const candidate = safeStorageCrypto();
  if (!candidate) return { crypto: null, encrypted: false };
  try {
    if (!import_electron2.safeStorage.isEncryptionAvailable()) return { crypto: null, encrypted: false };
  } catch {
    return { crypto: null, encrypted: false };
  }
  return { crypto: candidate, encrypted: true };
}
function secretsFilePath() {
  return path3.join(import_electron2.app.getPath("userData"), "data", "secrets.json");
}
function readSecretsFile() {
  const file = secretsFilePath();
  try {
    if (!fs3.existsSync(file)) return {};
    const parsed = JSON.parse(fs3.readFileSync(file, "utf-8"));
    if (!parsed || typeof parsed !== "object" || !parsed.secrets || typeof parsed.secrets !== "object") {
      return {};
    }
    const result = {};
    for (const [name, entry] of Object.entries(parsed.secrets)) {
      if (entry && typeof entry === "object" && typeof entry.value === "string" && typeof entry.createdAt === "string" && typeof entry.updatedAt === "string") {
        result[name] = entry;
      }
    }
    return result;
  } catch (err) {
    const backup = file + ".broken-" + Date.now();
    try {
      fs3.copyFileSync(file, backup);
    } catch {
    }
    console.error("[secrets] Korrupte secrets.json, Backup nach", backup, err);
    return {};
  }
}
function writeSecretsFile(secrets) {
  const file = secretsFilePath();
  fs3.mkdirSync(path3.dirname(file), { recursive: true });
  const tmp = file + ".tmp";
  const payload = { version: 1, secrets };
  fs3.writeFileSync(tmp, JSON.stringify(payload, null, 2), "utf-8");
  fs3.renameSync(tmp, file);
}
function encodeValue(plain) {
  const { crypto, encrypted } = activeCrypto();
  if (!encrypted || !crypto) {
    warnPlaintextOnce();
    return PLAIN_PREFIX + plain;
  }
  try {
    return ENC_PREFIX + crypto.encrypt(plain);
  } catch (err) {
    console.warn("[secrets] Verschl\xFCsselung fehlgeschlagen, Klartext-Fallback:", err instanceof Error ? err.message : err);
    warnPlaintextOnce();
    return PLAIN_PREFIX + plain;
  }
}
function decodeValue(stored) {
  if (stored.startsWith(PLAIN_PREFIX)) return stored.slice(PLAIN_PREFIX.length);
  if (!stored.startsWith(ENC_PREFIX)) {
    return stored;
  }
  const blob = stored.slice(ENC_PREFIX.length);
  const { crypto } = activeCrypto();
  if (!crypto) {
    if (!decryptWarningShown) {
      decryptWarningShown = true;
      console.warn("[secrets] Verschl\xFCsselter Wert kann nicht gelesen werden \u2014 keine Crypto verf\xFCgbar.");
    }
    return void 0;
  }
  try {
    return crypto.decrypt(blob);
  } catch {
    if (!decryptWarningShown) {
      decryptWarningShown = true;
      console.warn("[secrets] Mindestens ein Geheimnis konnte nicht entschl\xFCsselt werden (anderes Konto/anderer Rechner?).");
    }
    return void 0;
  }
}
function normalizeSecretName(name) {
  return name.trim().toUpperCase();
}
function assertValidSecretName(name) {
  const normalized = normalizeSecretName(name);
  if (!SECRET_NAME_PATTERN.test(normalized)) {
    throw new Error(
      "Ung\xFCltiger Geheimnis-Name: erlaubt sind nur Gro\xDFbuchstaben A\u2013Z, Ziffern 0\u20139 und Unterstrich (maximal 64 Zeichen)."
    );
  }
  return normalized;
}
function listSecrets() {
  const all = readSecretsFile();
  return Object.entries(all).map(([name, entry]) => ({ name, createdAt: entry.createdAt, updatedAt: entry.updatedAt })).sort((a, b) => a.name.localeCompare(b.name));
}
function setSecret(name, value) {
  const normalized = assertValidSecretName(name);
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("Der Wert darf nicht leer sein \u2014 zum Entfernen bitte das Geheimnis l\xF6schen.");
  }
  if (value.length > MAX_SECRET_VALUE_LENGTH) {
    throw new Error(`Der Wert ist zu lang (maximal ${MAX_SECRET_VALUE_LENGTH} Zeichen).`);
  }
  const all = readSecretsFile();
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const existing = all[normalized];
  const entry = {
    value: encodeValue(value),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now
  };
  all[normalized] = entry;
  writeSecretsFile(all);
  return { name: normalized, createdAt: entry.createdAt, updatedAt: entry.updatedAt };
}
function deleteSecret(name) {
  const normalized = normalizeSecretName(name);
  const all = readSecretsFile();
  if (!(normalized in all)) return;
  delete all[normalized];
  writeSecretsFile(all);
}
function getSecretValue(name) {
  const normalized = normalizeSecretName(name);
  const entry = readSecretsFile()[normalized];
  if (!entry) return void 0;
  return decodeValue(entry.value);
}
function scrubSecretValues(text, extraValues) {
  let result = text;
  const values = [];
  for (const entry of Object.values(readSecretsFile())) {
    const plain = decodeValue(entry.value);
    if (plain !== void 0) values.push(plain);
  }
  if (extraValues) {
    for (const value of extraValues) values.push(value);
  }
  values.sort((a, b) => b.length - a.length);
  for (const value of values) {
    if (value.length < MIN_SCRUB_LENGTH) continue;
    if (result.includes(value)) {
      result = result.split(value).join(SECRET_VALUE_MASK);
    }
  }
  return result;
}
var import_electron2, fs3, path3, injectedCrypto, plaintextWarningShown, decryptWarningShown, ENC_PREFIX, PLAIN_PREFIX, SECRET_NAME_PATTERN, MAX_SECRET_VALUE_LENGTH, SECRET_VALUE_MASK, MIN_SCRUB_LENGTH;
var init_secretsStore = __esm({
  "src/main/secretsStore.ts"() {
    "use strict";
    import_electron2 = __toESM(require_electron_stub());
    fs3 = __toESM(require("fs"));
    path3 = __toESM(require("path"));
    injectedCrypto = null;
    plaintextWarningShown = false;
    decryptWarningShown = false;
    ENC_PREFIX = "enc:";
    PLAIN_PREFIX = "plain:";
    SECRET_NAME_PATTERN = /^[A-Z0-9_]{1,64}$/;
    MAX_SECRET_VALUE_LENGTH = 8192;
    SECRET_VALUE_MASK = "\u2022\u2022\u2022\u2022\u2022\u2022";
    MIN_SCRUB_LENGTH = 4;
  }
});

// src/main/browser/apiRequestStep.ts
function getByJsonPath(data, path8) {
  let current = data;
  const segments = path8.split(".").filter((segment) => segment.length > 0);
  for (const segment of segments) {
    if (current === null || current === void 0) return void 0;
    const match = /^([^[\]]+)((?:\[\d+\])*)$/.exec(segment);
    if (!match) return void 0;
    const [, key, indexPart] = match;
    if (typeof current !== "object") return void 0;
    current = current[key];
    if (indexPart) {
      for (const indexMatch of indexPart.matchAll(/\[(\d+)\]/g)) {
        if (!Array.isArray(current)) return void 0;
        current = current[Number(indexMatch[1])];
      }
    }
  }
  return current;
}
function datasetFieldValue(dataset, field) {
  if (!dataset) throw new Error(DATASET_REQUIRED);
  if (field === "tags") return dataset.tags.join(", ");
  if (field.startsWith("custom:")) return dataset.customFields[field.slice(7)] ?? "";
  return dataset[field] ?? "";
}
async function interpolateTemplate(template, accessor) {
  const session = referencesSessionPlaceholders(template) ? await accessor.getSessionData() : null;
  return interpolatePlaceholders(template, {
    unresolved: "throw",
    resolve: (expr) => {
      const builtin = builtinPlaceholderValue(expr);
      if (builtin !== void 0) return builtin;
      const dot = expr.indexOf(".");
      const prefix = dot > 0 ? expr.slice(0, dot) : "";
      const name = dot > 0 ? expr.slice(dot + 1) : "";
      if (prefix === "cookie") {
        const value = session?.cookies[name];
        if (value === void 0) throw new Error(`Cookie \u201E${name}\u201C nicht im Browser-Profil gefunden`);
        if (value) accessor.sensitiveValues?.add(value);
        return value;
      }
      if (prefix === "localStorage") {
        const value = session?.localStorage[name];
        if (value === void 0) throw new Error(`localStorage-Schl\xFCssel \u201E${name}\u201C nicht im Browser-Profil gefunden`);
        if (value) accessor.sensitiveValues?.add(value);
        return value;
      }
      if (prefix === "env") {
        const value = getSecretValue(name);
        if (value === void 0) {
          throw new Error(
            `Geheimnis \u201E${name}\u201C nicht gefunden \u2014 bitte in den Einstellungen unter \u201EGeheimnisse\u201C anlegen.`
          );
        }
        accessor.sensitiveValues?.add(value);
        return value;
      }
      if (prefix === "field") {
        return datasetFieldValue(accessor.dataset, name);
      }
      if (prefix === "var") {
        const value = accessor.vars[name];
        if (value === void 0) throw new Error(`Lauf-Variable \u201E${name}\u201C nicht gefunden \u2014 wird sie vorher per extract gelegt?`);
        return value;
      }
      return void 0;
    }
  });
}
function apiRequestNeedsSession(step) {
  const texts = [step.url, step.bodyTemplate ?? "", ...Object.values(step.headers ?? {})];
  return texts.some((text) => referencesSessionPlaceholders(text));
}
function looksBlocked(raw) {
  if (raw.status === 403 || raw.status === 503) return true;
  return /text\/html/i.test(raw.contentType) && raw.bodyText.trimStart().startsWith("<");
}
async function directFetch(url, method, headers, body, cookieHeader, userAgent) {
  const finalHeaders = {
    "user-agent": userAgent,
    ...headers
  };
  if (cookieHeader && !Object.keys(finalHeaders).some((key) => key.toLowerCase() === "cookie")) {
    finalHeaders["cookie"] = cookieHeader;
  }
  const response = await fetch(url, {
    method,
    headers: finalHeaders,
    body: method === "POST" ? body ?? "" : void 0,
    redirect: "follow"
  });
  return {
    status: response.status,
    contentType: response.headers.get("content-type") ?? "",
    bodyText: await response.text()
  };
}
async function browserFetch(page, url, method, headers, body) {
  const targetOrigin = new URL(url).origin;
  if (!page.url().startsWith(targetOrigin)) {
    await page.goto(targetOrigin, { waitUntil: "domcontentloaded", timeout: 2e4 });
    await page.waitForTimeout(1500);
  }
  return page.evaluate(
    async (args) => {
      const response = await fetch(args.url, {
        method: args.method,
        headers: args.headers,
        body: args.method === "POST" ? args.body ?? "" : void 0,
        credentials: "include"
      });
      return {
        status: response.status,
        contentType: response.headers.get("content-type") ?? "",
        bodyText: await response.text()
      };
    },
    { url, method, headers, body: body ?? "" }
  );
}
function scrubForLog(text, accessor) {
  return scrubSecretValues(text, accessor.sensitiveValues);
}
async function executeApiRequestStep(step, accessor, siteId, loginId) {
  try {
    const outcome = await executeApiRequestStepUnchecked(step, accessor, siteId, loginId);
    return {
      ...outcome,
      expectSummary: outcome.expectSummary ? scrubForLog(outcome.expectSummary, accessor) : void 0,
      extractedSummary: outcome.extractedSummary ? scrubForLog(outcome.extractedSummary, accessor) : void 0
    };
  } catch (err) {
    if (err instanceof Error) {
      const scrubbed = scrubForLog(err.message, accessor);
      if (scrubbed !== err.message) throw new Error(scrubbed);
    }
    throw err;
  }
}
async function executeApiRequestStepUnchecked(step, accessor, siteId, loginId) {
  const url = await interpolateTemplate(step.url, accessor);
  const headers = {};
  for (const [key, value] of Object.entries(step.headers ?? {})) {
    headers[key] = await interpolateTemplate(value, accessor);
  }
  const body = step.bodyTemplate !== void 0 && step.bodyTemplate !== "" ? await interpolateTemplate(step.bodyTemplate, accessor) : step.method === "POST" ? "{}" : void 0;
  let cookieHeader;
  if (apiRequestNeedsSession(step)) {
    const session = await accessor.getSessionData();
    cookieHeader = Object.entries(session.cookies).map(([name, value]) => `${name}=${value}`).join("; ");
  }
  let raw;
  let mode = "direct";
  let directError = null;
  try {
    raw = await directFetch(url, step.method, headers, body, cookieHeader, BROWSER_LIKE_UA);
  } catch (err) {
    directError = err instanceof Error ? err.message : String(err);
    raw = { status: 0, contentType: "", bodyText: "" };
  }
  if (directError || looksBlocked(raw)) {
    try {
      const page = await accessor.getFallbackPage();
      const browserRaw = await browserFetch(page, url, step.method, headers, body);
      if (!looksBlocked(browserRaw) || directError) {
        raw = browserRaw;
        mode = "browser";
      }
    } catch (fallbackErr) {
      if (directError) {
        throw new Error(
          `Netzwerkfehler: ${directError} \u2014 Browser-Fallback ebenfalls fehlgeschlagen: ${fallbackErr instanceof Error ? fallbackErr.message : fallbackErr}`
        );
      }
    }
  }
  if (raw.status === 0) {
    throw new Error(directError ?? "Keine Antwort erhalten");
  }
  let json = null;
  let parseError = false;
  try {
    json = JSON.parse(raw.bodyText);
  } catch {
    parseError = true;
  }
  const expectsJson = step.expect !== void 0 || (step.extract ?? []).length > 0;
  if (parseError && expectsJson) {
    const excerpt = raw.bodyText.replace(/\s+/g, " ").slice(0, 160);
    throw new Error(
      `HTTP ${raw.status}: Antwort ist kein JSON${looksBlocked(raw) ? " (vermutlich Cloudflare-/Schutzseite)" : ""}: \u201E${excerpt}\u201C`
    );
  }
  let expectSummary;
  if (step.expect) {
    const actual = getByJsonPath(json, step.expect.jsonPath);
    if (step.expect.equals !== void 0) {
      const wanted = await interpolateTemplate(step.expect.equals, accessor);
      if (String(actual) !== wanted) {
        throw new Error(
          `Erwartungspr\xFCfung fehlgeschlagen (HTTP ${raw.status}): ${step.expect.jsonPath} ist \u201E${String(actual)}\u201C, erwartet \u201E${wanted}\u201C`
        );
      }
      expectSummary = `${step.expect.jsonPath}=${String(actual)} \u2713`;
    } else {
      if (!actual) {
        throw new Error(`Erwartungspr\xFCfung fehlgeschlagen (HTTP ${raw.status}): ${step.expect.jsonPath} fehlt oder ist leer`);
      }
      expectSummary = `${step.expect.jsonPath} vorhanden \u2713`;
    }
  }
  const extracted = [];
  for (const rule of step.extract ?? []) {
    const value = getByJsonPath(json, rule.jsonPath);
    if (value === void 0 || value === null) {
      throw new Error(`extract \u201E${rule.key}\u201C: Pfad \u201E${rule.jsonPath}\u201C nicht in der Antwort gefunden (HTTP ${raw.status})`);
    }
    accessor.vars[rule.key] = typeof value === "object" ? JSON.stringify(value) : String(value);
    extracted.push(`${rule.key}=${maskExtractedForLog(accessor.vars[rule.key], accessor)}`);
  }
  return {
    status: raw.status,
    mode,
    expectSummary,
    extractedSummary: extracted.length > 0 ? extracted.join(" \xB7 ") : void 0
  };
}
function maskForLog(value) {
  if (value.length <= 24) return value;
  return `${value.slice(0, 4)}\u2026${value.slice(-2)}`;
}
function maskExtractedForLog(value, accessor) {
  if (scrubSecretValues(value, accessor.sensitiveValues) !== value) return SECRET_VALUE_MASK;
  return maskForLog(value);
}
var DATASET_REQUIRED, BROWSER_LIKE_UA;
var init_apiRequestStep = __esm({
  "src/main/browser/apiRequestStep.ts"() {
    "use strict";
    init_placeholders();
    init_secretsStore();
    init_sessionManager();
    DATASET_REQUIRED = "Dieser Schritt braucht einen Eintrag \u2014 die Vorlage verwendet {{field.\u2026}}, der Lauf hat aber keinen Eintrag.";
    BROWSER_LIKE_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
  }
});

// src/main/browser/flowRunner.ts
var flowRunner_exports = {};
__export(flowRunner_exports, {
  DEFAULT_INTERACTION_TIMEOUT_MS: () => DEFAULT_INTERACTION_TIMEOUT_MS,
  RunAbortedError: () => RunAbortedError,
  abortRun: () => abortRun,
  runFlow: () => runFlow
});
function abortRun(runId) {
  const ar = activeRuns.get(runId);
  if (ar) ar.aborted = true;
}
function requireDatasetForStep(dataset) {
  if (!dataset) throw new Error(DATASET_REQUIRED_STEP_ERROR);
  return dataset;
}
function resolveValue(source, dataset, promptValue) {
  switch (source.kind) {
    case "fixed":
      return source.value;
    case "prompt":
      return promptValue ?? "";
    case "datasetField": {
      const entry = requireDatasetForStep(dataset);
      const t = source.transform ?? {};
      let raw;
      if (source.field === "tags") {
        let tags = entry.tags.map(
          (tag) => t.hashtagPrefix ? tag.startsWith("#") ? tag : "#" + tag : tag.replace(/^#/, "")
        );
        if (t.tagMode === "enter" || t.tagMode === "space") {
          raw = tags.join(" ");
        } else {
          raw = tags.join(", ");
        }
      } else if (source.field.startsWith("custom:")) {
        raw = entry.customFields[source.field.slice(7)] ?? "";
      } else {
        raw = entry[source.field] ?? "";
      }
      if (t.singleLine) raw = raw.replace(/\s*\n\s*/g, " ");
      if (t.maxLength && raw.length > t.maxLength) raw = raw.slice(0, t.maxLength);
      return raw;
    }
  }
}
function imageRoleOfCaption(caption) {
  if (caption) {
    const m = /^role:(coverWide|coverTall|gallery|print)/.exec(caption.trim());
    if (m) return m[1];
  }
  return "gallery";
}
function resolveFiles(source, dataset) {
  if (source.kind === "fixedFiles") return source.paths;
  const entry = requireDatasetForStep(dataset);
  const base = (f) => storage.datasetFilePath(entry.id, f);
  switch (source.kind) {
    case "datasetImages":
      return entry.files.filter((f) => f.kind === "image").map((f) => base(f.file));
    case "datasetFiles":
      return entry.files.filter((f) => f.kind !== "image").map((f) => base(f.file));
    case "datasetKind":
      return entry.files.filter((f) => f.kind === source.fileKind).map((f) => base(f.file));
    case "datasetImageRole":
      return entry.files.filter((f) => f.kind === "image" && imageRoleOfCaption(f.caption) === source.role).map((f) => base(f.file));
  }
}
function logStep(run, step, index, status, startedAt2, message) {
  run.log.push({
    stepId: step.id,
    stepIndex: index,
    stepType: step.type,
    status,
    message,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    durationMs: Date.now() - startedAt2
  });
}
async function readPageMessages(page) {
  try {
    return await page.evaluate(() => {
      const selectors = [
        ".el-message",
        ".el-notification",
        ".el-message-box",
        '[class*="toast"]',
        '[class*="Toast"]'
      ];
      const selector = selectors.join(",");
      const messages = [];
      const seen = /* @__PURE__ */ new Set();
      const isVisible = (el) => {
        const style = window.getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") {
          return false;
        }
        if (Number(style.opacity) === 0) return false;
        return el.getClientRects().length > 0;
      };
      for (const el of Array.from(document.querySelectorAll(selector))) {
        const classText = el.getAttribute("class") ?? "";
        const containerLike = /container|wrapper|group/i.test(classText);
        if (containerLike && el.querySelector(selector)) continue;
        const parentHit = el.parentElement?.closest(selector);
        if (parentHit) {
          const parentClass = parentHit.getAttribute("class") ?? "";
          if (!/container|wrapper|group/i.test(parentClass)) continue;
        }
        if (!isVisible(el)) continue;
        const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
        if (!text || seen.has(text)) continue;
        seen.add(text);
        const tone = /error|danger/i.test(classText) ? "error" : /warn/i.test(classText) ? "warning" : "info";
        messages.push({ text: text.slice(0, 500), tone });
      }
      return messages;
    });
  } catch {
    return [];
  }
}
function formatPageMessages(messages) {
  if (messages.length === 0) return void 0;
  const parts = messages.map((message) => {
    const label = message.tone === "error" ? "Fehler" : message.tone === "warning" ? "Warnung" : "Hinweis";
    return `${label}: ${message.text}`;
  });
  return `Seitenmeldung${messages.length === 1 ? "" : "en"}: ${parts.join(" | ")}`;
}
function shouldReadPageMessages(step) {
  return step.type === "upload" || step.type === "wait" || step.type === "waitFor" || step.type === "click" && step.isSubmit === true;
}
async function typeIntoElement(page, ref, text, clearFirst, timeout) {
  const resolved = await resolveElement(page, ref, timeout);
  const loc = resolved.locator;
  await loc.scrollIntoViewIfNeeded().catch(() => void 0);
  await loc.click({ timeout: 5e3 }).catch(() => void 0);
  if (clearFirst) {
    await loc.fill("");
  }
  await loc.fill(text);
  const readBack = await loc.inputValue().catch(() => null);
  if (readBack !== null && readBack !== text) {
    await loc.click();
    await page.keyboard.press("Control+a");
    await page.keyboard.press("Delete");
    await loc.pressSequentially(text, { delay: 5 });
  }
}
async function typeTags(page, ref, tags, mode, timeout) {
  const resolved = await resolveElement(page, ref, timeout);
  const loc = resolved.locator;
  await loc.click({ timeout: 5e3 });
  for (const tag of tags) {
    await loc.pressSequentially(tag, { delay: 8 });
    await page.keyboard.press(mode === "enter" ? "Enter" : "Space");
    await page.waitForTimeout(150);
  }
}
async function resolveFileInput(page, ref, timeout) {
  const resolved = await resolveElement(page, ref, timeout);
  const tag = await resolved.locator.evaluate((el) => el.tagName).catch(() => "");
  const type = await resolved.locator.getAttribute("type").catch(() => null);
  if (tag === "INPUT" && type === "file") {
    return resolved.locator;
  }
  const nested = resolved.locator.locator('input[type="file"]');
  if (await nested.count() > 0) return nested.first();
  const sibling = resolved.locator.locator('xpath=ancestor::*[self::div or self::label or self::form][1]//input[@type="file"]');
  if (await sibling.count().catch(() => 0) > 0) return sibling.first();
  const anyInput = resolved.frame.locator('input[type="file"]');
  const count = await anyInput.count().catch(() => 0);
  if (count > 0) {
    for (let i = 0; i < count; i++) {
      if (await anyInput.nth(i).isVisible().catch(() => false)) return anyInput.nth(i);
    }
    return anyInput.first();
  }
  throw new Error("Kein Datei-Upload-Feld (input[type=file]) gefunden");
}
function withInteractionTimeout(promise, timeoutMs, description) {
  const timeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_INTERACTION_TIMEOUT_MS;
  return new Promise((resolve2, reject) => {
    const timer = setTimeout(() => {
      const seconds = Math.max(1, Math.round(timeout / 1e3));
      reject(new Error(`Keine Antwort auf ${description} innerhalb von ${seconds} Sekunden`));
    }, timeout);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve2(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}
async function runFlow(dataset, siteId, flow, opts, cb) {
  const login = storage.resolveLogin(siteId, opts.loginId);
  const run = {
    id: newId(),
    ...dataset ? { datasetId: dataset.id, datasetTitle: dataset.title } : {},
    siteId,
    siteName: "",
    flowId: flow.id,
    flowName: flow.name,
    loginId: login?.id,
    loginName: login?.name,
    status: "running",
    startedAt: (/* @__PURE__ */ new Date()).toISOString(),
    captured: {},
    log: []
  };
  const state = { run, aborted: false };
  activeRuns.set(run.id, state);
  const stepTimeout = opts.stepTimeoutMs ?? 1e4;
  const interactionTimeout = opts.interactionTimeoutMs ?? DEFAULT_INTERACTION_TIMEOUT_MS;
  const autoSubmit = opts.autoSubmit ?? flow.autoSubmit;
  let lastSubmitAt = 0;
  let lastSubmitUrl = "";
  let lastSubmitLogEntry = null;
  let page = null;
  const needsBrowser = flow.steps.some((step) => !step.disabled && step.type !== "apiRequest");
  const runVars = {};
  const sensitiveValues = /* @__PURE__ */ new Set();
  let sessionDataPromise = null;
  const apiAccessor = {
    vars: runVars,
    dataset,
    sensitiveValues,
    getSessionData: () => {
      if (!sessionDataPromise) {
        sessionDataPromise = (async () => {
          const site = storage.getSite(siteId);
          const baseUrl = site?.baseUrl || flow.startUrl || "https://";
          const snapshot = await sessionManager.readSessionData(siteId, opts.loginId, baseUrl);
          const cookies = {};
          for (const cookie of snapshot.cookies) cookies[cookie.name] = cookie.value;
          const localStorageData = {};
          for (const entry of snapshot.localStorage) localStorageData[entry.key] = entry.value;
          return { cookies, localStorage: localStorageData };
        })();
        sessionDataPromise.catch(() => {
          sessionDataPromise = null;
        });
      }
      return sessionDataPromise;
    },
    getFallbackPage: async () => {
      if (page && !page.isClosed()) return page;
      page = await sessionManager.newPage(siteId, opts.loginId, { headlessOverride: opts.headlessOverride });
      page.setDefaultTimeout(stepTimeout);
      return page;
    }
  };
  const update = () => {
    storage.saveRun(run);
    cb.onUpdate({ ...run, log: [...run.log] });
  };
  try {
    update();
    if (needsBrowser) {
      page = await sessionManager.newPage(siteId, opts.loginId, { headlessOverride: opts.headlessOverride });
      page.setDefaultTimeout(stepTimeout);
    }
    if (login) storage.touchLogin(login.id);
    if (flow.startUrl && page) {
      await page.goto(flow.startUrl, { waitUntil: "domcontentloaded", timeout: 3e4 }).catch((err) => {
        run.log.push({
          stepId: "nav",
          stepIndex: -1,
          stepType: "navigate",
          status: "error",
          message: `Navigation fehlgeschlagen: ${err.message}`,
          at: (/* @__PURE__ */ new Date()).toISOString()
        });
      });
      await page.waitForTimeout(800);
    }
    for (let i = 0; i < flow.steps.length; i++) {
      const step = flow.steps[i];
      const stepStart = Date.now();
      if (state.aborted) {
        run.status = "aborted";
        run.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
        update();
        return run;
      }
      if (step.disabled) {
        logStep(run, step, i, "skipped", stepStart, "deaktiviert");
        update();
        continue;
      }
      try {
        const stepResult = await executeStep(page, step, dataset, run, {
          autoSubmit,
          stepTimeout: step.optional ? Math.min(stepTimeout, 4e3) : stepTimeout,
          requestInput: (label) => withInteractionTimeout(
            cb.requestInput(run.id, label),
            interactionTimeout,
            `die Eingabeaufforderung \u201E${label}\u201C`
          ),
          waitForUserConfirm: (msg) => {
            run.status = "waiting_user";
            update();
            return withInteractionTimeout(
              cb.waitForUserConfirm(run.id, msg),
              interactionTimeout,
              "die Best\xE4tigungspause"
            ).then((mode) => {
              if (state.aborted) throw new RunAbortedError();
              if (run.status === "waiting_user") run.status = "running";
              update();
              return mode;
            });
          },
          isAborted: () => state.aborted,
          api: apiAccessor,
          siteId,
          loginId: opts.loginId
        });
        if (step.type === "click" && step.isSubmit && page) {
          lastSubmitAt = Date.now();
          lastSubmitUrl = page.url();
        }
        const messageParts = [];
        if (step.type === "upload") {
          const count = stepResult?.filesUploaded;
          const fileCount = count === void 0 ? void 0 : count === 1 ? "1 Datei" : `${count} Dateien`;
          if (step.slotName) {
            messageParts.push(`Upload-Slot \u201E${step.slotName}\u201C${fileCount ? `: ${fileCount}` : ""}`);
          } else if (fileCount) {
            messageParts.push(`${fileCount} hochgeladen`);
          }
        }
        if (step.type === "apiRequest" && stepResult?.apiRequest) {
          const outcome = stepResult.apiRequest;
          messageParts.push(
            `HTTP ${outcome.status} (${outcome.mode === "direct" ? "direkt" : "Browser-Kontext"})` + (outcome.expectSummary ? ` \xB7 ${outcome.expectSummary}` : "") + (outcome.extractedSummary ? ` \xB7 ${outcome.extractedSummary}` : "")
          );
        }
        if (page && shouldReadPageMessages(step)) {
          const pageMessage = formatPageMessages(await readPageMessages(page));
          if (pageMessage) messageParts.push(pageMessage);
        }
        logStep(run, step, i, "ok", stepStart, messageParts.length > 0 ? messageParts.join(" \xB7 ") : void 0);
        if (step.type === "click" && step.isSubmit) {
          lastSubmitLogEntry = run.log[run.log.length - 1] ?? null;
        }
        update();
      } catch (err) {
        if (err instanceof RunAbortedError) {
          run.status = "aborted";
          run.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
          update();
          return run;
        }
        if (step.type === "click" && err instanceof ElementNotFoundError && page) {
          const coords = coordsStrategy(step.target);
          if (coords) {
            try {
              await clickByCoords(page, coords.value);
              logStep(run, step, i, "ok", stepStart, "per Koordinaten-Fallback");
              update();
              continue;
            } catch {
            }
          }
        }
        let message = err instanceof Error ? err.message : String(err);
        if (page) {
          const pageMessage = formatPageMessages(await readPageMessages(page));
          if (pageMessage) message = `${message} \xB7 ${pageMessage}`;
        }
        if (step.type === "upload" && step.slotName) {
          message = `Upload-Slot \u201E${step.slotName}\u201C: ${message}`;
        }
        if (step.optional) {
          logStep(run, step, i, "skipped", stepStart, `optional, Fehler: ${message}`);
          update();
          continue;
        }
        logStep(run, step, i, "error", stepStart, message);
        run.status = "error";
        run.errorStepIndex = i;
        run.errorMessage = `Schritt ${i + 1} (${step.type}${step.note ? ": " + step.note : ""}): ${message}`;
        run.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
        update();
        return run;
      }
    }
    if (run.status !== "waiting_user") {
      if (lastSubmitAt > 0 && page) {
        const deadline = lastSubmitAt + 6e3;
        while (Date.now() < deadline) {
          let current = "";
          try {
            current = page.url();
          } catch {
            break;
          }
          if (current && lastSubmitUrl && current !== lastSubmitUrl) break;
          await page.waitForTimeout(250).catch(() => void 0);
        }
        const pageMessage = formatPageMessages(await readPageMessages(page));
        if (pageMessage && lastSubmitLogEntry && !lastSubmitLogEntry.message?.includes(pageMessage)) {
          lastSubmitLogEntry.message = lastSubmitLogEntry.message ? `${lastSubmitLogEntry.message} \xB7 ${pageMessage}` : pageMessage;
        }
      }
      if (page) {
        try {
          run.resultUrl = page.url();
        } catch {
        }
      }
      run.status = "success";
    }
    run.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
    update();
    return run;
  } catch (err) {
    run.status = "error";
    run.errorMessage = err instanceof Error ? err.message : String(err);
    run.finishedAt = (/* @__PURE__ */ new Date()).toISOString();
    update();
    return run;
  } finally {
    activeRuns.delete(run.id);
    if (page && !opts.keepOpen && run.status === "success") {
      await page.close().catch(() => void 0);
    }
  }
}
async function executeStep(pageOrNull, step, dataset, run, ctx) {
  if (!dataset && stepUsesDataset(step)) throw new Error(DATASET_REQUIRED_STEP_ERROR);
  if (step.type === "apiRequest") {
    const outcome = await executeApiRequestStep(step, ctx.api, ctx.siteId, ctx.loginId);
    for (const rule of step.extract ?? []) {
      if (ctx.api.vars[rule.key] !== void 0) run.captured[rule.key] = ctx.api.vars[rule.key];
    }
    return { apiRequest: outcome };
  }
  if (!pageOrNull) throw new Error("Interner Fehler: Browser-Schritt ohne Browser-Seite");
  const page = pageOrNull;
  switch (step.type) {
    case "navigate": {
      await page.goto(step.url, { waitUntil: "domcontentloaded", timeout: 3e4 });
      await page.waitForTimeout(500);
      return;
    }
    case "click": {
      if (step.isSubmit && !ctx.autoSubmit) {
        const mode = await ctx.waitForUserConfirm(
          "Letzter Schritt: Pr\xFCfe im Browser, ob alles stimmt. Dann automatisch absenden lassen \u2013 oder selbst im Browser absenden."
        );
        if (mode === "skip") return;
      }
      if (ctx.isAborted()) throw new RunAbortedError();
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      await resolved.locator.scrollIntoViewIfNeeded().catch(() => void 0);
      await page.waitForTimeout(150);
      await resolved.locator.click({ timeout: ctx.stepTimeout });
      await page.waitForTimeout(400);
      return;
    }
    case "type": {
      let promptValue;
      if (step.source.kind === "prompt") {
        promptValue = await ctx.requestInput(step.source.promptLabel);
      }
      if (step.source.kind === "datasetField" && step.source.field === "tags" && (step.source.transform?.tagMode === "enter" || step.source.transform?.tagMode === "space")) {
        const entry = requireDatasetForStep(dataset);
        const prefix = step.source.transform?.hashtagPrefix;
        const tags = entry.tags.map((t) => prefix ? t.startsWith("#") ? t : "#" + t : t.replace(/^#/, ""));
        await typeTags(page, step.target, tags, step.source.transform.tagMode, ctx.stepTimeout);
        return;
      }
      const text = resolveValue(step.source, dataset, promptValue);
      await typeIntoElement(page, step.target, text, step.clearFirst ?? true, ctx.stepTimeout);
      return;
    }
    case "press": {
      if (step.target) {
        const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
        await resolved.locator.press(step.key, { timeout: ctx.stepTimeout });
      } else {
        await page.keyboard.press(step.key);
      }
      return;
    }
    case "upload": {
      const files = resolveFiles(step.source, dataset);
      if (files.length === 0) {
        const kindText = step.source.kind === "datasetKind" ? ` der Art \u201E${step.source.fileKind}\u201C` : "";
        throw new Error(`Keine Dateien${kindText} im Eintrag f\xFCr diesen Upload`);
      }
      const input = await resolveFileInput(page, step.target, ctx.stepTimeout);
      await input.setInputFiles(files);
      await page.waitForTimeout(800);
      return { filesUploaded: files.length };
    }
    case "select": {
      let promptValue;
      if (step.source.kind === "prompt") {
        promptValue = await ctx.requestInput(step.source.promptLabel);
      }
      const value = resolveValue(step.source, dataset, promptValue);
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      try {
        await resolved.locator.selectOption({ label: value }, { timeout: 4e3 });
      } catch {
        await resolved.locator.selectOption({ value }, { timeout: 4e3 });
      }
      return;
    }
    case "check": {
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      await resolved.locator.setChecked(step.checked, { timeout: ctx.stepTimeout });
      return;
    }
    case "waitFor": {
      await resolveElement(page, step.target, step.timeoutMs ?? ctx.stepTimeout * 2);
      return;
    }
    case "wait": {
      await page.waitForTimeout(step.ms);
      return;
    }
    case "expectNavigation": {
      const before = page.url();
      await page.waitForURL((url) => url.toString() !== before, {
        timeout: step.timeoutMs ?? 15e3
      });
      return;
    }
    case "captureUrl": {
      run.captured[step.resultKey] = page.url();
      return;
    }
    case "extractText": {
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      const text = await resolved.locator.textContent();
      run.captured[step.resultKey] = (text ?? "").trim();
      return;
    }
    case "assertText": {
      const expected = resolveValue(step.source, dataset);
      const resolved = await resolveElement(page, step.target, ctx.stepTimeout);
      const text = (await resolved.locator.textContent() ?? "").trim();
      if (!text.includes(expected.slice(0, 40))) {
        throw new Error(`Textpr\xFCfung fehlgeschlagen: erwartet "${expected.slice(0, 60)}", gefunden "${text.slice(0, 60)}"`);
      }
      return;
    }
  }
}
var RunAbortedError, activeRuns, DATASET_REQUIRED_STEP_ERROR, DEFAULT_INTERACTION_TIMEOUT_MS;
var init_flowRunner = __esm({
  "src/main/browser/flowRunner.ts"() {
    "use strict";
    init_flowUtils();
    init_elementResolver();
    init_sessionManager();
    init_apiRequestStep();
    init_storage();
    RunAbortedError = class extends Error {
      constructor() {
        super("aborted");
        this.name = "RunAbortedError";
      }
    };
    activeRuns = /* @__PURE__ */ new Map();
    DATASET_REQUIRED_STEP_ERROR = "Dieser Schritt braucht einen Eintrag \u2014 dieser Ablauf verwendet Eintragsdaten, wurde aber ohne Eintrag gestartet.";
    DEFAULT_INTERACTION_TIMEOUT_MS = 5 * 6e4;
  }
});

// src/shared/scheduleUtils.ts
function cleanTime(value) {
  return typeof value === "string" && value.trim() ? value.trim() : void 0;
}
function cleanWeekdays(value) {
  if (!Array.isArray(value)) return void 0;
  const result = [...new Set(value.filter(
    (entry) => typeof entry === "number" && Number.isInteger(entry) && entry >= 0 && entry <= 6
  ))].sort((a, b) => a - b);
  return result;
}
function normalizeSchedulerSchedule(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { type: "startup" };
  const source = raw;
  const type = source.type === "daily" || source.type === "weekly" || source.type === "interval" || source.type === "startup" ? source.type : "startup";
  if (type === "daily") {
    return { type, time: cleanTime(source.time) };
  }
  if (type === "weekly") {
    return {
      type,
      time: cleanTime(source.time),
      weekdays: cleanWeekdays(source.weekdays)
    };
  }
  if (type === "interval") {
    return {
      type,
      intervalMinutes: typeof source.intervalMinutes === "number" ? source.intervalMinutes : void 0
    };
  }
  return { type: "startup" };
}
function parseScheduleTime(time) {
  if (!time) return null;
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}
function validateSchedulerSchedule(schedule, minIntervalMinutes = MIN_SCHEDULER_INTERVAL_MINUTES) {
  if (schedule.type === "startup") return null;
  if (schedule.type === "daily" || schedule.type === "weekly") {
    if (!parseScheduleTime(schedule.time)) return "timeInvalid";
  }
  if (schedule.type === "weekly" && (!schedule.weekdays || schedule.weekdays.length === 0)) {
    return "weekdaysRequired";
  }
  if (schedule.type === "interval") {
    const minutes = schedule.intervalMinutes;
    if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) {
      return "intervalInvalid";
    }
    if (minutes < minIntervalMinutes) return "intervalTooSmall";
  }
  return null;
}
function localDateAtTime(day, hour, minute) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0);
}
function validWeekdaySet(weekdays) {
  return new Set((weekdays ?? []).filter((entry) => Number.isInteger(entry) && entry >= 0 && entry <= 6));
}
function nextScheduledRunAt(schedule, lastRunAt, from = /* @__PURE__ */ new Date(), intervalAnchorAt) {
  const fromMs = from.getTime();
  if (!Number.isFinite(fromMs)) return null;
  if (schedule.type === "daily" || schedule.type === "weekly") {
    const time = parseScheduleTime(schedule.time);
    if (!time) return null;
    if (schedule.type === "daily") {
      let candidate = localDateAtTime(from, time.hour, time.minute);
      if (candidate.getTime() <= fromMs) {
        candidate = localDateAtTime(
          new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1),
          time.hour,
          time.minute
        );
      }
      return candidate;
    }
    const weekdays = validWeekdaySet(schedule.weekdays);
    if (weekdays.size === 0) return null;
    for (let offset = 0; offset <= 7; offset += 1) {
      const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
      if (!weekdays.has(day.getDay())) continue;
      const candidate = localDateAtTime(day, time.hour, time.minute);
      if (candidate.getTime() > fromMs) return candidate;
    }
    return null;
  }
  if (schedule.type === "interval") {
    const minutes = schedule.intervalMinutes;
    if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) return null;
    const intervalMs = Math.max(1, Math.round(minutes * 6e4));
    const lastMs = lastRunAt ? Date.parse(lastRunAt) : Number.NaN;
    const configuredAnchorMs = intervalAnchorAt ? Date.parse(intervalAnchorAt) : Number.NaN;
    const anchorMs = Number.isFinite(lastMs) ? lastMs : Number.isFinite(configuredAnchorMs) ? configuredAnchorMs : fromMs;
    let nextMs = anchorMs + intervalMs;
    if (nextMs <= fromMs) {
      const missedIntervals = Math.floor((fromMs - nextMs) / intervalMs) + 1;
      nextMs += missedIntervals * intervalMs;
    }
    return new Date(nextMs);
  }
  return null;
}
var MIN_SCHEDULER_INTERVAL_MINUTES;
var init_scheduleUtils = __esm({
  "src/shared/scheduleUtils.ts"() {
    "use strict";
    MIN_SCHEDULER_INTERVAL_MINUTES = 5;
  }
});

// src/main/creationTransfer.ts
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function containsPlaceholderReference(value) {
  return typeof value === "string" && value.includes("{{");
}
function deepStripSensitiveKeys(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => deepStripSensitiveKeys(entry));
  }
  if (!isPlainObject(value)) return value;
  const result = {};
  for (const [key, entryValue] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key) && !containsPlaceholderReference(entryValue)) {
      continue;
    }
    result[key] = deepStripSensitiveKeys(entryValue);
  }
  return result;
}
function stepTargetText(step) {
  if (!("target" in step) || !step.target) return "";
  const target = step.target;
  const parts = [];
  if (target.label) parts.push(target.label);
  if (target.textSnippet) parts.push(target.textSnippet);
  if (target.tagName) parts.push(target.tagName);
  for (const strategy of target.strategies ?? []) {
    parts.push(`${strategy.kind}=${strategy.value}`);
  }
  return parts.join(" ");
}
function looksLikeFixedSource(step) {
  if (!("source" in step) || !step.source) return false;
  const source = step.source;
  return source.kind === "fixed" && typeof source.value === "string";
}
function scanFlowForSensitiveContent(flow) {
  const warnings = [];
  flow.steps.forEach((step, index) => {
    const position = `Schritt ${index + 1} im Ablauf \u201E${flow.name}"`;
    if (looksLikeFixedSource(step) && step.source.value.trim().length > 0) {
      const context = `${stepTargetText(step)} ${step.note ?? ""}`;
      if (CREDENTIAL_HINT_PATTERN.test(context) && !containsPlaceholderReference(step.source.value)) {
        warnings.push(
          `${position}: fester Text in einem Feld, das nach Passwort/Token aussieht. Der Wert steht im Klartext in der Exportdatei \u2014 bitte vor dem Teilen entfernen.`
        );
      }
    }
    if (step.type === "apiRequest" && step.headers) {
      for (const [header, value] of Object.entries(step.headers)) {
        if (!CREDENTIAL_HEADER_PATTERN.test(header)) continue;
        if (containsPlaceholderReference(value)) continue;
        if (typeof value === "string" && value.trim().length >= 8) {
          warnings.push(
            `${position}: der Header \u201E${header}" enth\xE4lt einen fest eingetragenen Wert, der wie echte Zugangsdaten aussieht. Besser ein Geheimnis per {{env.\u2026}}-Platzhalter (Einstellungen \u2192 Geheimnisse) oder einen {{cookie.\u2026}}-Platzhalter verwenden.`
          );
        }
      }
    }
    if (step.type === "upload" && step.source.kind === "fixedFiles" && step.source.paths.length > 0) {
      warnings.push(
        `${position}: feste Dateipfade (z. B. \u201E${step.source.paths[0]}") verweisen auf den lokalen Rechner des Erstellers und funktionieren auf anderen Rechnern nicht.`
      );
    }
  });
  return warnings;
}
function buildExportFile(kind, name, warnings) {
  return {
    format: CREATION_EXPORT_FORMAT,
    version: CREATION_EXPORT_VERSION,
    exportedAt: (/* @__PURE__ */ new Date()).toISOString(),
    kind,
    name,
    warnings: warnings.length > 0 ? warnings : void 0
  };
}
function buildSiteExportFile(site) {
  const warnings = [];
  for (const flow of site.flows) {
    warnings.push(...scanFlowForSensitiveContent(flow));
  }
  const exportSite = deepStripSensitiveKeys({
    id: site.id,
    name: site.name,
    baseUrl: site.baseUrl,
    loginUrl: site.loginUrl,
    createdAt: site.createdAt,
    flows: site.flows,
    notes: site.notes
  });
  const file = buildExportFile("site", site.name, warnings);
  file.site = exportSite;
  return { file, warnings };
}
function buildFormExportFile(form) {
  const exportForm = deepStripSensitiveKeys({
    id: form.id,
    name: form.name,
    description: form.description,
    fields: form.fields,
    createdAt: form.createdAt,
    updatedAt: form.updatedAt
  });
  const file = buildExportFile("form", form.name, []);
  file.form = exportForm;
  return { file, warnings: [] };
}
function serializeCreationExport(file) {
  return JSON.stringify(file, null, 2);
}
function fail(message) {
  throw new Error(message);
}
function validateTarget(target, where) {
  if (!isPlainObject(target)) fail(`${where}: das Zielelement fehlt oder ist ung\xFCltig.`);
  if (!Array.isArray(target.strategies)) {
    fail(`${where}: dem Zielelement fehlt die Strategie-Liste.`);
  }
}
function validateStep(step, index, flowName) {
  const where = `Schritt ${index + 1} im Ablauf \u201E${flowName}"`;
  if (!isPlainObject(step)) fail(`${where} ist ung\xFCltig (kein Objekt).`);
  const type = step.type;
  if (typeof type !== "string" || !STEP_TYPES.has(type)) {
    fail(`${where} hat einen unbekannten Typ${typeof type === "string" ? ` (\u201E${type}")` : ""}.`);
  }
  switch (type) {
    case "navigate":
      if (typeof step.url !== "string" || !step.url.trim()) fail(`${where}: die Navigations-URL fehlt.`);
      break;
    case "click":
    case "waitFor":
    case "check":
      validateTarget(step.target, where);
      break;
    case "type":
    case "select":
    case "assertText":
      validateTarget(step.target, where);
      if (!isPlainObject(step.source) || typeof step.source.kind !== "string") {
        fail(`${where}: die Wertquelle fehlt oder ist ung\xFCltig.`);
      }
      break;
    case "press":
      if (typeof step.key !== "string" || !step.key.trim()) fail(`${where}: die Taste fehlt.`);
      break;
    case "upload":
      validateTarget(step.target, where);
      if (!isPlainObject(step.source) || typeof step.source.kind !== "string") {
        fail(`${where}: die Dateiquelle fehlt oder ist ung\xFCltig.`);
      }
      break;
    case "wait":
      if (typeof step.ms !== "number" || !Number.isFinite(step.ms)) fail(`${where}: die Wartezeit fehlt.`);
      break;
    case "captureUrl":
      if (typeof step.resultKey !== "string" || !step.resultKey.trim()) {
        fail(`${where}: der Ergebnisname fehlt.`);
      }
      break;
    case "extractText":
      validateTarget(step.target, where);
      if (typeof step.resultKey !== "string" || !step.resultKey.trim()) {
        fail(`${where}: der Ergebnisname fehlt.`);
      }
      break;
    case "apiRequest":
      if (step.method !== "GET" && step.method !== "POST") fail(`${where}: die HTTP-Methode ist ung\xFCltig.`);
      if (typeof step.url !== "string" || !step.url.trim()) fail(`${where}: die URL fehlt.`);
      break;
    case "expectNavigation":
      break;
  }
}
function validateFlow(flow, index) {
  const position = `Ablauf ${index + 1}`;
  if (!isPlainObject(flow)) fail(`${position} ist ung\xFCltig (kein Objekt).`);
  const name = typeof flow.name === "string" && flow.name.trim() ? flow.name : position;
  if (typeof flow.name !== "string" || !flow.name.trim()) fail(`${position} hat keinen Namen.`);
  if (typeof flow.startUrl !== "string" || !flow.startUrl.trim()) {
    fail(`Der Ablauf \u201E${name}" hat keine Start-URL.`);
  }
  if (!Array.isArray(flow.steps)) {
    fail(`Der Ablauf \u201E${name}" hat keine g\xFCltige Schrittliste.`);
  }
  flow.steps.forEach((step, stepIndex) => validateStep(step, stepIndex, name));
}
function validateSitePayload(site) {
  if (!isPlainObject(site)) fail("Die Seitendaten in der Exportdatei sind ung\xFCltig.");
  if (typeof site.name !== "string" || !site.name.trim()) fail("Der Seite in der Exportdatei fehlt der Name.");
  if (typeof site.baseUrl !== "string" || !site.baseUrl.trim()) {
    fail("Der Seite in der Exportdatei fehlt die Basis-URL.");
  }
  if (!Array.isArray(site.flows)) fail("Der Seite in der Exportdatei fehlt die Ablauf-Liste.");
  site.flows.forEach((flow, index) => validateFlow(flow, index));
}
function validateFormPayload(form) {
  if (!isPlainObject(form)) fail("Die Formulardaten in der Exportdatei sind ung\xFCltig.");
  if (typeof form.name !== "string" || !form.name.trim()) fail("Dem Formular in der Exportdatei fehlt der Name.");
  if (!Array.isArray(form.fields)) fail("Dem Formular in der Exportdatei fehlt die Feldliste.");
  form.fields.forEach((field, index) => {
    if (!isPlainObject(field) || typeof field.key !== "string" || !field.key.trim() || typeof field.kind !== "string" || !field.kind.trim() || typeof field.label !== "string" || !field.label.trim()) {
      fail(`Feld ${index + 1} des Formulars ist unvollst\xE4ndig (Schl\xFCssel, Art oder Name fehlt).`);
    }
  });
}
function parseCreationExport(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail("Die Datei ist keine g\xFCltige JSON-Datei und kann nicht importiert werden.");
  }
  if (!isPlainObject(parsed)) fail("Die Datei enth\xE4lt kein g\xFCltiges Dandelion-Export-Objekt.");
  const format = parsed.format;
  const isAcceptedFormat = format === CREATION_EXPORT_FORMAT || typeof format === "string" && LEGACY_CREATION_EXPORT_FORMATS.includes(format);
  if (!isAcceptedFormat) {
    fail("Die Datei ist kein Dandelion-Export (die erwartete Format-Kennung fehlt).");
  }
  if (parsed.version !== CREATION_EXPORT_VERSION) {
    fail(
      `Die Export-Version ${typeof parsed.version === "number" || typeof parsed.version === "string" ? `\u201E${String(parsed.version)}" ` : ""}wird nicht unterst\xFCtzt \u2014 erwartet wird Version ${CREATION_EXPORT_VERSION}. Die Datei stammt m\xF6glicherweise aus einer neueren Programmversion.`
    );
  }
  const kind = parsed.kind;
  if (kind !== "site" && kind !== "form") {
    fail('Die Exportdatei hat keinen g\xFCltigen Inhaltstyp (\u201Esite" oder \u201Eform").');
  }
  if (typeof parsed.name !== "string" || !parsed.name.trim()) {
    fail("Der Exportdatei fehlt der Name des Inhalts.");
  }
  if (kind === "site") {
    if (parsed.site === void 0) fail("Die Exportdatei enth\xE4lt keine Seitendaten.");
    validateSitePayload(parsed.site);
  } else {
    if (parsed.form === void 0) fail("Die Exportdatei enth\xE4lt keine Formulardaten.");
    validateFormPayload(parsed.form);
  }
  return parsed;
}
function uniqueImportName(wanted, taken) {
  let candidate = wanted;
  while (taken.has(candidate.trim().toLowerCase())) {
    candidate = `${candidate} (importiert)`;
  }
  return candidate;
}
function remapIds(value, idMap) {
  if (Array.isArray(value)) {
    return value.map((entry) => remapIds(entry, idMap));
  }
  if (!isPlainObject(value)) return value;
  const result = {};
  for (const [key, entryValue] of Object.entries(value)) {
    if (key === "id" && typeof entryValue === "string" && entryValue) {
      const mapped = idMap.get(entryValue) ?? (0, import_crypto4.randomUUID)();
      idMap.set(entryValue, mapped);
      result[key] = mapped;
      continue;
    }
    result[key] = remapIds(entryValue, idMap);
  }
  return result;
}
function rescanWarnings(file) {
  const warnings = /* @__PURE__ */ new Set();
  if (Array.isArray(file.warnings)) {
    for (const carried of file.warnings) {
      if (typeof carried === "string" && carried.trim()) warnings.add(carried);
    }
  }
  if (file.site) {
    for (const flow of file.site.flows) {
      for (const warning of scanFlowForSensitiveContent(flow)) warnings.add(warning);
    }
  }
  return [...warnings];
}
function importCreationPayload(file, store) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const idMap = /* @__PURE__ */ new Map();
  if (file.kind === "site") {
    const source2 = file.site;
    const remapped2 = remapIds(source2, idMap);
    const takenNames2 = new Set(store.listSites().map((site2) => site2.name.trim().toLowerCase()));
    const site = {
      id: remapped2.id,
      name: uniqueImportName(remapped2.name, takenNames2),
      baseUrl: remapped2.baseUrl,
      loginUrl: typeof remapped2.loginUrl === "string" && remapped2.loginUrl.trim() ? remapped2.loginUrl : remapped2.baseUrl,
      createdAt: now,
      flows: remapped2.flows.map((flow) => ({ ...flow, createdAt: now, updatedAt: now })),
      notes: remapped2.notes
    };
    const saved2 = store.saveSite(site);
    store.ensureDefaultLogin(saved2.id);
    return { kind: "site", name: saved2.name, id: saved2.id, warnings: rescanWarnings(file) };
  }
  const source = file.form;
  const remapped = remapIds(source, idMap);
  const takenNames = new Set(store.listForms().map((form2) => form2.name.trim().toLowerCase()));
  const form = {
    id: remapped.id,
    name: uniqueImportName(remapped.name, takenNames),
    description: remapped.description,
    fields: remapped.fields.map((field) => ({ ...field })),
    createdAt: now,
    updatedAt: now
  };
  const saved = store.saveForm(form);
  return { kind: "form", name: saved.name, id: saved.id, warnings: rescanWarnings(file) };
}
var import_crypto4, SENSITIVE_KEY_PATTERN, CREDENTIAL_HINT_PATTERN, CREDENTIAL_HEADER_PATTERN, STEP_TYPES;
var init_creationTransfer = __esm({
  "src/main/creationTransfer.ts"() {
    "use strict";
    import_crypto4 = require("crypto");
    init_types();
    SENSITIVE_KEY_PATTERN = /cookie|localstorage|sessionstorage|session|token|secret/i;
    CREDENTIAL_HINT_PATTERN = /passw|passwort|kennwort|pwd|token|secret|geheim|api[-_]?key/i;
    CREDENTIAL_HEADER_PATTERN = /^(authorization|cookie|x-api-key|x-auth-token|x-access-token|proxy-authorization)$/i;
    STEP_TYPES = /* @__PURE__ */ new Set([
      "navigate",
      "click",
      "type",
      "press",
      "upload",
      "select",
      "check",
      "waitFor",
      "wait",
      "captureUrl",
      "extractText",
      "assertText",
      "expectNavigation",
      "apiRequest"
    ]);
  }
});

// src/main/browser/recorderScript.ts
var RECORDER_SCRIPT_SOURCE, PICKER_SCRIPT_SOURCE;
var init_recorderScript = __esm({
  "src/main/browser/recorderScript.ts"() {
    "use strict";
    RECORDER_SCRIPT_SOURCE = `
(function () {
  if (window.__mfRecorderActive) return;
  window.__mfRecorderActive = true;

  function send(payload) {
    try {
      if (window.__mfSend) {
        window.__mfSend(JSON.stringify(payload));
      }
    } catch (e) {}
  }

  function interactiveTarget(el) {
    var node = el;
    var depth = 0;
    while (node && node.nodeType === 1 && depth < 5) {
      var tag = node.tagName;
      if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'SUMMARY' || tag === 'LABEL') {
        return node;
      }
      var role = node.getAttribute && node.getAttribute('role');
      if (role === 'button' || role === 'link' || role === 'option' || role === 'menuitem' || role === 'tab' || role === 'checkbox' || role === 'combobox') {
        return node;
      }
      node = node.parentElement;
      depth++;
    }
    return el;
  }

  function basePayload(el) {
    return {
      ref: window.__mf ? window.__mf.buildRef(el) : null,
      frameChain: window.__mf ? window.__mf.frameChain() : [],
      url: location.href
    };
  }

  // --- Klicks -------------------------------------------------------------
  document.addEventListener('click', function (ev) {
    if (!ev.isTrusted) return;
    var el = interactiveTarget(ev.target);
    if (!el) return;
    var tag = el.tagName;
    // Texteingaben: Klick nicht als Schritt n\xF6tig, aber f\xFCr Kontext trotzdem senden;
    // die Nachbearbeitung r\xE4umt auf.
    var p = basePayload(el);
    p.kind = 'click';
    send(p);
  }, true);

  // --- Texteingaben (debounced) -------------------------------------------
  var inputTimers = new WeakMap();
  document.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
    var type = (el.getAttribute('type') || 'text').toLowerCase();
    if (el.tagName === 'INPUT' && ['checkbox', 'radio', 'file', 'button', 'submit', 'hidden', 'password'].indexOf(type) >= 0) return;
    var existing = inputTimers.get(el);
    if (existing) clearTimeout(existing);
    inputTimers.set(el, setTimeout(function () {
      var p = basePayload(el);
      p.kind = 'type';
      p.value = el.value;
      send(p);
    }, 900));
  }, true);

  // --- Selects, Checkboxen, Dateien ----------------------------------------
  document.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || el.tagName !== 'SELECT' && el.tagName !== 'INPUT') return;
    if (el.tagName === 'SELECT') {
      var opt = el.options[el.selectedIndex];
      var p = basePayload(el);
      p.kind = 'select';
      p.value = opt ? (opt.label || opt.textContent || opt.value) : el.value;
      send(p);
      return;
    }
    var type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'file') {
      var pf = basePayload(el);
      pf.kind = 'upload';
      send(pf);
      return;
    }
    if (type === 'checkbox' || type === 'radio') {
      var pc = basePayload(el);
      pc.kind = 'check';
      pc.value = el.checked ? 'true' : 'false';
      send(pc);
    }
  }, true);

  // --- Enter/Tab-Tasten -----------------------------------------------------
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter') return;
    var el = ev.target;
    if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA')) return;
    var p = basePayload(el);
    p.kind = 'press';
    p.key = 'Enter';
    send(p);
  }, true);
})();
`;
    PICKER_SCRIPT_SOURCE = `
(function () {
  if (window.__mfPickerActive) return 'already-active';
  window.__mfPickerActive = true;

  var highlight = document.createElement('div');
  highlight.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #ff4081;background:rgba(255,64,129,0.12);transition:all 60ms;display:none;';
  document.documentElement.appendChild(highlight);

  var banner = document.createElement('div');
  banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#1a1a2e;color:#fff;padding:8px 14px;font:13px sans-serif;text-align:center;pointer-events:none;';
  banner.textContent = 'Dandelion Picker: Klicke auf das gew\xFCnschte Element (ESC = Abbrechen)';
  document.documentElement.appendChild(banner);

  var current = null;

  function onMove(ev) {
    var el = document.elementFromPoint(ev.clientX, ev.clientY);
    if (!el || el === highlight || el === banner) return;
    current = el;
    var r = el.getBoundingClientRect();
    highlight.style.display = 'block';
    highlight.style.left = r.left + 'px';
    highlight.style.top = r.top + 'px';
    highlight.style.width = r.width + 'px';
    highlight.style.height = r.height + 'px';
  }

  function cleanup() {
    document.removeEventListener('mousemove', onMove, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
    highlight.remove();
    banner.remove();
    window.__mfPickerActive = false;
  }

  function onClick(ev) {
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
    var el = current || ev.target;
    var ref = window.__mf ? window.__mf.buildRef(el) : null;
    cleanup();
    try {
      if (window.__mfPick) {
        window.__mfPick(JSON.stringify({ ref: ref, url: location.href }));
      }
    } catch (e) {}
  }

  function onKey(ev) {
    if (ev.key === 'Escape') {
      cleanup();
      try {
        if (window.__mfPick) window.__mfPick(JSON.stringify({ cancelled: true }));
      } catch (e) {}
    }
  }

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  return 'active';
})();
`;
  }
});

// src/main/browser/browserController.ts
function controllerKey(siteId, loginId) {
  if (loginId) return `${siteId}:${loginId}`;
  const resolved = storage.resolveLogin(siteId);
  return `${siteId}:${resolved?.id ?? LEGACY_FALLBACK_LOGIN2}`;
}
function parsePayload(raw) {
  try {
    if (typeof raw === "string") return JSON.parse(raw);
    if (raw && typeof raw === "object") return raw;
  } catch {
  }
  return null;
}
function isExpectedOrigin(siteId, frameUrl) {
  if (!frameUrl) return true;
  try {
    const site = storage.getSite(siteId);
    if (!site) return true;
    const baseHost = new URL(site.baseUrl).hostname.replace(/^www\./, "");
    const frameHost = new URL(frameUrl).hostname.replace(/^www\./, "");
    return frameHost === baseHost || frameHost.endsWith("." + baseHost) || frameUrl.startsWith("about:") || frameUrl.startsWith("data:");
  } catch {
    return true;
  }
}
async function registerBindings(context, siteId, loginId) {
  if (bindingsRegistered.has(context)) return;
  bindingsRegistered.add(context);
  const key = `${siteId}:${loginId ?? LEGACY_FALLBACK_LOGIN2}`;
  await context.exposeBinding("__mfSend", (source, raw) => {
    const session = recorderSessions.get(key);
    if (!session) return;
    if (!isExpectedOrigin(siteId, source.frame?.url())) return;
    const payload = parsePayload(raw);
    if (!payload || !payload.kind) return;
    const ev = {
      kind: payload.kind,
      target: payload.ref ?? void 0,
      value: payload.value,
      key: payload.key,
      url: payload.url ?? source.page?.url(),
      at: (/* @__PURE__ */ new Date()).toISOString()
    };
    session.events.push(ev);
    session.onEvent?.(ev);
  }).catch((err) => console.error("exposeBinding __mfSend fehlgeschlagen:", err));
  await context.exposeBinding("__mfPick", (_source, raw) => {
    const session = pickerSessions.get(key);
    if (!session) return;
    clearTimeout(session.timer);
    pickerSessions.delete(key);
    const payload = parsePayload(raw);
    if (!payload || payload.cancelled) {
      session.resolve(null);
      return;
    }
    session.resolve(payload.ref ?? null);
  }).catch((err) => console.error("exposeBinding __mfPick fehlgeschlagen:", err));
}
async function startRecording(siteId, startUrl, onEvent, loginId) {
  const key = controllerKey(siteId, loginId);
  await stopRecordingInternal(siteId, false, loginId);
  const page = await sessionManager.getPage(siteId, loginId);
  const session = { siteId, events: [], listeners: [], onEvent };
  recorderSessions.set(key, session);
  const navHandlers = /* @__PURE__ */ new Map();
  const trackNav = (p) => {
    const frameHandler = (frame) => {
      if (frame !== p.mainFrame()) return;
      const s = recorderSessions.get(key);
      if (!s || p.isClosed()) return;
      const ev = { kind: "navigate", url: p.url(), at: (/* @__PURE__ */ new Date()).toISOString() };
      s.events.push(ev);
      s.onEvent?.(ev);
    };
    navHandlers.set(p, frameHandler);
    p.on("framenavigated", frameHandler);
  };
  const context = page.context();
  trackNav(page);
  context.on("page", trackNav);
  session.listeners.push(() => context.off("page", trackNav));
  session.listeners.push(() => {
    for (const [p, handler] of navHandlers) {
      p.off("framenavigated", handler);
    }
    navHandlers.clear();
  });
  await context.addInitScript(RECORDER_SCRIPT_SOURCE).catch(() => void 0);
  await page.evaluate(RECORDER_SCRIPT_SOURCE).catch(() => void 0);
  for (const frame of page.frames()) {
    if (frame !== page.mainFrame()) {
      await frame.evaluate(CAPTURE_SCRIPT_SOURCE + "\n" + RECORDER_SCRIPT_SOURCE).catch(() => void 0);
    }
  }
  if (startUrl && page.url() !== startUrl) {
    await page.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 3e4 }).catch(() => void 0);
  }
  await page.bringToFront().catch(() => void 0);
}
async function stopRecordingInternal(siteId, cleanup, loginId) {
  const key = controllerKey(siteId, loginId);
  const session = recorderSessions.get(key);
  if (!session) return [];
  recorderSessions.delete(key);
  for (const off of session.listeners) {
    try {
      off();
    } catch {
    }
  }
  if (cleanup) {
    const pages = sessionManager.isOpen(siteId, loginId) ? [await sessionManager.getPage(siteId, loginId)] : [];
    for (const p of pages) {
      await p.evaluate("window.__mfRecorderActive = false").catch(() => void 0);
    }
  }
  return postProcessEvents(session.events);
}
async function stopRecording(siteId, loginId) {
  return stopRecordingInternal(siteId, true, loginId);
}
function postProcessEvents(events) {
  const out = [];
  const key = (t) => t ? `${t.tagName}|${t.textSnippet}|${t.strategies[0]?.value ?? ""}` : "";
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const next = events[i + 1];
    if (ev.kind === "click" && next && (next.kind === "type" || next.kind === "check" || next.kind === "select") && key(ev.target) === key(next.target) && ev.target && ["INPUT", "TEXTAREA", "SELECT"].includes(ev.target.tagName ?? "")) {
      continue;
    }
    const prev = out[out.length - 1];
    if (ev.kind === "click" && prev?.kind === "click" && key(prev.target) === key(ev.target) && new Date(ev.at).getTime() - new Date(prev.at).getTime() < 400) {
      continue;
    }
    out.push(ev);
  }
  return out;
}
async function pickElement(siteId, url, loginId) {
  const key = controllerKey(siteId, loginId);
  const existing = pickerSessions.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    existing.resolve(null);
    pickerSessions.delete(key);
  }
  const page = await sessionManager.getPage(siteId, loginId);
  if (url && page.url() !== url) {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 3e4 }).catch(() => void 0);
    await page.waitForTimeout(600);
  }
  await page.bringToFront().catch(() => void 0);
  return new Promise((resolve2) => {
    const timer = setTimeout(() => {
      pickerSessions.delete(key);
      resolve2(null);
    }, 18e4);
    pickerSessions.set(key, { siteId, resolve: resolve2, timer });
    const cancel = () => {
      const sess = pickerSessions.get(key);
      if (!sess) return;
      clearTimeout(sess.timer);
      pickerSessions.delete(key);
      sess.resolve(null);
    };
    page.once("close", cancel);
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) cancel();
    });
    page.evaluate(PICKER_SCRIPT_SOURCE).catch(() => {
      cancel();
    });
  });
}
var recorderSessions, pickerSessions, bindingsRegistered, LEGACY_FALLBACK_LOGIN2;
var init_browserController = __esm({
  "src/main/browser/browserController.ts"() {
    "use strict";
    init_sessionManager();
    init_storage();
    init_recorderScript();
    init_captureScript();
    recorderSessions = /* @__PURE__ */ new Map();
    pickerSessions = /* @__PURE__ */ new Map();
    bindingsRegistered = /* @__PURE__ */ new WeakSet();
    LEGACY_FALLBACK_LOGIN2 = "legacy-flat-profile";
  }
});

// src/main/notifier.ts
function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.round(ms / 1e3));
  if (totalSeconds < 60) return `${totalSeconds} s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")} min`;
}
function clip(text, limit) {
  const flat = text.replace(/\s*\n\s*/g, " \xB7 ").trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1)}\u2026`;
}
function buildRunNotificationText(event) {
  const login = event.loginName?.trim() || "\u2014";
  const head = event.status === "success" ? `\u2705 Lauf erfolgreich: ${event.siteName} \u2014 ${event.flowName} \xB7 ${login} \xB7 ${formatDuration(event.durationMs)}` : `\u274C Lauf fehlgeschlagen: ${event.siteName} \u2014 ${event.flowName} \xB7 ${login}`;
  const lines = [head];
  if (event.status === "error" && event.errorMessage?.trim()) {
    lines.push(clip(event.errorMessage, ERROR_TEXT_LIMIT));
  }
  if (event.triggeredBy?.trim()) {
    lines.push(`Ausl\xF6ser: ${event.triggeredBy.trim()}`);
  }
  return lines.join("\n");
}
async function fetchWithTimeout(url, init, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(`Keine Antwort innerhalb von ${Math.round(timeoutMs / 1e3)} Sekunden`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
async function ensure2xx(response, service) {
  if (response.status >= 200 && response.status < 300) return;
  const body = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
  throw new Error(`${service} meldet HTTP ${response.status}${body ? `: ${body}` : ""}`);
}
function isHttpUrl(value) {
  return /^https?:\/\//i.test(value.trim());
}
function telegramApiBase() {
  return (process.env.MF_TELEGRAM_API_BASE?.trim() || "https://api.telegram.org").replace(/\/+$/, "");
}
async function sendTelegram(cfg, text) {
  const token = cfg.botToken.trim();
  const chatIdRaw = cfg.chatId.trim();
  if (!token || !chatIdRaw) {
    throw new Error("Telegram ist unvollst\xE4ndig konfiguriert: Bot-Token und Chat-ID werden ben\xF6tigt.");
  }
  const chatId = /^-?\d+$/.test(chatIdRaw) ? Number(chatIdRaw) : chatIdRaw;
  const response = await fetchWithTimeout(
    `${telegramApiBase()}/bot${token}/sendMessage`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text })
    },
    NOTIFY_REQUEST_TIMEOUT_MS
  );
  await ensure2xx(response, "Telegram");
}
async function sendNtfy(cfg, text, title) {
  const topic = cfg.topic.trim().replace(/^\/+/, "");
  if (!topic) {
    throw new Error("ntfy ist unvollst\xE4ndig konfiguriert: Ein Topic wird ben\xF6tigt.");
  }
  const server = (cfg.server.trim() || "https://ntfy.sh").replace(/\/+$/, "");
  if (!isHttpUrl(server)) {
    throw new Error(`ntfy-Server ist keine g\xFCltige http(s)-URL: \u201E${cfg.server}\u201C`);
  }
  const headers = {
    // Header-Werte bleiben bewusst ASCII — Umlaute/Emoji stehen im Body.
    Title: title,
    "content-type": "text/plain; charset=utf-8"
  };
  if (cfg.token?.trim()) {
    headers.Authorization = `Bearer ${cfg.token.trim()}`;
  }
  const response = await fetchWithTimeout(
    `${server}/${topic}`,
    { method: "POST", headers, body: text },
    NOTIFY_REQUEST_TIMEOUT_MS
  );
  await ensure2xx(response, "ntfy");
}
async function sendDiscord(cfg, text) {
  const url = cfg.webhookUrl.trim();
  if (!isHttpUrl(url)) {
    throw new Error("Discord ist unvollst\xE4ndig konfiguriert: Eine g\xFCltige Webhook-URL wird ben\xF6tigt.");
  }
  const content = text.length > DISCORD_CONTENT_LIMIT ? `${text.slice(0, DISCORD_CONTENT_LIMIT - 1)}\u2026` : text;
  const response = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content })
    },
    NOTIFY_REQUEST_TIMEOUT_MS
  );
  await ensure2xx(response, "Discord");
}
function buildRunVars(event) {
  return {
    site: event.siteName,
    flow: event.flowName,
    login: event.loginName ?? "",
    status: event.status,
    error: event.errorMessage ?? "",
    duration: String(Math.max(0, Math.round(event.durationMs / 1e3))),
    triggeredBy: event.triggeredBy ?? ""
  };
}
function addCustomWarning(state, message) {
  if (state.warningSet.has(message)) return;
  state.warningSet.add(message);
  console.warn(`[notifier] custom: ${message}`);
}
async function loadCustomSession(state) {
  if (state.sessionRequested) return state.session;
  state.sessionRequested = true;
  if (!state.cfg.loginSiteId) {
    addCustomWarning(
      state,
      "Die Vorlage verwendet cookie./localStorage.-Platzhalter, aber es ist kein Login als Profil-Quelle gew\xE4hlt \u2014 die Platzhalter bleiben ungel\xF6st stehen."
    );
    return null;
  }
  if (!state.deps?.sessionAccessor) {
    addCustomWarning(state, "Kein Profil-Zugriff verf\xFCgbar \u2014 cookie./localStorage.-Platzhalter bleiben ungel\xF6st stehen.");
    return null;
  }
  try {
    state.session = await state.deps.sessionAccessor(state.cfg.loginSiteId, state.cfg.loginId);
  } catch (err) {
    addCustomWarning(
      state,
      `Session-Daten des gew\xE4hlten Profils konnten nicht gelesen werden: ${err instanceof Error ? err.message : String(err)} \u2014 die Platzhalter bleiben ungel\xF6st stehen.`
    );
  }
  return state.session;
}
async function interpolateCustomTemplate(template, state) {
  const session = referencesSessionPlaceholders(template) ? await loadCustomSession(state) : null;
  return interpolatePlaceholders(template, {
    unresolved: "keep",
    resolve: (expr) => {
      const builtin = builtinPlaceholderValue(expr);
      if (builtin !== void 0) return builtin;
      const dot = expr.indexOf(".");
      const prefix = dot > 0 ? expr.slice(0, dot) : "";
      const name = dot > 0 ? expr.slice(dot + 1) : "";
      if (prefix === "run") return state.runVars[name];
      if (prefix === "cookie") return session?.cookies[name];
      if (prefix === "localStorage") return session?.localStorage[name];
      if (prefix === "env") return getSecretValue(name);
      return void 0;
    },
    onUnresolved: (expr) => {
      const dot = expr.indexOf(".");
      const prefix = dot > 0 ? expr.slice(0, dot) : "";
      const name = dot > 0 ? expr.slice(dot + 1) : "";
      if (prefix === "env") {
        addCustomWarning(
          state,
          `Geheimnis \u201E${name}\u201C nicht in der Secrets-Verwaltung gefunden \u2014 der Platzhalter bleibt stehen. Bitte in den Einstellungen unter \u201EGeheimnisse\u201C anlegen.`
        );
        return;
      }
      if ((prefix === "cookie" || prefix === "localStorage") && session) {
        addCustomWarning(
          state,
          `${prefix === "cookie" ? "Cookie" : "localStorage-Schl\xFCssel"} \u201E${name}\u201C nicht im Profil des gew\xE4hlten Logins gefunden \u2014 der Platzhalter bleibt stehen.`
        );
        return;
      }
      if (prefix === "cookie" || prefix === "localStorage") {
        return;
      }
      if (prefix === "run") {
        addCustomWarning(
          state,
          `Unbekannter Lauf-Platzhalter \u201E{{${expr}}}\u201C \u2014 erlaubt: run.site, run.flow, run.login, run.status, run.error, run.duration, run.triggeredBy.`
        );
        return;
      }
      addCustomWarning(state, `Unbekannter Platzhalter \u201E{{${expr}}}\u201C \u2014 bleibt ungel\xF6st stehen.`);
    }
  });
}
async function sendCustom(cfg, text, title, event, deps) {
  if (!cfg.url.trim()) {
    throw new Error("Der eigene HTTP-Aufruf ist unvollst\xE4ndig konfiguriert: Eine URL wird ben\xF6tigt.");
  }
  const state = {
    cfg,
    runVars: event ? buildRunVars(event) : { ...EMPTY_RUN_VARS },
    deps,
    warningSet: /* @__PURE__ */ new Set(),
    sessionRequested: false,
    session: null
  };
  const url = (await interpolateCustomTemplate(cfg.url, state)).trim();
  if (!isHttpUrl(url)) {
    throw new Error(
      `Die URL des eigenen HTTP-Aufrufs ist keine g\xFCltige http(s)-URL: \u201E${scrubSecretValues(url.slice(0, 120))}\u201C`
    );
  }
  const headers = {};
  for (const [key, value] of Object.entries(cfg.headers ?? {})) {
    if (!key.trim()) continue;
    headers[key.trim()] = await interpolateCustomTemplate(value, state);
  }
  if (!Object.keys(headers).some((key) => key.toLowerCase() === "content-type")) {
    headers["content-type"] = "application/json";
  }
  const body = cfg.bodyTemplate?.trim() ? await interpolateCustomTemplate(cfg.bodyTemplate, state) : JSON.stringify({ title, text });
  const response = await fetchWithTimeout(
    url,
    { method: cfg.method, headers, body },
    NOTIFY_REQUEST_TIMEOUT_MS
  );
  await ensure2xx(response, "Eigener HTTP-Aufruf");
}
function collectSendTasks(notifications, text, title, options) {
  const tasks = [];
  if (notifications.telegram.enabled) {
    tasks.push({ service: "telegram", run: () => sendTelegram(notifications.telegram, text) });
  }
  if (notifications.ntfy.enabled) {
    tasks.push({ service: "ntfy", run: () => sendNtfy(notifications.ntfy, text, title) });
  }
  if (notifications.discord.enabled) {
    tasks.push({ service: "discord", run: () => sendDiscord(notifications.discord, text) });
  }
  if (notifications.custom?.enabled === true) {
    tasks.push({ service: "custom", run: () => sendCustom(notifications.custom, text, title, options?.event, options?.deps) });
  }
  return tasks;
}
async function sendNotifications(notifications, text, title, options) {
  const tasks = collectSendTasks(notifications, text, title, options);
  return Promise.all(
    tasks.map(async (task) => {
      try {
        await task.run();
        return { service: task.service, ok: true };
      } catch (err) {
        return {
          service: task.service,
          ok: false,
          error: err instanceof Error ? err.message : String(err)
        };
      }
    })
  );
}
function notifyRunEvent(event, settings, deps) {
  try {
    const cfg = settings.notifications;
    if (!cfg) return;
    if (event.status === "success" && !cfg.onSuccess) return;
    if (event.status === "error" && !cfg.onFailure) return;
    const text = buildRunNotificationText(event);
    const title = event.status === "success" ? "Dandelion: Lauf erfolgreich" : "Dandelion: Lauf fehlgeschlagen";
    void sendNotifications(cfg, text, title, { event, deps }).then((results) => {
      for (const result of results) {
        if (!result.ok) {
          console.error(`[notifier] ${result.service}-Benachrichtigung fehlgeschlagen: ${result.error ?? "unbekannter Fehler"}`);
        }
      }
    }).catch((err) => {
      console.error("[notifier] Unerwarteter Fehler beim Benachrichtigungsversand:", err);
    });
  } catch (err) {
    console.error("[notifier] Benachrichtigung konnte nicht vorbereitet werden:", err);
  }
}
async function sendTestNotification(service, settings, deps) {
  const cfg = settings.notifications;
  if (!cfg) throw new Error("Benachrichtigungen sind noch nicht konfiguriert.");
  const text = "Dandelion Test-Benachrichtigung \u2705";
  const title = "Dandelion: Test";
  switch (service) {
    case "telegram":
      await sendTelegram(cfg.telegram, text);
      return;
    case "ntfy":
      await sendNtfy(cfg.ntfy, text, title);
      return;
    case "discord":
      await sendDiscord(cfg.discord, text);
      return;
    case "custom": {
      if (!cfg.custom) throw new Error("Der eigene HTTP-Aufruf ist noch nicht konfiguriert.");
      const testEvent = {
        siteName: "TestSite",
        flowName: "TestFlow",
        loginName: "TestLogin",
        status: "success",
        durationMs: 42e3,
        triggeredBy: "Test"
      };
      await sendCustom(cfg.custom, text, title, testEvent, deps);
      return;
    }
    default:
      throw new Error(`Unbekannter Benachrichtigungsdienst: ${String(service)}`);
  }
}
var NOTIFY_REQUEST_TIMEOUT_MS, DISCORD_CONTENT_LIMIT, ERROR_TEXT_LIMIT, EMPTY_RUN_VARS;
var init_notifier = __esm({
  "src/main/notifier.ts"() {
    "use strict";
    init_placeholders();
    init_secretsStore();
    NOTIFY_REQUEST_TIMEOUT_MS = 1e4;
    DISCORD_CONTENT_LIMIT = 1900;
    ERROR_TEXT_LIMIT = 600;
    EMPTY_RUN_VARS = {
      site: "",
      flow: "",
      login: "",
      status: "",
      error: "",
      duration: "",
      triggeredBy: ""
    };
  }
});

// src/main/server/publishService.ts
function setRunExecutor(executor) {
  runExecutor = executor;
}
function publishQueueLength() {
  return queueLength;
}
function enqueuePublishTask(label, task) {
  queueLength += 1;
  const execution = queueTail.then(async () => {
    try {
      await task();
    } catch (err) {
      console.error(`${label} fehlgeschlagen:`, err);
    } finally {
      queueLength -= 1;
    }
  });
  queueTail = execution;
  return execution;
}
function uniqueStrings(values) {
  return [...new Set(values)];
}
function resolveLoginPlan(siteId, siteName, options) {
  storage.ensureDefaultLogin(siteId);
  const all = storage.listLoginsForSite(siteId);
  if (all.length === 0) {
    throw new PublishValidationError(`Die Seite \u201E${siteName}\u201C hat keinen Login.`, 422);
  }
  if (options?.allLogins === true) {
    return all.map((login) => ({ id: login.id, name: login.name }));
  }
  const raw = options?.loginIds?.[siteId];
  if (raw === void 0) {
    const fallback = all.find((login) => login.isDefault) ?? all[0];
    return [{ id: fallback.id, name: fallback.name }];
  }
  const requested = typeof raw === "string" ? [raw] : Array.isArray(raw) ? raw : null;
  if (!requested || requested.length === 0 || requested.some((id) => typeof id !== "string" || !id)) {
    throw new PublishValidationError(`loginIds f\xFCr Seite \u201E${siteName}\u201C muss ein String oder ein nicht-leeres String-Array sein`);
  }
  return uniqueStrings(requested).map((id) => {
    const login = all.find((entry) => entry.id === id);
    if (!login) {
      throw new PublishValidationError(`Login nicht gefunden auf Seite \u201E${siteName}\u201C: ${id}`, 404);
    }
    return { id: login.id, name: login.name };
  });
}
function startPublish(datasetId, siteIds, flowIds, loginOptions) {
  if (!datasetId || typeof datasetId !== "string") {
    throw new PublishValidationError("datasetId fehlt oder ist ung\xFCltig");
  }
  const dataset = storage.getDataset(datasetId);
  if (!dataset) {
    throw new PublishValidationError(`Eintrag nicht gefunden: ${datasetId}`, 404);
  }
  if (!Array.isArray(siteIds) || siteIds.length === 0) {
    throw new PublishValidationError("siteIds muss ein nicht-leeres Array sein");
  }
  const planned = [];
  for (const siteId of siteIds) {
    if (typeof siteId !== "string" || !siteId) {
      throw new PublishValidationError("siteIds enth\xE4lt einen ung\xFCltigen Eintrag");
    }
    const site = storage.getSite(siteId);
    if (!site) {
      throw new PublishValidationError(`Seite nicht gefunden: ${siteId}`, 404);
    }
    if (site.flows.length === 0) {
      throw new PublishValidationError(
        `Die Seite \u201E${site.name}\u201C hat keinen Ablauf. Zeichne zuerst einen Ablauf auf.`,
        422
      );
    }
    const wantedFlowId = flowIds?.[siteId];
    const flow = wantedFlowId ? site.flows.find((f) => f.id === wantedFlowId) : site.flows[0];
    if (!flow) {
      throw new PublishValidationError(
        `Ablauf ${wantedFlowId} nicht gefunden auf Seite \u201E${site.name}\u201C`,
        404
      );
    }
    const logins = resolveLoginPlan(site.id, site.name, loginOptions);
    for (const login of logins) {
      planned.push({
        siteId: site.id,
        siteName: site.name,
        flowId: flow.id,
        flowName: flow.name,
        loginId: login.id,
        loginName: login.name,
        queuePosition: queueLength + planned.length
      });
    }
  }
  const startedAt2 = (/* @__PURE__ */ new Date()).toISOString();
  for (const item of planned) {
    void enqueuePublishTask(`API-Lauf auf ${item.siteName}`, async () => {
      if (!runExecutor) {
        throw new Error("Ver\xF6ffentlichungs-Ausf\xFChrung ist nicht initialisiert (setRunExecutor)");
      }
      await runExecutor(dataset.id, item.siteId, item.flowId, { loginId: item.loginId });
    });
  }
  return {
    datasetId: dataset.id,
    datasetTitle: dataset.title,
    planned,
    startedAt: startedAt2,
    statusUrl: "/api/runs",
    note: "Die L\xE4ufe werden nacheinander ausgef\xFChrt und erscheinen innerhalb weniger Sekunden in GET /api/runs (neueste zuerst). Status und Ergebnis-URL pro Lauf \xFCber GET /api/runs/<id>."
  };
}
function listRunsForApi(limit) {
  const runs = storage.listRuns();
  return limit && limit > 0 ? runs.slice(0, limit) : runs;
}
function getRunForApi(runId) {
  return storage.listRuns().find((r) => r.id === runId);
}
var runExecutor, PublishValidationError, queueTail, queueLength;
var init_publishService = __esm({
  "src/main/server/publishService.ts"() {
    "use strict";
    init_storage();
    runExecutor = null;
    PublishValidationError = class extends Error {
      constructor(message, statusCode = 400) {
        super(message);
        this.statusCode = statusCode;
        this.name = "PublishValidationError";
      }
    };
    queueTail = Promise.resolve();
    queueLength = 0;
  }
});

// src/main/server/apiServer.ts
function sendJson(res, status, data) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.end(JSON.stringify(data, null, 2));
}
function readJsonBody(req) {
  return new Promise((resolve2, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new BodyParseError("Request-Body zu gro\xDF (Limit: 1 MB)"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf-8").trim();
      if (!raw) {
        resolve2({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          reject(new BodyParseError("Request-Body muss ein JSON-Objekt sein"));
          return;
        }
        resolve2(parsed);
      } catch {
        reject(new BodyParseError("Request-Body ist kein g\xFCltiges JSON"));
      }
    });
    req.on("error", () => reject(new BodyParseError("Request konnte nicht gelesen werden")));
  });
}
var http2, MAX_BODY_BYTES, startedAt, ApiServer, BodyParseError;
var init_apiServer = __esm({
  "src/main/server/apiServer.ts"() {
    "use strict";
    http2 = __toESM(require("http"));
    init_storage();
    init_sessionManager();
    init_settings();
    init_publishService();
    MAX_BODY_BYTES = 1024 * 1024;
    startedAt = Date.now();
    ApiServer = class {
      server = null;
      listenPort = null;
      lastError;
      get running() {
        return this.server !== null;
      }
      get port() {
        return this.listenPort;
      }
      get error() {
        return this.lastError;
      }
      async start(port) {
        if (this.server) await this.stop();
        this.lastError = void 0;
        this.server = http2.createServer((req, res) => {
          void this.handleRequest(req, res).catch((err) => {
            console.error("API-Server Fehler:", err);
            sendJson(res, 500, { error: "Interner Serverfehler" });
          });
        });
        await new Promise((resolve2, reject) => {
          const srv = this.server;
          const onError = (err) => {
            this.server = null;
            this.lastError = err.code === "EADDRINUSE" ? `Port ${port} ist bereits belegt` : err.message;
            reject(new Error(this.lastError));
          };
          srv.once("error", onError);
          srv.listen(port, "127.0.0.1", () => {
            srv.removeListener("error", onError);
            const actual = srv.address()?.port ?? port;
            this.listenPort = actual;
            console.log(`[Dandelion] Lokale API l\xE4uft auf http://127.0.0.1:${actual}/api/status`);
            resolve2();
          });
        });
      }
      async stop() {
        const srv = this.server;
        this.server = null;
        this.listenPort = null;
        this.lastError = void 0;
        if (srv) {
          await new Promise((resolve2) => srv.close(() => resolve2()));
          console.log("[Dandelion] Lokale API gestoppt");
        }
      }
      // -------------------------------------------------------------------------
      checkAuth(req) {
        const key = loadSettings().apiKey;
        if (!key) return false;
        return req.headers["x-api-key"] === key;
      }
      async handleRequest(req, res) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        if (!this.checkAuth(req)) {
          sendJson(res, 401, { error: "Ung\xFCltiger oder fehlender x-api-key Header" });
          return;
        }
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        const path8 = url.pathname.replace(/\/+$/, "") || "/";
        const method = req.method ?? "GET";
        try {
          if (method === "GET" && path8 === "/api/status") {
            sendJson(res, 200, {
              name: "Dandelion API",
              server: "dandelion-api",
              apiVersion: 1,
              uptimeSeconds: Math.round((Date.now() - startedAt) / 1e3),
              publishQueueLength: publishQueueLength(),
              time: (/* @__PURE__ */ new Date()).toISOString(),
              endpoints: [
                "GET /api/status",
                "GET /api/sites",
                "GET /api/datasets",
                "GET /api/forms",
                "GET /api/logins",
                "POST /api/publish",
                "GET /api/runs",
                "GET /api/runs/<id>",
                "GET /api/sites/<id>/sessions"
              ]
            });
            return;
          }
          if (method === "GET" && path8 === "/api/sites") {
            sendJson(res, 200, storage.listSites());
            return;
          }
          if (method === "GET" && path8 === "/api/datasets") {
            sendJson(res, 200, storage.listDatasets());
            return;
          }
          if (method === "GET" && path8 === "/api/forms") {
            sendJson(res, 200, storage.listForms());
            return;
          }
          if (method === "GET" && path8 === "/api/logins") {
            const siteId = url.searchParams.get("siteId") ?? void 0;
            const logins = storage.listLogins().filter((login) => !siteId || login.siteId === siteId);
            sendJson(res, 200, logins);
            return;
          }
          if (method === "POST" && path8 === "/api/publish") {
            const body = await readJsonBody(req);
            if (typeof body.datasetId !== "string" || !body.datasetId) {
              sendJson(res, 400, { error: "datasetId fehlt oder ist ung\xFCltig" });
              return;
            }
            if (!Array.isArray(body.siteIds) || body.siteIds.some((s) => typeof s !== "string")) {
              sendJson(res, 400, { error: "siteIds muss ein Array von Seiten-IDs (Strings) sein" });
              return;
            }
            const flowIds = body.flowIds;
            if (flowIds !== void 0 && (typeof flowIds !== "object" || flowIds === null || Array.isArray(flowIds))) {
              sendJson(res, 400, { error: "flowIds muss ein Objekt { <siteId>: <flowId> } sein" });
              return;
            }
            const loginIds = body.loginIds;
            const validLoginIdValue = (value) => typeof value === "string" || Array.isArray(value) && value.length > 0 && value.every((entry) => typeof entry === "string" && entry.length > 0);
            if (loginIds !== void 0 && (typeof loginIds !== "object" || loginIds === null || Array.isArray(loginIds) || Object.values(loginIds).some((value) => !validLoginIdValue(value)))) {
              sendJson(res, 400, { error: "loginIds muss ein Objekt { <siteId>: <loginId> | <loginId>[] } sein" });
              return;
            }
            if (body.allLogins !== void 0 && typeof body.allLogins !== "boolean") {
              sendJson(res, 400, { error: "allLogins muss ein Boolean sein" });
              return;
            }
            const result = startPublish(
              body.datasetId,
              body.siteIds,
              flowIds,
              {
                loginIds,
                allLogins: body.allLogins
              }
            );
            sendJson(res, 202, result);
            return;
          }
          if (method === "GET" && path8 === "/api/runs") {
            const limit = Number(url.searchParams.get("limit")) || void 0;
            sendJson(res, 200, listRunsForApi(limit));
            return;
          }
          const runMatch = /^\/api\/runs\/([a-zA-Z0-9_-]+)$/.exec(path8);
          if (method === "GET" && runMatch) {
            const run = getRunForApi(runMatch[1]);
            if (!run) {
              sendJson(res, 404, { error: `Lauf nicht gefunden: ${runMatch[1]}` });
              return;
            }
            sendJson(res, 200, run);
            return;
          }
          const sessionsMatch = /^\/api\/sites\/([a-zA-Z0-9_-]+)\/sessions$/.exec(path8);
          if (method === "GET" && sessionsMatch) {
            const siteId = sessionsMatch[1];
            const site = storage.getSite(siteId);
            if (!site) {
              sendJson(res, 404, { error: `Seite nicht gefunden: ${siteId}` });
              return;
            }
            const loginId = url.searchParams.get("loginId") ?? void 0;
            const includeValues = url.searchParams.get("includeValues") === "1";
            const logins = loginId ? storage.listLoginsForSite(siteId).filter((login) => login.id === loginId) : storage.listLoginsForSite(siteId);
            if (logins.length === 0) {
              sendJson(res, 404, { error: loginId ? `Login nicht gefunden: ${loginId}` : "Keine Logins f\xFCr diese Seite" });
              return;
            }
            const nowSec = Math.floor(Date.now() / 1e3);
            const sessions = [];
            for (const login of logins) {
              try {
                const snapshot = await sessionManager.readSessionData(siteId, login.id, site.baseUrl);
                sessions.push({
                  loginId: login.id,
                  loginName: login.name,
                  readAt: (/* @__PURE__ */ new Date()).toISOString(),
                  cookies: snapshot.cookies.map((cookie) => ({
                    name: cookie.name,
                    domain: cookie.domain,
                    expires: cookie.expires,
                    expiresAt: cookie.expires > 0 ? new Date(cookie.expires * 1e3).toISOString() : null,
                    sessionCookie: cookie.expires <= 0,
                    expired: cookie.expires > 0 && cookie.expires < nowSec,
                    ...includeValues ? { value: cookie.value } : {}
                  })),
                  localStorage: snapshot.localStorage.map((entry) => ({
                    key: entry.key,
                    ...includeValues ? { value: entry.value } : {}
                  }))
                });
              } catch (err) {
                sessions.push({
                  loginId: login.id,
                  loginName: login.name,
                  error: err instanceof Error ? err.message : String(err)
                });
              }
            }
            sendJson(res, 200, loginId ? sessions[0] : sessions);
            return;
          }
          sendJson(res, 404, { error: `Unbekannter Endpunkt: ${method} ${path8}` });
        } catch (err) {
          if (err instanceof PublishValidationError) {
            sendJson(res, err.statusCode, { error: err.message });
            return;
          }
          if (err instanceof BodyParseError) {
            sendJson(res, 400, { error: err.message });
            return;
          }
          throw err;
        }
      }
    };
    BodyParseError = class extends Error {
    };
  }
});

// src/main/server/mcpServer.ts
function rpcResult(id, result) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}
function rpcError(id, code, message, data) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message, ...data !== void 0 ? { data } : {} } };
}
function textContent(data) {
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return { content: [{ type: "text", text }] };
}
function toolError(message) {
  return { content: [{ type: "text", text: message }], isError: true };
}
function callTool(name, args) {
  const a = args ?? {};
  switch (name) {
    case "list_sites": {
      const sites = storage.listSites().map((s) => ({
        id: s.id,
        name: s.name,
        baseUrl: s.baseUrl,
        logins: storage.listLoginsForSite(s.id).map((login) => ({
          id: login.id,
          name: login.name,
          isDefault: login.isDefault === true
        })),
        flows: s.flows.map((f) => ({ id: f.id, name: f.name, steps: f.steps.length }))
      }));
      return textContent(sites);
    }
    case "list_datasets": {
      const datasets = storage.listDatasets().map((d) => ({
        id: d.id,
        title: d.title,
        tags: d.tags,
        files: d.files.map((f) => ({ file: f.originalName, kind: f.kind })),
        updatedAt: d.updatedAt
      }));
      return textContent(datasets);
    }
    case "publish_model": {
      const datasetId = a.datasetId;
      const siteIds = a.siteIds;
      if (typeof datasetId !== "string" || !datasetId) {
        return toolError("datasetId fehlt oder ist ung\xFCltig");
      }
      if (!Array.isArray(siteIds) || siteIds.length === 0 || siteIds.some((s) => typeof s !== "string")) {
        return toolError("siteIds muss ein nicht-leeres Array von Seiten-IDs sein");
      }
      const loginIds = a.loginIds;
      const validLoginIdValue = (value) => typeof value === "string" || Array.isArray(value) && value.length > 0 && value.every((entry) => typeof entry === "string" && entry.length > 0);
      if (loginIds !== void 0 && (typeof loginIds !== "object" || loginIds === null || Array.isArray(loginIds) || Object.values(loginIds).some((value) => !validLoginIdValue(value)))) {
        return toolError("loginIds muss ein Objekt { <siteId>: <loginId> | <loginId>[] } sein");
      }
      if (a.allLogins !== void 0 && typeof a.allLogins !== "boolean") {
        return toolError("allLogins muss ein Boolean sein");
      }
      try {
        const result = startPublish(datasetId, siteIds, void 0, {
          loginIds,
          allLogins: a.allLogins
        });
        return textContent({
          gestartet: true,
          eintrag: result.datasetTitle,
          ziele: result.planned.map((p) => ({ seite: p.siteName, ablauf: p.flowName, login: p.loginName, loginId: p.loginId })),
          hinweis: "L\xE4ufe werden nacheinander ausgef\xFChrt. Aktuelle L\xE4ufe und ihre IDs liefert die REST-API (GET /api/runs) oder der Verlauf in der App \u2014 danach get_run_status mit der runId aufrufen."
        });
      } catch (err) {
        if (err instanceof PublishValidationError) return toolError(err.message);
        throw err;
      }
    }
    case "get_run_status": {
      const runId = a.runId;
      if (typeof runId !== "string" || !runId) {
        return toolError("runId fehlt oder ist ung\xFCltig");
      }
      const run = getRunForApi(runId);
      if (!run) return toolError(`Lauf nicht gefunden: ${runId}`);
      return textContent({
        id: run.id,
        status: run.status,
        eintrag: run.datasetTitle,
        seite: run.siteName,
        ablauf: run.flowName,
        login: run.loginName,
        loginId: run.loginId,
        gestartet: run.startedAt,
        beendet: run.finishedAt,
        ergebnisUrl: run.resultUrl,
        erfasst: run.captured,
        fehler: run.errorMessage,
        letzteLogEintraege: run.log.slice(-8).map((l) => ({
          schritt: l.stepIndex + 1,
          typ: l.stepType,
          status: l.status,
          meldung: l.message
        }))
      });
    }
    default:
      throw Object.assign(new Error(`Unbekanntes Werkzeug: ${name}`), { rpcCode: RPC.INVALID_PARAMS });
  }
}
function dispatch(msg) {
  const isNotification = msg.id === void 0 || msg.id === null;
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    if (isNotification) return null;
    return rpcError(msg.id ?? null, RPC.INVALID_REQUEST, "Ung\xFCltige JSON-RPC-2.0-Nachricht");
  }
  const method = msg.method;
  if (method.startsWith("notifications/")) {
    return null;
  }
  if (isNotification) {
    return null;
  }
  const id = msg.id ?? null;
  switch (method) {
    case "initialize": {
      const requested = msg.params?.protocolVersion;
      const version = typeof requested === "string" && PROTOCOL_VERSIONS.includes(requested) ? requested : DEFAULT_PROTOCOL_VERSION;
      return rpcResult(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "dandelion", version: "1.0.0" },
        instructions: "Dandelion ver\xF6ffentlicht Eintr\xE4ge auf Webseiten. Ablauf: list_datasets und list_sites aufrufen, dann publish_model mit datasetId + siteIds. list_sites enth\xE4lt auch die Login-IDs pro Seite; optional steuern loginIds oder allLogins die verwendeten Konten. L\xE4ufe laufen nacheinander asynchron; Status \xFCber get_run_status (runId aus der App/REST-API, neueste L\xE4ufe zuerst)."
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: TOOLS });
    case "tools/call": {
      const params = msg.params;
      if (!params || typeof params.name !== "string") {
        return rpcError(id, RPC.INVALID_PARAMS, "params.name fehlt");
      }
      if (!TOOLS.some((t) => t.name === params.name)) {
        return rpcError(id, RPC.INVALID_PARAMS, `Unbekanntes Werkzeug: ${params.name}`);
      }
      try {
        const result = callTool(params.name, params.arguments);
        return rpcResult(id, result);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return rpcResult(id, toolError(`Werkzeugfehler: ${message}`));
      }
    }
    default:
      return rpcError(id, RPC.METHOD_NOT_FOUND, `Unbekannte Methode: ${method}`);
  }
}
function readBody(req) {
  return new Promise((resolve2, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES2) {
        reject(new Error("too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve2(Buffer.concat(chunks).toString("utf-8")));
    req.on("error", reject);
  });
}
var http3, PROTOCOL_VERSIONS, DEFAULT_PROTOCOL_VERSION, RPC, TOOLS, McpServer, MAX_BODY_BYTES2;
var init_mcpServer = __esm({
  "src/main/server/mcpServer.ts"() {
    "use strict";
    http3 = __toESM(require("http"));
    init_storage();
    init_settings();
    init_publishService();
    PROTOCOL_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18"];
    DEFAULT_PROTOCOL_VERSION = "2025-06-18";
    RPC = {
      PARSE_ERROR: -32700,
      INVALID_REQUEST: -32600,
      METHOD_NOT_FOUND: -32601,
      INVALID_PARAMS: -32602,
      INTERNAL_ERROR: -32603
    };
    TOOLS = [
      {
        name: "publish_model",
        description: "Ver\xF6ffentlicht einen Eintrag (Modell) auf einer oder mehreren Webseiten. Die L\xE4ufe starten asynchron und werden nacheinander abgearbeitet. IDs vorher \xFCber list_datasets und list_sites ermitteln. Danach mit get_run_status den Fortschritt pr\xFCfen (neueste L\xE4ufe zuerst).",
        inputSchema: {
          type: "object",
          properties: {
            datasetId: { type: "string", description: "ID des Eintrags (aus list_datasets)" },
            siteIds: {
              type: "array",
              items: { type: "string" },
              description: "IDs der Zielseiten (aus list_sites)"
            },
            loginIds: {
              type: "object",
              description: "Optional pro Seite ein Login oder mehrere Logins: { <siteId>: <loginId> | [<loginId>, ...] }"
            },
            allLogins: {
              type: "boolean",
              description: "true = auf jeder Zielseite f\xFCr alle vorhandenen Logins jeweils einen Lauf ausf\xFChren"
            }
          },
          required: ["datasetId", "siteIds"]
        }
      },
      {
        name: "list_sites",
        description: "Listet alle angelegten Webseiten mit ihren Abl\xE4ufen (Flows) auf.",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "list_datasets",
        description: "Listet alle gespeicherten Eintr\xE4ge (Titel, Tags, Dateien) auf.",
        inputSchema: { type: "object", properties: {} }
      },
      {
        name: "get_run_status",
        description: "Gibt Status, Ergebnis-URL und die letzten Log-Eintr\xE4ge eines Ver\xF6ffentlichungs-Laufs zur\xFCck.",
        inputSchema: {
          type: "object",
          properties: {
            runId: { type: "string", description: "ID des Laufs" }
          },
          required: ["runId"]
        }
      }
    ];
    McpServer = class {
      server = null;
      listenPort = null;
      lastError;
      get running() {
        return this.server !== null;
      }
      get port() {
        return this.listenPort;
      }
      get error() {
        return this.lastError;
      }
      async start(port) {
        if (this.server) await this.stop();
        this.lastError = void 0;
        this.server = http3.createServer((req, res) => {
          void this.handleRequest(req, res).catch((err) => {
            console.error("MCP-Server Fehler:", err);
            if (!res.writableEnded) {
              res.statusCode = 500;
              res.end(JSON.stringify(rpcError(null, RPC.INTERNAL_ERROR, "Interner Serverfehler")));
            }
          });
        });
        await new Promise((resolve2, reject) => {
          const srv = this.server;
          const onError = (err) => {
            this.server = null;
            this.lastError = err.code === "EADDRINUSE" ? `Port ${port} ist bereits belegt` : err.message;
            reject(new Error(this.lastError));
          };
          srv.once("error", onError);
          srv.listen(port, "127.0.0.1", () => {
            srv.removeListener("error", onError);
            const actual = srv.address()?.port ?? port;
            this.listenPort = actual;
            console.log(`[Dandelion] MCP-Server l\xE4uft auf http://127.0.0.1:${actual}/mcp`);
            resolve2();
          });
        });
      }
      async stop() {
        const srv = this.server;
        this.server = null;
        this.listenPort = null;
        this.lastError = void 0;
        if (srv) {
          await new Promise((resolve2) => srv.close(() => resolve2()));
          console.log("[Dandelion] MCP-Server gestoppt");
        }
      }
      // -------------------------------------------------------------------------
      checkAuth(req) {
        const key = loadSettings().apiKey;
        if (!key) return false;
        if (req.headers["x-api-key"] === key) return true;
        const auth = req.headers["authorization"];
        return typeof auth === "string" && auth === `Bearer ${key}`;
      }
      async handleRequest(req, res) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        const url = new URL(req.url ?? "/", "http://127.0.0.1");
        const path8 = url.pathname.replace(/\/+$/, "") || "/";
        if (path8 !== "/mcp") {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: `Unbekannter Pfad: ${path8} \u2014 der MCP-Endpunkt lautet /mcp` }));
          return;
        }
        if (!this.checkAuth(req)) {
          res.statusCode = 401;
          res.end(JSON.stringify({ error: "Ung\xFCltiger oder fehlender API-Schl\xFCssel (x-api-key oder Bearer)" }));
          return;
        }
        if (req.method === "GET") {
          res.statusCode = 405;
          res.setHeader("Allow", "POST");
          res.end(JSON.stringify({ error: "Dieser MCP-Server unterst\xFCtzt nur POST (keine SSE-Streams)" }));
          return;
        }
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.setHeader("Allow", "POST");
          res.end(JSON.stringify({ error: `Methode ${req.method} nicht erlaubt` }));
          return;
        }
        let bodyText = "";
        try {
          bodyText = await readBody(req);
        } catch {
          res.statusCode = 413;
          res.end(JSON.stringify(rpcError(null, RPC.PARSE_ERROR, "Request-Body zu gro\xDF oder unlesbar")));
          return;
        }
        let parsed;
        try {
          parsed = JSON.parse(bodyText);
        } catch {
          res.statusCode = 400;
          res.end(JSON.stringify(rpcError(null, RPC.PARSE_ERROR, "Parse error \u2014 kein g\xFCltiges JSON")));
          return;
        }
        if (Array.isArray(parsed)) {
          if (parsed.length === 0) {
            res.statusCode = 400;
            res.end(JSON.stringify(rpcError(null, RPC.INVALID_REQUEST, "Leerer Batch")));
            return;
          }
          const replies = parsed.map((m) => dispatch(m)).filter((r) => r !== null);
          if (replies.length === 0) {
            res.statusCode = 202;
            res.end();
            return;
          }
          res.statusCode = 200;
          res.end(JSON.stringify(replies));
          return;
        }
        const reply = dispatch(parsed);
        if (reply === null) {
          res.statusCode = 202;
          res.end();
          return;
        }
        res.statusCode = 200;
        res.end(JSON.stringify(reply));
      }
    };
    MAX_BODY_BYTES2 = 1024 * 1024;
  }
});

// src/main/server/serverManager.ts
function getServerStatus() {
  const settings = loadSettings();
  return {
    api: {
      running: apiServer.running,
      port: apiServer.port ?? settings.apiPort,
      error: apiServer.error
    },
    mcp: {
      running: mcpServer.running,
      port: mcpServer.port ?? settings.mcpPort,
      error: mcpServer.error
    }
  };
}
var apiServer, mcpServer, applyChain;
var init_serverManager = __esm({
  "src/main/server/serverManager.ts"() {
    "use strict";
    init_apiServer();
    init_mcpServer();
    init_settings();
    apiServer = new ApiServer();
    mcpServer = new McpServer();
    applyChain = Promise.resolve();
  }
});

// src/main/autostart.ts
var autostart_exports = {};
__export(autostart_exports, {
  getAutostartStatus: () => getAutostartStatus,
  setAutostartEnabled: () => setAutostartEnabled
});
function unavailable() {
  return { available: false, openAtLogin: false };
}
function defaultLinuxAutostartDir() {
  const xdgConfig = process.env.XDG_CONFIG_HOME;
  const base = xdgConfig && xdgConfig.trim().length > 0 ? xdgConfig : path4.join(os.homedir(), ".config");
  return path4.join(base, "autostart");
}
function linuxDesktopFilePath(env) {
  return path4.join(env.autostartDir ?? defaultLinuxAutostartDir(), LINUX_DESKTOP_FILE_NAME);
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
    return { available: true, openAtLogin: fs4.existsSync(linuxDesktopFilePath(env)) };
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
      fs4.mkdirSync(path4.dirname(file), { recursive: true });
      fs4.writeFileSync(file, linuxDesktopFileContent(env), "utf-8");
    } else if (fs4.existsSync(file)) {
      fs4.rmSync(file, { force: true });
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
function getAutostartStatus(provider = import_electron3.app, platform = process.platform, linuxEnv = {}) {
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
function setAutostartEnabled(enabled, provider = import_electron3.app, platform = process.platform, linuxEnv = {}) {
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
var import_electron3, fs4, os, path4, LINUX_DESKTOP_FILE_NAME;
var init_autostart = __esm({
  "src/main/autostart.ts"() {
    "use strict";
    import_electron3 = __toESM(require_electron_stub());
    fs4 = __toESM(require("fs"));
    os = __toESM(require("os"));
    path4 = __toESM(require("path"));
    LINUX_DESKTOP_FILE_NAME = "dandelion.desktop";
  }
});

// src/main/schedulerStore.ts
function schedulerFile() {
  return path5.join(storage.dataDir, "scheduler.json");
}
function cleanString(value) {
  return typeof value === "string" && value.trim() ? value.trim() : void 0;
}
function normalizeInput(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw;
  const siteId = cleanString(r.siteId);
  const flowId = cleanString(r.flowId);
  if (!siteId || !flowId) return null;
  const allLogins = r.allLogins === true;
  const loginId = allLogins ? void 0 : cleanString(r.loginId);
  const datasetId = cleanString(r.datasetId);
  const schedule = normalizeSchedulerSchedule(r.schedule);
  return {
    siteId,
    flowId,
    loginId,
    allLogins,
    datasetId,
    schedule,
    enabled: r.enabled !== false
  };
}
function normalizeJob(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const input = normalizeInput(raw);
  const r = raw;
  const id = cleanString(r.id);
  if (!input || !id) return null;
  return {
    ...input,
    id,
    lastRunAt: cleanString(r.lastRunAt),
    createdAt: cleanString(r.createdAt) ?? (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: cleanString(r.updatedAt) ?? (/* @__PURE__ */ new Date()).toISOString()
  };
}
function writeJobs(jobs) {
  const file = schedulerFile();
  const tmp = `${file}.tmp`;
  fs5.writeFileSync(tmp, JSON.stringify(jobs, null, 2), "utf-8");
  fs5.renameSync(tmp, file);
}
function listSchedulerJobs() {
  const file = schedulerFile();
  if (!fs5.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs5.readFileSync(file, "utf-8"));
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeJob).filter((job) => job !== null);
  } catch (err) {
    const backup = `${file}.broken-${Date.now()}`;
    try {
      fs5.copyFileSync(file, backup);
    } catch {
    }
    console.error("scheduler.json konnte nicht gelesen werden, Backup nach", backup, err);
    return [];
  }
}
function getSchedulerJob(jobId) {
  return listSchedulerJobs().find((job) => job.id === jobId);
}
function insertSchedulerJob(input) {
  const normalized = normalizeInput(input);
  if (!normalized) throw new Error("Ung\xFCltiger Zeitplan-Job");
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const job = {
    ...normalized,
    id: (0, import_crypto5.randomUUID)(),
    createdAt: now,
    updatedAt: now
  };
  const jobs = listSchedulerJobs();
  jobs.push(job);
  writeJobs(jobs);
  return job;
}
function updateSchedulerJobRecord(job) {
  const normalized = normalizeInput(job);
  if (!normalized || !cleanString(job.id)) throw new Error("Ung\xFCltiger Zeitplan-Job");
  const jobs = listSchedulerJobs();
  const index = jobs.findIndex((entry) => entry.id === job.id);
  if (index < 0) throw new Error(`Zeitplan-Job nicht gefunden: ${job.id}`);
  const next = {
    ...jobs[index],
    ...normalized,
    id: job.id,
    // lastRunAt ist Laufzeitstatus und darf durch ein fachliches Bearbeiten des
    // Jobs nicht verloren gehen. Ein explizit mitgegebener Wert wird dennoch
    // übernommen (Tests/Migrationen); ansonsten gewinnt der persistierte Stand.
    lastRunAt: cleanString(job.lastRunAt) ?? jobs[index].lastRunAt,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  jobs[index] = next;
  writeJobs(jobs);
  return next;
}
function markSchedulerJobTriggered(jobId, triggeredAt = (/* @__PURE__ */ new Date()).toISOString()) {
  const jobs = listSchedulerJobs();
  const index = jobs.findIndex((entry) => entry.id === jobId);
  if (index < 0) return void 0;
  jobs[index] = {
    ...jobs[index],
    lastRunAt: triggeredAt
  };
  writeJobs(jobs);
  return jobs[index];
}
function deleteSchedulerJobRecord(jobId) {
  writeJobs(listSchedulerJobs().filter((job) => job.id !== jobId));
}
var fs5, path5, import_crypto5;
var init_schedulerStore = __esm({
  "src/main/schedulerStore.ts"() {
    "use strict";
    fs5 = __toESM(require("fs"));
    path5 = __toESM(require("path"));
    import_crypto5 = require("crypto");
    init_scheduleUtils();
    init_storage();
  }
});

// src/main/startupScheduler.ts
var startupScheduler_exports = {};
__export(startupScheduler_exports, {
  STARTUP_RUN_DELAY_MS: () => STARTUP_RUN_DELAY_MS,
  cancelScheduledStartupJobs: () => cancelScheduledStartupJobs,
  rescheduleTimedJobs: () => rescheduleTimedJobs,
  runSchedulerJobNow: () => runSchedulerJobNow,
  runStartupJobs: () => runStartupJobs,
  scheduleStartupJobs: () => scheduleStartupJobs,
  setStartupRunExecutor: () => setStartupRunExecutor,
  startTimedScheduler: () => startTimedScheduler,
  stopTimedScheduler: () => stopTimedScheduler
});
function setStartupRunExecutor(executor) {
  startupRunExecutor = executor;
}
function datasetForJob(job) {
  if (!job.datasetId) return null;
  const dataset = storage.getDataset(job.datasetId);
  if (!dataset) throw new Error(`Eintrag des Zeitplan-Jobs nicht gefunden: ${job.datasetId}`);
  return dataset;
}
function expandJobLogins(job) {
  const site = storage.getSite(job.siteId);
  if (!site) throw new Error(`Seite des Zeitplan-Jobs nicht gefunden: ${job.siteId}`);
  const flow = site.flows.find((entry) => entry.id === job.flowId);
  if (!flow) throw new Error(`Ablauf des Zeitplan-Jobs nicht gefunden auf \u201E${site.name}\u201C: ${job.flowId}`);
  if (job.datasetId && !storage.getDataset(job.datasetId)) {
    throw new Error(`Eintrag des Zeitplan-Jobs nicht gefunden: ${job.datasetId}`);
  }
  const options = job.allLogins ? { allLogins: true } : job.loginId ? { loginIds: { [job.siteId]: job.loginId } } : {};
  return resolveLoginPlan(job.siteId, site.name, options);
}
function enqueueJobRuns(job, logins, labelPrefix, interactionTimeoutMs) {
  return logins.map((login) => enqueuePublishTask(`${labelPrefix} ${job.id}/${login.name}`, async () => {
    if (!startupRunExecutor) {
      throw new Error("Zeitplan-Ausf\xFChrung ist nicht initialisiert (setStartupRunExecutor)");
    }
    await startupRunExecutor(datasetForJob(job), job.siteId, job.flowId, {
      loginId: login.id,
      autoSubmit: false,
      interactionTimeoutMs
    });
  }));
}
async function runStartupJobs(options = {}) {
  if (startupExecutionActive) {
    return {
      jobsTotal: 0,
      jobsEnabled: 0,
      jobsSkipped: 0,
      plannedRuns: 0,
      errors: ["Startup-Ausf\xFChrung l\xE4uft bereits"]
    };
  }
  startupExecutionActive = true;
  const jobs = listSchedulerJobs();
  const enabledJobs = jobs.filter((job) => job.enabled && job.schedule.type === "startup");
  const errors = [];
  const queued = [];
  let jobsSkipped = 0;
  let plannedRuns = 0;
  try {
    for (const job of enabledJobs) {
      let logins;
      try {
        logins = expandJobLogins(job);
      } catch (err) {
        jobsSkipped += 1;
        const message = err instanceof Error ? err.message : String(err);
        errors.push(message);
        console.error(`[startupScheduler] Job ${job.id} \xFCbersprungen: ${message}`);
        continue;
      }
      plannedRuns += logins.length;
      queued.push(...enqueueJobRuns(job, logins, "Startup-Lauf", options.interactionTimeoutMs));
    }
    await Promise.all(queued);
    if (plannedRuns > 0 || jobsSkipped > 0) {
      console.log(`[startupScheduler] Startup-Ausf\xFChrung beendet: ${plannedRuns} L\xE4ufe eingeplant, ${jobsSkipped} Jobs \xFCbersprungen.`);
    }
    return {
      jobsTotal: jobs.length,
      jobsEnabled: enabledJobs.length,
      jobsSkipped,
      plannedRuns,
      errors
    };
  } finally {
    startupExecutionActive = false;
  }
}
function scheduleStartupJobs(delayMs = STARTUP_RUN_DELAY_MS) {
  if (startupTimer) return;
  startupTimer = setTimeout(() => {
    startupTimer = null;
    void runStartupJobs().catch((err) => {
      console.error("[startupScheduler] Unerwarteter Fehler der Startup-Ausf\xFChrung:", err);
    });
  }, delayMs);
  console.log(`[startupScheduler] Aktivierte Startup-Jobs werden in ${Math.round(delayMs / 1e3)} Sekunden ausgef\xFChrt.`);
}
function cancelScheduledStartupJobs() {
  if (!startupTimer) return;
  clearTimeout(startupTimer);
  startupTimer = null;
}
function clearTimedSchedulerTimer() {
  if (!timedSchedulerTimer) return;
  clearTimeout(timedSchedulerTimer);
  timedSchedulerTimer = null;
}
function nextRunForJob(job, from) {
  if (job.schedule.type === "startup") return null;
  return nextScheduledRunAt(job.schedule, job.lastRunAt, from, job.updatedAt ?? job.createdAt);
}
function planNextTimedRun() {
  clearTimedSchedulerTimer();
  const generation = ++timedSchedulerGeneration;
  if (!timedSchedulerRunning) return;
  const now = /* @__PURE__ */ new Date();
  const plannedDueTimes = /* @__PURE__ */ new Map();
  let earliest = null;
  for (const job of listSchedulerJobs()) {
    if (!job.enabled || job.schedule.type === "startup" || timedJobsInFlight.has(job.id)) continue;
    const dueAt = nextRunForJob(job, now);
    if (!dueAt) continue;
    plannedDueTimes.set(job.id, dueAt.getTime());
    if (!earliest || dueAt.getTime() < earliest.dueAt.getTime()) {
      earliest = { job, dueAt };
    }
  }
  if (!earliest) return;
  const delay = Math.min(
    MAX_TIMER_DELAY_MS,
    Math.max(0, earliest.dueAt.getTime() - now.getTime())
  );
  timedSchedulerTimer = setTimeout(() => {
    timedSchedulerTimer = null;
    if (!timedSchedulerRunning || generation !== timedSchedulerGeneration) return;
    fireDueTimedJobs(plannedDueTimes);
    planNextTimedRun();
  }, delay);
}
function fireDueTimedJobs(plannedDueTimes) {
  const nowWithTolerance = Date.now() + TIMER_DUE_TOLERANCE_MS;
  for (const job of listSchedulerJobs()) {
    if (!job.enabled || job.schedule.type === "startup" || timedJobsInFlight.has(job.id)) continue;
    const plannedAt = plannedDueTimes.get(job.id);
    if (plannedAt === void 0 || plannedAt > nowWithTolerance) continue;
    triggerTimedJob(job);
  }
}
async function executeTimedJob(job) {
  try {
    markSchedulerJobTriggered(job.id, (/* @__PURE__ */ new Date()).toISOString());
  } catch (err) {
    console.error(`[startupScheduler] lastRunAt f\xFCr Job ${job.id} konnte nicht gespeichert werden:`, err);
  }
  let logins;
  try {
    logins = expandJobLogins(job);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[startupScheduler] Zeitplan-Job ${job.id} \xFCbersprungen: ${message}`);
    return;
  }
  const queued = enqueueJobRuns(job, logins, "Zeitplan-Lauf");
  await Promise.all(queued);
  console.log(`[startupScheduler] Zeitplan-Job ${job.id} abgeschlossen (${logins.length} Lauf/L\xE4ufe).`);
}
function triggerTimedJob(job) {
  if (timedJobsInFlight.has(job.id)) return;
  timedJobsInFlight.add(job.id);
  console.log(`[startupScheduler] Zeitplan-Job ${job.id} ist f\xE4llig und wird eingeplant.`);
  void executeTimedJob(job).catch((err) => {
    console.error(`[startupScheduler] Unerwarteter Fehler in Zeitplan-Job ${job.id}:`, err);
  }).finally(() => {
    timedJobsInFlight.delete(job.id);
    rescheduleTimedJobs();
  });
}
function runSchedulerJobNow(jobId) {
  const job = listSchedulerJobs().find((entry) => entry.id === jobId);
  if (!job) throw new Error(`Zeitplan-Job nicht gefunden: ${jobId}`);
  if (timedJobsInFlight.has(job.id)) {
    throw new Error("manualRunAlreadyRunning");
  }
  const logins = expandJobLogins(job);
  timedJobsInFlight.add(job.id);
  const queued = enqueueJobRuns(job, logins, "Manueller Lauf");
  void Promise.all(queued).catch((err) => {
    console.error(`[startupScheduler] Fehler im manuellen Lauf von Job ${job.id}:`, err);
  }).finally(() => {
    timedJobsInFlight.delete(job.id);
  });
}
function startTimedScheduler() {
  if (timedSchedulerRunning) {
    rescheduleTimedJobs();
    return;
  }
  timedSchedulerRunning = true;
  console.log("[startupScheduler] Timer-Engine f\xFCr Zeitplan-Jobs gestartet.");
  planNextTimedRun();
}
function stopTimedScheduler() {
  timedSchedulerRunning = false;
  timedSchedulerGeneration += 1;
  clearTimedSchedulerTimer();
}
function rescheduleTimedJobs() {
  if (!timedSchedulerRunning) return;
  planNextTimedRun();
}
var STARTUP_RUN_DELAY_MS, MAX_TIMER_DELAY_MS, TIMER_DUE_TOLERANCE_MS, startupRunExecutor, startupTimer, startupExecutionActive, timedSchedulerRunning, timedSchedulerTimer, timedSchedulerGeneration, timedJobsInFlight;
var init_startupScheduler = __esm({
  "src/main/startupScheduler.ts"() {
    "use strict";
    init_scheduleUtils();
    init_storage();
    init_schedulerStore();
    init_publishService();
    STARTUP_RUN_DELAY_MS = 1e4;
    MAX_TIMER_DELAY_MS = 2147e6;
    TIMER_DUE_TOLERANCE_MS = 250;
    startupRunExecutor = null;
    startupTimer = null;
    startupExecutionActive = false;
    timedSchedulerRunning = false;
    timedSchedulerTimer = null;
    timedSchedulerGeneration = 0;
    timedJobsInFlight = /* @__PURE__ */ new Set();
  }
});

// src/main/api.ts
var api_exports = {};
__export(api_exports, {
  apiImpl: () => apiImpl,
  maskPreviewValue: () => maskPreviewValue,
  registerIpc: () => registerIpc
});
function broadcast(channel, ...args) {
  for (const win of import_electron4.BrowserWindow.getAllWindows()) {
    win.webContents.send(channel, ...args);
  }
}
function requireSite(siteId) {
  const site = storage.getSite(siteId);
  if (!site) throw new Error(`Site nicht gefunden: ${siteId}`);
  return site;
}
function requireDataset(datasetId) {
  const ds = storage.getDataset(datasetId);
  if (!ds) throw new Error(`Eintrag nicht gefunden: ${datasetId}`);
  return ds;
}
function requireLogin(siteId, loginId) {
  requireSite(siteId);
  const login = storage.resolveLogin(siteId, loginId);
  if (!login) throw new Error(`Login nicht gefunden: ${loginId ?? "(Standard)"}`);
  return login;
}
async function notificationSessionAccessor(siteId, loginId) {
  const site = requireSite(siteId);
  const login = requireLogin(siteId, loginId);
  const snapshot = await sessionManager.readSessionData(siteId, login.id, site.baseUrl);
  const cookies = {};
  for (const cookie of snapshot.cookies) cookies[cookie.name] = cookie.value;
  const localStorageData = {};
  for (const entry of snapshot.localStorage) localStorageData[entry.key] = entry.value;
  return { cookies, localStorage: localStorageData };
}
function maskPreviewValue(value) {
  if (!value) return "(leer)";
  if (value.length <= 8) return "\u2022\u2022\u2022\u2022\u2022\u2022";
  return `${value.slice(0, 4)}\u2026${value.slice(-2)}`;
}
async function executeDatasetRun(dataset, siteId, flowId, opts, trigger) {
  const site = requireSite(siteId);
  const flow = site.flows.find((f) => f.id === flowId);
  if (!flow) throw new Error(`Flow nicht gefunden: ${flowId}`);
  if (opts?.loginId) requireLogin(siteId, opts.loginId);
  const run = await runFlow(dataset, siteId, flow, opts ?? {}, {
    onUpdate: (r) => {
      r.siteName = site.name;
      broadcast("run:update", r);
    },
    requestInput: (runId, promptLabel) => {
      broadcast("run:inputRequest", { runId, promptLabel });
      return new Promise((resolve2) => {
        pendingInputs.set(runId, resolve2);
      });
    },
    waitForUserConfirm: (runId, message) => {
      broadcast("run:confirmRequest", { runId, message });
      return new Promise((resolve2) => {
        pendingConfirms.set(runId, resolve2);
      });
    }
  });
  run.siteName = site.name;
  storage.saveRun(run);
  pendingInputs.delete(run.id);
  pendingConfirms.delete(run.id);
  broadcast("run:update", run);
  if (!opts?.isTestRun && (run.status === "success" || run.status === "error")) {
    try {
      notifyRunEvent(
        {
          siteName: site.name,
          flowName: flow.name,
          loginName: run.loginName,
          status: run.status,
          durationMs: run.finishedAt && run.startedAt ? Math.max(0, Date.parse(run.finishedAt) - Date.parse(run.startedAt)) : 0,
          errorMessage: run.errorMessage,
          triggeredBy: trigger
        },
        loadSettings(),
        NOTIFY_DEPS
      );
    } catch (err) {
      console.error("[notifier] Benachrichtigung konnte nicht ausgel\xF6st werden:", err);
    }
  }
  return run;
}
function schedulerScheduleErrorText(error) {
  switch (error) {
    case "timeInvalid":
      return "Bitte eine g\xFCltige Uhrzeit im Format HH:MM f\xFCr den Zeitplan angeben.";
    case "weekdaysRequired":
      return "Bitte mindestens einen Wochentag f\xFCr den w\xF6chentlichen Zeitplan w\xE4hlen.";
    case "intervalInvalid":
      return "Bitte eine g\xFCltige positive Minutenzahl f\xFCr das Intervall angeben.";
    case "intervalTooSmall":
      return "Das Intervall muss mindestens 5 Minuten betragen.";
  }
}
function validateSchedulerJobInput(input) {
  const siteId = typeof input.siteId === "string" ? input.siteId.trim() : "";
  const flowId = typeof input.flowId === "string" ? input.flowId.trim() : "";
  const site = siteId ? requireSite(siteId) : void 0;
  if (!site) throw new Error("Bitte eine Seite f\xFCr den Zeitplan-Job w\xE4hlen.");
  const flow = site.flows.find((entry) => entry.id === flowId);
  if (!flow) throw new Error("Bitte einen Ablauf f\xFCr den Zeitplan-Job w\xE4hlen.");
  const allLogins = input.allLogins === true;
  const loginId = typeof input.loginId === "string" && input.loginId.trim() ? input.loginId.trim() : void 0;
  if (allLogins && loginId) throw new Error("Zeitplan-Job ung\xFCltig: loginId und allLogins schlie\xDFen sich aus.");
  if (!allLogins) {
    if (!loginId) throw new Error("Bitte einen Login oder \u201Ealle Logins\u201C f\xFCr den Zeitplan-Job w\xE4hlen.");
    requireLogin(siteId, loginId);
  } else if (storage.listLoginsForSite(siteId).length === 0) {
    throw new Error("Diese Seite hat keinen Login f\xFCr \u201Ealle Logins\u201C.");
  }
  const datasetId = typeof input.datasetId === "string" && input.datasetId.trim() ? input.datasetId.trim() : void 0;
  if (datasetId) requireDataset(datasetId);
  if (input.schedule !== void 0) {
    const rawSchedule = input.schedule;
    const rawType = rawSchedule && typeof rawSchedule === "object" && !Array.isArray(rawSchedule) ? rawSchedule.type : void 0;
    if (rawType !== "startup" && rawType !== "daily" && rawType !== "weekly" && rawType !== "interval") {
      throw new Error("Bitte einen g\xFCltigen Zeitplan-Typ f\xFCr den Zeitplan-Job w\xE4hlen.");
    }
    if (rawType === "weekly") {
      const rawWeekdays = rawSchedule.weekdays;
      if (Array.isArray(rawWeekdays) && rawWeekdays.some(
        (day) => typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6
      )) {
        throw new Error("Bitte g\xFCltige Wochentage (0 bis 6) f\xFCr den w\xF6chentlichen Zeitplan w\xE4hlen.");
      }
    }
  }
  const schedule = normalizeSchedulerSchedule(input.schedule);
  const scheduleError = validateSchedulerSchedule(schedule);
  if (scheduleError) throw new Error(schedulerScheduleErrorText(scheduleError));
  return {
    siteId,
    flowId,
    loginId: allLogins ? void 0 : loginId,
    allLogins,
    datasetId,
    schedule,
    enabled: input.enabled !== false
  };
}
function sanitizeExportFileName(name) {
  const cleaned = name.trim().toLowerCase().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "");
  return cleaned || "creation";
}
function ensureCreationExportExtension(filePath) {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(CREATION_EXPORT_EXTENSION)) return filePath;
  if (lower.endsWith(".json")) {
    return filePath.slice(0, filePath.length - ".json".length) + CREATION_EXPORT_EXTENSION;
  }
  return filePath + CREATION_EXPORT_EXTENSION;
}
async function writeCreationExportWithDialog(file, warnings, name) {
  const content = serializeCreationExport(file);
  if (Buffer.byteLength(content, "utf-8") > MAX_CREATION_EXPORT_BYTES) {
    throw new Error("Der Export ist zu gro\xDF \u2014 das deutet auf fehlerhafte Daten hin und wird abgebrochen.");
  }
  const win = import_electron4.BrowserWindow.getAllWindows()[0];
  const result = await import_electron4.dialog.showSaveDialog(win, {
    title: "Creation exportieren",
    defaultPath: `${sanitizeExportFileName(name)}${CREATION_EXPORT_EXTENSION}`,
    filters: [{ name: "Dandelion-Export", extensions: ["json"] }]
  });
  if (result.canceled || !result.filePath) return null;
  const filePath = ensureCreationExportExtension(result.filePath);
  fs6.writeFileSync(filePath, content, "utf-8");
  return { filePath, warnings };
}
function registerIpc() {
  setContextInitHook(registerBindings);
  for (const [name, fn] of Object.entries(apiImpl)) {
    import_electron4.ipcMain.handle(`api:${name}`, async (_event, ...args) => {
      try {
        return { ok: true, data: await fn(...args) };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    });
  }
  import_electron4.ipcMain.handle("run:provideInput", (_e, runId, value) => {
    pendingInputs.get(runId)?.(value);
    pendingInputs.delete(runId);
  });
  import_electron4.ipcMain.handle("run:confirm", (_e, runId, mode = "click") => {
    pendingConfirms.get(runId)?.(mode);
    pendingConfirms.delete(runId);
  });
}
var import_electron4, fs6, path6, pendingInputs, pendingConfirms, NOTIFY_DEPS, MAX_CREATION_EXPORT_BYTES, apiImpl;
var init_api = __esm({
  "src/main/api.ts"() {
    "use strict";
    import_electron4 = __toESM(require_electron_stub());
    fs6 = __toESM(require("fs"));
    path6 = __toESM(require("path"));
    init_types();
    init_secretsStore();
    init_scheduleUtils();
    init_creationTransfer();
    init_storage();
    init_sessionManager();
    init_browserController();
    init_flowRunner();
    init_settings();
    init_notifier();
    init_serverManager();
    init_publishService();
    init_autostart();
    init_schedulerStore();
    init_startupScheduler();
    pendingInputs = /* @__PURE__ */ new Map();
    pendingConfirms = /* @__PURE__ */ new Map();
    NOTIFY_DEPS = { sessionAccessor: notificationSessionAccessor };
    MAX_CREATION_EXPORT_BYTES = 5 * 1024 * 1024;
    apiImpl = {
      // ---- Sites ----
      async listSites() {
        return storage.listSites();
      },
      async createSite(input) {
        const site = {
          id: newId(),
          name: input.name.trim(),
          baseUrl: input.baseUrl.trim(),
          loginUrl: input.loginUrl.trim(),
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          flows: []
        };
        const saved = storage.saveSite(site);
        storage.ensureDefaultLogin(saved.id);
        return saved;
      },
      async updateSite(site) {
        return storage.saveSite(site);
      },
      async deleteSite(siteId) {
        await sessionManager.closeAllForSite(siteId);
        storage.deleteSite(siteId);
      },
      // ---- Logins ----
      async listLogins(siteId) {
        const logins = storage.listLogins();
        if (!siteId) return logins;
        return logins.filter((login) => login.siteId === siteId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      },
      async createLogin(siteId, input) {
        requireSite(siteId);
        const name = input.name.trim();
        if (!name) throw new Error("Der Login braucht einen Namen.");
        const login = {
          id: newId(),
          siteId,
          name,
          createdAt: (/* @__PURE__ */ new Date()).toISOString(),
          isDefault: false
        };
        return storage.saveLogin(login);
      },
      async renameLogin(loginId, name) {
        const login = storage.getLogin(loginId);
        if (!login) throw new Error(`Login nicht gefunden: ${loginId}`);
        const trimmed = name.trim();
        if (!trimmed) throw new Error("Der Login braucht einen Namen.");
        login.name = trimmed;
        return storage.saveLogin(login);
      },
      async deleteLogin(loginId) {
        const login = storage.getLogin(loginId);
        if (!login) return;
        const siblings = storage.listLoginsForSite(login.siteId).filter((entry) => entry.id !== loginId);
        if (siblings.length === 0) {
          throw new Error("Der letzte Login einer Seite kann nicht gel\xF6scht werden.");
        }
        await sessionManager.close(login.siteId, login.id);
        storage.deleteLogin(loginId);
      },
      // ---- Flows ----
      async saveFlow(siteId, flow) {
        const site = requireSite(siteId);
        flow.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
        const i = site.flows.findIndex((f) => f.id === flow.id);
        if (i >= 0) site.flows[i] = flow;
        else {
          flow.createdAt = flow.createdAt || (/* @__PURE__ */ new Date()).toISOString();
          site.flows.push(flow);
        }
        return storage.saveSite(site);
      },
      async deleteFlow(siteId, flowId) {
        const site = requireSite(siteId);
        site.flows = site.flows.filter((f) => f.id !== flowId);
        return storage.saveSite(site);
      },
      // ---- Datasets ----
      // ---- Formulare ----
      async listForms() {
        return storage.listForms();
      },
      async createForm(input) {
        if (!input.name?.trim()) throw new Error("Das Formular braucht einen Namen.");
        if (!Array.isArray(input.fields)) throw new Error("Das Formular braucht eine g\xFCltige Feldliste (leer ist erlaubt).");
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const form = {
          id: newId(),
          name: input.name.trim(),
          description: input.description,
          fields: input.fields,
          createdAt: now,
          updatedAt: now
        };
        return storage.saveForm(form);
      },
      async updateForm(form) {
        if (!storage.getForm(form.id)) throw new Error(`Formular nicht gefunden: ${form.id}`);
        return storage.saveForm(form);
      },
      async deleteForm(formId) {
        const entries = storage.listDatasets().filter((d) => d.formId === formId);
        if (entries.length > 0) {
          throw new Error(
            `Das Formular kann nicht gel\xF6scht werden: ${entries.length} gespeicherte ${entries.length === 1 ? "Eingabe ist" : "Eingaben sind"} damit verkn\xFCpft. L\xF6sche zuerst die Eintr\xE4ge.`
          );
        }
        storage.deleteForm(formId);
      },
      async listDatasets() {
        return storage.listDatasets();
      },
      async createDataset(input) {
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const ds = {
          id: newId(),
          formId: input.formId,
          title: input.title ?? "",
          description: input.description ?? "",
          shortDescription: input.shortDescription ?? "",
          tags: input.tags ?? [],
          files: input.files ?? [],
          customFields: input.customFields ?? {},
          createdAt: now,
          updatedAt: now
        };
        storage.datasetDir(ds.id);
        return storage.saveDataset(ds);
      },
      async updateDataset(dataset) {
        return storage.saveDataset(dataset);
      },
      async getFileDataUrl(datasetId, file) {
        const filePath = storage.datasetFilePath(datasetId, file);
        if (!fs6.existsSync(filePath)) throw new Error("Datei nicht gefunden");
        const ext = file.toLowerCase().split(".").pop() ?? "";
        const mime = ext === "png" ? "image/png" : ext === "gif" ? "image/gif" : ext === "webp" ? "image/webp" : ext === "bmp" ? "image/bmp" : "image/jpeg";
        const buf = fs6.readFileSync(filePath);
        if (buf.length > 20 * 1024 * 1024) throw new Error("Datei zu gross fuer Vorschau");
        return "data:" + mime + ";base64," + buf.toString("base64");
      },
      async deleteDataset(datasetId) {
        storage.deleteDataset(datasetId);
      },
      async importFiles(datasetId, kind) {
        const ds = requireDataset(datasetId);
        const win = import_electron4.BrowserWindow.getAllWindows()[0];
        const filters = kind === "image" ? [{ name: "Bilder", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp"] }] : kind === "model" ? [{ name: "3D-Modelle", extensions: ["stl", "3mf", "obj", "step", "stp", "amf", "ply"] }] : kind === "gcode" ? [{ name: "Druckdateien", extensions: ["gcode", "gco", "bgcode"] }] : [{ name: "Alle Dateien", extensions: ["*"] }];
        const result = await import_electron4.dialog.showOpenDialog(win, {
          title: kind === "image" ? "Bilder ausw\xE4hlen" : "Dateien ausw\xE4hlen",
          properties: ["openFile", "multiSelections"],
          filters
        });
        if (!result.canceled) {
          for (const filePath of result.filePaths) {
            const storedName = storage.importFileIntoDataset(datasetId, filePath);
            ds.files.push({
              file: storedName,
              originalName: filePath.split(/[\\/]/).pop() ?? storedName,
              kind
            });
          }
          storage.saveDataset(ds);
        }
        return ds;
      },
      async removeFile(datasetId, file) {
        const ds = requireDataset(datasetId);
        storage.removeFileFromDataset(datasetId, file);
        ds.files = ds.files.filter((f) => f.file !== file);
        return storage.saveDataset(ds);
      },
      async openDatasetFolder(datasetId) {
        await import_electron4.shell.openPath(storage.datasetDir(datasetId));
      },
      // ---- Browser / Sessions ----
      async openLogin(siteId, loginId) {
        const site = requireSite(siteId);
        const login = requireLogin(siteId, loginId);
        const page = await sessionManager.getPage(siteId, login.id);
        if (page.url() !== site.loginUrl) {
          await page.goto(site.loginUrl, { waitUntil: "domcontentloaded", timeout: 3e4 }).catch(() => void 0);
        }
        await page.bringToFront().catch(() => void 0);
        storage.touchLogin(login.id);
        sessionManager.invalidateSessionData(siteId, login.id);
      },
      async closeBrowser(siteId, loginId) {
        if (loginId) {
          await sessionManager.close(siteId, loginId);
        } else {
          await sessionManager.closeAllForSite(siteId);
        }
      },
      async sessionStatus(siteId, loginId) {
        const site = storage.getSite(siteId);
        const login = site ? requireLogin(siteId, loginId) : void 0;
        const open = login ? sessionManager.isOpen(siteId, login.id) : false;
        let loggedIn = "unknown";
        if (site && login) {
          loggedIn = await sessionManager.hasSessionCookies(siteId, site.baseUrl, login.id) ? "yes" : "unknown";
        }
        return {
          siteId,
          loginId: login?.id,
          loginName: login?.name,
          browserOpen: open,
          openLoginIds: sessionManager.openLoginIds(siteId),
          loggedIn,
          checking: false
        };
      },
      async readSessionData(siteId, loginId) {
        const site = requireSite(siteId);
        const login = requireLogin(siteId, loginId);
        const snapshot = await sessionManager.readSessionData(siteId, login.id, site.baseUrl);
        return {
          loginId: login.id,
          loginName: login.name,
          cookies: snapshot.cookies,
          localStorage: snapshot.localStorage,
          readAt: (/* @__PURE__ */ new Date()).toISOString()
        };
      },
      // ---- Recorder ----
      async startRecording(siteId, startUrl, loginId) {
        const login = requireLogin(siteId, loginId);
        await startRecording(siteId, startUrl, (ev) => {
          broadcast("recorder:event", siteId, login.id, ev);
        }, login.id);
      },
      async stopRecording(siteId, loginId) {
        return stopRecording(siteId, loginId);
      },
      // ---- Picker ----
      async pickElement(siteId, url, loginId) {
        const login = requireLogin(siteId, loginId);
        return pickElement(siteId, url, login.id);
      },
      // ---- Ausführen ----
      async runFlow(datasetId, siteId, flowId, opts) {
        const normalizedDatasetId = typeof datasetId === "string" && datasetId.trim() ? datasetId.trim() : null;
        const dataset = normalizedDatasetId ? requireDataset(normalizedDatasetId) : null;
        return executeDatasetRun(dataset, siteId, flowId, opts);
      },
      async abortRun(runId) {
        abortRun(runId);
        pendingInputs.get(runId)?.("");
        pendingConfirms.get(runId)?.("skip");
        pendingInputs.delete(runId);
        pendingConfirms.delete(runId);
      },
      // ---- Historie ----
      async listRuns() {
        return storage.listRuns();
      },
      async deleteRun(runId) {
        storage.deleteRun(runId);
      },
      // ---- Einstellungen (lokale API / MCP / Headless) ----
      // Server-Start/Stopp passiert live über den Settings-Listener im
      // serverManager — diese Methoden müssen sich nicht selbst darum kümmern.
      async getSettings() {
        return loadSettings();
      },
      async updateSettings(patch) {
        return updateSettings(patch);
      },
      async regenerateApiKey() {
        return regenerateApiKey();
      },
      async getServerStatus() {
        return getServerStatus();
      },
      async sendTestNotification(service) {
        if (service !== "telegram" && service !== "ntfy" && service !== "discord" && service !== "custom") {
          throw new Error(`Unbekannter Benachrichtigungsdienst: ${String(service)}`);
        }
        await sendTestNotification(service, loadSettings(), NOTIFY_DEPS);
      },
      // ---- Geheimnisse (zentrale Secrets-Verwaltung) ----
      // Write-only-Schnittstelle: Werte verlassen den Main-Prozess niemals in
      // Richtung Oberfläche — listen/setzen/löschen liefern ausschließlich Metadaten.
      async listSecrets() {
        return listSecrets();
      },
      async setSecret(name, value) {
        setSecret(name, value);
        return listSecrets();
      },
      async deleteSecret(name) {
        deleteSecret(name);
        return listSecrets();
      },
      async previewSessionKeys(siteId, loginId) {
        const site = requireSite(siteId);
        const login = requireLogin(siteId, loginId);
        const snapshot = await sessionManager.readSessionData(siteId, login.id, site.baseUrl);
        return {
          loginId: login.id,
          loginName: login.name,
          cookies: snapshot.cookies.map((cookie) => ({ key: cookie.name, maskedValue: maskPreviewValue(cookie.value) })),
          localStorage: snapshot.localStorage.map((entry) => ({ key: entry.key, maskedValue: maskPreviewValue(entry.value) })),
          readAt: (/* @__PURE__ */ new Date()).toISOString()
        };
      },
      // ---- Windows-Autostart ----
      async getAutostartStatus() {
        return getAutostartStatus();
      },
      async setAutostartEnabled(enabled) {
        return setAutostartEnabled(enabled === true);
      },
      // ---- Zeitplan-Jobs für den App-Start ----
      async listSchedulerJobs() {
        return listSchedulerJobs();
      },
      async createSchedulerJob(input) {
        const created = insertSchedulerJob(validateSchedulerJobInput(input));
        rescheduleTimedJobs();
        return created;
      },
      async updateSchedulerJob(job) {
        if (!getSchedulerJob(job.id)) throw new Error(`Zeitplan-Job nicht gefunden: ${job.id}`);
        const validated = validateSchedulerJobInput(job);
        const updated = updateSchedulerJobRecord({ ...job, ...validated });
        rescheduleTimedJobs();
        return updated;
      },
      async deleteSchedulerJob(jobId) {
        deleteSchedulerJobRecord(jobId);
        rescheduleTimedJobs();
      },
      async runSchedulerJobNow(jobId) {
        runSchedulerJobNow(jobId);
      },
      // ---- Eigene Sprachpakete ----
      async listCustomLanguages() {
        return storage.listCustomLanguages();
      },
      async saveCustomLanguage(language) {
        return storage.saveCustomLanguage(language);
      },
      async deleteCustomLanguage(code) {
        storage.deleteCustomLanguage(code);
      },
      async exportLanguagePackage(input) {
        if (!input || typeof input.content !== "string" || input.content.trim().length === 0) {
          throw new Error("Leeres Sprachpaket kann nicht exportiert werden");
        }
        if (Buffer.byteLength(input.content, "utf-8") > 2 * 1024 * 1024) {
          throw new Error("Sprachpaket ist zu gro\xDF");
        }
        const win = import_electron4.BrowserWindow.getAllWindows()[0];
        const requestedName = path6.basename(input.suggestedFileName || "sprachpaket.json");
        const safeName = requestedName.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-");
        const withExtension = safeName.toLowerCase().endsWith(".json") ? safeName : `${safeName}.json`;
        const result = await import_electron4.dialog.showSaveDialog(win, {
          title: typeof input.title === "string" && input.title.trim() ? input.title.trim().slice(0, 120) : "Sprache exportieren",
          defaultPath: withExtension,
          filters: [{ name: "JSON", extensions: ["json"] }]
        });
        if (result.canceled || !result.filePath) return { canceled: true };
        let filePath = result.filePath;
        if (!filePath.toLowerCase().endsWith(".json")) filePath += ".json";
        fs6.writeFileSync(filePath, input.content, "utf-8");
        return { canceled: false, filePath };
      },
      async pickLanguagePackageFile(title) {
        const win = import_electron4.BrowserWindow.getAllWindows()[0];
        const result = await import_electron4.dialog.showOpenDialog(win, {
          title: typeof title === "string" && title.trim() ? title.trim().slice(0, 120) : "Sprachpaket importieren",
          properties: ["openFile"],
          filters: [{ name: "JSON", extensions: ["json"] }]
        });
        const filePath = result.filePaths[0];
        if (result.canceled || !filePath) return { canceled: true };
        const stat = fs6.statSync(filePath);
        if (stat.size > 2 * 1024 * 1024) throw new Error("Sprachpaket ist zu gro\xDF");
        return { canceled: false, filePath, content: fs6.readFileSync(filePath, "utf-8") };
      },
      // ---- Creations teilen (Export/Import portabler Dateien) ----
      async exportSite(siteId) {
        const site = requireSite(siteId);
        const { file, warnings } = buildSiteExportFile(site);
        return writeCreationExportWithDialog(file, warnings, site.name);
      },
      async exportForm(formId) {
        const form = storage.getForm(formId);
        if (!form) throw new Error(`Formular nicht gefunden: ${formId}`);
        const { file, warnings } = buildFormExportFile(form);
        return writeCreationExportWithDialog(file, warnings, form.name);
      },
      async importCreation() {
        const win = import_electron4.BrowserWindow.getAllWindows()[0];
        const result = await import_electron4.dialog.showOpenDialog(win, {
          title: "Creation importieren",
          properties: ["openFile"],
          filters: [
            { name: "Dandelion-Export", extensions: ["json"] },
            { name: "Alle Dateien", extensions: ["*"] }
          ]
        });
        const filePath = result.filePaths[0];
        if (result.canceled || !filePath) return null;
        let content;
        try {
          const stat = fs6.statSync(filePath);
          if (stat.size > MAX_CREATION_EXPORT_BYTES) {
            throw new Error("too-big");
          }
          content = fs6.readFileSync(filePath, "utf-8");
        } catch (err) {
          if (err instanceof Error && err.message === "too-big") {
            throw new Error("Die Exportdatei ist zu gro\xDF f\xFCr einen Dandelion-Export (maximal 5 MB).");
          }
          throw new Error("Die Datei konnte nicht gelesen werden. Bitte pr\xFCfe, ob sie existiert und zug\xE4nglich ist.");
        }
        const parsed = parseCreationExport(content);
        return importCreationPayload(parsed, storage);
      },
      // ---- Sonstiges ----
      async openExternal(url) {
        if (!/^https?:\/\//i.test(url)) throw new Error("Nur http(s)-URLs erlaubt");
        await import_electron4.shell.openExternal(url);
      }
    };
    setRunExecutor((datasetId, siteId, flowId, opts) => apiImpl.runFlow(datasetId, siteId, flowId, opts));
    setStartupRunExecutor((dataset, siteId, flowId, opts) => executeDatasetRun(dataset, siteId, flowId, opts, "Zeitplan"));
  }
});

// scripts/test-scheduler.ts
var fs7 = __toESM(require("fs"));
var os2 = __toESM(require("os"));
var path7 = __toESM(require("path"));

// scripts/replica/server.ts
var http = __toESM(require("http"));
var CREATE_MODEL_PAGE = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Modell erstellen | Creality Cloud (Test-Replik)</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: 'Helvetica Neue', Arial, sans-serif; background: #f5f6f8; color: #2b2f36; }
  .top-nav { background: #1d2333; color: #fff; padding: 12px 28px; font-size: 15px; display: flex; gap: 22px; align-items: center; }
  .top-nav .brand { font-weight: 700; letter-spacing: .5px; }
  .page-wrap { max-width: 980px; margin: 26px auto; background: #fff; border-radius: 10px; padding: 30px 36px 44px; box-shadow: 0 1px 4px rgba(0,0,0,.08); }
  h1.page-title { font-size: 20px; margin: 0 0 18px; }
  .wizard-steps { display: flex; gap: 10px; margin-bottom: 24px; }
  .wizard-steps .wstep { flex: 1; text-align: center; padding: 9px 0; border-bottom: 3px solid #e2e5ea; color: #8a9099; font-size: 14px; }
  .wizard-steps .wstep.active { border-color: #2f6bff; color: #2f6bff; font-weight: 600; }

  /* Dateityp-Radios (Element-Plus-artig) */
  .file-type-group { display: flex; gap: 26px; margin-bottom: 22px; }
  label.file-type-option { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; padding: 8px 14px; border: 1px solid #d5d9e0; border-radius: 6px; font-size: 14px; user-select: none; }
  label.file-type-option.is-checked { border-color: #2f6bff; color: #2f6bff; background: #f0f5ff; }
  .el-radio { position: relative; display: inline-flex; align-items: center; }
  .el-radio__original, .el-checkbox__original { opacity: 0; outline: none; position: absolute; margin: 0; width: 0; height: 0; z-index: -1; }
  .el-radio__inner { display: inline-block; width: 14px; height: 14px; border: 1px solid #b7bdc7; border-radius: 50%; position: relative; }
  .is-checked .el-radio__inner { border-color: #2f6bff; background: #2f6bff; }
  .is-checked .el-radio__inner::after { content: ''; position: absolute; inset: 3px; background: #fff; border-radius: 50%; }

  /* Upload-Boxen */
  .upload-box { border: 1px solid #e2e5ea; border-radius: 8px; padding: 18px 20px; margin-bottom: 20px; }
  .upload-box h3 { margin: 0 0 4px; font-size: 15px; }
  .upload-box .hint { color: #8a9099; font-size: 12px; margin-bottom: 12px; }
  .el-upload.dropzone { border: 1px dashed #b7bdc7; border-radius: 8px; padding: 26px; text-align: center; color: #6a7079; cursor: pointer; font-size: 14px; background: #fafbfc; }
  .el-upload.dropzone:hover { border-color: #2f6bff; color: #2f6bff; }
  .el-upload__input { display: none; }
  .file-list { margin-top: 10px; }
  .file-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid #e2e5ea; border-radius: 6px; margin-bottom: 8px; font-size: 13px; }
  .file-item.is-done { border-color: #43c76b; }
  .file-item .fname { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .file-item .done-badge { color: #43c76b; font-size: 12px; display: none; }
  .file-item.is-done .done-badge { display: inline; }
  .el-progress { flex: 1; }
  .el-progress-bar__outer { height: 6px; background: #e9edf2; border-radius: 3px; overflow: hidden; }
  .el-progress-bar__inner { height: 100%; width: 0; background: #43c76b; border-radius: 3px; transition: width .06s linear; }

  /* Buttons */
  button.step-one-btn.submit, .step-two-btn button.submit { background: #2f6bff; color: #fff; border: 0; border-radius: 6px; padding: 10px 34px; font-size: 14px; cursor: pointer; }
  button.step-one-btn.submit:hover, .step-two-btn button.submit:hover { background: #1f56d6; }
  .step-two-btn button.submit[disabled] { background: #b9c4d8; cursor: not-allowed; }

  /* Schritt 2 Formular */
  .form-row { margin-bottom: 20px; }
  .form-row > .row-label { display: block; font-size: 13px; color: #555c66; margin-bottom: 7px; font-weight: 600; }
  .el-input__inner, textarea.el-textarea__inner { width: 100%; max-width: 460px; padding: 9px 12px; border: 1px solid #d5d9e0; border-radius: 6px; font-size: 14px; outline: none; }
  .el-input__inner:focus { border-color: #2f6bff; }
  .radio-row { display: flex; gap: 18px; }
  label.form-radio { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font-size: 14px; }
  .category-wrap { position: relative; max-width: 460px; }
  ul.el-cascader__suggestion-list { list-style: none; margin: 2px 0 0; padding: 4px 0; position: absolute; left: 0; right: 0; background: #fff; border: 1px solid #dfe3ea; border-radius: 6px; box-shadow: 0 4px 14px rgba(0,0,0,.12); z-index: 30; max-height: 240px; overflow: auto; }
  li.el-cascader__suggestion-item { padding: 8px 12px; font-size: 13px; cursor: pointer; }
  li.el-cascader__suggestion-item:hover { background: #f0f5ff; color: #2f6bff; }
  .tag-input-wrap { max-width: 460px; border: 1px solid #d5d9e0; border-radius: 6px; padding: 6px 8px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .tag-input-wrap input { border: 0; outline: none; flex: 1; min-width: 140px; font-size: 14px; padding: 4px; }
  .tag-chip { background: #eef2fb; color: #2f6bff; border-radius: 4px; padding: 3px 9px; font-size: 12px; }

  /* Vorschaubilder */
  .cover-row { display: flex; gap: 16px; flex-wrap: wrap; }
  .cover-box { border: 1px dashed #b7bdc7; border-radius: 8px; text-align: center; cursor: pointer; color: #6a7079; font-size: 12px; padding: 10px; position: relative; background: #fafbfc; }
  .cover-box-web { width: 180px; height: 135px; }
  .cover-box-app { width: 120px; height: 160px; }
  .cover-box.has-cover { border-color: #43c76b; color: #43c76b; }
  .cover-box .cover-label { font-weight: 600; margin-bottom: 4px; }
  .cover-box .cover-preview { font-size: 11px; word-break: break-all; }
  .gallery-box { border: 1px dashed #b7bdc7; border-radius: 8px; padding: 18px; text-align: center; cursor: pointer; color: #6a7079; font-size: 13px; margin-top: 12px; background: #fafbfc; }
  .gallery-box .gal-item { color: #43c76b; font-size: 12px; }

  /* Cropper-Dialog */
  .cropper-dialog { position: fixed; inset: 0; z-index: 100; display: none; align-items: center; justify-content: center; }
  .cropper-overlay { position: absolute; inset: 0; background: rgba(0,0,0,.5); }
  .cropper-body { position: relative; background: #fff; border-radius: 10px; padding: 24px 26px; width: 420px; box-shadow: 0 8px 30px rgba(0,0,0,.25); }
  .cropper-body h3 { margin: 0 0 10px; font-size: 16px; }
  .cropper-canvas-fake { height: 180px; border: 1px solid #dfe3ea; border-radius: 6px; display: flex; align-items: center; justify-content: center; color: #8a9099; font-size: 13px; margin-bottom: 14px; background: repeating-linear-gradient(45deg,#fafbfc,#fafbfc 8px,#f1f3f6 8px,#f1f3f6 16px); }
  .cropper-actions { text-align: right; }
  button.creality-button-comp.base-confirm-btn { background: #2f6bff; color: #fff; border: 0; border-radius: 6px; padding: 8px 22px; font-size: 14px; cursor: pointer; }

  /* Checkbox unten */
  .step-two-footer { margin-top: 26px; border-top: 1px solid #eceef2; padding-top: 20px; display: flex; align-items: center; gap: 22px; }
  label.agreement-checkbox { display: inline-flex; align-items: center; gap: 8px; cursor: pointer; font-size: 13px; color: #555c66; user-select: none; }
  .el-checkbox__inner { display: inline-block; width: 14px; height: 14px; border: 1px solid #b7bdc7; border-radius: 3px; position: relative; }
  label.agreement-checkbox.is-checked .el-checkbox__inner { background: #2f6bff; border-color: #2f6bff; }
  label.agreement-checkbox.is-checked .el-checkbox__inner::after { content: ''; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }

  /* Toasts */
  .el-message { position: fixed; top: 22px; left: 50%; transform: translateX(-50%); background: #fff; border-radius: 6px; padding: 11px 18px; box-shadow: 0 3px 14px rgba(0,0,0,.16); font-size: 14px; z-index: 999; display: flex; gap: 8px; align-items: center; min-width: 220px; }
  .el-message + .el-message { margin-top: 46px; }
  .el-message--error { border-left: 4px solid #e64545; color: #b23333; }
  .el-message--warning { border-left: 4px solid #e6a23c; color: #976a1d; }
  .el-message--success { border-left: 4px solid #43c76b; color: #237a41; }
  .el-message .el-message__content { margin: 0; }

  .success-wrap { max-width: 700px; margin: 60px auto; text-align: center; }
  .success-title { color: #237a41; }
</style>
</head>
<body>
<div id="__nuxt">
  <div class="top-nav"><span class="brand">Creality Cloud</span><span>Modelle</span><span>Wettbewerbe</span><span>Community</span></div>
  <div class="page-wrap">
    <h1 class="page-title">Modell erstellen</h1>
    <div class="wizard-steps">
      <div class="wstep active" id="wstep-1">1. Datei hochladen</div>
      <div class="wstep" id="wstep-2">2. Informationen ausf\xFCllen</div>
    </div>

    <!-- ================= SCHRITT 1 ================= -->
    <div id="step-1">
      <div class="file-type-group">
        <label class="file-type-option is-checked" id="ft-print-config">
          <span class="el-radio">
            <input type="radio" class="el-radio__original" name="file-type" value="print-config" checked>
            <span class="el-radio__inner"></span>
          </span>
          <span class="el-radio__label">Druckkonfigurationsdatei</span>
        </label>
        <label class="file-type-option" id="ft-stl-cad">
          <span class="el-radio">
            <input type="radio" class="el-radio__original" name="file-type" value="stl-cad">
            <span class="el-radio__inner"></span>
          </span>
          <span class="el-radio__label">STL/CAD-Dateien</span>
        </label>
      </div>

      <div class="upload-box print-config-box" id="print-config-box">
        <h3>Creality Print Datei (Druckeinstellungen)</h3>
        <div class="hint">3MF-Projektdatei mit Druckeinstellungen (Creality Print 5+, Orca, Bambu). Pflicht im Standardmodus.</div>
        <div class="el-upload dropzone" id="dz-print-config">3MF-Datei hierher ziehen oder klicken</div>
        <input type="file" accept=".3mf" class="el-upload__input" id="input-print-config">
        <div class="file-list" id="list-print-config"></div>
      </div>

      <div class="upload-box model-files-box" id="model-files-box">
        <h3>Modelldateien</h3>
        <div class="hint">Unterst\xFCtzt: stl / obj / ply / off / 3mf / step</div>
        <div class="el-upload dropzone" id="dz-models">Modelldateien hierher ziehen oder klicken</div>
        <input type="file" accept=".stl,.obj,.ply,.off,.3mf,.step" class="el-upload__input" id="input-models" multiple>
        <div class="file-list" id="list-models"></div>
      </div>

      <button type="button" class="step-one-btn submit">Weiter</button>
    </div>

    <!-- ================= SCHRITT 2 ================= -->
    <div id="step-2" style="display:none">
      <div class="form-row">
        <span class="row-label">Modellquelle</span>
        <div class="radio-row">
          <label class="form-radio is-checked">
            <span class="el-radio"><input type="radio" class="el-radio__original" name="model-source" value="original" checked><span class="el-radio__inner"></span></span>
            <span>Original</span>
          </label>
          <label class="form-radio">
            <span class="el-radio"><input type="radio" class="el-radio__original" name="model-source" value="remix"><span class="el-radio__inner"></span></span>
            <span>Remix</span>
          </label>
        </div>
      </div>

      <div class="form-row">
        <span class="row-label">Preis</span>
        <div class="radio-row">
          <label class="form-radio is-checked">
            <span class="el-radio"><input type="radio" class="el-radio__original" name="price" value="free" checked><span class="el-radio__inner"></span></span>
            <span>Kostenlos</span>
          </label>
          <label class="form-radio">
            <span class="el-radio"><input type="radio" class="el-radio__original" name="price" value="paid"><span class="el-radio__inner"></span></span>
            <span>Bezahlt</span>
          </label>
        </div>
      </div>

      <div class="form-row">
        <span class="row-label">Modellname</span>
        <input class="el-input__inner" id="name-input" placeholder="Bitte gib den Modellnamen ein" maxlength="80">
      </div>

      <div class="form-row">
        <span class="row-label">Kategorie</span>
        <div class="category-wrap">
          <input class="el-input__inner" id="category-input" placeholder="W\xE4hle eine Kategorie" autocomplete="off">
          <ul class="el-cascader__suggestion-list" id="category-suggestions" style="display:none"></ul>
        </div>
      </div>

      <div class="form-row">
        <span class="row-label">Tags</span>
        <div class="tag-input-wrap">
          <span id="tag-chips" style="display:contents"></span>
          <input id="tag-input" placeholder="Stichwort eingeben und Enter dr\xFCcken">
        </div>
      </div>

      <div class="form-row">
        <span class="row-label">Vorschaubilder</span>
        <div class="cover-row">
          <div class="cover-box cover-box-web" id="cover-box-web">
            <div class="cover-label">Titelbild Web (4:3)</div>
            <div class="cover-preview">Klicken zum Hochladen</div>
            <input type="file" accept=".jpeg,.jpg,.png" class="el-upload__input" id="input-cover-web">
          </div>
          <div class="cover-box cover-box-app" id="cover-box-app">
            <div class="cover-label">Titelbild App (3:4)</div>
            <div class="cover-preview">Klicken zum Hochladen</div>
            <input type="file" accept=".jpeg,.jpg,.png" class="el-upload__input" id="input-cover-app">
          </div>
        </div>
        <div class="gallery-box" id="gallery-box">
          <div>Bilder hierher ziehen oder klicken (mehrere m\xF6glich)</div>
          <div id="gallery-list"></div>
          <input type="file" accept=".jpeg,.jpg,.png" class="el-upload__input" id="input-gallery" multiple>
        </div>
      </div>

      <div class="step-two-footer">
        <label class="agreement-checkbox" id="agreement-label">
          <input type="checkbox" class="el-checkbox__original" id="agree-input">
          <span class="el-checkbox__inner"></span>
          <span>Ich best\xE4tige, dass ich die Urheberrechte an diesem Modell besitze</span>
        </label>
        <div class="step-two-btn">
          <button type="button" class="submit" id="submit-btn" disabled>Einreichen</button>
        </div>
      </div>
    </div>
  </div>
</div>

<!-- Cropper-Dialog -->
<div class="cropper-dialog" id="cropper-dialog" style="display:none">
  <div class="cropper-overlay"></div>
  <div class="cropper-body">
    <h3>Titelbild zuschneiden</h3>
    <div class="cropper-canvas-fake" id="cropper-file-name">Vorschau</div>
    <div class="cropper-actions">
      <button type="button" class="creality-button-comp base-confirm-btn">Best\xE4tigen</button>
    </div>
  </div>
</div>

<script>
(function () {
  'use strict';

  var CATEGORIES = [
    'Kunst & Design / Digitale Kunst',
    'Kunst & Design / Skulpturen',
    'Spielzeug & Spiele / Actionfiguren',
    'Spielzeug & Spiele / Puzzles',
    'Haushalt / K\xFCche & Esszimmer',
    'Haushalt / Organisation',
    'Werkzeuge / Handwerkzeuge',
    'Technik / Elektronik-Geh\xE4use',
    'Mode & Accessoires / Schmuck',
    'Bildung / Lernmodelle'
  ];

  var state = {
    fileType: 'print-config',
    printConfig: null,
    models: [],
    processingCount: 0,
    tags: [],
    coverWeb: false,
    coverApp: false,
    gallery: []
  };

  function $(id) { return document.getElementById(id); }

  // ---- Toast-System (.el-message, verschwindet nach 3s) -------------------
  function showToast(text, type) {
    var el = document.createElement('div');
    el.className = 'el-message el-message--' + (type || 'error');
    var p = document.createElement('p');
    p.className = 'el-message__content';
    p.textContent = text;
    el.appendChild(p);
    document.body.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3000);
  }

  // ---- Dateityp-Radios -----------------------------------------------------
  function wireFileTypeRadios() {
    var inputs = document.querySelectorAll('input[name="file-type"]');
    Array.prototype.forEach.call(inputs, function (inp) {
      inp.addEventListener('change', function () {
        state.fileType = inp.value;
        $('ft-print-config').classList.toggle('is-checked', inp.value === 'print-config');
        $('ft-stl-cad').classList.toggle('is-checked', inp.value === 'stl-cad');
        // Obere Box gibt es nur im Druckkonfigurations-Modus
        $('print-config-box').style.display = inp.value === 'print-config' ? '' : 'none';
      });
    });
  }

  // ---- Verarbeitungs-Simulation mit Fortschrittsbalken ---------------------
  function simulateProcessing(fileItemEl) {
    var progress = document.createElement('div');
    progress.className = 'el-progress';
    var bar = document.createElement('div');
    bar.className = 'el-progress-bar';
    var outer = document.createElement('div');
    outer.className = 'el-progress-bar__outer';
    var inner = document.createElement('div');
    inner.className = 'el-progress-bar__inner';
    inner.style.width = '0%';
    outer.appendChild(inner);
    bar.appendChild(outer);
    progress.appendChild(bar);
    fileItemEl.appendChild(progress);

    state.processingCount++;
    var duration = 1000 + Math.floor(Math.random() * 800); // ca. 1-2s
    var start = Date.now();
    var timer = setInterval(function () {
      var pct = Math.min(100, Math.round(((Date.now() - start) / duration) * 100));
      inner.style.width = String(pct) + '%';
      if (pct >= 100) {
        clearInterval(timer);
        setTimeout(function () {
          if (progress.parentNode) progress.parentNode.removeChild(progress);
          fileItemEl.classList.add('is-done');
          state.processingCount--;
        }, 250);
      }
    }, 60);
  }

  function addFileItem(listEl, fileName) {
    var item = document.createElement('div');
    item.className = 'file-item';
    var name = document.createElement('span');
    name.className = 'fname';
    name.textContent = fileName;
    var badge = document.createElement('span');
    badge.className = 'done-badge';
    badge.textContent = 'verarbeitet';
    item.appendChild(name);
    item.appendChild(badge);
    listEl.appendChild(item);
    simulateProcessing(item);
    return item;
  }

  // ---- Obere Box: 3MF-Druckkonfiguration -----------------------------------
  function wirePrintConfigBox() {
    var input = $('input-print-config');
    $('dz-print-config').addEventListener('click', function () {
      // In der Replik kein nativer Dialog n\xF6tig \u2014 Klick auf Dropzone \xF6ffnet Input
      input.click();
    });
    input.addEventListener('change', function () {
      if (!input.files || input.files.length === 0) return;
      var file = input.files[0];
      // Simulierte Slicer-Struktur-Pr\xFCfung: Dateien, deren Inhalt die Markierung
      // 'NO-SLICER' tr\xE4gt, werden abgelehnt (Fehlerbild der echten Plattform).
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || '');
        if (text.indexOf('NO-SLICER') >= 0) {
          showToast('Die 3MF-Datei enth\xE4lt keine Maschinenmodelle', 'error');
          input.value = '';
          return;
        }
        state.printConfig = file.name;
        addFileItem($('list-print-config'), file.name);
      };
      // nur die ersten Bytes lesen \u2014 gen\xFCgt f\xFCr die Markierung
      reader.readAsText(file.slice(0, 4096));
    });
  }

  // ---- Untere Box: Modelldateien -------------------------------------------
  function wireModelBox() {
    var input = $('input-models');
    $('dz-models').addEventListener('click', function () {
      input.click();
    });
    input.addEventListener('change', function () {
      if (!input.files || input.files.length === 0) return;
      Array.prototype.forEach.call(input.files, function (file) {
        state.models.push(file.name);
        addFileItem($('list-models'), file.name);
      });
    });
  }

  // ---- Weiter-Button --------------------------------------------------------
  function wireWeiter() {
    var btn = document.querySelector('.step-one-btn.submit');
    btn.addEventListener('click', function () {
      if (state.fileType === 'print-config' && !state.printConfig) {
        showToast('Bitte Druckeinstellungen hinzuf\xFCgen', 'error');
        return;
      }
      if (state.models.length === 0) {
        showToast('Bitte Modelldateien hinzuf\xFCgen', 'error');
        return;
      }
      if (state.processingCount > 0) {
        showToast('Dateien werden noch verarbeitet', 'warning');
        return;
      }
      gotoStep2();
    });
  }

  function baseName(fileName) {
    var n = fileName.replace(/^.*[\\/]/, '');
    var dot = n.lastIndexOf('.');
    return dot > 0 ? n.slice(0, dot) : n;
  }

  function gotoStep2() {
    $('step-1').style.display = 'none';
    $('step-2').style.display = '';
    $('wstep-1').classList.remove('active');
    $('wstep-2').classList.add('active');
    // Modellname mit Dateinamen vorbef\xFCllen (Modell bevorzugt, sonst Konfig)
    var nameInput = $('name-input');
    if (!nameInput.value) {
      var src = state.models.length > 0 ? state.models[0] : state.printConfig;
      if (src) nameInput.value = baseName(src);
    }
    window.scrollTo(0, 0);
  }

  // ---- Kategorie mit Inline-Vorschl\xE4gen ------------------------------------
  function wireCategory() {
    var input = $('category-input');
    var list = $('category-suggestions');
    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      list.innerHTML = '';
      if (!q) {
        list.style.display = 'none';
        return;
      }
      var hits = CATEGORIES.filter(function (c) {
        return c.toLowerCase().indexOf(q) >= 0;
      });
      if (hits.length === 0) {
        list.style.display = 'none';
        return;
      }
      hits.forEach(function (c) {
        var li = document.createElement('li');
        li.className = 'el-cascader__suggestion-item';
        li.textContent = c;
        li.addEventListener('click', function () {
          input.value = c;
          list.innerHTML = '';
          list.style.display = 'none';
        });
        list.appendChild(li);
      });
      list.style.display = '';
    });
  }

  // ---- Tags -----------------------------------------------------------------
  function wireTags() {
    var input = $('tag-input');
    var chips = $('tag-chips');
    input.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      var v = input.value.trim();
      if (!v) return;
      state.tags.push(v);
      var chip = document.createElement('span');
      chip.className = 'tag-chip el-tag';
      chip.textContent = v;
      chips.appendChild(chip);
      input.value = '';
    });
  }

  // ---- Cropper-Dialog -------------------------------------------------------
  var cropperDone = null;
  function openCropper(fileName, done) {
    $('cropper-file-name').textContent = 'Vorschau: ' + fileName;
    $('cropper-dialog').style.display = 'flex';
    cropperDone = done;
  }
  function wireCropper() {
    var btn = document.querySelector('button.creality-button-comp.base-confirm-btn');
    btn.addEventListener('click', function () {
      $('cropper-dialog').style.display = 'none';
      if (cropperDone) {
        var d = cropperDone;
        cropperDone = null;
        d();
      }
    });
  }

  // ---- Cover-Boxen ----------------------------------------------------------
  function wireCover(boxId, inputId, key) {
    var box = $(boxId);
    var input = $(inputId);
    box.addEventListener('click', function (e) {
      if (e.target !== input) input.click();
    });
    input.addEventListener('change', function () {
      if (!input.files || input.files.length === 0) return;
      var file = input.files[0];
      openCropper(file.name, function () {
        state[key] = true;
        box.classList.add('has-cover');
        box.querySelector('.cover-preview').textContent = file.name;
      });
    });
  }

  // ---- Galerie --------------------------------------------------------------
  function wireGallery() {
    var box = $('gallery-box');
    var input = $('input-gallery');
    box.addEventListener('click', function (e) {
      if (e.target !== input) input.click();
    });
    input.addEventListener('change', function () {
      if (!input.files || input.files.length === 0) return;
      var list = $('gallery-list');
      Array.prototype.forEach.call(input.files, function (file) {
        state.gallery.push(file.name);
        var el = document.createElement('div');
        el.className = 'gal-item';
        el.textContent = file.name;
        list.appendChild(el);
      });
    });
  }

  // ---- Urheberrechts-Checkbox + Einreichen ----------------------------------
  function wireSubmit() {
    var agree = $('agree-input');
    var label = $('agreement-label');
    var btn = $('submit-btn');
    agree.addEventListener('change', function () {
      btn.disabled = !agree.checked;
      label.classList.toggle('is-checked', agree.checked);
    });
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      showToast('Einreichung erfolgreich', 'success');
      var id = Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
      setTimeout(function () {
        window.location.href = '/model-detail/test-' + id;
      }, 350);
    });
  }

  wireFileTypeRadios();
  wirePrintConfigBox();
  wireModelBox();
  wireWeiter();
  wireCategory();
  wireTags();
  wireCropper();
  wireCover('cover-box-web', 'input-cover-web', 'coverWeb');
  wireCover('cover-box-app', 'input-cover-app', 'coverApp');
  wireGallery();
  wireSubmit();
})();
</script>
</body>
</html>
`;
function successPage(id) {
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Modell ver\xF6ffentlicht | Creality Cloud (Test-Replik)</title>
<style>
  body { margin: 0; font-family: 'Helvetica Neue', Arial, sans-serif; background: #f5f6f8; }
  .success-wrap { max-width: 700px; margin: 60px auto; text-align: center; background: #fff; border-radius: 10px; padding: 40px; box-shadow: 0 1px 4px rgba(0,0,0,.08); }
  .success-title { color: #237a41; }
  .model-id { color: #6a7079; font-size: 14px; }
  a { color: #2f6bff; }
</style>
</head>
<body>
<div class="success-wrap">
  <h1 class="success-title">Modell erfolgreich ver\xF6ffentlicht</h1>
  <p class="model-id">Modell-ID: ${escapeHtml(id)}</p>
  <p>Die Ver\xF6ffentlichung wurde entgegengenommen (Test-Replik, keine echte Plattform).</p>
  <p><a href="/de/create-model">Weiteres Modell erstellen</a></p>
</div>
</body>
</html>
`;
}
function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function sendHtml(res, status, html) {
  res.writeHead(status, { "content-type": "text/html; charset=utf-8" });
  res.end(html);
}
function cookieUser(req) {
  const cookie = req.headers.cookie ?? "";
  const match = /(?:^|;\s*)replica_user=([^;]+)/.exec(cookie);
  return match ? decodeURIComponent(match[1]) : null;
}
function simplePage(title, body) {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body style="font-family:Arial,sans-serif;padding:30px">${body}</body></html>`;
}
function whoamiPage(user) {
  return simplePage(
    "Whoami | Test-Replik",
    user ? `<h1>Angemeldet als <span id="whoami-user">${escapeHtml(user)}</span></h1><p><a href="/multi-login-test">Zum Multi-Login-Testformular</a></p>` : "<h1>Nicht angemeldet</h1>"
  );
}
function multiLoginTestPage(user) {
  const label = user ? `Angemeldet als ${escapeHtml(user)}` : "Nicht angemeldet";
  return simplePage(
    "Multi-Login-Test | Test-Replik",
    `<h1>Multi-Login-Test</h1>
     <div id="login-state">${label}</div>
     <input id="title" placeholder="Titel eingeben">
     <button id="save" type="button">Speichern</button>
     <script>
       document.getElementById('save').addEventListener('click', function () {
         var title = document.getElementById('title').value || 'ohne-titel';
         window.location.href = '/published/${encodeURIComponent(user ?? "anonymous")}/' + encodeURIComponent(title);
       });
     </script>`
  );
}
function publishedPage(user, title) {
  return simplePage(
    "Ver\xF6ffentlicht | Test-Replik",
    `<h1 class="success-title">Ver\xF6ffentlicht als ${escapeHtml(user)}</h1><p>${escapeHtml(title)}</p>`
  );
}
function startReplicaServer(requestedPort = 0) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path8 = url.pathname;
    if (path8 === "/" || path8 === "/de" || path8 === "/de/") {
      res.writeHead(302, { location: "/de/create-model" });
      res.end();
      return;
    }
    if (path8 === "/api/login") {
      const user = (url.searchParams.get("user") ?? "").trim();
      if (!/^[a-z0-9_-]{2,40}$/i.test(user)) {
        sendHtml(res, 400, simplePage("Login-Fehler", "<h1>Ung\xFCltiger Testnutzer</h1>"));
        return;
      }
      res.writeHead(302, {
        location: "/whoami",
        "set-cookie": `replica_user=${encodeURIComponent(user)}; Path=/; HttpOnly; SameSite=Lax`
      });
      res.end();
      return;
    }
    if (path8 === "/api/logout") {
      res.writeHead(302, {
        location: "/whoami",
        "set-cookie": "replica_user=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
      });
      res.end();
      return;
    }
    if (path8 === "/whoami") {
      sendHtml(res, 200, whoamiPage(cookieUser(req)));
      return;
    }
    if (path8 === "/multi-login-test") {
      sendHtml(res, 200, multiLoginTestPage(cookieUser(req)));
      return;
    }
    if (path8.startsWith("/published/")) {
      const parts = path8.split("/").filter(Boolean);
      const user = decodeURIComponent(parts[1] ?? "anonymous");
      const title = decodeURIComponent(parts.slice(2).join("/") ?? "");
      sendHtml(res, 200, publishedPage(user, title));
      return;
    }
    if (path8 === "/de/create-model" || path8 === "/create-model") {
      sendHtml(res, 200, CREATE_MODEL_PAGE);
      return;
    }
    if (path8.startsWith("/model-detail/")) {
      const id = path8.slice("/model-detail/".length);
      sendHtml(res, 200, successPage(id));
      return;
    }
    sendHtml(res, 404, "<!doctype html><html><body><h1>404</h1></body></html>");
  });
  return new Promise((resolve2, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : requestedPort;
      resolve2({
        port,
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise((res) => {
          server.close(() => res());
          server.closeAllConnections?.();
        })
      });
    });
  });
}
if (require.main === module) {
  const port = Number(process.argv[2] ?? process.env.PORT ?? 4199);
  startReplicaServer(port).then((server) => {
    console.log(`Creality-Cloud-Replik l\xE4uft auf ${server.url}/de/create-model`);
  });
}

// scripts/test-scheduler.ts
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
async function expectRejects(fn, name) {
  try {
    await fn();
    expect(false, name);
  } catch {
    expect(true, name);
  }
}
function clickFlow(id, startUrl) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const steps = [{
    id: "save",
    type: "click",
    isSubmit: true,
    target: { strategies: [{ kind: "css", value: "#save", score: 90 }], tagName: "BUTTON" }
  }];
  return { id, name: "Check-in-Klick", startUrl, steps, autoSubmit: true, createdAt: now, updatedAt: now };
}
function promptFlow(id, startUrl) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const steps = [{
    id: "prompt-title",
    type: "type",
    clearFirst: true,
    target: { strategies: [{ kind: "css", value: "#title", score: 90 }], tagName: "INPUT" },
    source: { kind: "prompt", promptLabel: "Titel eingeben" }
  }];
  return { id, name: "Prompt-Test", startUrl, steps, autoSubmit: false, createdAt: now, updatedAt: now };
}
async function main() {
  console.log("=== MultiPublish Startup-Scheduler-Test ===\n");
  const root = fs7.mkdtempSync(path7.join(os2.tmpdir(), "mf-scheduler-test-"));
  process.env.MF_TEST_USERDATA = path7.join(root, "userdata");
  process.env.MF_TEST_STARTUP_DELAY_MS = "300";
  process.env.MF_TEST_INTERACTION_TIMEOUT_MS = "300";
  const { storage: storage2, newId: newId2 } = (init_storage(), __toCommonJS(storage_exports));
  const { saveSettings: saveSettings2, loadSettings: loadSettings2 } = (init_settings(), __toCommonJS(settings_exports));
  const { sessionManager: sessionManager2 } = (init_sessionManager(), __toCommonJS(sessionManager_exports));
  const { runFlow: runFlow2 } = (init_flowRunner(), __toCommonJS(flowRunner_exports));
  const { apiImpl: apiImpl2 } = (init_api(), __toCommonJS(api_exports));
  const startup = (init_startupScheduler(), __toCommonJS(startupScheduler_exports));
  const { getAutostartStatus: getAutostartStatus2 } = (init_autostart(), __toCommonJS(autostart_exports));
  saveSettings2({ ...loadSettings2(), headless: true });
  const replica = await startReplicaServer(0);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const flow = clickFlow(newId2(), `${replica.url}/multi-login-test`);
  const prompt = promptFlow(newId2(), `${replica.url}/multi-login-test`);
  const site = {
    id: newId2(),
    name: "Scheduler-Replik",
    baseUrl: replica.url,
    loginUrl: `${replica.url}/whoami`,
    createdAt: now,
    flows: [flow, prompt]
  };
  storage2.saveSite(site);
  const alice = storage2.ensureDefaultLogin(site.id);
  alice.name = "Alice";
  storage2.saveLogin(alice);
  const bob = storage2.saveLogin({ id: newId2(), siteId: site.id, name: "Bob", createdAt: now, isDefault: false });
  try {
    console.log("--- CRUD, Validierung und Persistenz ---");
    await expectRejects(() => apiImpl2.createSchedulerJob({ siteId: site.id, flowId: flow.id, enabled: true }), "Job ohne Login-Auswahl wird abgelehnt");
    await expectRejects(() => apiImpl2.createSchedulerJob({ siteId: site.id, flowId: flow.id, loginId: alice.id, allLogins: true, enabled: true }), "loginId und allLogins zusammen werden abgelehnt");
    await expectRejects(() => apiImpl2.createSchedulerJob({ siteId: site.id, flowId: flow.id, loginId: alice.id, datasetId: "fehlt", enabled: true }), "unbekannter Datensatz wird abgelehnt");
    const job = await apiImpl2.createSchedulerJob({ siteId: site.id, flowId: flow.id, allLogins: true, enabled: false });
    expect(!job.datasetId, "datasetless Job wird akzeptiert");
    const renamed = await apiImpl2.updateSchedulerJob({ ...job, enabled: true });
    expect(renamed.enabled, "Job kann aktiviert werden");
    expect((await apiImpl2.listSchedulerJobs()).length === 1, "Job ist \xFCber die API sichtbar");
    const schedulerFile2 = path7.join(storage2.root, "data", "scheduler.json");
    expect(fs7.existsSync(schedulerFile2), "scheduler.json wurde persistiert");
    expect(JSON.parse(fs7.readFileSync(schedulerFile2, "utf-8"))[0].id === job.id, "persistierte Job-ID stimmt");
    console.log("\n--- Autostart im Electron-Stub ---");
    const unsupported = getAutostartStatus2({ getLoginItemSettings: () => ({ openAtLogin: false }), setLoginItemSettings: () => void 0 }, "darwin");
    expect(unsupported.available === false && unsupported.openAtLogin === false, "Unbekannte Plattform meldet Autostart sauber als nicht verf\xFCgbar");
    const autoAfter = await apiImpl2.setAutostartEnabled(true);
    expect(autoAfter.available === true && autoAfter.openAtLogin === true, "Autostart-Aktivierung funktioniert im Windows-Stub");
    const auto = await apiImpl2.getAutostartStatus();
    expect(auto.openAtLogin === true, "Autostart-Status wird erneut gelesen");
    console.log("\n--- Login-Sessions vorbereiten ---");
    for (const [login, user] of [[alice, "alice"], [bob, "bob"]]) {
      const page = await sessionManager2.newPage(site.id, login.id);
      await page.goto(`${replica.url}/api/login?user=${user}`, { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#whoami-user", { timeout: 5e3 });
      expect((await page.locator("#whoami-user").textContent() ?? "").trim() === user, `${user}-Session ist vorbereitet`);
    }
    console.log("\n--- Startup-Ausf\xFChrung ---");
    const events = [];
    let confirmCount = 0;
    startup.setStartupRunExecutor(async (dataset, siteId, flowId, opts) => {
      events.push(`start:${opts?.loginId ?? "-"}`);
      const flowForRun = storage2.getSite(siteId)?.flows.find((entry) => entry.id === flowId);
      if (!flowForRun) throw new Error(`Testflow nicht gefunden: ${flowId}`);
      const callbacks = {
        onUpdate: (run) => storage2.saveRun(run),
        requestInput: async () => "",
        waitForUserConfirm: async () => {
          confirmCount++;
          return "click";
        }
      };
      const result = await runFlow2(dataset, siteId, flowForRun, opts ?? {}, callbacks);
      events.push(`end:${opts?.loginId ?? "-"}`);
      return result;
    });
    startup.scheduleStartupJobs(300);
    const deadline = Date.now() + 3e4;
    let runs = [];
    while (Date.now() < deadline) {
      runs = storage2.listRuns().filter((run) => run.siteId === site.id && run.flowId === flow.id);
      if (runs.length >= 2 && runs.every((run) => run.status !== "running" && run.status !== "pending" && run.status !== "waiting_user")) break;
      await new Promise((resolve2) => setTimeout(resolve2, 250));
    }
    expect(runs.length === 2, `allLogins erzeugt zwei Startup-Runs (war: ${runs.length})`);
    const byLogin = new Map(runs.map((run) => [run.loginId, run]));
    const runAlice = byLogin.get(alice.id);
    const runBob = byLogin.get(bob.id);
    expect(!!runAlice && !!runBob, "beide Logins erhalten eigene Runs");
    expect(runAlice?.status === "success", `Alice-Startup-Run erfolgreich (${runAlice?.errorMessage ?? runAlice?.status ?? "fehlt"})`);
    expect(runBob?.status === "success", `Bob-Startup-Run erfolgreich (${runBob?.errorMessage ?? runBob?.status ?? "fehlt"})`);
    expect((runAlice?.resultUrl ?? "").includes("/published/alice/"), `Alice-Ergebnis-URL stimmt (${runAlice?.resultUrl ?? "-"})`);
    expect((runBob?.resultUrl ?? "").includes("/published/bob/"), `Bob-Ergebnis-URL stimmt (${runBob?.resultUrl ?? "-"})`);
    expect(confirmCount === 2, `autoSubmit=false erzwingt zwei Best\xE4tigungspausen (war: ${confirmCount})`);
    const serial = events.length === 4 && events[0].startsWith("start:") && events[1] === `end:${events[0].slice(6)}` && events[2].startsWith("start:") && events[3] === `end:${events[2].slice(6)}`;
    expect(serial, `Startup-Runs laufen seriell (${events.join(" | ") || "keine Events"})`);
    console.log("\n--- Interaktions-Timeouts ---");
    const never = () => new Promise(() => void 0);
    const timeoutCallbacks = {
      onUpdate: (run) => storage2.saveRun(run),
      requestInput: never,
      waitForUserConfirm: never
    };
    const emptyDataset = {
      id: "scheduler-no-dataset",
      title: "\u2014",
      description: "",
      shortDescription: "",
      tags: [],
      files: [],
      customFields: {},
      createdAt: now,
      updatedAt: now
    };
    const inputResult = await runFlow2(emptyDataset, site.id, prompt, { loginId: alice.id, autoSubmit: false, interactionTimeoutMs: 300 }, timeoutCallbacks);
    expect(inputResult.status === "error" && (inputResult.errorMessage ?? "").includes("Keine Antwort"), `Eingabe-Timeout greift (${inputResult.errorMessage ?? inputResult.status})`);
    const confirmResult = await runFlow2(emptyDataset, site.id, flow, { loginId: alice.id, autoSubmit: false, interactionTimeoutMs: 300 }, timeoutCallbacks);
    expect(confirmResult.status === "error" && (confirmResult.errorMessage ?? "").includes("Keine Antwort"), `Best\xE4tigungs-Timeout greift (${confirmResult.errorMessage ?? confirmResult.status})`);
    console.log("\n--- L\xF6schen ---");
    await apiImpl2.deleteSchedulerJob(job.id);
    expect((await apiImpl2.listSchedulerJobs()).length === 0, "Job kann gel\xF6scht werden");
  } finally {
    await sessionManager2.closeAll().catch(() => void 0);
    await replica.close();
    fs7.rmSync(root, { recursive: true, force: true });
  }
  console.log(`
=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}
main().catch((err) => {
  console.error("Scheduler-Test abgest\xFCrzt:", err);
  process.exit(1);
});
