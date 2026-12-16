/**
 * Lokale Test-Replik der Creality-Cloud create-model Seite.
 *
 * Bildet die für die Automatisierung entscheidenden Strukturen nach
 * (Nuxt/Element-Plus-ähnlich, aber als einfaches Vanilla-JS):
 *  - 2-Schritte-Wizard: (1) Datei hochladen (2) Informationen ausfüllen
 *  - Dateityp-Radio: „Druckkonfigurationsdatei" (Standard) vs. „STL/CAD-Dateien"
 *  - Obere Upload-Box input[accept=".3mf"] (Pflicht im Standardmodus)
 *  - Untere Upload-Box input[accept*=".stl"]
 *  - Simulierte Verarbeitung mit .el-progress-bar__inner (1-2s)
 *  - Schritt 2: Modellquelle/Preis-Radios, Name, Kategorie mit Inline-Vorschlägen
 *    (li.el-cascader__suggestion-item), Tags mit Enter, Cover mit Cropper-Dialog,
 *    Galerie, versteckte Urheberrechts-Checkbox, Einreichen
 *  - Nach Einreichen: Weiterleitung auf /model-detail/test-<id>
 *  - Toast-System (.el-message), verschwindet nach 3s
 *
 * Keine externen Dependencies — nur node:http. Alle Assets inline.
 */
import * as http from 'http';

