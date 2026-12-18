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
          const path4 = require("path");
          const os = require("os");
          if (name === "userData") return process.env.MF_TEST_USERDATA || path4.join(os.tmpdir(), "mf-test-userdata");
          if (name === "appData") return process.env.MF_TEST_APPDATA || path4.join(os.tmpdir(), "mf-test-appdata");
          return os.tmpdir();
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

// scripts/test-replica.ts
var fs3 = __toESM(require("fs"));
var path3 = __toESM(require("path"));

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
    const path4 = url.pathname;
    if (path4 === "/" || path4 === "/de" || path4 === "/de/") {
      res.writeHead(302, { location: "/de/create-model" });
      res.end();
      return;
    }
    if (path4 === "/api/login") {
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
    if (path4 === "/api/logout") {
      res.writeHead(302, {
        location: "/whoami",
        "set-cookie": "replica_user=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
      });
      res.end();
      return;
    }
    if (path4 === "/whoami") {
      sendHtml(res, 200, whoamiPage(cookieUser(req)));
      return;
    }
    if (path4 === "/multi-login-test") {
      sendHtml(res, 200, multiLoginTestPage(cookieUser(req)));
      return;
    }
    if (path4.startsWith("/published/")) {
      const parts = path4.split("/").filter(Boolean);
      const user = decodeURIComponent(parts[1] ?? "anonymous");
      const title = decodeURIComponent(parts.slice(2).join("/") ?? "");
      sendHtml(res, 200, publishedPage(user, title));
      return;
    }
    if (path4 === "/de/create-model" || path4 === "/create-model") {
      sendHtml(res, 200, CREATE_MODEL_PAGE);
      return;
    }
    if (path4.startsWith("/model-detail/")) {
      const id = path4.slice("/model-detail/".length);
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
var import_electron = __toESM(require_electron_stub());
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
      for (const base of [profileDir, path4.join(profileDir, "Default")]) {
        const p = path4.join(base, name);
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

// scripts/test-replica.ts
function cssRef(value, label, fallbacks = []) {
  return {
    strategies: [{ kind: "css", value, score: 80 }, ...fallbacks],
    label
  };
}
function fakeJpeg() {
  return Buffer.concat([
    Buffer.from("ffd8ffe000104a4649460001", "hex"),
    Buffer.from("Replik-Testbild, kein echtes JPEG."),
    Buffer.from("ffd9", "hex")
  ]);
}
function writeTestFiles(datasetId) {
  const dir = storage.datasetDir(datasetId);
  fs3.writeFileSync(
    path3.join(dir, "druckconfig.3mf"),
    Buffer.concat([
      Buffer.from("504b0304", "hex"),
      // ZIP-Magic wie bei echten 3MF
      Buffer.from("FAKE-SLICER-PROJECT Creality Print 5 \u2014 Druckeinstellungen: layer=0.2 infill=15%")
    ])
  );
  fs3.writeFileSync(
    path3.join(dir, "testmodell.stl"),
    "solid testmodell\n  facet normal 0 0 0\n  endfacet\nendsolid testmodell\n"
  );
  fs3.writeFileSync(path3.join(dir, "cover-web.jpg"), fakeJpeg());
  fs3.writeFileSync(path3.join(dir, "cover-app.jpg"), fakeJpeg());
  fs3.writeFileSync(path3.join(dir, "galerie-1.jpg"), fakeJpeg());
  fs3.writeFileSync(path3.join(dir, "galerie-2.jpg"), fakeJpeg());
}
function buildDataset(datasetId) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  return {
    id: datasetId,
    title: "Replik-Testw\xFCrfel v3",
    description: "Ein Testmodell f\xFCr die lokale Replik.",
    shortDescription: "Testw\xFCrfel",
    tags: ["3ddruck", "testwuerfel", "replik"],
    files: [
      { file: "druckconfig.3mf", originalName: "druckconfig.3mf", kind: "gcode" },
      { file: "testmodell.stl", originalName: "testmodell.stl", kind: "model" },
      { file: "cover-web.jpg", originalName: "cover-web.jpg", kind: "image" },
      { file: "cover-app.jpg", originalName: "cover-app.jpg", kind: "image" },
      { file: "galerie-1.jpg", originalName: "galerie-1.jpg", kind: "image" },
      { file: "galerie-2.jpg", originalName: "galerie-2.jpg", kind: "image" }
    ],
    customFields: {
      kategorie: "kunst"
    },
    createdAt: now,
    updatedAt: now
  };
}
function buildFlow(startUrl, datasetDir) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const coverWeb = path3.join(datasetDir, "cover-web.jpg");
  const coverApp = path3.join(datasetDir, "cover-app.jpg");
  const steps = [
    // ---- Schritt 1 des Wizards: Uploads ----
    {
      id: "up-3mf",
      type: "upload",
      note: "Druckkonfiguration (3MF) in obere Box",
      target: cssRef('input[accept=".3mf"]', "3MF-Input obere Box"),
      source: { kind: "datasetKind", fileKind: "gcode" },
      slotName: "Druckkonfiguration"
    },
    {
      id: "up-stl",
      type: "upload",
      note: "STL in untere Box (Modelldateien)",
      target: cssRef('input[accept*=".stl"]', "Modelldateien-Input"),
      source: { kind: "datasetKind", fileKind: "model" },
      slotName: "Modelldateien"
    },
    // warten bis BEIDE Verarbeitungen durch sind (Fortschrittsbalken weg, is-done gesetzt)
    {
      id: "wait-3mf-done",
      type: "waitFor",
      note: "3MF-Verarbeitung abgeschlossen",
      target: cssRef(".print-config-box .file-item.is-done", "3MF verarbeitet")
    },
    {
      id: "wait-stl-done",
      type: "waitFor",
      note: "STL-Verarbeitung abgeschlossen",
      target: cssRef(".model-files-box .file-item.is-done", "STL verarbeitet")
    },
    { id: "wait-settle", type: "wait", ms: 400 },
    {
      id: "click-weiter",
      type: "click",
      note: "Weiter zu Schritt 2",
      target: cssRef(".step-one-btn.submit", "Weiter-Button", [
        { kind: "text", value: "Weiter", score: 55 }
      ])
    },
    // ---- Schritt 2 des Wizards: Informationen ----
    {
      id: "type-title",
      type: "type",
      note: "Modellname",
      target: cssRef('input[placeholder*="Modellnamen"]', "Modellname-Input", [
        { kind: "placeholder", value: "Bitte gib den Modellnamen ein", score: 70 }
      ]),
      source: { kind: "datasetField", field: "title" },
      clearFirst: true
    },
    {
      id: "type-category",
      type: "type",
      note: "Kategorie tippen (Vorschl\xE4ge erscheinen)",
      target: cssRef('input[placeholder*="Kategorie"]', "Kategorie-Input"),
      source: { kind: "datasetField", field: "custom:kategorie" },
      clearFirst: true
    },
    {
      id: "click-category-suggestion",
      type: "click",
      note: "Ersten Kategorie-Vorschlag w\xE4hlen",
      target: cssRef("li.el-cascader__suggestion-item", "Kategorie-Vorschlag")
    },
    {
      id: "type-tags",
      type: "type",
      note: "Tags mit Enter",
      target: cssRef('input[placeholder*="Stichwort"]', "Tags-Input"),
      source: { kind: "datasetField", field: "tags", transform: { tagMode: "enter" } }
    },
    {
      id: "up-cover-web",
      type: "upload",
      note: "Titelbild Web (4:3)",
      target: cssRef(".cover-box-web input.el-upload__input", "Cover-Web-Input"),
      source: { kind: "fixedFiles", paths: [coverWeb] },
      slotName: "Titelbild Web"
    },
    {
      id: "confirm-cropper-web",
      type: "click",
      note: "Cropper f\xFCr Web-Cover best\xE4tigen",
      target: cssRef("button.creality-button-comp.base-confirm-btn", "Cropper best\xE4tigen")
    },
    {
      id: "up-cover-app",
      type: "upload",
      note: "Titelbild App (3:4)",
      target: cssRef(".cover-box-app input.el-upload__input", "Cover-App-Input"),
      source: { kind: "fixedFiles", paths: [coverApp] },
      slotName: "Titelbild App"
    },
    {
      id: "confirm-cropper-app",
      type: "click",
      note: "Cropper f\xFCr App-Cover best\xE4tigen",
      target: cssRef("button.creality-button-comp.base-confirm-btn", "Cropper best\xE4tigen")
    },
    {
      id: "up-gallery",
      type: "upload",
      note: "Galeriebilder",
      target: cssRef(".gallery-box input.el-upload__input", "Galerie-Input"),
      source: { kind: "datasetImages" },
      slotName: "Galerie"
    },
    {
      id: "click-agreement",
      type: "click",
      note: "Urheberrechts-Checkbox \xFCber Label aktivieren",
      target: cssRef("label.agreement-checkbox", "Urheberrechts-Label")
    },
    {
      id: "click-submit",
      type: "click",
      note: "Einreichen (finale Ver\xF6ffentlichung)",
      target: cssRef(".step-two-btn .submit", "Einreichen-Button"),
      isSubmit: true
    },
    { id: "capture-url", type: "captureUrl", resultKey: "resultUrl" },
    {
      id: "assert-success",
      type: "assertText",
      note: "Erfolgsseite pr\xFCfen",
      target: cssRef(".success-title", "Erfolgs-Titel"),
      source: { kind: "fixed", value: "erfolgreich ver\xF6ffentlicht" }
    }
  ];
  return {
    id: "replica-flow",
    name: "Creality-Replik Ver\xF6ffentlichung",
    startUrl,
    steps,
    autoSubmit: true,
    createdAt: now,
    updatedAt: now
  };
}
async function readToast(page, selector) {
  try {
    await page.waitForSelector(selector, { timeout: 2500 });
    return await page.locator(selector).first().textContent() ?? "";
  } catch {
    return "";
  }
}
async function replicaSelfCheck(startUrl, datasetDir) {
  console.log("=== Replik-Selbsttest (Negativ-Pfade) ===");
  let pass = 0;
  let fail = 0;
  const check = (name, ok, detail = "") => {
    if (ok) {
      pass++;
      console.log(`  \u2713 ${name}`);
    } else {
      fail++;
      console.log(`  \u2717 ${name}${detail ? " \u2014 " + detail : ""}`);
    }
  };
  const noSlicer = path3.join(datasetDir, "noslicer.3mf");
  fs3.writeFileSync(noSlicer, "NO-SLICER reine Modelldatei ohne Druckeinstellungen");
  const page = await sessionManager.newPage("replica-test-site");
  try {
    await page.goto(startUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(400);
    await page.locator(".step-one-btn.submit").first().click();
    const toastText = await readToast(page, ".el-message");
    check(
      'Weiter ohne Uploads blockiert mit Toast \u201EBitte Druckeinstellungen hinzuf\xFCgen"',
      toastText.includes("Druckeinstellungen"),
      `Toast war: "${toastText.slice(0, 60)}"`
    );
    await page.locator('input[accept=".3mf"]').first().setInputFiles(noSlicer);
    const rejectText = await readToast(page, '.el-message--error:has-text("Maschinenmodelle")');
    check(
      'NO-SLICER-3MF abgelehnt mit Toast \u201Ekeine Maschinenmodelle"',
      rejectText.includes("Maschinenmodelle"),
      `Toast war: "${rejectText.slice(0, 60)}"`
    );
    const itemCount = await page.locator(".print-config-box .file-item").count();
    check("Abgelehnte Datei erzeugt keinen Datei-Eintrag", itemCount === 0, `count=${itemCount}`);
    await page.waitForTimeout(3400);
    const remaining = await page.locator(".el-message").count();
    check("Toasts verschwinden nach ~3s wieder", remaining === 0, `\xFCbrig=${remaining}`);
    const disabled = await page.evaluate(
      () => document.getElementById("submit-btn")?.disabled ?? null
    );
    check("Einreichen-Button initial deaktiviert", disabled === true, `disabled=${disabled}`);
    const cbInvisible = await page.evaluate(() => {
      const cb = document.querySelector("input.el-checkbox__original");
      if (!cb) return null;
      const r = cb.getBoundingClientRect();
      const style = window.getComputedStyle(cb);
      return r.width === 0 && Number(style.opacity) === 0;
    });
    check("Checkbox-Input unsichtbar wie bei Element Plus", cbInvisible === true, `Ergebnis=${cbInvisible}`);
  } catch (err) {
    fail++;
    console.log(`  \u2717 Selbsttest abgebrochen: ${err instanceof Error ? err.message.slice(0, 120) : err}`);
  } finally {
    await page.close().catch(() => void 0);
  }
  console.log(`  Selbsttest: ${pass} bestanden, ${fail} fehlgeschlagen
`);
  return fail === 0;
}
function evaluate(run) {
  if (run.status !== "success") return false;
  const url = run.captured.resultUrl ?? run.resultUrl ?? "";
  return url.includes("/model-detail/test-");
}
async function main() {
  const datasetId = "replica-test-dataset";
  writeTestFiles(datasetId);
  const dataset = buildDataset(datasetId);
  const datasetDir = storage.datasetDir(datasetId);
  const server = await startReplicaServer(0);
  const startUrl = `${server.url}/de/create-model`;
  console.log(`Replik-Server l\xE4uft: ${startUrl}`);
  const flow = buildFlow(startUrl, datasetDir);
  console.log(`Flow: ${flow.name} (${flow.steps.length} Schritte)
`);
  const keeperPage = await sessionManager.getPage("replica-test-site");
  await keeperPage.goto(`${server.url}/model-detail/keeper-tab`, { waitUntil: "domcontentloaded" });
  const selfOk = await replicaSelfCheck(startUrl, datasetDir);
  if (!selfOk) {
    console.log("Abbruch: Replik-Selbsttest fehlgeschlagen \u2014 Replik bildet das Original nicht korrekt nach.");
    await sessionManager.closeAll().catch(() => void 0);
    await server.close();
    process.exit(1);
  }
  const cbs = (verbose) => ({
    onUpdate: /* @__PURE__ */ (() => {
      let printed = 0;
      return (r) => {
        if (!verbose) return;
        while (printed < r.log.length) {
          const l = r.log[printed++];
          const name = `${l.stepIndex + 1}:${l.stepType}`;
          console.log(
            `  [${l.status}] Schritt ${name}${l.message ? " \u2014 " + l.message.slice(0, 140) : ""} (${l.durationMs ?? "?"}ms)`
          );
        }
      };
    })(),
    requestInput: async () => "test",
    waitForUserConfirm: async () => "click"
  });
  console.log("=== Vollst\xE4ndiger Referenz-Durchlauf ===");
  const first = await runFlow(dataset, "replica-test-site", flow, { autoSubmit: true, stepTimeoutMs: 1e4 }, cbs(true));
  const firstRun = { run: first, green: evaluate(first) };
  console.log(`Endstatus: ${first.status}`);
  console.log(`Ergebnis-URL: ${first.captured.resultUrl ?? first.resultUrl ?? "(keine)"}`);
  if (first.errorMessage) console.log(`FEHLER: ${first.errorMessage}`);
  console.log(firstRun.green ? ">>> Referenz-Durchlauf GR\xDCN\n" : ">>> Referenz-Durchlauf ROT\n");
  if (!firstRun.green) {
    console.log("Abbruch: Referenz-Durchlauf nicht gr\xFCn \u2014 Schleife \xFCbersprungen.");
    await sessionManager.closeAll().catch(() => void 0);
    await server.close();
    process.exit(1);
  }
  const LOOPS = Number(process.env.REPLICA_LOOPS || 10);
  console.log(`=== Schleife: ${LOOPS} schnelle Durchl\xE4ufe ===`);
  let green = 0;
  const results = [];
  for (let i = 1; i <= LOOPS; i++) {
    const started = Date.now();
    const run = await runFlow(dataset, "replica-test-site", flow, { autoSubmit: true, stepTimeoutMs: 8e3 }, cbs(false));
    const ok = evaluate(run);
    if (ok) green++;
    results.push(ok);
    const secs = ((Date.now() - started) / 1e3).toFixed(1);
    if (ok) {
      console.log(`  Lauf ${i}/${LOOPS}: GR\xDCN (${secs}s) \u2014 ${run.captured.resultUrl ?? run.resultUrl ?? ""}`);
    } else {
      console.log(`  Lauf ${i}/${LOOPS}: ROT (${secs}s) \u2014 Status ${run.status}: ${run.errorMessage?.slice(0, 160) ?? "?"}`);
    }
  }
  console.log("\n=== ERGEBNIS ===");
  console.log(`Referenz-Durchlauf: ${firstRun.green ? "GR\xDCN" : "ROT"}`);
  console.log(`Schleife: ${green}/${LOOPS} gr\xFCn  [${results.map((r) => r ? "+" : "-").join(" ")}]`);
  await sessionManager.closeAll().catch(() => void 0);
  await server.close();
  process.exit(firstRun.green && green === Number(process.env.REPLICA_LOOPS || 10) ? 0 : 1);
}
main().catch((err) => {
  console.error("TESTLAUF ABGEBROCHEN:", err);
  process.exit(1);
});
