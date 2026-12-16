import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Dataset,
  DatasetFieldKey,
  DatasetFileKind,
  ElementRef,
  FileSource,
  Flow,
  PublishRun,
  RecorderEvent,
  RunStatus,
  Site,
  Step,
  StepType,
  ValueSource,
} from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Field, Modal, Spinner } from '../components';
import { describeStep, STEP_TYPE_LABELS } from '../stepUtils';
import { recorderEventsToSteps } from './recorderConvert';

/**
 * FlowEditor – zentraler Editor für einen Automatisierungs-Flow.
 * Die Datei enthält bewusst mehrere kleine interne Komponenten, damit die
 * komplexen Teilbereiche (Recorder, Schritte, Bearbeiten-Modal, Testlauf)
 * lesbar getrennt bleiben.
 */

const STEP_TYPES: StepType[] = [
  'navigate',
  'click',
  'type',
  'press',
  'upload',
  'select',
  'check',
  'waitFor',
  'wait',
  'captureUrl',
  'extractText',
  'assertText',
  'expectNavigation',
];

const STEP_TYPE_HINTS: Record<StepType, string> = {
  navigate: 'Eine URL direkt öffnen',
  click: 'Ein Element anklicken',
  type: 'Text in ein Feld eintragen',
  press: 'Eine Taste drücken',
  upload: 'Dateien in ein Upload-Feld legen',
  select: 'Eine Dropdown-Option wählen',
  check: 'Checkbox oder Radio setzen',
  waitFor: 'Auf ein Element warten',
  wait: 'Eine feste Zeit warten',
  captureUrl: 'Die aktuelle Adresse speichern',
  extractText: 'Text aus einem Element übernehmen',
  assertText: 'Prüfen, ob Text enthalten ist',
  expectNavigation: 'Auf einen Seitenwechsel warten',
};

const DATASET_FIELD_LABELS: Record<string, string> = {
  title: 'Titel',
  description: 'Beschreibung',
  shortDescription: 'Kurzbeschreibung',
  tags: 'Tags',
};

const PRESS_KEYS = ['Enter', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp', 'Space'];

const RECORDER_KIND_LABELS: Record<RecorderEvent['kind'], string> = {
  click: 'Klick',
  type: 'Texteingabe',
  press: 'Tastendruck',
  upload: 'Upload',
  navigate: 'Navigation',
  select: 'Auswahl',
  check: 'Checkbox',
};

const TARGET_EDITOR_TYPES: StepType[] = [
  'click',
  'type',
  'press',
  'upload',
  'select',
  'check',
  'waitFor',
  'extractText',
  'assertText',
];

const REQUIRED_TARGET_TYPES: StepType[] = [
  'click',
  'type',
  'upload',
  'select',
  'check',
  'waitFor',
  'extractText',
  'assertText',
];

const RECORDER_REVIEW_NOTE_PREFIX = 'ungesichtet';

const SUBMIT_BUTTON_TERMS = [
  'veröffentlichen',
  'publizieren',
  'submit',
  'hochladen',
  'upload',
  'posten',
  'create',
  'erstellen',
  'speichern',
  'fertig',
];

/* Kleine editorlokale Ergänzungen zum globalen Design-System. Die Präfixe
   vermeiden Kollisionen; die Hauptklassen kommen weiterhin aus styles.css. */
const FLOW_EDITOR_CSS = `
.fe-check-row, .fe-radio-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 7px 0;
  cursor: pointer;
  color: var(--text);
  font-size: 13px;
}
.fe-check-row input, .fe-radio-row input { margin-top: 2px; accent-color: var(--accent); }
.fe-check-row .fe-check-label, .fe-radio-row .fe-check-label { font-weight: 600; }
.fe-check-row .fe-check-hint, .fe-radio-row .fe-check-hint {
  display: block;
  margin-top: 2px;
  color: var(--text-faint);
  font-size: 12px;
  font-weight: 400;
}
.fe-rec-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--red);
  box-shadow: 0 0 0 rgba(241, 106, 106, 0.55);
  animation: fe-rec-pulse 1.35s infinite;
  flex-shrink: 0;
}
@keyframes fe-rec-pulse {
  0% { box-shadow: 0 0 0 0 rgba(241, 106, 106, 0.55); }
  70% { box-shadow: 0 0 0 11px rgba(241, 106, 106, 0); }
  100% { box-shadow: 0 0 0 0 rgba(241, 106, 106, 0); }
}
.fe-recording-banner {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 12px;
  border: 1px solid var(--red);
  background: var(--red-dim);
  border-radius: var(--radius-sm);
  margin-bottom: 12px;
}
.fe-step-type-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.fe-step-type-choice {
  text-align: left;
  border: 1px solid var(--border);
  background: var(--bg-overlay);
  color: var(--text);
  border-radius: var(--radius-sm);
  padding: 10px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 7px;
  font-family: inherit;
  transition: background 0.12s, border-color 0.12s;
}
.fe-step-type-choice:hover { background: var(--bg-hover); border-color: var(--border-strong); }
.fe-step-type-choice .step-type { align-self: flex-start; }
.fe-step-type-hint { color: var(--text-dim); font-size: 12px; }
.fe-target-ref {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 10px;
  background: var(--bg);
  margin-bottom: 8px;
}
.fe-picker-hint {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--accent);
  font-size: 12px;
  margin-top: 8px;
}
.fe-inline-note { font-size: 12px; margin-top: 7px; color: var(--text-faint); }
.fe-step-flags { display: flex; gap: 4px; flex-shrink: 0; }
.fe-log-meta { color: var(--text-faint); margin-right: 7px; }
.fe-radio-group {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 4px 10px;
  background: var(--bg);
}
.fe-radio-caption {
  padding: 8px 0 2px;
  color: var(--text-faint);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.fe-test-header { cursor: pointer; user-select: none; }
.fe-captured-value { overflow-wrap: anywhere; }
.step-item { flex-wrap: wrap; }
.step-desc { min-width: 160px; flex-basis: 240px; }
.step-actions { flex-wrap: wrap; justify-content: flex-end; flex-shrink: 1; margin-left: auto; }
.fe-step-selection-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg-raised);
  margin-bottom: 8px;
}
.fe-select-all {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--text-dim);
  font-size: 13px;
  cursor: pointer;
  user-select: none;
}
.fe-select-all:hover { color: var(--text); }
.fe-select-all input, .fe-step-checkbox {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--accent);
  flex-shrink: 0;
  cursor: pointer;
}
.fe-select-all input:disabled, .fe-step-checkbox:disabled { cursor: not-allowed; }
.fe-step-selection-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-left: auto;
}
.fe-step-selection-count {
  color: var(--accent);
  font-weight: 700;
  font-size: 12px;
  margin-right: 4px;
  white-space: nowrap;
}
.step-item.fe-step-selected {
  border-color: var(--accent);
  background: var(--bg-overlay);
}
`;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function cloneStep(step: Step): Step {
  return JSON.parse(JSON.stringify(step)) as Step;
}

function emptyElementRef(): ElementRef {
  return { strategies: [] };
}

function targetOf(step: Step): ElementRef | undefined {
  return 'target' in step ? step.target : undefined;
}

function withTarget(step: Step, target: ElementRef): Step {
  // Nicht über `in` prüfen: Bei `press` ist target optional und fehlt dann oft
  // komplett als Objekt-Eigenschaft, darf aber natürlich trotzdem ergänzt werden.
  if (!TARGET_EDITOR_TYPES.includes(step.type)) return step;
  return { ...step, target } as Step;
}

function hasUsableTarget(target: ElementRef | undefined): target is ElementRef {
  return !!target && target.strategies.length > 0;
}

function stepTypeClass(type: StepType): string {
  // `select` kollidiert mit der globalen Formularklasse `.select` (width: 100%).
  // Die Farbvarianten wie `.step-type.upload` und `.step-type.waitfor` bleiben erhalten.
  const variant = type === 'select' ? 'type-select' : type.toLowerCase();
  return `step-type ${variant}`;
}

function splitRecorderReviewNote(note: string | undefined): { needsReview: boolean; visibleNote?: string } {
  if (!note) return { needsReview: false };
  if (note === RECORDER_REVIEW_NOTE_PREFIX) return { needsReview: true };
  if (!note.startsWith(`${RECORDER_REVIEW_NOTE_PREFIX}:`)) {
    return { needsReview: false, visibleNote: note };
  }
  const visibleNote = note.slice(RECORDER_REVIEW_NOTE_PREFIX.length + 1).trim();
  return { needsReview: true, visibleNote: visibleNote || undefined };
}

function withRecorderReviewMarker(step: Step): Step {
  if (step.type !== 'type' && step.type !== 'upload') return step;
  const parsed = splitRecorderReviewNote(step.note);
  const existingNote = (parsed.needsReview ? parsed.visibleNote : step.note)?.trim();
  return {
    ...step,
    note: existingNote ? `${RECORDER_REVIEW_NOTE_PREFIX}: ${existingNote}` : RECORDER_REVIEW_NOTE_PREFIX,
  } as Step;
}

function withoutRecorderReviewMarker(step: Step): Step {
  const parsed = splitRecorderReviewNote(step.note);
  if (!parsed.needsReview) return step;
  const next = { ...step } as Step;
  if (parsed.visibleNote) next.note = parsed.visibleNote;
  else delete next.note;
  return next;
}

function looksLikeSubmitClick(step: Extract<Step, { type: 'click' }>): boolean {
  const strategyText = step.target.strategies
    .filter((strategy) => strategy.kind === 'text' || strategy.kind === 'label' || strategy.kind === 'role')
    .map((strategy) => strategy.value);
  const haystack = [step.target.label, step.target.textSnippet, ...strategyText]
    .filter((part): part is string => !!part)
    .join(' ')
    .toLowerCase();
  return SUBMIT_BUTTON_TERMS.some((term) => haystack.includes(term));
}

function prepareRecordedSteps(recordedSteps: Step[]): { steps: Step[]; submitMarked: boolean } {
  const steps = [...recordedSteps];
  let submitMarked = false;

  // Nur der letzte Klick ist als Absenden-Kandidat relevant; bei einem Nicht-Treffer
  // wird nicht weiter rückwärts gesucht.
  for (let index = steps.length - 1; index >= 0; index--) {
    const candidate = steps[index];
    if (candidate.type !== 'click') continue;
    if (looksLikeSubmitClick(candidate)) {
      steps[index] = { ...candidate, isSubmit: true };
      submitMarked = true;
    }
    break;
  }

  return { steps: steps.map(withRecorderReviewMarker), submitMarked };
}

function formatSecondsInput(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return '';
  return (ms / 1000).toLocaleString('de-DE', { maximumFractionDigits: 3 });
}

function parseSecondsInput(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.replace(',', '.');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return Number.NaN;
  return Math.max(0, Math.round(Number(normalized) * 1000));
}

function createDefaultStep(type: StepType, startUrl: string): Step {
  const id = crypto.randomUUID();
  switch (type) {
    case 'navigate':
      return { id, type, url: startUrl };
    case 'click':
      return { id, type, target: emptyElementRef(), isSubmit: false };
    case 'type':
      return {
        id,
        type,
        target: emptyElementRef(),
        source: { kind: 'datasetField', field: 'title' },
        clearFirst: true,
      };
    case 'press':
      return { id, type, key: 'Enter' };
    case 'upload':
      return { id, type, target: emptyElementRef(), source: { kind: 'datasetKind', fileKind: 'model' } };
    case 'select':
      return { id, type, target: emptyElementRef(), source: { kind: 'fixed', value: '' } };
    case 'check':
      return { id, type, target: emptyElementRef(), checked: true };
    case 'waitFor':
      return { id, type, target: emptyElementRef(), timeoutMs: 10_000 };
    case 'wait':
      return { id, type, ms: 1000 };
    case 'captureUrl':
      return { id, type, resultKey: 'resultUrl' };
    case 'extractText':
      return { id, type, target: emptyElementRef(), resultKey: 'resultText' };
    case 'assertText':
      return {
        id,
        type,
        target: emptyElementRef(),
        source: { kind: 'datasetField', field: 'title' },
      };
    case 'expectNavigation':
      return { id, type, timeoutMs: 15_000 };
  }
}

function validateStep(step: Step): string | null {
  if (REQUIRED_TARGET_TYPES.includes(step.type) && !hasUsableTarget(targetOf(step))) {
    return 'Bitte wähle für diesen Schritt zuerst ein Zielelement mit dem Picker aus.';
  }
  if (step.type === 'navigate' && !step.url.trim()) return 'Die Navigations-URL darf nicht leer sein.';
  if (step.type === 'wait' && (!Number.isFinite(step.ms) || step.ms < 0)) {
    return 'Die Wartezeit muss 0 oder größer sein.';
  }
  if (
    (step.type === 'waitFor' || step.type === 'expectNavigation') &&
    step.timeoutMs !== undefined &&
    (!Number.isFinite(step.timeoutMs) || step.timeoutMs < 0)
  ) {
    return 'Das Zeitlimit muss 0 oder größer sein.';
  }
  if ((step.type === 'captureUrl' || step.type === 'extractText') && !step.resultKey.trim()) {
    return 'Der Name für das gespeicherte Ergebnis darf nicht leer sein.';
  }
  if (step.type === 'press' && !step.key.trim()) return 'Bitte wähle eine Taste aus.';
  if (step.type === 'assertText' && step.source.kind === 'prompt') {
    return 'Nutzereingaben werden für Textprüfungen nicht unterstützt. Bitte wähle ein Formularfeld oder einen festen Text.';
  }
  if ((step.type === 'type' || step.type === 'select') && step.source.kind === 'prompt' && !step.source.promptLabel.trim()) {
    return 'Die Beschriftung der Eingabeaufforderung darf nicht leer sein.';
  }
  return null;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('de-DE', { hour12: false });
}

function targetName(target: ElementRef | undefined): string {
  if (!target) return '';
  return target.label || target.textSnippet || target.strategies[0]?.value || target.tagName || '';
}

function describeRecorderEvent(ev: RecorderEvent): string {
  const t = targetName(ev.target);
  switch (ev.kind) {
    case 'navigate':
      return `Navigation zu ${ev.url ?? '(unbekannte URL)'}`;
    case 'click':
      return `Klick auf ${t || 'Element'}`;
    case 'type':
      return `Texteingabe in ${t || 'Feld'}: „${ev.value ?? ''}"`;
    case 'press':
      return `Taste ${ev.key ?? '?'}${t ? ` in ${t}` : ''}`;
    case 'upload':
      return `Upload über ${t || 'Dateifeld'}`;
    case 'select':
      return `Auswahl „${ev.value ?? ''}" in ${t || 'Dropdown'}`;
    case 'check':
      return `${t || 'Checkbox'} ${ev.value === 'true' ? 'aktiviert' : 'deaktiviert'}`;
  }
}

function runStatusMeta(status: RunStatus): { label: string; color?: 'green' | 'red' | 'amber' | 'blue' } {
  switch (status) {
    case 'pending':
      return { label: 'Wartet', color: 'blue' };
    case 'running':
      return { label: 'Läuft', color: 'amber' };
    case 'waiting_user':
      return { label: 'Wartet auf Eingabe', color: 'amber' };
    case 'success':
      return { label: 'Erfolgreich', color: 'green' };
    case 'error':
      return { label: 'Fehler', color: 'red' };
    case 'aborted':
      return { label: 'Abgebrochen' };
  }
}

function isActiveRun(run: PublishRun | null): boolean {
  return !!run && (run.status === 'pending' || run.status === 'running' || run.status === 'waiting_user');
}

function CheckRow(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label className="fe-check-row">
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span>
        <span className="fe-check-label">{props.label}</span>
        {props.hint && <span className="fe-check-hint">{props.hint}</span>}
      </span>
    </label>
  );
}

