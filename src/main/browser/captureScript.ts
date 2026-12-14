/**
 * Dieses Skript wird in die Zielseite injiziert (per addInitScript in allen Frames).
 * Es stellt window.__mf bereit:
 *   - buildRef(el): erzeugt den mehrstrategischen Element-Fingerabdruck
 *   - Helpers für Recorder und Picker
 *
 * WICHTIG: Der Code läuft im Seitenkontext fremder Webseiten – kein TypeScript,
 * keine Imports, ES2019-kompatibel, als reiner String exportiert.
 */

export const CAPTURE_SCRIPT_SOURCE = `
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
    // verknüpftes label[for]
    if (el.id) {
      try {
        var lbl = document.querySelector('label[for="' + cssEscapeIdent(el.id) + '"]');
        if (lbl) return visibleText(lbl).slice(0, 80);
      } catch (e) {}
    }
    // umschließendes label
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

    // cssClasses: tag + stabile Klassen — sprachunabhängig (keine sichtbaren
    // Texte!) und robust gegenüber Layout-Verschiebungen (keine Positionen).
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

    // text (für klickbare Elemente)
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
    // Index dieses Frames im Parent, zur späteren Wiederfindung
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

/** Einmalig in einer Seite evaluieren: baut den Ref für ein per Selektor gefundenes Element (Testzweck) */
export function buildRefEvaluateSnippet(): string {
  return CAPTURE_SCRIPT_SOURCE;
}
