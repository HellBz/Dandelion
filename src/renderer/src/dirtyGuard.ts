/**
 * Zentraler Schutz gegen ungespeicherte Änderungen:
 * Views mit Dirty-State registrieren einen Guard, die App-Navigation
 * fragt ihn vor jedem View-Wechsel ab.
 *
 * Nutzung in einer View:
 *   useEffect(() => {
 *     setDirtyGuard(() => isDirtyRef.current);
 *     return () => clearDirtyGuard();
 *   }, []);
 */

type Guard = () => boolean;

let currentGuard: Guard | null = null;

export function setDirtyGuard(guard: Guard): void {
  currentGuard = guard;
}

export function clearDirtyGuard(): void {
  currentGuard = null;
}

/** true = Navigation darf fortgesetzt werden */
export function confirmNavigationIfDirty(): boolean {
  try {
    if (currentGuard?.()) {
      return window.confirm(
        'Es gibt ungespeicherte Änderungen.\n\nWirklich verlassen, ohne zu speichern?',
      );
    }
  } catch { /* bei Fehlern nicht blockieren */ }
  return true;
}
