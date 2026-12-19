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
          const path4 = require("path");
          const os2 = require("os");
          if (name === "userData") return process.env.MF_TEST_USERDATA || path4.join(os2.tmpdir(), "mf-test-userdata");
          if (name === "appData") return process.env.MF_TEST_APPDATA || path4.join(os2.tmpdir(), "mf-test-appdata");
          return os2.tmpdir();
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
var BUILT_IN_LANGUAGE_CODES;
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
var import_electron2, fs2, path2, import_crypto, Storage, storage;
var init_storage = __esm({
  "src/main/storage.ts"() {
    "use strict";
    import_electron2 = __toESM(require_electron_stub());
    fs2 = __toESM(require("fs"));
    path2 = __toESM(require("path"));
    import_crypto = require("crypto");
    init_types();
    Storage = class {
      root;
      dataDir;
      datasetsDir;
      profilesDir;
      languagesDir;
      constructor() {
        this.root = import_electron2.app.getPath("userData");
        this.dataDir = path2.join(this.root, "data");
        this.datasetsDir = path2.join(this.root, "datasets");
        this.profilesDir = path2.join(this.root, "profiles");
        this.languagesDir = path2.join(this.root, "languages");
        for (const d of [this.dataDir, this.datasetsDir, this.profilesDir, this.languagesDir]) {
          fs2.mkdirSync(d, { recursive: true });
        }
      }
      readJson(file, fallback) {
        try {
          if (!fs2.existsSync(file)) return fallback;
          return JSON.parse(fs2.readFileSync(file, "utf-8"));
        } catch (err) {
          const backup = file + ".broken-" + Date.now();
          try {
            fs2.copyFileSync(file, backup);
          } catch {
          }
          console.error("Korrupte JSON-Datei, Backup nach", backup, err);
          return fallback;
        }
      }
      writeJson(file, data) {
        const tmp = file + ".tmp";
        fs2.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
        fs2.renameSync(tmp, file);
      }
      // ---- Sites -------------------------------------------------------------
      get sitesFile() {
        return path2.join(this.dataDir, "sites.json");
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
        if (fs2.existsSync(this.loginsFile)) {
          this.writeJson(this.loginsFile, this.listLogins().filter((login) => login.siteId !== id));
        }
        const profile = this.profileDir(id);
        if (fs2.existsSync(profile)) fs2.rmSync(profile, { recursive: true, force: true });
      }
      profileDir(siteId) {
        return path2.join(this.profilesDir, siteId);
      }
      // ---- Logins ------------------------------------------------------------
      get loginsFile() {
        return path2.join(this.dataDir, "logins.json");
      }
      /**
       * Liest alle Logins und führt beim ersten Kontakt die Alt-Migration durch:
       * Jede bereits vorhandene Seite erhält einen „Standard-Login“, der explizit
       * auf das frühere flache Profil profiles/<siteId> zeigt. Das Verzeichnis wird
       * bewusst nicht verschoben, weil Chrome sonst die bestehende Session verliert.
       */
      listLogins() {
        const hadFile = fs2.existsSync(this.loginsFile);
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
        if (path2.isAbsolute(relative)) throw new Error("Ung\xFCltiger Profil-Pfad");
        const normalized = path2.normalize(relative);
        if (normalized === ".." || normalized.startsWith(`..${path2.sep}`)) {
          throw new Error("Ung\xFCltiger Profil-Pfad");
        }
        const root = path2.resolve(this.profilesDir);
        const resolved = path2.resolve(root, normalized);
        if (resolved !== root && !resolved.startsWith(root + path2.sep)) {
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
          const siteRoot = path2.resolve(this.profileDir(login.siteId));
          if (!fs2.existsSync(profile)) return;
          if (path2.resolve(profile) !== siteRoot) {
            fs2.rmSync(profile, { recursive: true, force: true });
            return;
          }
          const preserve = new Set(
            remaining.filter((entry) => entry.siteId === login.siteId).map((entry) => {
              try {
                return path2.basename(this.loginProfileDir(entry));
              } catch {
                return "";
              }
            })
          );
          for (const entry of fs2.readdirSync(siteRoot)) {
            if (preserve.has(entry)) continue;
            fs2.rmSync(path2.join(siteRoot, entry), { recursive: true, force: true });
          }
        } catch (err) {
          console.error("Login-Profil konnte nicht vollst\xE4ndig gel\xF6scht werden:", err);
        }
      }
      // ---- Formulare (Vorlagen) ----------------------------------------------
      get formsFile() {
        return path2.join(this.dataDir, "forms.json");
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
        return path2.join(this.dataDir, "datasets.json");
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
        if (dir && fs2.existsSync(dir)) fs2.rmSync(dir, { recursive: true, force: true });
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
          return path2.join(this.datasetsDir, id);
        } catch {
          return null;
        }
      }
      datasetDir(id) {
        this.assertValidId(id);
        const dir = path2.join(this.datasetsDir, id);
        fs2.mkdirSync(dir, { recursive: true });
        return dir;
      }
      /** Kopiert eine externe Datei in den Dataset-Ordner, gibt den neuen Dateinamen zurück */
      importFileIntoDataset(datasetId, sourcePath) {
        const dir = this.datasetDir(datasetId);
        const base = path2.basename(sourcePath);
        let target = base;
        let n = 1;
        while (fs2.existsSync(path2.join(dir, target))) {
          const ext = path2.extname(base);
          target = `${path2.basename(base, ext)}-${n++}${ext}`;
        }
        fs2.copyFileSync(sourcePath, path2.join(dir, target));
        return target;
      }
      /** Dateinamen werden flach im Dataset-Ordner gespeichert — keine Pfadbestandteile erlaubt */
      assertPlainFileName(file) {
        if (!file || file !== path2.basename(file) || file.startsWith(".")) {
          throw new Error("Ung\xFCltiger Dateiname");
        }
      }
      removeFileFromDataset(datasetId, file) {
        this.assertPlainFileName(file);
        const p = path2.join(this.datasetDir(datasetId), file);
        if (fs2.existsSync(p)) fs2.rmSync(p, { force: true });
      }
      datasetFilePath(datasetId, file) {
        this.assertPlainFileName(file);
        return path2.join(this.datasetDir(datasetId), file);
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
        return path2.join(this.languagesDir, `${this.assertValidLanguageCode(code)}.json`);
      }
      listCustomLanguages() {
        if (!fs2.existsSync(this.languagesDir)) return [];
        const result = [];
        for (const file of fs2.readdirSync(this.languagesDir)) {
          if (!file.endsWith(".json")) continue;
          const fullPath = path2.join(this.languagesDir, file);
          try {
            const parsed = JSON.parse(fs2.readFileSync(fullPath, "utf-8"));
            const normalized = this.normalizeLanguagePackage(parsed);
            if (path2.basename(file, ".json") !== normalized.code) {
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
        if (fs2.existsSync(file)) fs2.rmSync(file, { force: true });
      }
      // ---- Runs --------------------------------------------------------------
      get runsFile() {
        return path2.join(this.dataDir, "runs.json");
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

// scripts/test-userdata-migration.ts
var fs3 = __toESM(require("fs"));
var os = __toESM(require("os"));
var path3 = __toESM(require("path"));

// src/main/userDataMigration.ts
var import_electron = __toESM(require_electron_stub());
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var USERDATA_MIGRATION_MARKER = ".migrated-to-dandelion";
var LEGACY_DIRECTORY_NAMES = ["MultiPublish", "multifile"];
var APP_DIRECTORIES = ["data", "profiles", "datasets", "languages"];
var MIGRATION_STAGING_SUFFIX = ".migration-tmp";
var MIGRATION_BACKUP_SUFFIX = ".before-dandelion-migration";
var CHROME_CACHE_DIR_NAMES = /* @__PURE__ */ new Set([
  "cache",
  "code cache",
  "gpucache",
  "gpupersistentcache",
  "shadercache",
  "grshadercache",
  "dawngraphitecache",
  "dawnwebgpucache",
  "media cache",
  "crashpad"
]);
function isCacheDirectory(appDirectory, name) {
  return appDirectory === "profiles" && CHROME_CACHE_DIR_NAMES.has(name.toLowerCase());
}
function isEmptyJsonContainer(filePath, size) {
  if (!filePath.toLowerCase().endsWith(".json") || size > 256) return false;
  try {
    const text = fs.readFileSync(filePath, "utf-8").trim();
    return text === "" || text === "[]" || text === "{}" || text === "null";
  } catch {
    return false;
  }
}
function scanDirectory(root, appDirectory, result, relativeDirectory = "", collectedFiles) {
  let entries;
  try {
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const fullPath = path.join(root, entry.name);
    const relativePath = relativeDirectory ? path.join(relativeDirectory, entry.name) : entry.name;
    if (entry.isDirectory()) {
      if (isCacheDirectory(appDirectory, entry.name)) {
        result.skippedCacheDirs += 1;
        continue;
      }
      scanDirectory(fullPath, appDirectory, result, relativePath, collectedFiles);
      continue;
    }
    if (!entry.isFile()) continue;
    let size = 0;
    try {
      size = fs.statSync(fullPath).size;
    } catch {
      continue;
    }
    const meaningful = !isEmptyJsonContainer(fullPath, size);
    result.files += 1;
    result.bytes += size;
    if (meaningful) result.meaningfulFiles += 1;
    collectedFiles?.push({ appDirectory, relativePath, fullPath, meaningful });
  }
}
function scanAppDirectories(root, collectedFiles) {
  const result = { files: 0, bytes: 0, meaningfulFiles: 0, skippedCacheDirs: 0 };
  for (const directory of APP_DIRECTORIES) {
    const fullPath = path.join(root, directory);
    if (fs.existsSync(fullPath)) scanDirectory(fullPath, directory, result, "", collectedFiles);
  }
  return result;
}
function copyDirectory(source, target, appDirectory, result) {
  if (!fs.existsSync(source)) return;
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const sourcePath = path.join(source, entry.name);
    const targetPath = path.join(target, entry.name);
    if (entry.isDirectory()) {
      if (isCacheDirectory(appDirectory, entry.name)) {
        result.skippedCacheDirs += 1;
        continue;
      }
      copyDirectory(sourcePath, targetPath, appDirectory, result);
      continue;
    }
    if (!entry.isFile()) continue;
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const size = fs.statSync(sourcePath).size;
    fs.copyFileSync(sourcePath, targetPath);
    result.copiedFiles += 1;
    result.copiedBytes += size;
  }
}
function defaultLegacyRoots() {
  return LEGACY_DIRECTORY_NAMES.map((name) => path.join(import_electron.app.getPath("appData"), name));
}
function configuredLegacyRoots(options) {
  const configured = options.legacyRoots ?? (options.legacyRoot ? [options.legacyRoot] : defaultLegacyRoots());
  const seen = /* @__PURE__ */ new Set();
  const roots = [];
  for (const root of configured) {
    const resolved = path.resolve(root);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    roots.push(resolved);
  }
  return roots;
}
function selectLegacySource(candidates) {
  const first = candidates[0] ?? "";
  let firstExisting = null;
  for (const root of candidates) {
    if (!fs.existsSync(root)) continue;
    const scan = scanAppDirectories(root);
    if (!firstExisting) firstExisting = { root, scan };
    if (scan.meaningfulFiles > 0) return { kind: "meaningful", root, scan };
  }
  if (firstExisting) return { kind: "empty", root: firstExisting.root, scan: firstExisting.scan };
  return { kind: "missing", root: first };
}
function migrationStagingRoot(targetRoot) {
  return `${targetRoot}${MIGRATION_STAGING_SUFFIX}`;
}
function migrationBackupRoot(targetRoot) {
  return `${targetRoot}${MIGRATION_BACKUP_SUFFIX}`;
}
function removeArtifactPath(artifactPath, expectedSuffix) {
  if (!path.basename(artifactPath).endsWith(expectedSuffix)) {
    throw new Error(`Sicherheitsabbruch: kein Migrations-Artefakt: ${artifactPath}`);
  }
  fs.rmSync(artifactPath, { recursive: true, force: true });
}
function cleanupLegacyMigrationArtifacts(targetRoot, log) {
  const artifacts = [
    { artifactPath: migrationStagingRoot(targetRoot), suffix: MIGRATION_STAGING_SUFFIX },
    { artifactPath: migrationBackupRoot(targetRoot), suffix: MIGRATION_BACKUP_SUFFIX }
  ];
  for (const artifact of artifacts) {
    if (!fs.existsSync(artifact.artifactPath)) continue;
    try {
      removeArtifactPath(artifact.artifactPath, artifact.suffix);
    } catch (err) {
      if (log) {
        console.error(`[userDataMigration] Altes Migrations-Artefakt konnte nicht entfernt werden: ${artifact.artifactPath}`, err);
      }
    }
  }
}
var FILE_COMPARE_CHUNK_BYTES = 1024 * 1024;
function filesHaveSameContent(firstPath, secondPath, firstBuffer, secondBuffer) {
  let firstFd = -1;
  let secondFd = -1;
  try {
    const firstStat = fs.statSync(firstPath);
    const secondStat = fs.statSync(secondPath);
    if (!firstStat.isFile() || !secondStat.isFile() || firstStat.size !== secondStat.size) return false;
    firstFd = fs.openSync(firstPath, "r");
    secondFd = fs.openSync(secondPath, "r");
    let offset = 0;
    while (offset < firstStat.size) {
      const wanted = Math.min(FILE_COMPARE_CHUNK_BYTES, firstStat.size - offset);
      const firstRead = fs.readSync(firstFd, firstBuffer, 0, wanted, offset);
      const secondRead = fs.readSync(secondFd, secondBuffer, 0, wanted, offset);
      if (firstRead !== secondRead || firstRead === 0) return false;
      if (!firstBuffer.subarray(0, firstRead).equals(secondBuffer.subarray(0, secondRead))) return false;
      offset += firstRead;
    }
    return true;
  } catch {
    return false;
  } finally {
    if (firstFd >= 0) {
      try {
        fs.closeSync(firstFd);
      } catch {
      }
    }
    if (secondFd >= 0) {
      try {
        fs.closeSync(secondFd);
      } catch {
      }
    }
  }
}
function targetContainsOnlySourceCopies(sourceRoot, targetFiles) {
  const meaningfulFiles = targetFiles.filter((file) => file.meaningful);
  if (meaningfulFiles.length === 0) return true;
  const firstBuffer = Buffer.allocUnsafe(FILE_COMPARE_CHUNK_BYTES);
  const secondBuffer = Buffer.allocUnsafe(FILE_COMPARE_CHUNK_BYTES);
  return meaningfulFiles.every((file) => {
    const sourcePath = path.join(sourceRoot, file.appDirectory, file.relativePath);
    return filesHaveSameContent(sourcePath, file.fullPath, firstBuffer, secondBuffer);
  });
}
function writeMigrationMarker(targetRoot, sourceRoot, result) {
  const marker = {
    migratedAt: (/* @__PURE__ */ new Date()).toISOString(),
    sourceRoot,
    targetProduct: "Dandelion",
    migrationMode: "direct-merge-copy",
    copiedFiles: result.copiedFiles,
    copiedBytes: result.copiedBytes,
    note: "Bestandsmigration MultiPublish/multifile \u2192 Dandelion; Quelle wurde aus Sicherheitsgr\xFCnden nur kopiert."
  };
  fs.writeFileSync(path.join(targetRoot, USERDATA_MIGRATION_MARKER), JSON.stringify(marker, null, 2), "utf-8");
}
function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}
function migrateLegacyUserData(options = {}) {
  const targetRoot = path.resolve(options.targetRoot ?? import_electron.app.getPath("userData"));
  const allCandidates = configuredLegacyRoots(options);
  const candidates = allCandidates.filter((candidate) => candidate !== targetRoot);
  const firstCandidate = allCandidates[0] ?? candidates[0] ?? targetRoot;
  const log = options.log !== false;
  const result = {
    attempted: false,
    migrated: false,
    reason: "error",
    sourceRoot: firstCandidate,
    targetRoot,
    copiedFiles: 0,
    copiedBytes: 0,
    skippedCacheDirs: 0
  };
  const finish = (reason, error) => {
    result.reason = reason;
    result.migrated = reason === "migrated";
    if (error !== void 0) result.error = error instanceof Error ? error.message : String(error);
    if (log) {
      if (result.migrated) {
        console.log(
          `[userDataMigration] Bestandsdaten nach Dandelion kopiert: ${result.copiedFiles} Dateien (${formatBytes(result.copiedBytes)}) von ${result.sourceRoot} nach ${targetRoot}; ${result.skippedCacheDirs} Cache-Ordner \xFCbersprungen.`
        );
      } else if (reason === "error") {
        console.error(`[userDataMigration] Migration fehlgeschlagen: ${result.error}`);
      } else {
        console.log(`[userDataMigration] Keine Migration n\xF6tig (${reason}).`);
      }
    }
    return result;
  };
  try {
    const platform = options.platform ?? process.platform;
    const hasExplicitLegacyRoots = options.legacyRoots !== void 0 || options.legacyRoot !== void 0;
    if (platform !== "win32" && !hasExplicitLegacyRoots) {
      return finish("unsupported-platform");
    }
    cleanupLegacyMigrationArtifacts(targetRoot, log);
    if (candidates.length === 0) return finish("same-root");
    if (fs.existsSync(path.join(targetRoot, USERDATA_MIGRATION_MARKER))) {
      return finish("already-migrated");
    }
    const selection = selectLegacySource(candidates);
    if (selection.kind === "missing") return finish("legacy-missing");
    result.sourceRoot = selection.root;
    if (selection.kind === "empty") return finish("legacy-empty");
    if (fs.existsSync(targetRoot)) {
      const targetFiles = [];
      const targetScan = scanAppDirectories(targetRoot, targetFiles);
      if (targetScan.meaningfulFiles > 0 && !targetContainsOnlySourceCopies(selection.root, targetFiles)) {
        return finish("target-not-empty");
      }
    }
    result.attempted = true;
    fs.mkdirSync(targetRoot, { recursive: true });
    for (const directory of APP_DIRECTORIES) {
      copyDirectory(path.join(selection.root, directory), path.join(targetRoot, directory), directory, result);
    }
    writeMigrationMarker(targetRoot, selection.root, result);
    return finish("migrated");
  } catch (err) {
    return finish("error", err);
  }
}

// scripts/test-userdata-migration.ts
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
function writeJson(file, value) {
  fs3.mkdirSync(path3.dirname(file), { recursive: true });
  fs3.writeFileSync(file, JSON.stringify(value, null, 2), "utf-8");
}
function writeText(file, text) {
  fs3.mkdirSync(path3.dirname(file), { recursive: true });
  fs3.writeFileSync(file, text, "utf-8");
}
function writeTestSite(file, siteId, name) {
  writeJson(file, [{
    id: siteId,
    name,
    baseUrl: "https://example.com",
    loginUrl: "https://example.com/login",
    createdAt: (/* @__PURE__ */ new Date()).toISOString(),
    flows: []
  }]);
}
function readJson(file) {
  return JSON.parse(fs3.readFileSync(file, "utf-8"));
}
async function main() {
  console.log("=== userData-Migrationstest MultiPublish/multifile \u2192 Dandelion ===\n");
  const root = fs3.mkdtempSync(path3.join(os.tmpdir(), "dandelion-userdata-migration-"));
  const appData = path3.join(root, "appdata");
  const multiPublish = path3.join(appData, "MultiPublish");
  const legacy = path3.join(appData, "multifile");
  const target = path3.join(appData, "Dandelion");
  process.env.MF_TEST_APPDATA = appData;
  process.env.MF_TEST_USERDATA = target;
  try {
    for (const dir of ["data", "datasets", "profiles", "languages"]) {
      fs3.mkdirSync(path3.join(target, dir), { recursive: true });
    }
    writeJson(path3.join(target, "data", "sites.json"), []);
    writeText(path3.join(target, "lockfile"), "laufender electron-prozess");
    writeText(path3.join(target, "Local State"), "target-local-state");
    writeText(path3.join(target, "Cache", "runtime-cache.bin"), "target-cache");
    writeText(path3.join(target, "GPUCache", "runtime-gpu.bin"), "target-gpu-cache");
    writeText(path3.join(target, "Local Storage", "leveldb", "CURRENT"), "target-local-storage");
    writeText(`${target}.migration-tmp${path3.sep}data${path3.sep}stale.txt`, "alter staging-rest");
    writeText(`${target}.before-dandelion-migration${path3.sep}data${path3.sep}stale-backup.txt`, "alter backup-rest");
    const siteId = "11111111-2222-4333-8444-555555555555";
    const datasetId = "dataset-1";
    writeTestSite(path3.join(legacy, "data", "sites.json"), "alt-multifile", "Nicht bevorzugter Altbestand");
    writeTestSite(path3.join(multiPublish, "data", "sites.json"), siteId, "Migrierte Seite");
    writeJson(path3.join(multiPublish, "data", "datasets.json"), [{
      id: datasetId,
      title: "Migrierter Eintrag",
      description: "",
      tags: [],
      files: [],
      customFields: {},
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    }]);
    fs3.mkdirSync(path3.join(multiPublish, "datasets", datasetId), { recursive: true });
    fs3.writeFileSync(path3.join(multiPublish, "datasets", datasetId, "modell.stl"), "solid test\nendsolid test\n");
    writeJson(path3.join(multiPublish, "languages", "de-custom.json"), { name: "Test", code: "de-custom", keys: {} });
    writeText(path3.join(multiPublish, "Local State"), "legacy-local-state-muss-nicht-mitkommen");
    writeText(path3.join(multiPublish, "Cache", "legacy-cache.bin"), "legacy-cache");
    const cookies = path3.join(multiPublish, "profiles", siteId, "Default", "Network", "Cookies");
    fs3.mkdirSync(path3.dirname(cookies), { recursive: true });
    fs3.writeFileSync(cookies, Buffer.from([83, 81, 76, 105, 116, 101, 1, 2, 3, 4]));
    const cacheFile = path3.join(multiPublish, "profiles", siteId, "Default", "Cache", "cache-entry.bin");
    fs3.mkdirSync(path3.dirname(cacheFile), { recursive: true });
    fs3.writeFileSync(cacheFile, "cache");
    const result = migrateLegacyUserData({ platform: "win32" });
    expect(result.migrated && result.reason === "migrated", "Migration wird ausgef\xFChrt");
    expect(path3.resolve(result.sourceRoot) === path3.resolve(multiPublish), "MultiPublish wird gegen\xFCber multifile bevorzugt");
    expect(fs3.existsSync(path3.join(target, USERDATA_MIGRATION_MARKER)), `Marker-Datei ${USERDATA_MIGRATION_MARKER} existiert`);
    const marker = readJson(path3.join(target, USERDATA_MIGRATION_MARKER));
    expect(marker.migrationMode === "direct-merge-copy" && marker.copiedFiles === result.copiedFiles, "Marker beschreibt die abgeschlossene Direktkopie");
    expect(fs3.existsSync(path3.join(target, "data", "sites.json")), "data/sites.json wurde kopiert");
    expect(readJson(path3.join(target, "data", "sites.json"))[0].id === siteId, "leerer Ziel-JSON-Container wurde durch den MultiPublish-Bestand ersetzt");
    expect(fs3.existsSync(path3.join(target, "datasets", datasetId, "modell.stl")), "Dataset-Datei wurde kopiert");
    expect(fs3.existsSync(path3.join(target, "languages", "de-custom.json")), "Sprachpaket wurde kopiert");
    expect(fs3.existsSync(path3.join(target, "profiles", siteId, "Default", "Network", "Cookies")), "Chrome-Cookies-Datei wurde kopiert");
    expect(!fs3.existsSync(path3.join(target, "profiles", siteId, "Default", "Cache", "cache-entry.bin")), "Chrome-Cache wurde \xFCbersprungen");
    expect(fs3.existsSync(cookies), "Quelle bleibt erhalten (kopiert, nicht verschoben)");
    expect(result.skippedCacheDirs >= 1, `mindestens ein Cache-Ordner wurde gez\xE4hlt (${result.skippedCacheDirs})`);
    expect(!fs3.existsSync(`${target}.migration-tmp`), "altes Staging-Verzeichnis wurde aufger\xE4umt");
    expect(!fs3.existsSync(`${target}.before-dandelion-migration`), "altes Backup-Verzeichnis wurde aufger\xE4umt");
    expect(!fs3.existsSync(path3.join(target, "data", "stale.txt")), "alte Staging-Inhalte werden nicht nachtr\xE4glich ins Ziel kopiert");
    expect(fs3.readFileSync(path3.join(target, "lockfile"), "utf-8") === "laufender electron-prozess", "Electron-lockfile im Ziel bleibt unver\xE4ndert");
    expect(fs3.readFileSync(path3.join(target, "Local State"), "utf-8") === "target-local-state", "Local State im Ziel bleibt unver\xE4ndert");
    expect(fs3.readFileSync(path3.join(target, "Cache", "runtime-cache.bin"), "utf-8") === "target-cache", "Electron-Cache im Ziel bleibt unver\xE4ndert");
    expect(fs3.readFileSync(path3.join(target, "GPUCache", "runtime-gpu.bin"), "utf-8") === "target-gpu-cache", "GPUCache im Ziel bleibt unver\xE4ndert");
    expect(fs3.readFileSync(path3.join(target, "Local Storage", "leveldb", "CURRENT"), "utf-8") === "target-local-storage", "Local Storage im Ziel bleibt unver\xE4ndert");
    expect(!fs3.existsSync(path3.join(target, "Cache", "legacy-cache.bin")), "Legacy-Root-Cache wird nicht mitkopiert");
    const { storage: storage2 } = (init_storage(), __toCommonJS(storage_exports));
    expect(storage2.root === target, "Storage verwendet den migrierten MF_TEST_USERDATA-Zielpfad");
    expect(storage2.listSites().some((site) => site.id === siteId), "Storage liest die migrierte Seite");
    expect(storage2.listDatasets().some((dataset) => dataset.id === datasetId), "Storage liest den migrierten Eintrag");
    fs3.writeFileSync(path3.join(multiPublish, "data", "spaeter.txt"), "nicht erneut kopieren");
    const second = migrateLegacyUserData({ log: false, platform: "win32" });
    expect(second.reason === "already-migrated" && !second.migrated, "Marker verhindert eine Wiederholung");
    expect(!fs3.existsSync(path3.join(target, "data", "spaeter.txt")), "sp\xE4tere Altdateien werden nicht erneut kopiert");
    const fallbackLegacy = path3.join(root, "fallback-multifile");
    const fallbackPreferred = path3.join(root, "fallback-preferred");
    const fallbackTarget = path3.join(root, "fallback-target");
    writeTestSite(path3.join(fallbackLegacy, "data", "sites.json"), "fallback-site", "Fallback");
    writeJson(path3.join(fallbackPreferred, "data", "sites.json"), []);
    const fallback = migrateLegacyUserData({ legacyRoots: [fallbackPreferred, fallbackLegacy], targetRoot: fallbackTarget, log: false });
    expect(fallback.migrated && path3.resolve(fallback.sourceRoot) === path3.resolve(fallbackLegacy), "leeres bevorzugtes Verzeichnis \xFCberspringt die Migration nicht");
    expect(fs3.existsSync(path3.join(fallbackTarget, "data", "sites.json")), "Fallback-Bestand wurde migriert");
    const crashLegacy = path3.join(root, "crash-legacy");
    const crashTarget = path3.join(root, "crash-target");
    writeTestSite(path3.join(crashLegacy, "data", "sites.json"), "crash-site", "Crash-Recovery");
    writeText(path3.join(crashLegacy, "data", "extra.txt"), "vollst\xE4ndig nachziehen");
    fs3.mkdirSync(path3.join(crashTarget, "data"), { recursive: true });
    fs3.copyFileSync(path3.join(crashLegacy, "data", "sites.json"), path3.join(crashTarget, "data", "sites.json"));
    const crashRecovery = migrateLegacyUserData({ legacyRoot: crashLegacy, targetRoot: crashTarget, log: false });
    expect(crashRecovery.migrated, "bytegleiche Teilkopie blockiert die Wiederholung nicht");
    expect(fs3.existsSync(path3.join(crashTarget, "data", "sites.json")), "bereits kopierte Teildatei bleibt erhalten");
    expect(fs3.readFileSync(path3.join(crashTarget, "data", "extra.txt"), "utf-8") === "vollst\xE4ndig nachziehen", "fehlende Dateien werden beim Crash-Neustart nachkopiert");
    expect(fs3.existsSync(path3.join(crashTarget, USERDATA_MIGRATION_MARKER)), "Crash-Neustart schreibt den Marker erst nach vollst\xE4ndigem Nachkopieren");
    const completeLegacy = path3.join(root, "complete-legacy");
    const completeTarget = path3.join(root, "complete-target");
    writeTestSite(path3.join(completeLegacy, "data", "sites.json"), "complete-site", "Komplett ohne Marker");
    fs3.mkdirSync(path3.join(completeTarget, "data"), { recursive: true });
    fs3.copyFileSync(path3.join(completeLegacy, "data", "sites.json"), path3.join(completeTarget, "data", "sites.json"));
    const completeRecovery = migrateLegacyUserData({ legacyRoot: completeLegacy, targetRoot: completeTarget, log: false });
    expect(completeRecovery.migrated && fs3.existsSync(path3.join(completeTarget, USERDATA_MIGRATION_MARKER)), "vollst\xE4ndige bytegleiche Kopie ohne Marker wird abgeschlossen");
    const otherLegacy = path3.join(root, "other-legacy");
    const otherTarget = path3.join(root, "other-target");
    writeJson(path3.join(otherLegacy, "data", "sites.json"), [{ id: "alt" }]);
    writeJson(path3.join(otherTarget, "data", "sites.json"), [{ id: "neu" }]);
    const blocked = migrateLegacyUserData({ legacyRoot: otherLegacy, targetRoot: otherTarget, log: false });
    expect(blocked.reason === "target-not-empty" && !blocked.migrated, "bef\xFClltes Ziel blockiert die Migration");
    expect(readJson(path3.join(otherTarget, "data", "sites.json"))[0].id === "neu", "bestehende Zieldaten bleiben unver\xE4ndert");
    expect(!fs3.existsSync(path3.join(otherTarget, USERDATA_MIGRATION_MARKER)), "blockiertes Ziel bekommt keinen Marker");
    const mixedLegacy = path3.join(root, "mixed-legacy");
    const mixedTarget = path3.join(root, "mixed-target");
    writeText(path3.join(mixedLegacy, "data", "shared.txt"), "gleicher inhalt");
    writeText(path3.join(mixedLegacy, "data", "nachzug.txt"), "darf nicht kopiert werden");
    writeText(path3.join(mixedTarget, "data", "shared.txt"), "gleicher inhalt");
    writeText(path3.join(mixedTarget, "data", "fremd.txt"), "fremde nutzerdaten");
    const mixed = migrateLegacyUserData({ legacyRoot: mixedLegacy, targetRoot: mixedTarget, log: false });
    expect(mixed.reason === "target-not-empty" && !mixed.migrated, "Teilkopie mit zus\xE4tzlicher Fremddatei bleibt blockiert");
    expect(!fs3.existsSync(path3.join(mixedTarget, "data", "nachzug.txt")), "bei target-not-empty wird keine fehlende Datei nachkopiert");
    const changedLegacy = path3.join(root, "changed-legacy");
    const changedTarget = path3.join(root, "changed-target");
    writeText(path3.join(changedLegacy, "data", "shared.txt"), "original");
    writeText(path3.join(changedTarget, "data", "shared.txt"), "vom nutzer geaendert");
    const changed = migrateLegacyUserData({ legacyRoot: changedLegacy, targetRoot: changedTarget, log: false });
    expect(changed.reason === "target-not-empty" && !changed.migrated, "abweichende Datei gleichen Pfads bleibt gesch\xFCtzt");
    expect(fs3.readFileSync(path3.join(changedTarget, "data", "shared.txt"), "utf-8") === "vom nutzer geaendert", "abweichende Zieldatei wird nicht \xFCberschrieben");
    const cacheOnlyLegacy = path3.join(root, "cache-only-legacy");
    const cacheOnlyTarget = path3.join(root, "cache-only-target");
    const onlyCache = path3.join(cacheOnlyLegacy, "profiles", "x", "Cache", "only.bin");
    fs3.mkdirSync(path3.dirname(onlyCache), { recursive: true });
    fs3.writeFileSync(onlyCache, "cache");
    const emptyResult = migrateLegacyUserData({ legacyRoot: cacheOnlyLegacy, targetRoot: cacheOnlyTarget, log: false });
    expect(emptyResult.reason === "legacy-empty" && !emptyResult.migrated, "Altordner nur mit Caches gilt als leer");
    const sameRoot = path3.join(root, "same-root");
    const same = migrateLegacyUserData({ legacyRoot: sameRoot, targetRoot: sameRoot, log: false });
    expect(same.reason === "same-root" && !same.attempted, "identischer Quell- und Zielpfad wird nicht migriert");
    const linuxTarget = path3.join(root, "linux-target");
    const linuxNoop = migrateLegacyUserData({ platform: "linux", targetRoot: linuxTarget, log: false });
    expect(linuxNoop.reason === "unsupported-platform" && !linuxNoop.migrated && !linuxNoop.attempted, "Linux-Standardmigration ist ein sauberer no-op (unsupported-platform)");
    expect(!fs3.existsSync(linuxTarget), "Linux-no-op legt nicht einmal das Zielverzeichnis an");
    expect(!fs3.existsSync(path3.join(linuxTarget, USERDATA_MIGRATION_MARKER)), "Linux-no-op schreibt keinen Marker");
    const linuxExplicitLegacy = path3.join(root, "linux-explicit-legacy");
    const linuxExplicitTarget = path3.join(root, "linux-explicit-target");
    writeTestSite(path3.join(linuxExplicitLegacy, "data", "sites.json"), "linux-explicit-site", "Explizit injiziert");
    const linuxExplicit = migrateLegacyUserData({ platform: "linux", legacyRoot: linuxExplicitLegacy, targetRoot: linuxExplicitTarget, log: false });
    expect(linuxExplicit.migrated && fs3.existsSync(path3.join(linuxExplicitTarget, "data", "sites.json")), "explizite legacyRoots \xFCberstimmen den Plattform-Guard");
  } finally {
    fs3.rmSync(root, { recursive: true, force: true });
  }
  console.log(`
=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}
main().catch((err) => {
  console.error("Migrationstest abgest\xFCrzt:", err);
  process.exit(1);
});
