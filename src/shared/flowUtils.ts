import type { Flow, Step } from './types';

/**
 * Zentrale Feststellung, ob ein Schritt Daten eines Eintrags benötigt.
 * Diese Logik teilen sich Engine und Editor-Oberfläche, damit ein
 * eintragsloser Testlauf dieselben Schritte erkennt wie die Ausführung.
 */
/** true, wenn eine apiRequest-Vorlage Eintragsfelder referenziert ({{field.…}}) */
function apiRequestUsesDataset(step: Extract<Step, { type: 'apiRequest' }>): boolean {
  const texts: string[] = [step.url];
  if (step.bodyTemplate) texts.push(step.bodyTemplate);
  if (step.headers) texts.push(...Object.values(step.headers));
  return texts.some((text) => /\{\{\s*field\./.test(text));
}

export function stepUsesDataset(step: Step): boolean {
  switch (step.type) {
    case 'type':
    case 'select':
    case 'assertText':
      return step.source.kind === 'datasetField';
    case 'upload':
      return step.source.kind !== 'fixedFiles';
    case 'apiRequest':
      return apiRequestUsesDataset(step);
    default:
      return false;
  }
}

/** Erster ausführbarer Schritt, der Eintragsdaten benötigt (0-basiert). */
export function firstDatasetStepIndex(flow: Flow): number {
  return flow.steps.findIndex((step) => !step.disabled && stepUsesDataset(step));
}

/** true, wenn mindestens ein aktiver Schritt Eintragsdaten benötigt. */
export function flowUsesDataset(flow: Flow): boolean {
  return firstDatasetStepIndex(flow) >= 0;
}
