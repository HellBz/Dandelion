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
    module2.exports = {
      app: {
        getPath: (name) => {
          const path3 = require("path");
          const os = require("os");
          if (name === "userData") return path3.join(os.tmpdir(), "mf-test-userdata");
          return os.tmpdir();
        }
      },
      BrowserWindow: { getAllWindows: () => [] },
      dialog: {},
      ipcMain: { handle: () => void 0 },
      shell: { openPath: async () => "", openExternal: async () => void 0 }
    };
  }
});

// src/main/browser/sessionManager.ts
var import_playwright_core = require("playwright-core");

// src/main/storage.ts
var import_electron = __toESM(require_electron_stub());
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var import_crypto = require("crypto");
var Storage = class {
  root;
  dataDir;
  datasetsDir;
  profilesDir;
  constructor() {
    this.root = import_electron.app.getPath("userData");
    this.dataDir = path.join(this.root, "data");
    this.datasetsDir = path.join(this.root, "datasets");
    this.profilesDir = path.join(this.root, "profiles");
    for (const d of [this.dataDir, this.datasetsDir, this.profilesDir]) {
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
    const profile = this.profileDir(id);
    if (fs.existsSync(profile)) fs.rmSync(profile, { recursive: true, force: true });
  }
  profileDir(siteId) {
    return path.join(this.profilesDir, siteId);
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
var storage = new Storage();

// src/main/server/settings.ts
var fs2 = __toESM(require("fs"));
var path2 = __toESM(require("path"));

// src/shared/types.ts
var DEFAULT_SETTINGS = {
  apiEnabled: false,
  apiKey: "",
  apiPort: 4173,
  mcpEnabled: false,
  mcpPort: 4174,
  headless: false
};

// src/main/server/settings.ts
function settingsFile() {
  return path2.join(storage.dataDir, "settings.json");
}
function sanitizePort(value, fallback) {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) return fallback;
  return n;
}
function normalize(raw) {
  const r = raw ?? {};
  return {
    apiEnabled: r.apiEnabled === true,
    apiKey: typeof r.apiKey === "string" ? r.apiKey : "",
    apiPort: sanitizePort(r.apiPort, DEFAULT_SETTINGS.apiPort),
    mcpEnabled: r.mcpEnabled === true,
    mcpPort: sanitizePort(r.mcpPort, DEFAULT_SETTINGS.mcpPort),
    headless: r.headless === true
  };
}
function loadSettings() {
  try {
    const file = settingsFile();
    if (!fs2.existsSync(file)) return { ...DEFAULT_SETTINGS };
    const raw = JSON.parse(fs2.readFileSync(file, "utf-8"));
    return normalize(raw);
  } catch (err) {
    console.error("settings.json konnte nicht gelesen werden, verwende Standardwerte:", err);
    return { ...DEFAULT_SETTINGS };
  }
}
function saveSettings(settings) {
  const file = settingsFile();
  const tmp = file + ".tmp";
  fs2.writeFileSync(tmp, JSON.stringify(settings, null, 2), "utf-8");
  fs2.renameSync(tmp, file);
  return settings;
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
var STEALTH_ARGS = [
  "--disable-blink-features=AutomationControlled",
  "--disable-features=AutomationControlled",
  "--no-first-run",
  "--no-default-browser-check",
  "--start-maximized"
];
function clearProfileLocks(profileDir) {
  try {
    const fs3 = require("fs");
    const path3 = require("path");
    for (const name of ["SingletonLock", "SingletonSocket", "SingletonCookie"]) {
      for (const base of [profileDir, path3.join(profileDir, "Default")]) {
        const p = path3.join(base, name);
        try {
          if (fs3.existsSync(p)) fs3.rmSync(p, { force: true });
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
var contextInitHook = null;
var SessionManager = class {
  sessions = /* @__PURE__ */ new Map();
  launching = /* @__PURE__ */ new Map();
  isOpen(siteId) {
    return this.sessions.has(siteId);
  }
  /**
   * Öffnet (oder gibt zurück) den persistenten Browser-Kontext einer Site —
   * für sichtbare Interaktionen (Login, Recorder, Picker). Ein evtl. laufender
   * unsichtbarer Kontext wird dafür sauber geschlossen und sichtbar neu gestartet.
   */
  async getContext(siteId) {
    return this.ensureContext(siteId, true);
  }
  /**
   * Zentrale Kontext-Beschaffung.
   * @param needVisible true = sichtbarer Browser zwingend (Login/Recorder/Picker);
   *                    false = Lauf-Kontext, darf je nach Einstellung headless sein
   */
  async ensureContext(siteId, needVisible) {
    const existing = this.sessions.get(siteId);
    if (existing) {
      if (needVisible && existing.headless) {
        await this.close(siteId);
      } else {
        return existing.context;
      }
    }
    const pending = this.launching.get(siteId);
    if (pending) return (await pending).context;
    const headless = needVisible ? false : loadSettings().headless;
    const launchPromise = this.launch(siteId, headless);
    this.launching.set(siteId, launchPromise);
    try {
      const session = await launchPromise;
      return session.context;
    } finally {
      this.launching.delete(siteId);
    }
  }
  async launch(siteId, headless) {
    const profileDir = storage.profileDir(siteId);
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
      await contextInitHook(context, siteId).catch(
        (err) => console.error("contextInitHook Fehler:", err)
      );
    }
    const session = { siteId, context, pages: /* @__PURE__ */ new Set(), headless };
    this.sessions.set(siteId, session);
    const trackPage = (page) => {
      session.pages.add(page);
      page.on("close", () => session.pages.delete(page));
    };
    for (const page of context.pages()) trackPage(page);
    context.on("page", trackPage);
    context.on("close", () => {
      this.sessions.delete(siteId);
    });
    return session;
  }
  /** Gibt eine nutzbare Page zurück: bevorzugt einen leeren Tab, sonst die zuletzt offene */
  async getPage(siteId) {
    const context = await this.getContext(siteId);
    const session = this.sessions.get(siteId);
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
   */
  async newPage(siteId) {
    const context = await this.ensureContext(siteId, false);
    const session = this.sessions.get(siteId);
    if (session) {
      const open = [...session.pages].filter((p) => !p.isClosed());
      if (open.length === 1 && isBlankPage(open[0])) {
        return open[0];
      }
    }
    try {
      return await context.newPage();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/new tab|closed|crash|target/i.test(message)) {
        this.sessions.delete(siteId);
        const fresh = await this.getContext(siteId);
        return fresh.newPage();
      }
      throw err;
    }
  }
  async close(siteId) {
    const session = this.sessions.get(siteId);
    if (session) {
      await session.context.close().catch(() => void 0);
      this.sessions.delete(siteId);
    }
  }
  async closeAll() {
    for (const siteId of [...this.sessions.keys()]) {
      await this.close(siteId);
    }
  }
  /**
   * Heuristik: gilt die Session als eingeloggt?
   * WICHTIG: Darf niemals den Browser starten (Seiteneffekt!) — wenn der
   * Kontext nicht läuft, wird nur das Profil-Verzeichnis auf eine
   * Cookie-Datenbank geprüft. Das ist keine Garantie, aber ein Indikator.
   */
  async hasSessionCookies(siteId, baseUrl) {
    try {
      const session = this.sessions.get(siteId);
      if (session) {
        const cookies = await session.context.cookies(baseUrl);
        return cookies.length > 0;
      }
      const fs3 = await import("fs");
      const path3 = await import("path");
      const profile = storage.profileDir(siteId);
      const candidates = [
        path3.join(profile, "Default", "Network", "Cookies"),
        path3.join(profile, "Default", "Cookies")
      ];
      return candidates.some((p) => {
        try {
          return fs3.existsSync(p) && fs3.statSync(p).size > 4096;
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

// scripts/probe-headless.ts
async function main() {
  const base = loadSettings();
  saveSettings({ ...base, headless: true });
  const p1 = await sessionManager.newPage("probe-headless-site");
  console.log("headless=true  \u2192 viewport:", JSON.stringify(p1.viewportSize()));
  await sessionManager.close("probe-headless-site");
  saveSettings({ ...base, headless: false });
  const p2 = await sessionManager.newPage("probe-headless-site");
  console.log("headless=false \u2192 viewport:", JSON.stringify(p2.viewportSize()), "(null = Fenstergr\xF6\xDFe, sichtbarer Modus)");
  await sessionManager.close("probe-headless-site");
  saveSettings(base);
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