function RadioRow(props: {
  name: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="fe-radio-row">
      <input type="radio" name={props.name} checked={props.checked} onChange={props.onChange} />
      <span>
        <span className="fe-check-label">{props.label}</span>
        {props.hint && <span className="fe-check-hint">{props.hint}</span>}
      </span>
    </label>
  );
}

function SecondsInput(props: {
  valueMs: number | undefined;
  allowEmpty?: boolean;
  placeholder?: string;
  onChange: (ms: number | undefined) => void;
}) {
  const allowEmpty = props.allowEmpty ?? false;
  const [text, setText] = useState(() => formatSecondsInput(props.valueMs));
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (focused) return;
    // Bei einer ungültigen Eingabe steht intern NaN. Den gerade eingegebenen
    // Text dann nicht wegformatieren, damit der Nutzer ihn korrigieren kann.
    if (props.valueMs !== undefined && Number.isNaN(props.valueMs)) return;
    setText(formatSecondsInput(props.valueMs));
    setInvalid(false);
  }, [props.valueMs, focused]);

  return (
    <>
      <input
        className="input"
        type="text"
        inputMode="decimal"
        value={text}
        placeholder={props.placeholder}
        style={invalid ? { borderColor: 'var(--red)' } : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const nextText = e.target.value;
          setText(nextText);
          const parsed = parseSecondsInput(nextText);

          if (parsed === undefined) {
            setInvalid(!allowEmpty);
            props.onChange(allowEmpty ? undefined : Number.NaN);
            return;
          }
          if (Number.isNaN(parsed)) {
            setInvalid(true);
            props.onChange(Number.NaN);
            return;
          }
          setInvalid(false);
          props.onChange(parsed);
        }}
      />
      {invalid && (
        <div className="fe-inline-note" style={{ color: 'var(--red)' }}>
          Bitte eine gültige Zahl in Sekunden eingeben, z. B. 1,5.
        </div>
      )}
    </>
  );
}

