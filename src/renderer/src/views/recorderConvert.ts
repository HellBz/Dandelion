import type { RecorderEvent, Step } from '@shared/types';

/**
 * Wandelt die Roh-Events des Recorders in ausführbare Flow-Schritte um.
 *
 * Der Recorder liefert bewusst unverfälschte Nutzeraktionen. Hier werden nur
 * die Typen gemappt und offensichtlich ungültige Events verworfen – die
 * fachliche Nachbearbeitung (z. B. feste Texte durch Datensatz-Felder ersetzen)
 * bleibt dem Nutzer im Editor vorbehalten.
 */
export function recorderEventsToSteps(events: RecorderEvent[]): Step[] {
  const steps: Step[] = [];

  for (let index = 0; index < events.length; index++) {
    const ev = events[index];
    if (ev.kind === 'navigate') {
      if (!ev.url) continue;

      // Aufeinanderfolgende Navigations-Events auf dieselbe URL sind meist
      // Reloads/SPA-Noise und würden den Flow nur unnötig verlängern.
      const previousEvent = events[index - 1];
      if (previousEvent?.kind === 'navigate' && previousEvent.url === ev.url) continue;

      steps.push({
        id: crypto.randomUUID(),
        type: 'navigate',
        url: ev.url,
      });
      continue;
    }

    // Alle anderen Schrittarten brauchen ein Element, sonst sind sie nicht
    // reproduzierbar und werden verworfen.
    if (!ev.target) continue;

    switch (ev.kind) {
      case 'click':
        steps.push({
          id: crypto.randomUUID(),
          type: 'click',
          target: ev.target,
        });
        break;

      case 'type':
        steps.push({
          id: crypto.randomUUID(),
          type: 'type',
          target: ev.target,
          source: { kind: 'fixed', value: ev.value ?? '' },
          clearFirst: true,
        });
        break;

      case 'press':
        if (!ev.key) break;
        steps.push({
          id: crypto.randomUUID(),
          type: 'press',
          key: ev.key,
          target: ev.target,
        });
        break;

      case 'upload':
        steps.push({
          id: crypto.randomUUID(),
          type: 'upload',
          target: ev.target,
          // Aufnahmen bekommen die gezielte Modell-Quelle als Startwert statt der
          // veralteten Sammel-Quelle. Der „prüfen“-Marker im Editor weist ohnehin
          // darauf hin, die passende Dateiart und den Slot-Namen zu kontrollieren.
          source: { kind: 'datasetKind', fileKind: 'model' },
        });
        break;

      case 'select':
        steps.push({
          id: crypto.randomUUID(),
          type: 'select',
          target: ev.target,
          source: { kind: 'fixed', value: ev.value ?? '' },
        });
        break;

      case 'check':
        steps.push({
          id: crypto.randomUUID(),
          type: 'check',
          target: ev.target,
          checked: ev.value === 'true',
        });
        break;
    }
  }

  return steps;
}
