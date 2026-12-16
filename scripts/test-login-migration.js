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
    module2.exports = {
      app: {
        getPath: (name) => {
          const path3 = require("path");
          const os2 = require("os");
          if (name === "userData") return process.env.MF_TEST_USERDATA || path3.join(os2.tmpdir(), "mf-test-userdata");
          return os2.tmpdir();
        }
      },
      BrowserWindow: { getAllWindows: () => [] },
      dialog: {},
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

// scripts/test-login-migration.ts
var fs2 = __toESM(require("fs"));
var os = __toESM(require("os"));
var path2 = __toESM(require("path"));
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
var SKIP_DIRS = /* @__PURE__ */ new Set([
  "Cache",
  "Code Cache",
  "GPUCache",
  "ShaderCache",
  "GrShaderCache",
  "Crashpad",
  "Service Worker",
  "component_crx_cache",
  "optimization_guide",
  "Media Cache"
]);
var MAX_FILE_BYTES = 5 * 1024 * 1024;
function copySelective(src, dst) {
  const stat = fs2.statSync(src);
  if (stat.isDirectory()) {
    if (SKIP_DIRS.has(path2.basename(src))) return;
    fs2.mkdirSync(dst, { recursive: true });
    for (const entry of fs2.readdirSync(src)) {
      copySelective(path2.join(src, entry), path2.join(dst, entry));
    }
    return;
  }
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return;
  fs2.mkdirSync(path2.dirname(dst), { recursive: true });
  try {
    fs2.copyFileSync(src, dst);
  } catch {
  }
}
async function main() {
  console.log("=== Multi-Login-Migrationstest (Kopie echter Daten) ===\n");
  const appData = process.env.APPDATA;
  if (!appData) throw new Error("APPDATA ist nicht gesetzt");
  const candidates = [path2.join(appData, "MultiPublish"), path2.join(appData, "multifile")];
  const realRoot = candidates.find((candidate) => fs2.existsSync(path2.join(candidate, "data", "sites.json")));
  if (!realRoot) {
    throw new Error(`Keine echte sites.json gefunden unter ${candidates.join(" oder ")}`);
  }
  console.log(`Quelle: ${realRoot}`);
  const userData = path2.join(os.tmpdir(), `mf-login-migration-${Date.now()}`);
  process.env.MF_TEST_USERDATA = userData;
  copySelective(realRoot, userData);
  const copiedLogins = path2.join(userData, "data", "logins.json");
  if (fs2.existsSync(copiedLogins)) fs2.rmSync(copiedLogins, { force: true });
  const { storage: storage2, newId: newId2 } = (init_storage(), __toCommonJS(storage_exports));
  try {
    const sites = storage2.listSites();
    expect(sites.length > 0, `echte Seiten wurden kopiert (${sites.length})`);
    expect(!fs2.existsSync(copiedLogins), "Kopie startet ohne logins.json (Altstand)");
    const logins = storage2.listLogins();
    expect(fs2.existsSync(copiedLogins), "logins.json wird bei der ersten Abfrage migriert");
    expect(logins.length === sites.length, `jede bestehende Seite erh\xE4lt genau einen Standard-Login (${logins.length}/${sites.length})`);
    const siteIds = new Set(sites.map((site) => site.id));
    expect(logins.every((login) => siteIds.has(login.siteId)), "alle migrierten Logins geh\xF6ren zu vorhandenen Seiten");
    expect(logins.every((login) => login.isDefault === true), "alle migrierten Logins sind als Standard markiert");
    expect(logins.every((login) => login.profilePath === login.siteId), "alle migrierten Logins zeigen explizit auf das flache Altprofil");
    expect(logins.every((login) => login.name === "Standard-Login"), "Migration vergibt den Namen Standard-Login");
    for (const login of logins) {
      const expected = path2.resolve(storage2.profilesDir, login.siteId);
      expect(path2.resolve(storage2.loginProfileDir(login)) === expected, `flacher Profil-Pfad bleibt f\xFCr ${login.siteId.slice(0, 8)} erhalten`);
    }
    const firstSite = sites[0];
    const nested = storage2.saveLogin({
      id: newId2(),
      siteId: firstSite.id,
      name: "Migration Zusatzlogin",
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      isDefault: false
    });
    const nestedDir = storage2.loginProfileDir(nested);
    expect(path2.resolve(nestedDir) === path2.resolve(storage2.profilesDir, firstSite.id, nested.id), "neue Logins erhalten den verschachtelten Standardpfad");
    const defaultLogin = storage2.getDefaultLogin(firstSite.id);
    const rootDir = storage2.profileDir(firstSite.id);
    fs2.mkdirSync(nestedDir, { recursive: true });
    fs2.writeFileSync(path2.join(nestedDir, "keep.txt"), "nested profile");
    fs2.mkdirSync(rootDir, { recursive: true });
    fs2.writeFileSync(path2.join(rootDir, "legacy.txt"), "legacy profile");
    storage2.deleteLogin(defaultLogin.id);
    expect(!fs2.existsSync(path2.join(rootDir, "legacy.txt")), "Altprofil-Datei des gel\xF6schten Standard-Logins wird entfernt");
    expect(fs2.existsSync(path2.join(nestedDir, "keep.txt")), "verschachteltes Profil des anderen Logins bleibt beim L\xF6schen erhalten");
    expect(storage2.getDefaultLogin(firstSite.id)?.id === nested.id, "nach dem L\xF6schen wird ein verbleibender Login neuer Standard");
    const evil = { ...nested, profilePath: "../outside" };
    let traversalBlocked = false;
    try {
      storage2.loginProfileDir(evil);
    } catch {
      traversalBlocked = true;
    }
    expect(traversalBlocked, "Profil-Pfade au\xDFerhalb von profiles/ werden abgelehnt");
  } finally {
    fs2.rmSync(userData, { recursive: true, force: true });
  }
  console.log(`
=== Ergebnis: ${passed} bestanden, ${failed} fehlgeschlagen ===`);
  process.exit(failed === 0 ? 0 : 1);
}
main().catch((err) => {
  console.error("Migrationstest abgest\xFCrzt:", err);
  process.exit(1);
});
