import type { Step, ValueSource, FileSource } from '@shared/types';

/** Menschenlesbare Kurzbeschreibung eines Flow-Schritts für Listen */
export function describeStep(step: Step): string {
  const target = 'target' in step ? step.target : undefined;
  const t = target?.label ?? target?.textSnippet ?? '';
  switch (step.type) {
    case 'navigate':
      return `Öffne ${step.url}`;
    case 'click':
      return `Klick auf ${t || 'Element'}${step.isSubmit ? ' (Absenden!)' : ''}`;
    case 'type':
      return `${describeValue(step.source)} eingeben in ${t || 'Feld'}`;
    case 'press':
      return `Taste ${step.key}${t ? ` in ${t}` : ''}`;
    case 'upload':
      return `${describeFiles(step.source)} hochladen`;
    case 'select':
      return `${describeValue(step.source)} auswählen in ${t || 'Dropdown'}`;
    case 'check':
      return `${t || 'Checkbox'} ${step.checked ? 'aktivieren' : 'deaktivieren'}`;
    case 'waitFor':
      return `Warten auf ${t || 'Element'}`;
    case 'wait':
      return `${(step.ms / 1000).toLocaleString('de-DE')} s warten`;
    case 'captureUrl':
      return `Aktuelle URL speichern als „${step.resultKey}"`;
    case 'extractText':
      return `Text aus ${t || 'Element'} speichern als „${step.resultKey}"`;
    case 'assertText':
      return `Prüfen: ${t} enthält Text`;
    case 'expectNavigation':
      return 'Warten auf Seitenwechsel';
  }
}

export function describeValue(source: ValueSource): string {
  switch (source.kind) {
    case 'fixed':
      return `„${source.value.length > 30 ? source.value.slice(0, 30) + '…' : source.value}"`;
    case 'prompt':
      return `[Eingabe: ${source.promptLabel}]`;
    case 'datasetField': {
      const names: Record<string, string> = {
        title: 'Titel',
        description: 'Beschreibung',
        shortDescription: 'Kurzbeschreibung',
        tags: 'Tags',
      };
      const name = source.field.startsWith('custom:')
        ? source.field.slice(7)
        : names[source.field] ?? source.field;
      return `[${name}]`;
    }
  }
}

export function describeFiles(source: FileSource): string {
  switch (source.kind) {
    case 'datasetImages':
      return '[Bilder des Eintrags]';
    case 'datasetFiles':
      return '[Dateien des Eintrags]';
    case 'fixedFiles':
      return `${source.paths.length} feste Datei(en)`;
    case 'datasetImageRole': {
      const roles: Record<string, string> = {
        coverWide: 'Cover quer (4:3)',
        coverTall: 'Cover hochkant (3:4)',
        gallery: 'Galeriebilder',
        print: 'Druckfotos',
      };
      return `[${roles[source.role] ?? source.role} des Eintrags]`;
    }
    case 'datasetKind': {
      const kinds: Record<string, string> = {
        model: 'Modelle des Eintrags',
        gcode: 'Druckkonfigurationen des Eintrags',
        image: 'Bilder des Eintrags',
        other: 'Sonstige Dateien des Eintrags',
      };
      return `[${kinds[source.fileKind] ?? source.fileKind}]`;
    }
  }
}

export const STEP_TYPE_LABELS: Record<Step['type'], string> = {
  navigate: 'Navigation',
  click: 'Klick',
  type: 'Texteingabe',
  press: 'Tastendruck',
  upload: 'Datei-Upload',
  select: 'Dropdown',
  check: 'Checkbox',
  waitFor: 'Warten auf Element',
  wait: 'Warten (Zeit)',
  captureUrl: 'URL speichern',
  extractText: 'Text auslesen',
  assertText: 'Text prüfen',
  expectNavigation: 'Seitenwechsel',
};
