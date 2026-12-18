import { randomUUID } from 'crypto';

/**
 * Gemeinsame Platzhalter-Engine für apiRequest-Schritte und den custom-
 * Benachrichtigungskanal (src/main/notifier.ts).
 *
 * Das Modul ist bewusst electron- und browser-frei: Es kennt nur die reine
 * Ersetzungslogik. Woher die Werte kommen (Browser-Profil, Lauf-Kontext,
 * Eintragsfelder), entscheidet der Aufrufer über seinen Resolver.
 *
 * Syntax: {{name}} bzw. {{prefix.name}} — Leerzeichen direkt innerhalb der
 * Klammern sind erlaubt ({{ cookie.x }}), nicht aber im Ausdruck selbst.
 *
 * Bekannte Präfixe (Auflösung liegt beim Aufrufer): cookie./localStorage.
 * (Browser-Profil), env. (zentrale Secrets-Verwaltung, secretsStore),
 * run./field./var. (Kontextdaten). Dieses Modul kennt nur die Mechanik.
 */

/**
 * Eingebaute Zeit-/Zufallsplatzhalter, die in beiden Welten gelten.
 * Jeder Aufruf wertet frisch aus — zwei {{uuid}}-Vorkommen in derselben
 * Vorlage liefern also bewusst verschiedene Werte.
 * Liefert undefined, wenn der Ausdruck kein eingebauter Platzhalter ist.
 */
export function builtinPlaceholderValue(expr: string): string | undefined {
  if (expr === 'uuid') return randomUUID();
  if (expr === 'unixtime') return String(Math.floor(Date.now() / 1000));
  if (expr === 'unixtimeMinus90d') return String(Math.floor(Date.now() / 1000) - 90 * 86400);
  if (expr === 'unixtimeTodayUtc') return String(Math.floor(Date.now() / 86400000) * 86400);
  return undefined;
}

export interface InterpolateCoreOptions {
  /**
   * Löst einen Platzhalter-Ausdruck (z. B. „cookie.token") auf.
   * Rückgabe undefined = nicht auflösbar — die unresolved-Politik entscheidet.
   * Der Resolver DARF selbst werfen, wenn er eine konkretere Fehlermeldung
   * liefern will (z. B. „Cookie nicht im Profil gefunden") — der Fehler
   * läuft unverändert zum Aufrufer durch.
   */
  resolve: (expr: string) => string | undefined;
  /**
   * 'throw': nicht auflösbare Platzhalter sind ein harter Fehler
   *          (apiRequest — lieber laut scheitern als still falsch senden).
   * 'keep':  sie bleiben wörtlich im Text stehen (Benachrichtigungen —
   *          eine Push-Nachricht darf an einem Tippfehler nicht sterben).
   */
  unresolved: 'throw' | 'keep';
  /**
   * Wird im keep-Modus für jeden nicht aufgelösten Platzhalter gerufen —
   * der Aufrufer sammelt damit spezifische Warnungen fürs Log.
   */
  onUnresolved?: (expr: string) => void;
}

const PLACEHOLDER_PATTERN = /\{\{\s*([^{}\s]+)\s*\}\}/g;

/**
 * Ersetzt alle {{…}}-Platzhalter einer Vorlage über den Resolver des
 * Aufrufers. Das Ergebnis von resolve wird ungeprüft übernommen —
 * HTML-/JSON-Kontext und Escaping liegen in der Verantwortung des Nutzers
 * der Vorlage.
 */
export function interpolatePlaceholders(template: string, options: InterpolateCoreOptions): string {
  return template.replace(PLACEHOLDER_PATTERN, (match, expr: string) => {
    const value = options.resolve(expr);
    if (value !== undefined) return value;
    if (options.unresolved === 'keep') {
      options.onUnresolved?.(expr);
      return match;
    }
    throw new Error(`Unbekannter Platzhalter „{{${expr}}}“`);
  });
}

/** true, wenn die Vorlage mindestens einen cookie./localStorage.-Platzhalter referenziert */
export function referencesSessionPlaceholders(template: string): boolean {
  return /\{\{\s*(cookie|localStorage)\./.test(template);
}