function Notice(props: { kind: 'success' | 'warning' | 'info'; children: React.ReactNode }) {
  const color = props.kind === 'success' ? 'var(--green)' : props.kind === 'warning' ? 'var(--amber)' : 'var(--accent)';
  const bg = props.kind === 'success' ? 'var(--green-dim)' : props.kind === 'warning' ? 'var(--amber-dim)' : 'var(--accent-dim)';
  return (
    <div
      className="card"
      style={{ borderColor: color, background: bg, padding: '10px 12px', marginBottom: 12 }}
    >
      {props.children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Wert- und Dateiquellen-Editoren
// ---------------------------------------------------------------------------

function DatasetFieldSourceEditor(props: {
  source: Extract<ValueSource, { kind: 'datasetField' }>;
  onChange: (source: ValueSource) => void;
}) {
  const { source } = props;
  const standardFields = ['title', 'description', 'shortDescription', 'tags'];
  const extraField = standardFields.includes(source.field) ? null : source.field;
  const transform = source.transform ?? {};

  const updateTransform = (patch: Partial<NonNullable<typeof source.transform>>) => {
    props.onChange({
      ...source,
      transform: { ...transform, ...patch },
    });
  };

  return (
    <div className="mt-8">
      <Field label="Formularfeld">
        <select
          className="select"
          value={source.field}
          onChange={(e) => props.onChange({ ...source, field: e.target.value as DatasetFieldKey })}
        >
          <option value="title">{DATASET_FIELD_LABELS.title}</option>
          <option value="description">{DATASET_FIELD_LABELS.description}</option>
          <option value="shortDescription">{DATASET_FIELD_LABELS.shortDescription}</option>
          <option value="tags">{DATASET_FIELD_LABELS.tags}</option>
          {extraField && <option value={extraField}>{extraField.replace(/^custom:/, 'Eigenes Feld: ')}</option>}
        </select>
        {extraField && extraField.startsWith('custom:') && (
          <div className="fe-inline-note">
            Eigenes Feld, z. B. custom:Material — muss zum Feld im Formular passen.
          </div>
        )}
      </Field>

      {source.field === 'tags' && (
        <>
          <CheckRow
            checked={transform.hashtagPrefix ?? false}
            onChange={(checked) => updateTransform({ hashtagPrefix: checked })}
            label="# vor Tags setzen"
            hint="Aus „druck“ wird beispielsweise „#druck“."
          />
          <Field label="Tag-Einfügemodus">
            <select
              className="select"
              value={transform.tagMode ?? 'comma'}
              onChange={(e) => updateTransform({ tagMode: e.target.value as 'comma' | 'enter' | 'space' })}
            >
              <option value="comma">Kommagetrennt in einem Text</option>
              <option value="enter">Einzeln mit Enter bestätigen</option>
              <option value="space">Mit Leerzeichen trennen</option>
            </select>
          </Field>
        </>
      )}
    </div>
  );
}

function ValueSourceEditor(props: {
  source: ValueSource;
  onChange: (source: ValueSource) => void;
  allowPrompt?: boolean;
  multilineFixed?: boolean;
}) {
  const { source } = props;
  const allowPrompt = props.allowPrompt ?? true;
  const multilineFixed = props.multilineFixed ?? true;

  const switchKind = (kind: ValueSource['kind']) => {
    if (kind === source.kind) return;
    if (kind === 'datasetField') {
      props.onChange({ kind: 'datasetField', field: 'title', transform: { tagMode: 'comma' } });
    } else if (kind === 'fixed') {
      props.onChange({ kind: 'fixed', value: '' });
    } else {
      props.onChange({ kind: 'prompt', promptLabel: 'Wert eingeben' });
    }
  };

  return (
    <div>
      <div className="fe-radio-group">
        <RadioRow
          name="value-source"
          checked={source.kind === 'datasetField'}
          onChange={() => switchKind('datasetField')}
          label="Formularfeld"
          hint="Der Wert kommt beim Ausführen aus dem gewählten Eintrag."
        />
        <RadioRow
          name="value-source"
          checked={source.kind === 'fixed'}
          onChange={() => switchKind('fixed')}
          label="Fester Text"
          hint="Dieser Text wird bei jedem Lauf unverändert eingetragen."
        />
        {allowPrompt && (
          <RadioRow
            name="value-source"
            checked={source.kind === 'prompt'}
            onChange={() => switchKind('prompt')}
            label="Nutzereingabe"
            hint="Während des Laufs erscheint eine Eingabeaufforderung."
          />
        )}
      </div>

      {source.kind === 'datasetField' && <DatasetFieldSourceEditor source={source} onChange={props.onChange} />}

      {source.kind === 'fixed' && (
        <div className="mt-8">
          <Field label="Fester Text">
            {multilineFixed ? (
              <textarea
                className="textarea"
                value={source.value}
                onChange={(e) => props.onChange({ ...source, value: e.target.value })}
                placeholder="Text, der eingetragen oder ausgewählt werden soll"
              />
            ) : (
              <input
                className="input"
                value={source.value}
                onChange={(e) => props.onChange({ ...source, value: e.target.value })}
                placeholder="Text, der eingetragen oder ausgewählt werden soll"
              />
            )}
          </Field>
        </div>
      )}

      {source.kind === 'prompt' && allowPrompt && (
        <div className="mt-8">
          <Field label="Beschriftung der Eingabeaufforderung">
            <input
              className="input"
              value={source.promptLabel}
              onChange={(e) => props.onChange({ ...source, promptLabel: e.target.value })}
              placeholder="z. B. Angebotspreis eingeben"
            />
          </Field>
        </div>
      )}

      {source.kind === 'prompt' && !allowPrompt && (
        <div className="fe-inline-note" style={{ color: 'var(--amber)' }}>
          Nutzereingaben werden für diesen Schritt nicht unterstützt. Bitte wähle oben eine andere Wertquelle.
        </div>
      )}
    </div>
  );
}

/** Gezielte Dateiquellen nach Dateiart des Eintrags */
const DATASET_KIND_OPTIONS: { fileKind: DatasetFileKind; label: string; hint: string }[] = [
  {
    fileKind: 'model',
    label: 'Modelle des Eintrags',
    hint: 'Reine 3D-Modelle wie STL, OBJ oder STEP — ohne Slicer-Einstellungen.',
  },
  {
    fileKind: 'gcode',
    label: 'Druckkonfigurationen des Eintrags',
    hint: 'Slicer-Projektdateien wie 3MF mit Druckeinstellungen.',
  },
  {
    fileKind: 'image',
    label: 'Bilder des Eintrags',
    hint: 'Alle Bilddateien des Eintrags, z. B. Fotos, Renderings oder Titelbilder.',
  },
  {
    fileKind: 'other',
    label: 'Sonstige Dateien',
    hint: 'Alle Dateien, die weder Bild, Modell noch Druckkonfiguration sind.',
  },
];

function FileSourceEditor(props: {
  source: FileSource;
  onChange: (source: FileSource) => void;
}) {
  const { source } = props;
  return (
    <div className="fe-radio-group">
      <div className="fe-radio-caption">Nach Dateiart des Eintrags</div>
      {DATASET_KIND_OPTIONS.map((option) => (
        <RadioRow
          key={option.fileKind}
          name="file-source"
          checked={source.kind === 'datasetKind' && source.fileKind === option.fileKind}
          onChange={() => props.onChange({ kind: 'datasetKind', fileKind: option.fileKind })}
          label={option.label}
          hint={option.hint}
        />
      ))}

      <div className="fe-radio-caption">Bilder nach Rolle (im Eintrag zugeordnet)</div>
      {([
        { role: 'coverWide', label: 'Cover quer (4:3)', hint: 'Titelbild im Querformat, z. B. für die Web-Ansicht.' },
        { role: 'coverTall', label: 'Cover hochkant (3:4)', hint: 'Titelbild im Hochformat, z. B. für die App-Ansicht.' },
        { role: 'gallery', label: 'Galeriebilder', hint: 'Alle als Galerie zugeordneten Bilder des Eintrags.' },
        { role: 'print', label: 'Druckfotos', hint: 'Fotos vom echten Druck — wirken auf Plattformen am vertrauensvollsten.' },
      ] as const).map((option) => (
        <RadioRow
          key={option.role}
          name="file-source"
          checked={source.kind === 'datasetImageRole' && source.role === option.role}
          onChange={() => props.onChange({ kind: 'datasetImageRole', role: option.role })}
          label={option.label}
          hint={option.hint}
        />
      ))}

      <div className="fe-radio-caption">Ältere Quellen (Kompatibilität)</div>
      <RadioRow
        name="file-source"
        checked={source.kind === 'datasetImages'}
        onChange={() => props.onChange({ kind: 'datasetImages' })}
        label="Alle Bilder"
        hint="Ältere Quelle — lädt alle Bilddateien hoch, genau wie „Bilder des Eintrags“. Bestehende Abläufe funktionieren unverändert weiter."
      />
      <RadioRow
        name="file-source"
        checked={source.kind === 'datasetFiles'}
        onChange={() => props.onChange({ kind: 'datasetFiles' })}
        label="Alle Nicht-Bilder (veraltet)"
        hint="Modelle, Druckkonfigurationen und Sonstiges gemischt in einem Upload. Für neue Schritte bitte eine gezielte Quelle oben wählen."
      />

      {source.kind === 'fixedFiles' && (
        <div className="fe-inline-note" style={{ color: 'var(--amber)', padding: '0 0 6px' }}>
          Aktuell sind {source.paths.length} feste Datei{source.paths.length === 1 ? '' : 'en'} hinterlegt.
          Die Auswahl oben ersetzt diese Quelle.
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Schritt bearbeiten
// ---------------------------------------------------------------------------

function StepEditModal(props: {
  step: Step;
  isNew: boolean;
  siteId: string;
  startUrl: string;
  onClose: () => void;
  onSave: (step: Step) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<Step>(() => cloneStep(props.step));
  const [pickerBusy, setPickerBusy] = useState(false);
  const pickerBusyRef = useRef(false);
  const [pickerMessage, setPickerMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const patchDraft = (patch: Record<string, unknown>) => {
    setDraft((prev) => ({ ...prev, ...patch }) as Step);
  };

  const supportsTarget = TARGET_EDITOR_TYPES.includes(draft.type);
  const target = targetOf(draft);
  const missingRequiredTarget =
    REQUIRED_TARGET_TYPES.includes(draft.type) && !hasUsableTarget(target);

  const pickTarget = async () => {
    if (pickerBusyRef.current) return;
    pickerBusyRef.current = true;
    setPickerBusy(true);
    setPickerMessage(null);
    setLocalError(null);
    try {
      const ref = await window.multifile.pickElement(props.siteId, props.startUrl);
      if (ref && ref.strategies.length > 0) {
        setDraft((prev) => withTarget(prev, ref));
        setPickerMessage('Element übernommen.');
      } else if (ref) {
        setPickerMessage('Das gewählte Element lieferte keine verwertbaren Wiedererkennungs-Strategien.');
      } else {
        setPickerMessage('Keine Auswahl getroffen – der Picker wurde abgebrochen oder ist abgelaufen.');
      }
    } catch (err) {
      setPickerMessage(`Picker fehlgeschlagen: ${errorText(err)}`);
    } finally {
      pickerBusyRef.current = false;
      setPickerBusy(false);
    }
  };

  const save = async () => {
    if (savingRef.current) return;
    const validation = validateStep(draft);
    if (validation) {
      setLocalError(validation);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setLocalError(null);
    try {
      const ok = await props.onSave(draft);
      if (ok) {
        props.onClose();
      } else {
        setLocalError('Der Schritt konnte nicht gespeichert werden. Bitte versuche es erneut.');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`${props.isNew ? 'Neuer Schritt' : 'Schritt bearbeiten'}: ${STEP_TYPE_LABELS[draft.type]}`}
      onClose={props.onClose}
      wide
      closable={!saving}
      footer={
        <>
          <button className="btn ghost" onClick={props.onClose} disabled={saving}>
            Abbrechen
          </button>
          <button className="btn primary" onClick={() => void save()} disabled={saving}>
            {saving ? (
              <>
                <Spinner /> Speichern…
              </>
            ) : (
              'Schritt speichern'
            )}
          </button>
        </>
      }
    >
      {localError && <ErrorBox message={localError} onClose={() => setLocalError(null)} />}

      {supportsTarget && (
        <Field
          label="Zielelement"
          hint="Ein Browser-Fenster mit der Seite öffnet sich (ggf. im Hintergrund — Taskleiste prüfen). Klicke dort direkt auf das gewünschte Element. ESC im Browser bricht ab."
        >
          {hasUsableTarget(target) ? (
            <>
              <div className="fe-target-ref">
                <div className="flex-between gap-8 wrap">
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>
                      {target.label || target.textSnippet || 'Element ohne Beschriftung'}
                    </div>
                    <div className="faint mono mt-8">
                      {(target.tagName ?? 'element').toLowerCase()}
                      {target.frameChain && target.frameChain.length > 0 ? ' · im Frame' : ''}
                    </div>
                    {target.strategies[0] && (
                      <div className="faint mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {target.strategies[0].kind}: {target.strategies[0].value}
                      </div>
                    )}
                  </div>
                  <Badge color="blue">{target.strategies.length} Strategien</Badge>
                </div>
              </div>
              <div className="flex gap-8 wrap">
                <button className="btn" onClick={() => void pickTarget()} disabled={pickerBusy}>
                  Element neu wählen (Picker)
                </button>
                {draft.type === 'press' && (
                  <button className="btn ghost" onClick={() => patchDraft({ target: undefined })} disabled={pickerBusy}>
                    Ziel entfernen (global drücken)
                  </button>
                )}
              </div>
            </>
          ) : (
            <button className="btn" onClick={() => void pickTarget()} disabled={pickerBusy}>
              Element wählen (Picker)
            </button>
          )}

          {pickerBusy && (
            <div className="fe-picker-hint">
              <Spinner />
              <span>Klicke im Browser auf das gewünschte Element (ESC = Abbrechen)</span>
            </div>
          )}
          {pickerMessage && !pickerBusy && <div className="fe-inline-note">{pickerMessage}</div>}
          {missingRequiredTarget && !pickerMessage && (
            <div className="fe-inline-note" style={{ color: 'var(--amber)' }}>
              Dieser Schritt benötigt ein Zielelement, bevor er gespeichert werden kann.
            </div>
          )}
        </Field>
      )}

      {draft.type === 'navigate' && (
        <Field label="URL">
          <input
            className="input mono"
            value={draft.url}
            onChange={(e) => patchDraft({ url: e.target.value })}
            placeholder="https://…"
          />
        </Field>
      )}

      {draft.type === 'click' && (
        <Field label="Klick-Verhalten">
          <CheckRow
            checked={draft.isSubmit ?? false}
            onChange={(checked) => patchDraft({ isSubmit: checked })}
            label="Das ist der finale Absenden-Button"
            hint="Wenn Auto-Submit deaktiviert ist, wartet der Ablauf an dieser Stelle auf deine Entscheidung."
          />
        </Field>
      )}

      {(draft.type === 'type' || draft.type === 'select' || draft.type === 'assertText') && (
        <Field
          label={draft.type === 'assertText' ? 'Erwarteter Text' : 'Wertquelle'}
          hint={draft.type === 'select' ? 'Der Wert wird zuerst als sichtbare Option und dann als technischer Wert versucht.' : undefined}
        >
          <ValueSourceEditor
            source={draft.source}
            onChange={(source) => patchDraft({ source })}
            allowPrompt={draft.type !== 'assertText'}
            multilineFixed={draft.type === 'type'}
          />
        </Field>
      )}

      {draft.type === 'type' && (
        <CheckRow
          checked={draft.clearFirst ?? true}
          onChange={(checked) => patchDraft({ clearFirst: checked })}
          label="Vorhandenen Inhalt zuerst löschen"
          hint="Empfohlen bei Titel-, Beschreibungs- und Tag-Feldern."
        />
      )}

      {draft.type === 'press' && (
        <Field label="Taste" hint="Ohne Zielelement wird die Taste global auf der aktuellen Seite gedrückt.">
          <select className="select" value={draft.key} onChange={(e) => patchDraft({ key: e.target.value })}>
            {PRESS_KEYS.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
            {!PRESS_KEYS.includes(draft.key) && <option value={draft.key}>{draft.key}</option>}
          </select>
        </Field>
      )}

      {draft.type === 'upload' && (
        <>
          <Field label="Dateiquelle">
            <FileSourceEditor source={draft.source} onChange={(source) => patchDraft({ source })} />
          </Field>
          <Field
            label="Slot-Name (optional)"
            hint="Damit weißt du später, welcher Upload wohin gehört — und er erscheint so im Verlauf."
          >
            <input
              className="input"
              value={draft.slotName ?? ''}
              onChange={(e) => {
                const value = e.target.value;
                patchDraft({ slotName: value.trim() ? value : undefined });
              }}
              placeholder="z. B. STL-Upload, 3MF-Upload, Coverbild"
            />
          </Field>
        </>
      )}

      {draft.type === 'check' && (
        <Field label="Zustand">
          <CheckRow
            checked={draft.checked}
            onChange={(checked) => patchDraft({ checked })}
            label="Checkbox aktivieren"
            hint="Ausgeschaltet bedeutet: Die Checkbox wird beim Lauf explizit deaktiviert."
          />
        </Field>
      )}

      {draft.type === 'wait' && (
        <Field label="Wartezeit (Sekunden)" hint="Kommazahlen sind erlaubt, z. B. 1,5.">
          <SecondsInput valueMs={draft.ms} onChange={(ms) => patchDraft({ ms: ms ?? Number.NaN })} />
        </Field>
      )}

      {draft.type === 'waitFor' && (
        <Field label="Zeitlimit (Sekunden, optional)" hint="Kommazahlen sind erlaubt, z. B. 1,5. Leer lassen für den Standard.">
          <SecondsInput
            valueMs={draft.timeoutMs}
            allowEmpty
            onChange={(ms) => patchDraft({ timeoutMs: ms })}
            placeholder="Standard: doppeltes Schritt-Timeout"
          />
        </Field>
      )}

      {draft.type === 'expectNavigation' && (
        <Field label="Zeitlimit (Sekunden, optional)" hint="Kommazahlen sind erlaubt, z. B. 1,5. Leer lassen für den Standard.">
          <SecondsInput
            valueMs={draft.timeoutMs}
            allowEmpty
            onChange={(ms) => patchDraft({ timeoutMs: ms })}
            placeholder="15"
          />
        </Field>
      )}

      {(draft.type === 'captureUrl' || draft.type === 'extractText') && (
        <Field
          label="Name für das gespeicherte Ergebnis"
          hint="Unter diesem Namen siehst du den Wert später im Verlauf, z. B. den Link zum veröffentlichten Modell. Üblich: resultUrl"
        >
          <input
            className="input mono"
            value={draft.resultKey}
            onChange={(e) => patchDraft({ resultKey: e.target.value })}
            placeholder="resultUrl"
          />
        </Field>
      )}

      <hr className="divider" />

      <Field label="Notiz">
        <textarea
          className="textarea"
          value={draft.note ?? ''}
          onChange={(e) => patchDraft({ note: e.target.value })}
          placeholder="Optional: Was macht dieser Schritt? Worauf muss man achten?"
          style={{ minHeight: 64 }}
        />
      </Field>

      <CheckRow
        checked={draft.optional ?? false}
        onChange={(checked) => patchDraft({ optional: checked })}
        label="Bei Fehler überspringen"
        hint="Optionale Schritte brechen den Lauf nicht ab, wenn sie fehlschlagen."
      />
      <CheckRow
        checked={draft.disabled ?? false}
        onChange={(checked) => patchDraft({ disabled: checked })}
        label="Schritt deaktivieren"
        hint="Deaktivierte Schritte bleiben im Ablauf erhalten, werden aber beim Ausführen übersprungen."
      />
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Schrittliste
// ---------------------------------------------------------------------------

function describeStepForDisplay(step: Step): string {
  const base = describeStep(step);
  // Bei Upload-Schritten den Slot-Namen anhängen, damit man in der Liste sofort
  // sieht, welcher Upload wohin gehört (z. B. STL- vs. 3MF-Box).
  if (step.type === 'upload' && step.slotName?.trim()) {
    return `${base} — Slot „${step.slotName.trim()}“`;
  }
  return base;
}

function SelectAllCheckbox(props: {
  checked: boolean;
  indeterminate: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = props.indeterminate;
  }, [props.indeterminate]);

  return (
    <input
      ref={inputRef}
      type="checkbox"
      checked={props.checked}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.checked)}
      aria-label="Alle Schritte auswählen"
    />
  );
}

function StepList(props: {
  steps: Step[];
  busy: boolean;
  selectedStepIds: ReadonlySet<string>;
  onToggleSelected: (stepId: string, selected: boolean) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onMoveSelected: (delta: -1 | 1) => void;
  onDeleteSelected: () => void;
  onEdit: (index: number) => void;
  onDuplicate: (index: number) => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onToggleDisabled: (index: number) => void;
  onDelete: (stepId: string) => void;
  onAdd: () => void;
}) {
  if (props.steps.length === 0) {
    return (
      <EmptyState
        icon="↯"
        title="Noch keine Schritte"
        text="Zeichne den Ablauf einmal im Browser auf oder füge manuell den ersten Schritt hinzu. Sobald Schritte vorhanden sind, kannst du unten einen Testlauf starten."
        action={
          <button className="btn primary" onClick={props.onAdd}>
            + Schritt
          </button>
        }
      />
    );
  }

  const selectedCount = props.steps.reduce(
    (count, step) => count + (props.selectedStepIds.has(step.id) ? 1 : 0),
    0,
  );
  const allSelected = props.steps.length > 0 && selectedCount === props.steps.length;
  const partiallySelected = selectedCount > 0 && !allSelected;
  const canMoveSelectedUp = props.steps.some(
    (step, index) =>
      index > 0 && props.selectedStepIds.has(step.id) && !props.selectedStepIds.has(props.steps[index - 1].id),
  );
  const canMoveSelectedDown = props.steps.some(
    (step, index) =>
      index < props.steps.length - 1 &&
      props.selectedStepIds.has(step.id) &&
      !props.selectedStepIds.has(props.steps[index + 1].id),
  );

  return (
    <div>
      <div className="fe-step-selection-bar">
        <label className="fe-select-all">
          <SelectAllCheckbox
            checked={allSelected}
            indeterminate={partiallySelected}
            onChange={(checked) => (checked ? props.onSelectAll() : props.onClearSelection())}
          />
          <span>Alle auswählen</span>
        </label>

        {selectedCount > 0 && (
          <div className="fe-step-selection-actions">
            <span className="fe-step-selection-count">{selectedCount} ausgewählt</span>
            <button
              className="btn ghost small"
              onClick={() => props.onMoveSelected(-1)}
              disabled={props.busy || !canMoveSelectedUp}
              title="Ausgewählte Schritte nach oben verschieben"
              aria-label="Ausgewählte Schritte nach oben verschieben"
            >
              ↑
            </button>
            <button
              className="btn ghost small"
              onClick={() => props.onMoveSelected(1)}
              disabled={props.busy || !canMoveSelectedDown}
              title="Ausgewählte Schritte nach unten verschieben"
              aria-label="Ausgewählte Schritte nach unten verschieben"
            >
              ↓
            </button>
            <button className="btn danger small" onClick={props.onDeleteSelected} disabled={props.busy}>
              Löschen
            </button>
            <button className="btn ghost small" onClick={props.onClearSelection}>
              Auswahl aufheben
            </button>
          </div>
        )}
      </div>

      <div className="step-list">
        {props.steps.map((step, index) => {
          const desc = describeStepForDisplay(step);
          const reviewNote = splitRecorderReviewNote(step.note);
          const visibleNote = reviewNote.visibleNote;
          const reviewTitle =
            step.type === 'upload'
              ? 'Aus der Aufnahme übernommen — prüfe, ob die Dateiquelle passt.'
              : 'Fester Text — soll hier stattdessen ein Formularfeld verwendet werden?';
          const isSelected = props.selectedStepIds.has(step.id);
          return (
            <div
              key={step.id}
              className={`step-item${step.disabled ? ' disabled' : ''}${isSelected ? ' fe-step-selected' : ''}`}
            >
              <input
                className="fe-step-checkbox"
                type="checkbox"
                checked={isSelected}
                onChange={(e) => props.onToggleSelected(step.id, e.target.checked)}
                title="Schritt auswählen"
                aria-label={`Schritt ${index + 1} auswählen`}
              />
              <div className="step-num">{index + 1}</div>
              <div className={stepTypeClass(step.type)}>{STEP_TYPE_LABELS[step.type]}</div>
              <div className="step-desc" title={`${desc}${visibleNote ? ` — ${visibleNote}` : ''}`}>
                {desc}
                {visibleNote && <span className="faint"> · {visibleNote}</span>}
              </div>
              <div className="fe-step-flags">
                {reviewNote.needsReview && (
                  <span title={reviewTitle}>
                    <Badge color="amber">prüfen</Badge>
                  </span>
                )}
                {step.optional && <Badge color="amber">optional</Badge>}
                {step.type === 'click' && step.isSubmit && <Badge color="red">Absenden</Badge>}
                {step.disabled && <Badge>deaktiviert</Badge>}
              </div>
              <div className="step-actions">
                <button className="btn ghost small" onClick={() => props.onEdit(index)}>
                  Bearbeiten
                </button>
                <button className="btn ghost small" onClick={() => props.onDuplicate(index)} disabled={props.busy}>
                  Duplizieren
                </button>
                <button
                  className="btn ghost small"
                  onClick={() => props.onMove(index, -1)}
                  disabled={props.busy || index === 0}
                  title="Schritt nach oben verschieben"
                  aria-label="Schritt nach oben verschieben"
                >
                  ↑
                </button>
                <button
                  className="btn ghost small"
                  onClick={() => props.onMove(index, 1)}
                  disabled={props.busy || index === props.steps.length - 1}
                  title="Schritt nach unten verschieben"
                  aria-label="Schritt nach unten verschieben"
                >
                  ↓
                </button>
                <button className="btn ghost small" onClick={() => props.onToggleDisabled(index)} disabled={props.busy}>
                  {step.disabled ? 'Aktivieren' : 'Deaktivieren'}
                </button>
                <button className="btn danger small" onClick={() => props.onDelete(step.id)} disabled={props.busy}>
                  Löschen
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AddStepModal(props: { onClose: () => void; onSelect: (type: StepType) => void }) {
  return (
    <Modal title="Schritt hinzufügen" onClose={props.onClose} wide>
      <p className="muted mb-16">Wähle den Typ des neuen Schritts. Die Details kannst du direkt danach festlegen.</p>
      <div className="fe-step-type-grid">
        {STEP_TYPES.map((type) => (
          <button key={type} className="fe-step-type-choice" onClick={() => props.onSelect(type)}>
            <span className={stepTypeClass(type)}>{STEP_TYPE_LABELS[type]}</span>
            <span className="fe-step-type-hint">{STEP_TYPE_HINTS[type]}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Recorder
// ---------------------------------------------------------------------------

function RecorderPanel(props: {
  recording: boolean;
  busy: boolean;
  events: RecorderEvent[];
  message: { kind: 'success' | 'warning' | 'info'; text: string } | null;
  settingsDirty: boolean;
  testRunBusy: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  const logRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [props.events.length]);

  return (
    <>
      <h3 className="section-title">Aufzeichnen</h3>
      <div className="card">
        <div className="flex-between gap-12 wrap">
          <div className="grow">
            <div className="card-title">Browser-Ablauf aufzeichnen</div>
            <div className="card-meta">
              Klicke den Upload-Prozess im Browser einmal komplett durch. Du kannst die Schritte danach hier
              bearbeiten und Formularfelder zuweisen.
            </div>
          </div>
          {props.recording ? (
            <button className="btn danger" onClick={props.onStop} disabled={props.busy}>
              {props.busy ? <Spinner /> : null} Aufnahme stoppen
            </button>
          ) : (
            <button
              className="btn primary"
              onClick={props.onStart}
              disabled={props.busy || props.testRunBusy}
              title={props.testRunBusy ? 'Während eines Testlaufs kann keine Aufnahme gestartet werden' : undefined}
            >
              {props.busy ? <Spinner /> : null} Aufzeichnen
            </button>
          )}
        </div>

        {props.settingsDirty && (
          <div className="fe-inline-note" style={{ color: 'var(--amber)' }}>
            Hinweis: Die Aufzeichnung verwendet die zuletzt gespeicherte Start-URL. Speichere die Ablauf-Einstellungen,
            um eine geänderte URL zu nutzen.
          </div>
        )}
        {props.testRunBusy && !props.recording && (
          <div className="fe-inline-note" style={{ color: 'var(--amber)' }}>
            Während eines Testlaufs kann keine Aufnahme gestartet werden.
          </div>
        )}

        {props.recording && (
          <div className="fe-recording-banner mt-16">
            <span className="fe-rec-dot" />
            <div>
              <div style={{ color: 'var(--red)', fontWeight: 700 }}>
                Aufnahme läuft — führe den Ablauf im Browser aus
              </div>
              <div className="muted" style={{ fontSize: 12 }}>
                Jede erkannte Aktion erscheint unten live. Wenn du fertig bist, klicke auf „Aufnahme stoppen“.
              </div>
            </div>
          </div>
        )}

        {props.message && (
          <div className="mt-16">
            <Notice kind={props.message.kind}>{props.message.text}</Notice>
          </div>
        )}

        {(props.recording || props.events.length > 0) && (
          <div className="mt-16">
            <div className="flex-between mb-8">
              <div className="faint">
                {props.recording ? 'Live-Aufzeichnung' : 'Zuletzt aufgezeichnete Events'} · {props.events.length} Event
                {props.events.length === 1 ? '' : 's'}
              </div>
            </div>
            <div className="log-view" ref={logRef}>
              {props.events.length === 0 ? (
                <div className="log-line info">
                  <span className="msg">Noch keine Events – warte auf deine erste Aktion im Browser…</span>
                </div>
              ) : (
                props.events.map((ev, index) => (
                  <div className="log-line info" key={`${ev.at}-${index}`}>
                    <span className="time">{formatTime(ev.at)}</span>
                    <span className="fe-log-meta">{RECORDER_KIND_LABELS[ev.kind]}</span>
                    <span className="msg">{describeRecorderEvent(ev)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Testlauf
// ---------------------------------------------------------------------------

interface ActiveRunFilter {
  id?: string;
  datasetId: string;
  siteId: string;
  flowId: string;
  notBeforeMs: number;
}

function TestRunSection(props: {
  open: boolean;
  onToggle: () => void;
  datasets: Dataset[];
  siteId: string;
  flowId: string;
  flowAutoSubmit: boolean;
  flowSaving: boolean;
  recording: boolean;
  onOpenDatasets: () => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const [selectedDatasetId, setSelectedDatasetId] = useState('');
  const [autoSubmit, setAutoSubmit] = useState(props.flowAutoSubmit);
  const [run, setRun] = useState<PublishRun | null>(null);
  const [starting, setStarting] = useState(false);
  const [aborting, setAborting] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const runFilter = useRef<ActiveRunFilter | null>(null);
  const startingRef = useRef(false);
  const abortingRef = useRef(false);
  const logRef = useRef<HTMLDivElement | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      runFilter.current = null;
    };
  }, []);

  useEffect(() => {
    setAutoSubmit(props.flowAutoSubmit);
  }, [props.flowAutoSubmit, props.flowId]);

  useEffect(() => {
    if (props.datasets.length === 0) {
      setSelectedDatasetId('');
      return;
    }
    if (!props.datasets.some((d) => d.id === selectedDatasetId)) {
      setSelectedDatasetId(props.datasets[0].id);
    }
  }, [props.datasets, selectedDatasetId]);

  useEffect(() => {
    const off = window.multifile.onRunUpdate((incoming) => {
      const filter = runFilter.current;
      if (!filter) return;

      const matchesKnownId = !!filter.id && incoming.id === filter.id;
      const matchesCandidate =
        !filter.id &&
        incoming.datasetId === filter.datasetId &&
        incoming.siteId === filter.siteId &&
        incoming.flowId === filter.flowId &&
        Date.parse(incoming.startedAt) >= filter.notBeforeMs - 1000;

      if (!matchesKnownId && !matchesCandidate) return;
      if (!filter.id) filter.id = incoming.id;
      if (mounted.current) setRun(incoming);
    });
    return off;
  }, []);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [run?.log.length]);

  const active = isActiveRun(run);
  const busy = starting || active;

  useEffect(() => {
    props.onBusyChange(busy);
  }, [busy, props.onBusyChange]);

  useEffect(() => {
    return () => props.onBusyChange(false);
  }, [props.onBusyChange]);

  const startRun = async () => {
    if (!selectedDatasetId || startingRef.current || active || props.flowSaving || props.recording) return;

    startingRef.current = true;
    runFilter.current = {
      datasetId: selectedDatasetId,
      siteId: props.siteId,
      flowId: props.flowId,
      notBeforeMs: Date.now(),
    };
    setRun(null);
    setRunError(null);
    setStarting(true);

    try {
      const result = await window.multifile.runFlow(selectedDatasetId, props.siteId, props.flowId, {
        autoSubmit,
        keepOpen: true,
      });
      if (runFilter.current) runFilter.current.id = result.id;
      if (mounted.current) setRun(result);
    } catch (err) {
      runFilter.current = null;
      if (mounted.current) setRunError(`Testlauf konnte nicht gestartet werden: ${errorText(err)}`);
    } finally {
      startingRef.current = false;
      if (mounted.current) setStarting(false);
    }
  };

  const abort = async () => {
    if (!run || !isActiveRun(run) || abortingRef.current) return;
    abortingRef.current = true;
    setAborting(true);
    setRunError(null);
    try {
      await window.multifile.abortRun(run.id);
    } catch (err) {
      setRunError(`Abbrechen fehlgeschlagen: ${errorText(err)}`);
    } finally {
      abortingRef.current = false;
      setAborting(false);
    }
  };

  const status = run ? runStatusMeta(run.status) : starting ? { label: 'Startet', color: 'blue' as const } : null;
  const selectedDataset = props.datasets.find((d) => d.id === selectedDatasetId);

  return (
    <div className="card">
      <div className="card-header fe-test-header" onClick={props.onToggle}>
        <div>
          <div className="card-title">Testlauf</div>
          <div className="card-meta">Führe den gespeicherten Ablauf probehalber mit einem Eintrag aus.</div>
        </div>
        <div className="card-actions">
          {status && <Badge color={status.color}>{status.label}</Badge>}
          <button
            className="btn ghost small"
            onClick={(e) => {
              e.stopPropagation();
              props.onToggle();
            }}
          >
            {props.open ? 'Einklappen' : 'Ausklappen'}
          </button>
        </div>
      </div>

      {props.open && (
        <div className="mt-16">
          {props.datasets.length === 0 ? (
            <EmptyState
              icon="□"
              title="Keine Einträge vorhanden"
              text="Für einen Testlauf brauchst du mindestens einen Eintrag mit Titel, Beschreibung und Dateien."
              action={
                <button className="btn primary" onClick={props.onOpenDatasets}>
                  Formulare öffnen
                </button>
              }
            />
          ) : (
            <>
              <div className="form-row">
                <Field label="Eintrag wählen">
                  <select
                    className="select"
                    value={selectedDatasetId}
                    onChange={(e) => setSelectedDatasetId(e.target.value)}
                    disabled={starting || active}
                  >
                    {props.datasets.map((dataset) => (
                      <option key={dataset.id} value={dataset.id}>
                        {dataset.title || 'Ohne Titel'} ({dataset.files.length} Datei{dataset.files.length === 1 ? '' : 'en'})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Auto-Submit für diesen Test">
                  <CheckRow
                    checked={autoSubmit}
                    onChange={setAutoSubmit}
                    label="Absenden-Klick automatisch ausführen"
                    hint="Wenn deaktiviert, wartet der Ablauf vor dem finalen Absenden auf deine Bestätigung."
                    disabled={starting || active}
                  />
                </Field>
              </div>

              {selectedDataset && (
                <div className="faint mb-8">
                  Gewählt: {selectedDataset.title || 'Ohne Titel'} · {selectedDataset.tags.length} Tag
                  {selectedDataset.tags.length === 1 ? '' : 's'} · {selectedDataset.files.length} Datei
                  {selectedDataset.files.length === 1 ? '' : 'en'}
                </div>
              )}

              <div className="flex gap-8 wrap mb-16">
                <button
                  className="btn primary"
                  onClick={() => void startRun()}
                  disabled={!selectedDatasetId || starting || active || props.flowSaving || props.recording}
                  title={
                    props.flowSaving
                      ? 'Ablauf-Änderungen werden noch gespeichert'
                      : props.recording
                        ? 'Während einer Aufnahme kann kein Testlauf gestartet werden'
                        : undefined
                  }
                >
                  {starting && !run ? (
                    <>
                      <Spinner /> Starte Testlauf…
                    </>
                  ) : active ? (
                    <>
                      <Spinner /> Testlauf läuft…
                    </>
                  ) : (
                    'Testlauf starten'
                  )}
                </button>
                {run && active && (
                  <button className="btn danger" onClick={() => void abort()} disabled={aborting}>
                    {aborting ? (
                      <>
                        <Spinner /> Breche ab…
                      </>
                    ) : (
                      'Testlauf abbrechen'
                    )}
                  </button>
                )}
              </div>

              {props.flowSaving && (
                <div className="faint mb-8">Ablauf-Änderungen werden noch gespeichert; der Testlauf ist gleich verfügbar.</div>
              )}
              {props.recording && (
                <div className="faint mb-8">Während einer Aufnahme kann kein Testlauf gestartet werden.</div>
              )}

              {runError && <ErrorBox message={runError} onClose={() => setRunError(null)} />}

              {run?.errorMessage && <ErrorBox message={run.errorMessage} />}

              {run && (
                <>
                  <div className="flex gap-8 wrap mb-8">
                    <Badge color={status?.color}>{status?.label}</Badge>
                    <span className="faint">
                      Lauf {run.id.slice(0, 8)} · gestartet {new Date(run.startedAt).toLocaleString('de-DE')}
                    </span>
                  </div>
                  <div className="log-view" ref={logRef}>
                    {run.log.length === 0 ? (
                      <div className="log-line info">
                        <span className="msg">Noch keine Log-Einträge…</span>
                      </div>
                    ) : (
                      run.log.map((entry, index) => {
                        const stepLabel = entry.stepIndex >= 0 ? `Schritt ${entry.stepIndex + 1}` : 'Start';
                        return (
                          <div className={`log-line ${entry.status}`} key={`${entry.at}-${entry.stepId}-${index}`}>
                            <span className="time">{formatTime(entry.at)}</span>
                            <span className="fe-log-meta">{stepLabel}</span>
                            <span className="msg">
                              {entry.message ?? STEP_TYPE_LABELS[entry.stepType]}
                              {entry.durationMs !== undefined && <span className="faint"> · {entry.durationMs} ms</span>}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {Object.keys(run.captured).length > 0 && (
                    <div className="mt-8">
                      <div className="faint mb-8">Erkannte Ergebnisse</div>
                      {Object.entries(run.captured).map(([key, value]) => (
                        <div className="file-pill mb-8" key={key} style={{ marginRight: 6 }}>
                          <span className="kind">{key}</span>
                          <span className="mono fe-captured-value">{value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hauptansicht
// ---------------------------------------------------------------------------

export function FlowEditor(props: ViewProps & { siteId: string; flowId: string }) {
  const { nav, siteId, flowId } = props;

  const [loading, setLoading] = useState(true);
  const [site, setSite] = useState<Site | null>(null);
  const [flow, setFlow] = useState<Flow | null>(null);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [savingFlow, setSavingFlow] = useState(false);

  const [settings, setSettings] = useState({ name: '', startUrl: '', autoSubmit: false });
  const [settingsSavedMessage, setSettingsSavedMessage] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [recordedEvents, setRecordedEvents] = useState<RecorderEvent[]>([]);
  const [recorderMessage, setRecorderMessage] = useState<{ kind: 'success' | 'warning' | 'info'; text: string } | null>(
    null,
  );

  const [addStepOpen, setAddStepOpen] = useState(false);
  const [editing, setEditing] = useState<{ step: Step; index: number | null } | null>(null);
  const [selectedStepIds, setSelectedStepIds] = useState<ReadonlySet<string>>(() => new Set<string>());
  const [deleteStepIds, setDeleteStepIds] = useState<string[] | null>(null);

  const [testOpen, setTestOpen] = useState(false);
  const [testRunBusy, setTestRunBusy] = useState(false);
  const testSectionRef = useRef<HTMLDivElement | null>(null);

  const flowRef = useRef<Flow | null>(null);
  const persistedFlowRef = useRef<Flow | null>(null);
  const flowRevisionRef = useRef(0);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const recordingRef = useRef(false);
  const recordingBusyRef = useRef(false);
  const deletingStepRef = useRef(false);
  const settingsSavedTimerRef = useRef<number | null>(null);
  const testScrollTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    flowRef.current = flow;
  }, [flow]);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (settingsSavedTimerRef.current !== null) window.clearTimeout(settingsSavedTimerRef.current);
      if (testScrollTimerRef.current !== null) window.clearTimeout(testScrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if ((flow?.steps.length ?? 0) > 0) setTestOpen(true);
  }, [flow?.steps.length]);

  // Site, Flow und Einträge laden
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSite(null);
    setFlow(null);
    setDatasets([]);
    flowRef.current = null;
    persistedFlowRef.current = null;
    setEditing(null);
    setSelectedStepIds(new Set<string>());
    setDeleteStepIds(null);
    setAddStepOpen(false);
    setTestOpen(false);
    setRecording(false);
    setRecordingBusy(false);
    setRecordedEvents([]);
    setRecorderMessage(null);
    recordingBusyRef.current = false;

    void (async () => {
      try {
        const [sites, datasetList] = await Promise.all([
          window.multifile.listSites(),
          window.multifile.listDatasets(),
        ]);
        if (cancelled) return;

        const foundSite = sites.find((s) => s.id === siteId) ?? null;
        const foundFlow = foundSite?.flows.find((f) => f.id === flowId) ?? null;
        setDatasets(datasetList);

        if (!foundSite) throw new Error('Die Seite zu diesem Flow wurde nicht gefunden.');
        if (!foundFlow) throw new Error('Der Flow wurde nicht gefunden. Möglicherweise wurde er gelöscht.');

        setSite(foundSite);
        setFlow(foundFlow);
        persistedFlowRef.current = foundFlow;
        setSettings({ name: foundFlow.name, startUrl: foundFlow.startUrl, autoSubmit: foundFlow.autoSubmit });
      } catch (err) {
        if (!cancelled) setError(errorText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [siteId, flowId]);

  // Die Mehrfachauswahl speichert ausschließlich Schritt-IDs. Dadurch bleibt sie
  // beim Umsortieren stabil und wird hier nur bereinigt, wenn Einträge wirklich
  // aus dem Ablauf verschwunden sind.
  useEffect(() => {
    const existingIds = new Set((flow?.steps ?? []).map((step) => step.id));
    setSelectedStepIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (existingIds.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [flow?.steps]);

  // Live-Recorder-Events abonnieren. Wichtig: Cleanup beim Unmount.
  useEffect(() => {
    const off = window.multifile.onRecorderEvent((eventSiteId, ev) => {
      if (eventSiteId !== siteId || !recordingRef.current) return;
      setRecordedEvents((prev) => [...prev, ev]);
    });
    return off;
  }, [siteId]);

  // Läuft beim Verlassen der Ansicht (oder beim Flow-/Seitenwechsel) noch eine
  // Aufnahme, die Main-Prozess-Session sauber beenden. Events gehen dann verloren,
  // aber UI und Main-Prozess bleiben konsistent.
  useEffect(() => {
    return () => {
      if (!recordingRef.current) return;
      recordingRef.current = false;
      void window.multifile.stopRecording(siteId).catch(() => undefined);
    };
  }, [siteId, flowId]);

  const persistFlow = useCallback(
    async (nextFlow: Flow): Promise<boolean> => {
      const previous = flowRef.current;
      const payload: Flow = { ...nextFlow, updatedAt: new Date().toISOString() };
      const revision = ++flowRevisionRef.current;

      // Optimistisch anzeigen, damit schnelle Bedienung und Sortierung flüssig bleiben.
      flowRef.current = payload;
      setFlow(payload);
      setSavingFlow(true);
      setError(null);

      // Speicherungen streng in Reihenfolge der Nutzeraktionen ausführen. Das ist
      // wichtig, weil jeder saveFlow-Aufruf einen kompletten Flow-Snapshot ersetzt.
      const enqueueSave = () => window.multifile.saveFlow(siteId, payload);
      const savePromise = saveQueueRef.current.then(enqueueSave, enqueueSave);
      saveQueueRef.current = savePromise.then(
        () => undefined,
        () => undefined,
      );

      try {
        const updatedSite = await savePromise;
        const savedFlow = updatedSite.flows.find((f) => f.id === payload.id) ?? payload;
        persistedFlowRef.current = savedFlow;

        // Eine neuere optimistische Änderung darf durch die Antwort einer älteren
        // Speicherung nicht überschrieben werden.
        if (revision === flowRevisionRef.current) {
          setSite(updatedSite);
          flowRef.current = savedFlow;
          setFlow(savedFlow);
        }
        return true;
      } catch (err) {
        // Wenn bereits eine neuere Änderung existiert, enthält deren Snapshot diese
        // Änderung ebenfalls. Der nächste Speicherversuch kann sie daher noch
        // persistieren; ein Rollback würde sonst fälschlich auch die neuere Änderung entfernen.
        if (revision !== flowRevisionRef.current) return true;

        const rollback = persistedFlowRef.current ?? previous;
        if (rollback) {
          flowRef.current = rollback;
          setFlow(rollback);
        }
        setError(`Speichern fehlgeschlagen: ${errorText(err)}`);
        return false;
      } finally {
        if (revision === flowRevisionRef.current) setSavingFlow(false);
      }
    },
    [siteId],
  );

  const updateSteps = async (updater: (steps: Step[]) => Step[]): Promise<boolean> => {
    const current = flowRef.current;
    if (!current) return false;
    return persistFlow({ ...current, steps: updater(current.steps) });
  };

  const toggleStepSelection = (stepId: string, selected: boolean) => {
    setSelectedStepIds((prev) => {
      const next = new Set(prev);
      if (selected) next.add(stepId);
      else next.delete(stepId);
      return next;
    });
  };

  const selectAllSteps = () => {
    const current = flowRef.current;
    if (!current) return;
    setSelectedStepIds(new Set(current.steps.map((step) => step.id)));
  };

  const clearStepSelection = () => {
    setSelectedStepIds(new Set<string>());
  };

  const requestDeleteSelected = () => {
    const current = flowRef.current;
    if (!current) return;
    // In der sichtbaren Reihenfolge löschen, damit Dialog und Daten konsistent bleiben.
    const orderedIds = current.steps.filter((step) => selectedStepIds.has(step.id)).map((step) => step.id);
    if (orderedIds.length > 0) setDeleteStepIds(orderedIds);
  };

  const saveSettings = async () => {
    const current = flowRef.current;
    if (!current) return;
    if (!settings.name.trim()) {
      setError('Der Flow-Name darf nicht leer sein.');
      return;
    }
    const cleaned = {
      name: settings.name.trim(),
      startUrl: settings.startUrl.trim(),
      autoSubmit: settings.autoSubmit,
    };
    const ok = await persistFlow({
      ...current,
      ...cleaned,
    });
    if (ok && mountedRef.current) {
      // Wenn der Nutzer während des Speicherns bereits weitergetippt hat,
      // diese neueren Eingaben nicht wieder überschreiben.
      setSettings((current) =>
        current.name === settings.name && current.startUrl === settings.startUrl && current.autoSubmit === settings.autoSubmit
          ? cleaned
          : current,
      );
      setSettingsSavedMessage('Ablauf-Einstellungen gespeichert.');
      if (settingsSavedTimerRef.current !== null) window.clearTimeout(settingsSavedTimerRef.current);
      settingsSavedTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setSettingsSavedMessage(null);
        settingsSavedTimerRef.current = null;
      }, 2500);
    }
  };

  const startRecording = async () => {
    const current = flowRef.current;
    if (!current || recording || recordingBusyRef.current || testRunBusy) return;

    setError(null);
    setRecorderMessage(null);
    setRecordedEvents([]);
    recordingRef.current = true;
    setRecording(true);
    recordingBusyRef.current = true;
    setRecordingBusy(true);

    try {
      await window.multifile.startRecording(siteId, current.startUrl);
      // Wenn während des Starts die Ansicht verlassen wurde, hat der Cleanup
      // bereits gestoppt. Die möglicherweise gerade erst geöffnete Session dann
      // sofort wieder schließen.
      if (!recordingRef.current) {
        void window.multifile.stopRecording(siteId).catch(() => undefined);
        return;
      }
    } catch (err) {
      recordingRef.current = false;
      setRecording(false);
      setError(`Aufnahme konnte nicht gestartet werden: ${errorText(err)}`);
    } finally {
      recordingBusyRef.current = false;
      setRecordingBusy(false);
    }
  };

  const stopRecording = async () => {
    if (!recording || recordingBusyRef.current) return;
    recordingBusyRef.current = true;
    setRecordingBusy(true);
    setError(null);

    try {
      const returnedEvents = await window.multifile.stopRecording(siteId);
      recordingRef.current = false;
      setRecording(false);

      // Das Main-Backend liefert die bereits nachbearbeitete, maßgebliche
      // Event-Liste (z. B. ohne Doppelklick-Noise). Nur diese wird umgewandelt.
      const events = returnedEvents;
      setRecordedEvents(events);

      const prepared = prepareRecordedSteps(recorderEventsToSteps(events));
      const newSteps = prepared.steps;
      if (newSteps.length === 0) {
        setRecorderMessage({
          kind: 'warning',
          text: 'Aufnahme beendet, aber es wurden keine verwertbaren Schritte erkannt. Events ohne eindeutiges Zielelement werden verworfen.',
        });
        return;
      }

      const current = flowRef.current;
      if (!current) return;
      const mergedSteps = current.steps.length === 0 ? newSteps : [...current.steps, ...newSteps];
      const ok = await persistFlow({ ...current, steps: mergedSteps });
      if (ok) {
        const submitHint = prepared.submitMarked
          ? ' Der letzte Klick wurde als Absenden-Button markiert — bitte prüfen.'
          : '';
        setRecorderMessage({
          kind: 'success',
          text: `Aufnahme beendet: ${newSteps.length} Schritt${newSteps.length === 1 ? '' : 'e'} ${
            current.steps.length === 0 ? 'übernommen' : 'angehängt'
          }. Weise nun bei Text- und Upload-Schritten die passenden Formularfelder und Dateiquellen zu.${submitHint}`,
        });
      }
    } catch (err) {
      setError(`Aufnahme konnte nicht beendet werden: ${errorText(err)}`);
    } finally {
      recordingBusyRef.current = false;
      setRecordingBusy(false);
    }
  };

  const openTestRun = () => {
    setTestOpen(true);
    if (testScrollTimerRef.current !== null) window.clearTimeout(testScrollTimerRef.current);
    testScrollTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) testSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      testScrollTimerRef.current = null;
    }, 60);
  };

  const addStepOfType = (type: StepType) => {
    const current = flowRef.current;
    if (!current) return;
    setAddStepOpen(false);
    setEditing({ step: createDefaultStep(type, current.startUrl), index: null });
  };

  const saveEditedStep = async (updated: Step): Promise<boolean> => {
    if (!editing) return false;
    const cleanedStep = withoutRecorderReviewMarker(updated);
    return updateSteps((steps) => {
      const next = [...steps];
      if (editing.index === null) {
        next.push(cleanedStep);
      } else {
        const originalIndex = next.findIndex((s) => s.id === editing.step.id);
        if (originalIndex >= 0) next[originalIndex] = cleanedStep;
        else next.push(cleanedStep);
      }
      return next;
    });
  };

  const duplicateStep = async (index: number) => {
    await updateSteps((steps) => {
      const original = steps[index];
      if (!original) return steps;
      const copy = cloneStep(original);
      copy.id = crypto.randomUUID();
      const next = [...steps];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const moveStep = async (index: number, delta: -1 | 1) => {
    await updateSteps((steps) => {
      const target = index + delta;
      if (index < 0 || index >= steps.length || target < 0 || target >= steps.length) return steps;
      const next = [...steps];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const moveSelectedSteps = async (delta: -1 | 1) => {
    const idsToMove = new Set(selectedStepIds);
    if (idsToMove.size === 0) return;

    await updateSteps((steps) => {
      const next = [...steps];
      let changed = false;

      if (delta === -1) {
        // Von oben nach unten tauschen, damit zusammenhängende Auswahlblöcke
        // ihre Reihenfolge behalten und als Gruppe wandern.
        for (let index = 1; index < next.length; index++) {
          if (!idsToMove.has(next[index].id) || idsToMove.has(next[index - 1].id)) continue;
          [next[index - 1], next[index]] = [next[index], next[index - 1]];
          changed = true;
        }
      } else {
        // Beim Abwärtsbewegen spiegelverkehrt von unten nach oben arbeiten.
        for (let index = next.length - 2; index >= 0; index--) {
          if (!idsToMove.has(next[index].id) || idsToMove.has(next[index + 1].id)) continue;
          [next[index], next[index + 1]] = [next[index + 1], next[index]];
          changed = true;
        }
      }

      return changed ? next : steps;
    });
  };

  const toggleDisabled = async (index: number) => {
    await updateSteps((steps) => {
      const step = steps[index];
      if (!step) return steps;
      const next = [...steps];
      next[index] = { ...step, disabled: !step.disabled } as Step;
      return next;
    });
  };

  const confirmDelete = async () => {
    if (!deleteStepIds || deleteStepIds.length === 0 || deletingStepRef.current) return;
    deletingStepRef.current = true;
    const idsToDelete = new Set(deleteStepIds);
    // Optimistisch schließen; bei einem Speicherfehler wird die Schrittliste ohnehin zurückgerollt.
    setDeleteStepIds(null);
    try {
      await updateSteps((steps) => steps.filter((step) => !idsToDelete.has(step.id)));
    } finally {
      deletingStepRef.current = false;
    }
  };

  const settingsDirty =
    !!flow &&
    (settings.name !== flow.name || settings.startUrl !== flow.startUrl || settings.autoSubmit !== flow.autoSubmit);

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 40 }}>
        <Spinner /> <span className="muted">Flow wird geladen…</span>
      </div>
    );
  }

  if (!site || !flow) {
    return (
      <div>
        <button className="btn ghost" onClick={nav.goBack}>
          ← Zurück
        </button>
        <div className="mt-16">{error ? <ErrorBox message={error} /> : null}</div>
        <EmptyState
          icon="?"
          title="Flow nicht gefunden"
          text="Der angeforderte Flow oder die zugehörige Seite existiert nicht mehr."
          action={
            <button className="btn primary" onClick={() => nav.go({ view: 'sites' })}>
              Zu den Seiten
            </button>
          }
        />
      </div>
    );
  }

  const deleteStepIdSet = deleteStepIds ? new Set(deleteStepIds) : null;
  const deleteSteps = deleteStepIdSet ? flow.steps.filter((step) => deleteStepIdSet.has(step.id)) : [];
  const deleteStepIndex = deleteSteps.length === 1 ? flow.steps.findIndex((step) => step.id === deleteSteps[0].id) : -1;
  const deleteStep = deleteSteps.length === 1 ? deleteSteps[0] : undefined;
  const deleteDialogMessage =
    deleteStep && deleteStepIndex >= 0
      ? `Schritt ${deleteStepIndex + 1} „${describeStepForDisplay(deleteStep)}“ wirklich löschen? Das kann nicht rückgängig gemacht werden.`
      : `${deleteSteps.length} ausgewählte Schritte wirklich löschen? Das kann nicht rückgängig gemacht werden.`;

  return (
    <div>
      <style>{FLOW_EDITOR_CSS}</style>

      <div className="page-header">
        <div className="flex gap-12" style={{ alignItems: 'flex-start' }}>
          <button className="btn ghost" onClick={nav.goBack}>
            ← Zurück
          </button>
          <div>
            <div className="page-title">{flow.name}</div>
            <div className="page-subtitle">
              {site.name} · {flow.steps.length} Schritt{flow.steps.length === 1 ? '' : 'e'}
              {savingFlow && <span> · wird gespeichert…</span>}
            </div>
          </div>
        </div>
        <div className="actions wrap">
          <button className="btn" onClick={() => setAddStepOpen(true)}>
            + Schritt
          </button>
          <button className="btn" onClick={openTestRun}>
            Testlauf
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      <div className="card">
        <div className="card-header mb-8">
          <div>
            <div className="card-title">Ablauf-Einstellungen</div>
            <div className="card-meta">Grundeinstellungen für Aufnahme und Ausführung.</div>
          </div>
          <div className="card-actions">
            {settingsDirty && <Badge color="amber">ungespeichert</Badge>}
            {!settingsDirty && settingsSavedMessage && <Badge color="green">gespeichert</Badge>}
            <button
              className="btn primary"
              onClick={() => void saveSettings()}
              disabled={!settingsDirty || savingFlow || !settings.name.trim()}
            >
              {savingFlow ? <Spinner /> : null} Speichern
            </button>
          </div>
        </div>
        <div className="grid-2">
          <Field label="Name">
            <input
              className="input"
              value={settings.name}
              onChange={(e) => {
                setSettings((prev) => ({ ...prev, name: e.target.value }));
                setSettingsSavedMessage(null);
              }}
              placeholder="z. B. Modell hochladen"
            />
          </Field>
          <Field label="Start-URL" hint="Diese Seite wird vor Aufnahme und Ausführung geöffnet.">
            <input
              className="input mono"
              value={settings.startUrl}
              onChange={(e) => {
                setSettings((prev) => ({ ...prev, startUrl: e.target.value }));
                setSettingsSavedMessage(null);
              }}
              placeholder="https://…"
            />
          </Field>
        </div>
        <CheckRow
          checked={settings.autoSubmit}
          onChange={(checked) => {
            setSettings((prev) => ({ ...prev, autoSubmit: checked }));
            setSettingsSavedMessage(null);
          }}
          label="Letzten Absenden-Klick automatisch ausführen"
          hint="Wenn deaktiviert, stoppt der Flow vor einem als Absenden markierten Klick und wartet auf deine Bestätigung. Damit das greift, markiere den finalen Absenden-Klick im jeweiligen Klick-Schritt (Checkbox „Das ist der finale Absenden-Button“)."
        />
      </div>

      <RecorderPanel
        recording={recording}
        busy={recordingBusy}
        events={recordedEvents}
        message={recorderMessage}
        settingsDirty={settingsDirty}
        testRunBusy={testRunBusy}
        onStart={() => void startRecording()}
        onStop={() => void stopRecording()}
      />

      <h3 className="section-title">Schritte</h3>

      <StepList
        steps={flow.steps}
        busy={savingFlow}
        selectedStepIds={selectedStepIds}
        onToggleSelected={toggleStepSelection}
        onSelectAll={selectAllSteps}
        onClearSelection={clearStepSelection}
        onMoveSelected={(delta) => void moveSelectedSteps(delta)}
        onDeleteSelected={requestDeleteSelected}
        onEdit={(index) => {
          const step = flow.steps[index];
          if (step) setEditing({ step: withoutRecorderReviewMarker(cloneStep(step)), index });
        }}
        onDuplicate={(index) => void duplicateStep(index)}
        onMove={(index, delta) => void moveStep(index, delta)}
        onToggleDisabled={(index) => void toggleDisabled(index)}
        onDelete={(stepId) => setDeleteStepIds([stepId])}
        onAdd={() => setAddStepOpen(true)}
      />

      <div className="mt-24" ref={testSectionRef}>
        <TestRunSection
          open={testOpen}
          onToggle={() => setTestOpen((open) => !open)}
          datasets={datasets}
          siteId={siteId}
          flowId={flowId}
          flowAutoSubmit={flow.autoSubmit}
          flowSaving={savingFlow}
          recording={recording}
          onOpenDatasets={() => nav.go({ view: 'forms' })}
          onBusyChange={setTestRunBusy}
        />
      </div>

      {addStepOpen && <AddStepModal onClose={() => setAddStepOpen(false)} onSelect={addStepOfType} />}

      {editing && (
        <StepEditModal
          step={editing.step}
          isNew={editing.index === null}
          siteId={siteId}
          startUrl={flow.startUrl}
          onClose={() => setEditing(null)}
          onSave={saveEditedStep}
        />
      )}

      {deleteSteps.length > 0 && (
        <ConfirmDialog
          title={deleteSteps.length === 1 ? 'Schritt löschen' : 'Schritte löschen'}
          message={deleteDialogMessage}
          confirmLabel="Löschen"
          danger
          onCancel={() => setDeleteStepIds(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}
