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

// scripts/electron-stub-real.js
var require_electron_stub_real = __commonJS({
  "scripts/electron-stub-real.js"(exports2, module2) {
    "use strict";
    var path4 = require("path");
    var os2 = require("os");
    module2.exports = {
      app: {
        getPath: (name) => {
          if (name === "userData") return path4.join(os2.homedir(), "AppData", "Roaming", "MultiPublish");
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

// scripts/test-checkin-api.ts
var path3 = __toESM(require("path"));
var os = __toESM(require("os"));
var fs3 = __toESM(require("fs"));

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

// src/main/browser/elementResolver.ts
var ElementNotFoundError = class extends Error {
  constructor(ref, tried) {
    super(
      `Element nicht gefunden: ${ref.label ?? ref.tagName ?? "unbekannt"} (${tried.length} Strategien versucht)`
    );
    this.ref = ref;
    this.tried = tried;
  }
};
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

// src/main/browser/sessionManager.ts
var import_playwright_core = require("playwright-core");

// src/main/storage.ts
var import_electron = __toESM(require_electron_stub_real());
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var import_crypto = require("crypto");

// src/shared/types.ts
var BUILT_IN_LANGUAGE_CODES = [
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
var DEFAULT_SETTINGS = {
  apiEnabled: false,
  apiKey: "",
  apiPort: 4173,
  mcpEnabled: false,
  mcpPort: 4174,
  headless: false,
  closeToTray: true
};

// src/main/storage.ts
var Storage = class {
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
  saveSite(site2) {
    const sites2 = this.listSites();
    const i = sites2.findIndex((s) => s.id === site2.id);
    if (i >= 0) sites2[i] = site2;
    else sites2.push(site2);
    this.writeJson(this.sitesFile, sites2);
    return site2;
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
    const logins2 = this.readJson(this.loginsFile, []);
    if (hadFile) return logins2;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const migrated = this.listSites().map((site2) => ({
      id: (0, import_crypto.randomUUID)(),
      siteId: site2.id,
      name: "Standard-Login",
      createdAt: now,
      profilePath: site2.id,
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
    const site2 = this.getSite(siteId);
    if (!site2) return void 0;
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
    const base2 = path.basename(sourcePath);
    let target = base2;
    let n = 1;
    while (fs.existsSync(path.join(dir, target))) {
      const ext = path.extname(base2);
      target = `${path.basename(base2, ext)}-${n++}${ext}`;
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
function newId() {
  return (0, import_crypto.randomUUID)();
}
var storage = new Storage();

// src/main/server/settings.ts
var fs2 = __toESM(require("fs"));
var path2 = __toESM(require("path"));
function settingsFile() {
  return path2.join(storage.dataDir, "settings.json");
}
function sanitizePort(value, fallback) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) return fallback;
  return n;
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
    closeToTray: r.closeToTray !== false
  };
}
function loadSettings() {
  try {
    const file = settingsFile();
    if (!fs2.existsSync(file)) return { ...DEFAULT_SETTINGS };
    const raw = JSON.parse(fs2.readFileSync(file, "utf-8"));
    return normalize2(raw);
  } catch (err) {
    console.error("settings.json konnte nicht gelesen werden, verwende Standardwerte:", err);
    return { ...DEFAULT_SETTINGS };
  }
}

// src/main/browser/captureScript.ts
var CAPTURE_SCRIPT_SOURCE = `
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

// src/main/browser/sessionManager.ts
var LEGACY_FALLBACK_LOGIN = "legacy-flat-profile";
function sessionKey(siteId, loginId) {
  return `${siteId}:${loginId}`;
}
function siteIdFromKey(key) {
  const index = key.indexOf(":");
  return index >= 0 ? key.slice(0, index) : key;
}
var STEALTH_ARGS = [
  "--disable-blink-features=AutomationControlled",
  "--disable-features=AutomationControlled",
  "--no-first-run",
  "--no-default-browser-check",
  "--start-maximized"
];
function clearProfileLocks(profileDir) {
  try {
    const fs4 = require("fs");
    const path4 = require("path");
    for (const name of ["SingletonLock", "SingletonSocket", "SingletonCookie"]) {
      for (const base2 of [profileDir, path4.join(profileDir, "Default")]) {
        const p = path4.join(base2, name);
        try {
          if (fs4.existsSync(p)) fs4.rmSync(p, { force: true });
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
var SESSION_DATA_CACHE_MS = 5 * 6e4;
var contextInitHook = null;
var SessionManager = class {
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
      const fs4 = await import("fs");
      const path4 = await import("path");
      const candidates = [
        path4.join(profile.profileDir, "Default", "Network", "Cookies"),
        path4.join(profile.profileDir, "Default", "Cookies")
      ];
      return candidates.some((p) => {
        try {
          return fs4.existsSync(p) && fs4.statSync(p).size > 4096;
        } catch {
          return false;
        }
      });
    } catch {
      return false;
    }
  }
};
var sessionManager = new SessionManager();

// src/main/browser/apiRequestStep.ts
var import_crypto2 = require("crypto");
var DATASET_REQUIRED = "Dieser Schritt braucht einen Eintrag \u2014 die Vorlage verwendet {{field.\u2026}}, der Lauf hat aber keinen Eintrag.";
function getByJsonPath(data, path4) {
  let current = data;
  const segments = path4.split(".").filter((segment) => segment.length > 0);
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
  const needsSession = /\{\{\s*(cookie|localStorage)\./.test(template);
  const session = needsSession ? await accessor.getSessionData() : null;
  return template.replace(/\{\{\s*([^{}\s]+)\s*\}\}/g, (_match, expr) => {
    if (expr === "uuid") return (0, import_crypto2.randomUUID)();
    if (expr === "unixtime") return String(Math.floor(Date.now() / 1e3));
    if (expr === "unixtimeMinus90d") return String(Math.floor(Date.now() / 1e3) - 90 * 86400);
    if (expr === "unixtimeTodayUtc") return String(Math.floor(Date.now() / 864e5) * 86400);
    const dot = expr.indexOf(".");
    const prefix = dot > 0 ? expr.slice(0, dot) : "";
    const name = dot > 0 ? expr.slice(dot + 1) : "";
    if (prefix === "cookie") {
      const value = session?.cookies[name];
      if (value === void 0) throw new Error(`Cookie \u201E${name}\u201C nicht im Browser-Profil gefunden`);
      return value;
    }
    if (prefix === "localStorage") {
      const value = session?.localStorage[name];
      if (value === void 0) throw new Error(`localStorage-Schl\xFCssel \u201E${name}\u201C nicht im Browser-Profil gefunden`);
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
    throw new Error(`Unbekannter Platzhalter \u201E{{${expr}}}\u201C`);
  });
}
function apiRequestNeedsSession(step) {
  const texts = [step.url, step.bodyTemplate ?? "", ...Object.values(step.headers ?? {})];
  return texts.some((text) => /\{\{\s*(cookie|localStorage)\./.test(text));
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
var BROWSER_LIKE_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
async function executeApiRequestStep(step, accessor, siteId, loginId) {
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
    extracted.push(`${rule.key}=${maskForLog(accessor.vars[rule.key])}`);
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

// src/main/browser/flowRunner.ts
var RunAbortedError = class extends Error {
  constructor() {
    super("aborted");
    this.name = "RunAbortedError";
  }
};
var activeRuns = /* @__PURE__ */ new Map();
var DATASET_REQUIRED_STEP_ERROR = "Dieser Schritt braucht einen Eintrag \u2014 dieser Ablauf verwendet Eintragsdaten, wurde aber ohne Eintrag gestartet.";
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
  const base2 = (f) => storage.datasetFilePath(entry.id, f);
  switch (source.kind) {
    case "datasetImages":
      return entry.files.filter((f) => f.kind === "image").map((f) => base2(f.file));
    case "datasetFiles":
      return entry.files.filter((f) => f.kind !== "image").map((f) => base2(f.file));
    case "datasetKind":
      return entry.files.filter((f) => f.kind === source.fileKind).map((f) => base2(f.file));
    case "datasetImageRole":
      return entry.files.filter((f) => f.kind === "image" && imageRoleOfCaption(f.caption) === source.role).map((f) => base2(f.file));
  }
}
function logStep(run, step, index, status, startedAt, message) {
  run.log.push({
    stepId: step.id,
    stepIndex: index,
    stepType: step.type,
    status,
    message,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    durationMs: Date.now() - startedAt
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
var DEFAULT_INTERACTION_TIMEOUT_MS = 5 * 6e4;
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
  let sessionDataPromise = null;
  const apiAccessor = {
    vars: runVars,
    dataset,
    getSessionData: () => {
      if (!sessionDataPromise) {
        sessionDataPromise = (async () => {
          const site2 = storage.getSite(siteId);
          const baseUrl = site2?.baseUrl || flow.startUrl || "https://";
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

// scripts/test-checkin-api.ts
var base = path3.join(os.homedir(), "AppData", "Roaming", "MultiPublish");
var logins = JSON.parse(fs3.readFileSync(path3.join(base, "data", "logins.json"), "utf-8"));
var sites = JSON.parse(fs3.readFileSync(path3.join(base, "data", "sites.json"), "utf-8"));
var site = sites[0];
var LOGIN_NAME = process.env.PROBE_LOGIN ?? "user3250256259";
async function readHistory(loginId) {
  const snapshot = await sessionManager.readSessionData(site.id, loginId, site.baseUrl ?? "https://www.crealitycloud.com");
  const cookieMap = {};
  for (const c of snapshot.cookies) cookieMap[c.name] = c.value;
  const token = cookieMap["model_token"] ?? "";
  const uid = cookieMap["model_user_id"] ?? "";
  if (!token || !uid) throw new Error("model_token/model_user_id nicht im Profil \u2014 Login abgelaufen?");
  const now = Math.floor(Date.now() / 1e3);
  const cookieHeader = Object.entries(cookieMap).map(([k, v]) => `${k}=${v}`).join("; ");
  const res = await fetch("https://www.crealitycloud.com/api/cxy/v2/task/checkinV2History", {
    method: "POST",
    headers: {
      "__cxy_token_": token,
      "__cxy_uid_": uid,
      "__cxy_platform_": "2",
      "__cxy_app_id_": "cxy-gen2",
      "__cxy_app_ver_": "7.0.0",
      "__cxy_app_ch_": "1",
      "__cxy_duid_": cookieMap["model_device_id"] ?? "",
      "__cxy_os_ver_": "Windows 11",
      "__cxy_requestid_": crypto.randomUUID(),
      "content-type": "application/json",
      "origin": "https://www.crealitycloud.com",
      "cookie": cookieHeader,
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36"
    },
    body: JSON.stringify({ begin: now - 90 * 86400, end: now })
  });
  const json = await res.json();
  const serie = json.result?.continueDays ?? -1;
  const firstCheckinDay = json.result?.checkinDays?.[0]?.checkinDay ?? 0;
  const todayUtc = Math.floor(Date.now() / 864e5) * 86400;
  return { serie, todayDone: firstCheckinDay >= todayUtc, firstCheckinDay };
}
async function main() {
  if (/hellbz|bella/i.test(LOGIN_NAME)) throw new Error("persoenliche logins tabu!");
  const login = logins.find((l) => l.name === LOGIN_NAME);
  if (!login) {
    console.log("login nicht gefunden. vorhanden:", logins.map((l) => l.name).join(", "));
    process.exit(1);
  }
  const flow = site.flows.find((f) => f.name === "T\xE4glicher Check-in (API)");
  if (!flow) throw new Error('flow \u201ET\xE4glicher Check-in (API)" nicht in sites.json \u2014 erst create-api-checkin-flow.cjs laufen lassen');
  console.log(`login: ${login.name}`);
  console.log(`flow: \u201E${flow.name}" (${flow.steps.length} schritte)`);
  console.log(`heute-mitternacht-utc: ${Math.floor(Date.now() / 864e5) * 86400}
`);
  console.log("--- vorab-messung (direkte history-abfrage) ---");
  const before = await readHistory(login.id);
  console.log(`serie vorher: ${before.serie}, heute schon erledigt: ${before.todayDone}, checkinDay[0]: ${before.firstCheckinDay}`);
  sessionManager.invalidateSessionData(site.id, login.id);
  console.log("\n--- engine-lauf: runFlow mit dem apiRequest-flow ---");
  const startedAt = Date.now();
  const run = await runFlow(null, site.id, flow, {
    autoSubmit: true,
    keepOpen: false,
    loginId: login.id,
    stepTimeoutMs: 2e4
  }, {
    onUpdate: () => void 0,
    requestInput: async () => "",
    waitForUserConfirm: async () => "skip"
  });
  const duration = ((Date.now() - startedAt) / 1e3).toFixed(1);
  console.log(`
endstatus: ${run.status} (${duration}s)`);
  for (const l of run.log) {
    console.log(`  [${l.status}] schritt ${l.stepIndex + 1} (${l.stepType}) ${l.message ?? ""} (${l.durationMs}ms)`);
  }
  if (run.errorMessage) console.log("fehler:", run.errorMessage.slice(0, 300));
  console.log("extrahierte werte:", JSON.stringify(run.captured ?? {}));
  console.log("\n--- nach-messung ---");
  const after = await readHistory(login.id);
  console.log(`serie nachher: ${after.serie}, heute erledigt: ${after.todayDone}, checkinDay[0]: ${after.firstCheckinDay}`);
  const problems = [];
  if (run.status !== "success") problems.push(`run-status ist ${run.status}, nicht success`);
  if (!after.todayDone) problems.push("heute ist laut history NICHT eingecheckt \u2014 zielzustand verfehlt");
  const diff = after.serie - before.serie;
  if (before.todayDone) {
    if (diff !== 0) problems.push(`serie hat sich um ${diff} ge\xE4ndert, obwohl heute schon eingecheckt war (erwartet 0)`);
  } else {
    if (diff !== 1) problems.push(`serie ist um ${diff} gestiegen, erwartet genau +1 (frischer checkin)`);
  }
  const capturedSerie = Number(run.captured?.["serie"]);
  if (!Number.isFinite(capturedSerie) || capturedSerie < 1) problems.push('extract \u201Eserie" fehlt oder ist unplausibel');
  if (LOGIN_NAME === "user3250256259" && after.serie < 175) {
    problems.push(`serie ${after.serie} < 175 \u2014 referenz-account sollte mindestens 175 haben`);
  }
  console.log("\n=== ERGEBNIS ===");
  if (problems.length === 0) {
    console.log(`GR\xDCN: checkin-api-flow erfolgreich. serie ${before.serie} \u2192 ${after.serie}${before.todayDone ? " (war heute schon erledigt)" : " (frischer checkin!)"}`);
  } else {
    console.log("ROT:");
    for (const p of problems) console.log("  - " + p);
  }
  await sessionManager.closeAll().catch(() => void 0);
  process.exit(problems.length === 0 ? 0 : 1);
}
main().catch((e) => {
  console.error("FEHLER:", e?.message ?? e);
  process.exit(1);
});
