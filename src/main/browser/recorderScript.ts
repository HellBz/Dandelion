/**
 * In-Page-Skripte für Recorder und Picker.
 * Kommunikation läuft über window.__mfSend (exposeBinding im Main-Prozess).
 */

export const RECORDER_SCRIPT_SOURCE = `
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
    // Texteingaben: Klick nicht als Schritt nötig, aber für Kontext trotzdem senden;
    // die Nachbearbeitung räumt auf.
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

export const PICKER_SCRIPT_SOURCE = `
(function () {
  if (window.__mfPickerActive) return 'already-active';
  window.__mfPickerActive = true;

  var highlight = document.createElement('div');
  highlight.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #ff4081;background:rgba(255,64,129,0.12);transition:all 60ms;display:none;';
  document.documentElement.appendChild(highlight);

  var banner = document.createElement('div');
  banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;background:#1a1a2e;color:#fff;padding:8px 14px;font:13px sans-serif;text-align:center;pointer-events:none;';
  banner.textContent = 'MultiPublish Picker: Klicke auf das gewünschte Element (ESC = Abbrechen)';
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