export interface ReplicaServer {
  port: number;
  url: string;
  close(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Client-Seite (Wizard). Bewusst ohne Template-Literale im eingebetteten JS,
// damit der String hier sauber bleibt.
// ---------------------------------------------------------------------------

const CREATE_MODEL_PAGE = `<!doctype html>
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
      <div class="wstep" id="wstep-2">2. Informationen ausfüllen</div>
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
        <div class="hint">Unterstützt: stl / obj / ply / off / 3mf / step</div>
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
          <input class="el-input__inner" id="category-input" placeholder="Wähle eine Kategorie" autocomplete="off">
          <ul class="el-cascader__suggestion-list" id="category-suggestions" style="display:none"></ul>
        </div>
      </div>

      <div class="form-row">
        <span class="row-label">Tags</span>
        <div class="tag-input-wrap">
          <span id="tag-chips" style="display:contents"></span>
          <input id="tag-input" placeholder="Stichwort eingeben und Enter drücken">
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
          <div>Bilder hierher ziehen oder klicken (mehrere möglich)</div>
          <div id="gallery-list"></div>
          <input type="file" accept=".jpeg,.jpg,.png" class="el-upload__input" id="input-gallery" multiple>
        </div>
      </div>

      <div class="step-two-footer">
        <label class="agreement-checkbox" id="agreement-label">
          <input type="checkbox" class="el-checkbox__original" id="agree-input">
          <span class="el-checkbox__inner"></span>
          <span>Ich bestätige, dass ich die Urheberrechte an diesem Modell besitze</span>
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
      <button type="button" class="creality-button-comp base-confirm-btn">Bestätigen</button>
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
    'Haushalt / Küche & Esszimmer',
    'Haushalt / Organisation',
    'Werkzeuge / Handwerkzeuge',
    'Technik / Elektronik-Gehäuse',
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
      // In der Replik kein nativer Dialog nötig — Klick auf Dropzone öffnet Input
      input.click();
    });
    input.addEventListener('change', function () {
      if (!input.files || input.files.length === 0) return;
      var file = input.files[0];
      // Simulierte Slicer-Struktur-Prüfung: Dateien, deren Inhalt die Markierung
      // 'NO-SLICER' trägt, werden abgelehnt (Fehlerbild der echten Plattform).
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || '');
        if (text.indexOf('NO-SLICER') >= 0) {
          showToast('Die 3MF-Datei enthält keine Maschinenmodelle', 'error');
          input.value = '';
          return;
        }
        state.printConfig = file.name;
        addFileItem($('list-print-config'), file.name);
      };
      // nur die ersten Bytes lesen — genügt für die Markierung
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
        showToast('Bitte Druckeinstellungen hinzufügen', 'error');
        return;
      }
      if (state.models.length === 0) {
        showToast('Bitte Modelldateien hinzufügen', 'error');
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
    // Modellname mit Dateinamen vorbefüllen (Modell bevorzugt, sonst Konfig)
    var nameInput = $('name-input');
    if (!nameInput.value) {
      var src = state.models.length > 0 ? state.models[0] : state.printConfig;
      if (src) nameInput.value = baseName(src);
    }
    window.scrollTo(0, 0);
  }

  // ---- Kategorie mit Inline-Vorschlägen ------------------------------------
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

function successPage(id: string): string {
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>Modell veröffentlicht | Creality Cloud (Test-Replik)</title>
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
  <h1 class="success-title">Modell erfolgreich veröffentlicht</h1>
  <p class="model-id">Modell-ID: ${escapeHtml(id)}</p>
  <p>Die Veröffentlichung wurde entgegengenommen (Test-Replik, keine echte Plattform).</p>
  <p><a href="/de/create-model">Weiteres Modell erstellen</a></p>
</div>
</body>
</html>
`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sendHtml(res: http.ServerResponse, status: number, html: string): void {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8' });
  res.end(html);
}

function cookieUser(req: http.IncomingMessage): string | null {
  const cookie = req.headers.cookie ?? '';
  const match = /(?:^|;\s*)replica_user=([^;]+)/.exec(cookie);
  return match ? decodeURIComponent(match[1]) : null;
}

function simplePage(title: string, body: string): string {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body style="font-family:Arial,sans-serif;padding:30px">${body}</body></html>`;
}

function whoamiPage(user: string | null): string {
  return simplePage(
    'Whoami | Test-Replik',
    user
      ? `<h1>Angemeldet als <span id="whoami-user">${escapeHtml(user)}</span></h1><p><a href="/multi-login-test">Zum Multi-Login-Testformular</a></p>`
      : '<h1>Nicht angemeldet</h1>',
  );
}

function multiLoginTestPage(user: string | null): string {
  const label = user ? `Angemeldet als ${escapeHtml(user)}` : 'Nicht angemeldet';
  return simplePage(
    'Multi-Login-Test | Test-Replik',
    `<h1>Multi-Login-Test</h1>
     <div id="login-state">${label}</div>
     <input id="title" placeholder="Titel eingeben">
     <button id="save" type="button">Speichern</button>
     <script>
       document.getElementById('save').addEventListener('click', function () {
         var title = document.getElementById('title').value || 'ohne-titel';
         window.location.href = '/published/${encodeURIComponent(user ?? 'anonymous')}/' + encodeURIComponent(title);
       });
     </script>`,
  );
}

function publishedPage(user: string, title: string): string {
  return simplePage(
    'Veröffentlicht | Test-Replik',
    `<h1 class="success-title">Veröffentlicht als ${escapeHtml(user)}</h1><p>${escapeHtml(title)}</p>`,
  );
}

/** Startet die Replik. Port 0 = freier Zufallsport. */
export function startReplicaServer(requestedPort = 0): Promise<ReplicaServer> {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;

    if (path === '/' || path === '/de' || path === '/de/') {
      res.writeHead(302, { location: '/de/create-model' });
      res.end();
      return;
    }

    if (path === '/api/login') {
      const user = (url.searchParams.get('user') ?? '').trim();
      if (!/^[a-z0-9_-]{2,40}$/i.test(user)) {
        sendHtml(res, 400, simplePage('Login-Fehler', '<h1>Ungültiger Testnutzer</h1>'));
        return;
      }
      res.writeHead(302, {
        location: '/whoami',
        'set-cookie': `replica_user=${encodeURIComponent(user)}; Path=/; HttpOnly; SameSite=Lax`,
      });
      res.end();
      return;
    }

    if (path === '/api/logout') {
      res.writeHead(302, {
        location: '/whoami',
        'set-cookie': 'replica_user=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
      });
      res.end();
      return;
    }

    if (path === '/whoami') {
      sendHtml(res, 200, whoamiPage(cookieUser(req)));
      return;
    }

    if (path === '/multi-login-test') {
      sendHtml(res, 200, multiLoginTestPage(cookieUser(req)));
      return;
    }

    if (path.startsWith('/published/')) {
      const parts = path.split('/').filter(Boolean);
      const user = decodeURIComponent(parts[1] ?? 'anonymous');
      const title = decodeURIComponent(parts.slice(2).join('/') ?? '');
      sendHtml(res, 200, publishedPage(user, title));
      return;
    }

    if (path === '/de/create-model' || path === '/create-model') {
      sendHtml(res, 200, CREATE_MODEL_PAGE);
      return;
    }

    if (path.startsWith('/model-detail/')) {
      const id = path.slice('/model-detail/'.length);
      sendHtml(res, 200, successPage(id));
      return;
    }

    sendHtml(res, 404, '<!doctype html><html><body><h1>404</h1></body></html>');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : requestedPort;
      resolve({
        port,
        url: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise<void>((res) => {
            server.close(() => res());
            server.closeAllConnections?.();
          }),
      });
    });
  });
}

// Standalone-Betrieb: node server.js [port]
if (require.main === module) {
  const port = Number(process.argv[2] ?? process.env.PORT ?? 4199);
  startReplicaServer(port).then((server) => {
    console.log(`Creality-Cloud-Replik läuft auf ${server.url}/de/create-model`);
  });
}
