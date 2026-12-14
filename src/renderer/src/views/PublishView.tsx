import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { Dataset, Flow, FormFieldDef, FormTemplate, PublishRun, RunStatus, Site } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, EmptyState, ErrorBox, Spinner } from '../components';
import { clearDirtyGuard, setDirtyGuard } from '../dirtyGuard';
import { EntryForm, isEntryFormDirty } from './EntryForm';

interface FlowTarget {
  site: Site;
  flow: Flow;
}

interface TargetRunState {
  key: string;
  siteId: string;
  flowId: string;
  siteName: string;
  flowName: string;
  totalSteps: number;
  status: RunStatus;
  run?: PublishRun;
  errorMessage?: string;
}

interface PublishSessionTarget {
  siteId: string;
  flowId: string;
  siteName: string;
  flowName: string;
  totalSteps: number;
}

interface PublishSession {
  datasetId: string;
  formId: string;
  startedAtMs: number;
  targets: PublishSessionTarget[];
}

/**
 * Lebt bewusst außerhalb der React-Komponente: Beim Wechseln der View wird
 * PublishView zwar abgebaut, der sequentielle Lauf im Hintergrund aber fortgesetzt.
 * So lassen sich beim Zurückkehren auch noch wartende Ziele wiederherstellen.
 */
let activePublishSession: PublishSession | null = null;

type WizardStep = 1 | 2 | 3 | 4;
type DataMode = 'saved' | 'new';

const WIZARD_STEPS: Array<{ step: WizardStep; label: string }> = [
  { step: 1, label: 'Formular' },
  { step: 2, label: 'Daten' },
  { step: 3, label: 'Ziele' },
  { step: 4, label: 'Senden' },
];

function runKey(datasetId: string, siteId: string, flowId: string): string {
  return `${datasetId}:${siteId}:${flowId}`;
}

function statusBadge(status: RunStatus) {
  switch (status) {
    case 'running':
      return <Badge color="amber">Läuft</Badge>;
    case 'waiting_user':
      return <Badge color="amber">Wartet auf dich</Badge>;
    case 'success':
      return <Badge color="green">Erfolgreich</Badge>;
    case 'error':
      return <Badge color="red">Fehler</Badge>;
    case 'aborted':
      return <Badge>Abgebrochen</Badge>;
    case 'pending':
      return <Badge color="blue">Wartet</Badge>;
  }
}

function stepCountLabel(count: number): string {
  return count === 1 ? '1 Schritt' : `${count} Schritte`;
}

function flowCountLabel(count: number): string {
  return count === 1 ? '1 Ablauf' : `${count} Abläufe`;
}

function targetCountLabel(count: number): string {
  return count === 1 ? '1 Ziel' : `${count} Ziele`;
}

function entryCountLabel(count: number): string {
  return count === 1 ? '1 gespeicherter Eintrag' : `${count} gespeicherte Einträge`;
}

function completedSteps(run: PublishRun | undefined, totalSteps: number): number {
  if (!run || totalSteps <= 0) return 0;
  const completed = new Set<number>();
  for (const entry of run.log) {
    if (entry.stepIndex >= 0) completed.add(entry.stepIndex);
  }
  return Math.min(completed.size, totalSteps);
}

function capturedUrls(run: PublishRun | undefined): { key: string; url: string }[] {
  if (!run) return [];
  return Object.entries(run.captured)
    .filter(([, value]) => /^https?:\/\//i.test(value))
    .map(([key, url]) => ({ key, url }));
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('de-DE');
}

function formatLogTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString('de-DE');
}

function imageCount(dataset: Dataset): number {
  return dataset.files.filter((file) => file.kind === 'image').length;
}

function nonImageFileCount(dataset: Dataset): number {
  return dataset.files.filter((file) => file.kind !== 'image').length;
}

function customFieldName(key: string): string {
  return key.slice('custom:'.length);
}

function isFieldValueMissing(field: FormFieldDef, dataset: Dataset): boolean {
  if (field.key === 'title') return dataset.title.trim().length === 0;
  if (field.key === 'shortDescription') return (dataset.shortDescription ?? '').trim().length === 0;
  if (field.key === 'description') return dataset.description.trim().length === 0;
  if (field.key === 'tags') return dataset.tags.length === 0;
  if (field.key === 'images') return imageCount(dataset) === 0;
  if (field.key === 'files') return nonImageFileCount(dataset) === 0;

  if (field.key.startsWith('custom:')) {
    const value = dataset.customFields[customFieldName(field.key)] ?? '';
    if (field.kind === 'tags') {
      return value.split(',').map((part) => part.trim()).filter(Boolean).length === 0;
    }
    return value.trim().length === 0;
  }

  // Unbekannte Schlüssel können nicht zugeordnet werden. Sie werden hier nicht
  // blockierend validiert; die Formularverwaltung soll solche Schlüssel vermeiden.
  return false;
}

function missingRequiredField(form: FormTemplate, dataset: Dataset): FormFieldDef | null {
  const titleField = form.fields.find((field) => field.key === 'title');
  if (dataset.title.trim().length === 0) {
    return titleField ?? { key: 'title', kind: 'text', label: 'Titel', required: true };
  }

  for (const field of form.fields) {
    if (!field.required || field.key === 'title') continue;
    if (isFieldValueMissing(field, dataset)) return field;
  }
  return null;
}

function missingFieldMessage(field: FormFieldDef): string {
  return `Es fehlt noch das Pflichtfeld „${field.label}“. Bitte ergänze es in Schritt 2 und speichere den Eintrag.`;
}

const ACTIVE_RUN_MAX_AGE_MS = 30 * 60 * 1000;

function isActiveRunStatus(status: RunStatus): boolean {
  return status === 'running' || status === 'waiting_user';
}

function isFinishedRunStatus(status: RunStatus): boolean {
  return status === 'success' || status === 'error' || status === 'aborted';
}

function isRecentActiveRun(run: PublishRun, nowMs: number): boolean {
  if (!isActiveRunStatus(run.status)) return false;
  const startedAtMs = Date.parse(run.startedAt);
  return Number.isFinite(startedAtMs) && startedAtMs >= nowMs - ACTIVE_RUN_MAX_AGE_MS;
}

function locateRunFlow(run: PublishRun, sites: Site[]): { site?: Site; flow?: Flow } {
  const site = sites.find((candidate) => candidate.id === run.siteId);
  return { site, flow: site?.flows.find((candidate) => candidate.id === run.flowId) };
}

function inferredTotalSteps(run: PublishRun, sites: Site[]): number {
  const { flow } = locateRunFlow(run, sites);
  const loggedSteps = run.log.reduce((max, entry) => Math.max(max, entry.stepIndex + 1), 0);
  return Math.max(flow?.steps.length ?? 0, loggedSteps);
}

function targetRunStateFromRun(run: PublishRun, sites: Site[]): TargetRunState {
  const { site, flow } = locateRunFlow(run, sites);
  return {
    key: runKey(run.datasetId, run.siteId, run.flowId),
    siteId: run.siteId,
    flowId: run.flowId,
    siteName: site?.name ?? run.siteName,
    flowName: flow?.name ?? run.flowName,
    totalSteps: inferredTotalSteps(run, sites),
    status: run.status,
    run,
    errorMessage: run.errorMessage,
  };
}

function dedupeTargetRuns(entries: TargetRunState[]): TargetRunState[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    if (seen.has(entry.key)) return false;
    seen.add(entry.key);
    return true;
  });
}

function runBelongsToSessionTarget(run: PublishRun, session: PublishSession, target: PublishSessionTarget): boolean {
  if (run.datasetId !== session.datasetId || run.siteId !== target.siteId || run.flowId !== target.flowId) return false;
  const startedAtMs = Date.parse(run.startedAt);
  // Kleine Toleranz, damit die Zuordnung nicht an Millisekunden oder Uhr-Korrekturen scheitert.
  return Number.isFinite(startedAtMs) && startedAtMs >= session.startedAtMs - 1000;
}

function targetRunStateForSessionTarget(
  session: PublishSession,
  target: PublishSessionTarget,
  runList: PublishRun[],
  sites: Site[],
): TargetRunState {
  const latestRun = runList
    .filter((run) => runBelongsToSessionTarget(run, session, target))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];

  if (latestRun) {
    const state = targetRunStateFromRun(latestRun, sites);
    return {
      ...state,
      totalSteps: Math.max(state.totalSteps, target.totalSteps),
    };
  }

  return {
    key: runKey(session.datasetId, target.siteId, target.flowId),
    siteId: target.siteId,
    flowId: target.flowId,
    siteName: target.siteName,
    flowName: target.flowName,
    totalSteps: target.totalSteps,
    status: 'pending',
  };
}

function WizardProgress({ currentStep }: { currentStep: WizardStep }) {
  return (
    <div className="card" style={{ padding: '12px 16px' }}>
      <div className="flex-center wrap gap-12">
        {WIZARD_STEPS.map((item, index) => {
          const done = item.step < currentStep;
          const active = item.step === currentStep;
          return (
            <Fragment key={item.step}>
              {index > 0 && <span style={{ color: 'var(--text-faint)' }}>→</span>}
              <div
                className="flex-center gap-8"
                aria-current={active ? 'step' : undefined}
                style={{ opacity: done || active ? 1 : 0.55 }}
              >
                <span
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    background: active ? 'var(--accent)' : done ? 'var(--green-dim)' : 'var(--bg-overlay)',
                    color: active ? '#fff' : done ? 'var(--green)' : 'var(--text-dim)',
                    border: `1px solid ${active ? 'var(--accent)' : done ? 'var(--green)' : 'var(--border)'}`,
                  }}
                >
                  {done ? '✓' : item.step}
                </span>
                <span style={{ fontWeight: active ? 700 : 500 }}>{item.label}</span>
              </div>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

export function PublishView({ nav }: ViewProps) {
  const [forms, setForms] = useState<FormTemplate[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [stepHint, setStepHint] = useState<string | null>(null);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [dataMode, setDataMode] = useState<DataMode>('new');
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [editingSavedEntry, setEditingSavedEntry] = useState(false);
  const [creatingEntries, setCreatingEntries] = useState<Record<string, boolean>>({});

  const [selectedSites, setSelectedSites] = useState<Record<string, boolean>>({});
  const [flowChoices, setFlowChoices] = useState<Record<string, string>>({});
  const [publishing, setPublishing] = useState(false);
  const [targetRuns, setTargetRuns] = useState<TargetRunState[]>([]);

  const mountedRef = useRef(false);
  const publishingRef = useRef(false);
  const sitesRef = useRef<Site[]>([]);
  const newEntriesRef = useRef<Record<string, Dataset>>({});
  const creationPromisesRef = useRef<Map<string, Promise<Dataset | null>>>(new Map());
  const selectedFormIdRef = useRef<string | null>(null);
  const dataModeRef = useRef<DataMode>('new');
  const activeDatasetIdRef = useRef<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    selectedFormIdRef.current = selectedFormId;
  }, [selectedFormId]);

  useEffect(() => {
    dataModeRef.current = dataMode;
  }, [dataMode]);

  useEffect(() => {
    // EntryForm verwaltet ihre ungespeicherten Eingaben selbst. Dieser Guard
    // schützt die eingebettete Veröffentlichungs-Ansicht beim Verlassen.
    setDirtyGuard(() => {
      const datasetId = activeDatasetIdRef.current;
      return datasetId ? isEntryFormDirty(datasetId) : false;
    });
    return () => clearDirtyGuard();
  }, []);

  const upsertDatasetInList = (updated: Dataset) => {
    setDatasets((prev) => {
      const index = prev.findIndex((entry) => entry.id === updated.id);
      if (index < 0) return [...prev, updated];
      const next = [...prev];
      next[index] = updated;
      return next;
    });
  };

  const restoreWizardFromRuns = (
    activeRuns: PublishRun[],
    formList: FormTemplate[],
    datasetList: Dataset[],
    siteList: Site[],
  ) => {
    const session = activePublishSession;
    if (activeRuns.length === 0 && !session) return;

    const datasetId = session?.datasetId ?? activeRuns[0]?.datasetId;
    const activeDataset = datasetList.find((entry) => entry.id === datasetId);
    if (activeDataset) {
      setDataset(activeDataset);
      setDataMode('saved');
      dataModeRef.current = 'saved';
    }

    const restoredFormId = activeDataset?.formId ?? session?.formId;
    if (restoredFormId && formList.some((form) => form.id === restoredFormId)) {
      setSelectedFormId(restoredFormId);
      selectedFormIdRef.current = restoredFormId;
    }

    const nextSelectedSites: Record<string, boolean> = {};
    const nextFlowChoices: Record<string, string> = {};
    for (const run of activeRuns) {
      const { site, flow } = locateRunFlow(run, siteList);
      if (!site || !flow) continue;
      nextSelectedSites[site.id] = true;
      nextFlowChoices[site.id] = flow.id;
    }
    if (session) {
      for (const target of session.targets) {
        const site = siteList.find((candidate) => candidate.id === target.siteId);
        const flow = site?.flows.find((candidate) => candidate.id === target.flowId);
        if (!site || !flow) continue;
        nextSelectedSites[site.id] = true;
        nextFlowChoices[site.id] = flow.id;
      }
    }
    setSelectedSites(nextSelectedSites);
    setFlowChoices(nextFlowChoices);
    setWizardStep(4);
  };

  useEffect(() => {
    let cancelled = false;

    async function loadInitialData() {
      setLoading(true);
      try {
        // listForms zuerst: Bei der Migration alter gespeicherter Daten vergibt
        // der Main-Prozess dort formIds. Erst danach die Daten einlesen.
        const formList = await window.multifile.listForms();
        const [datasetList, siteList, runList] = await Promise.all([
          window.multifile.listDatasets(),
          window.multifile.listSites(),
          window.multifile.listRuns(),
        ]);
        if (cancelled) return;

        const nowMs = Date.now();
        const recentActiveRuns = runList.filter((run) => isRecentActiveRun(run, nowMs));
        setForms(formList);
        setDatasets(datasetList);
        setSites(siteList);
        sitesRef.current = siteList;

        const sessionSnapshot = activePublishSession;
        const sessionEntries = sessionSnapshot
          ? sessionSnapshot.targets.map((target) =>
              targetRunStateForSessionTarget(sessionSnapshot, target, runList, siteList),
            )
          : [];

        // Beim erneuten Betreten der View laufende/wartende Läufe der letzten 30 Minuten wieder einblenden.
        setTargetRuns((prev) => {
          const reconstructed = dedupeTargetRuns(
            recentActiveRuns.map((run) => targetRunStateFromRun(run, siteList)),
          );
          const reconstructedKeys = new Set(reconstructed.map((entry) => entry.key));
          const eventDrivenEntries = prev
            .filter(
              (entry) =>
                entry.run !== undefined &&
                (reconstructedKeys.has(entry.key) || isRecentActiveRun(entry.run, nowMs)),
            )
            .map((entry) => ({
              ...entry,
              totalSteps: entry.run ? inferredTotalSteps(entry.run, siteList) : entry.totalSteps,
            }));
          const mergedByKey = new Map<string, TargetRunState>();
          // Zuerst die komplette gemerkte Veröffentlichungsreihe inklusive noch wartender Ziele.
          for (const entry of sessionEntries) mergedByKey.set(entry.key, entry);
          for (const entry of reconstructed) mergedByKey.set(entry.key, entry);
          // Events, die während des Ladens ankamen, sind aktueller als der listRuns-Snapshot.
          for (const entry of eventDrivenEntries) mergedByKey.set(entry.key, entry);
          return [...mergedByKey.values()];
        });

        restoreWizardFromRuns(recentActiveRuns, formList, datasetList, siteList);
        setLoadError(null);
      } catch (err) {
        if (!cancelled) setLoadError(errorText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadInitialData();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return window.multifile.onRunUpdate((run) => {
      const key = runKey(run.datasetId, run.siteId, run.flowId);
      setTargetRuns((prev) => {
        let changed = false;
        const next = prev.map((entry) => {
          if (entry.key !== key) return entry;
          changed = true;
          return {
            ...entry,
            totalSteps: Math.max(entry.totalSteps, inferredTotalSteps(run, sitesRef.current)),
            status: run.status,
            run,
            errorMessage: run.errorMessage,
          };
        });
        if (changed) return next;
        if (!isRecentActiveRun(run, Date.now())) return prev;
        return [targetRunStateFromRun(run, sitesRef.current), ...prev];
      });
    });
  }, []);

  const selectedForm = forms.find((form) => form.id === selectedFormId);

  const formEntries = useMemo(() => {
    if (!selectedFormId) return [];
    return datasets
      .filter((entry) => entry.formId === selectedFormId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [datasets, selectedFormId]);

  const activeDataset = dataset && selectedForm && dataset.formId === selectedForm.id ? dataset : null;

  useEffect(() => {
    activeDatasetIdRef.current = activeDataset?.id ?? null;
  }, [activeDataset]);

  const selectedTargets = useMemo(() => {
    const targets: FlowTarget[] = [];
    for (const site of sites) {
      if (!selectedSites[site.id] || site.flows.length === 0) continue;
      const chosenFlowId = flowChoices[site.id];
      const flow = site.flows.find((candidate) => candidate.id === chosenFlowId) ?? site.flows[0];
      targets.push({ site, flow });
    }
    return targets;
  }, [sites, selectedSites, flowChoices]);

  const hasBlockingTargetRuns = targetRuns.some(
    (entry) => isActiveRunStatus(entry.status) || entry.status === 'pending',
  );
  const inputsLocked = publishing || hasBlockingTargetRuns;

  const missingField = selectedForm && activeDataset ? missingRequiredField(selectedForm, activeDataset) : null;

  const updateTargetRun = (key: string, update: (entry: TargetRunState) => TargetRunState) => {
    if (!mountedRef.current) return;
    setTargetRuns((prev) => prev.map((entry) => (entry.key === key ? update(entry) : entry)));
  };

  const handleDatasetSaved = (updated: Dataset) => {
    setDataset(updated);
    upsertDatasetInList(updated);
    for (const [formId, entry] of Object.entries(newEntriesRef.current)) {
      if (entry.id === updated.id) newEntriesRef.current[formId] = updated;
    }
    setStepHint(null);
    setDataError(null);
  };

  const activeEntryHasUnsavedChanges = (): boolean => {
    return !!activeDataset && isEntryFormDirty(activeDataset.id);
  };

  const unsavedEntryHint =
    'Der Eintrag hat noch ungespeicherte Änderungen. Bitte klicke in Schritt 2 auf „Eintrag speichern“.';

  const confirmDiscardUnsavedEntryChanges = (): boolean => {
    if (!activeEntryHasUnsavedChanges()) return true;
    return window.confirm(
      'Der Eintrag hat noch ungespeicherte Änderungen.\n\nWenn du jetzt fortfährst, werden diese Eingaben verworfen. Trotzdem fortfahren?',
    );
  };

  const ensureNewEntry = async (form: FormTemplate): Promise<Dataset | null> => {
    const existingEntry = newEntriesRef.current[form.id];
    if (existingEntry) {
      if (mountedRef.current) {
        setDataset(existingEntry);
        upsertDatasetInList(existingEntry);
      }
      return existingEntry;
    }

    const pendingCreation = creationPromisesRef.current.get(form.id);
    if (pendingCreation) return pendingCreation;

    if (mountedRef.current) {
      setCreatingEntries((prev) => ({ ...prev, [form.id]: true }));
      setDataError(null);
    }

    const creationPromise = (async (): Promise<Dataset | null> => {
      try {
        const created = await window.multifile.createDataset({
          formId: form.id,
          title: '',
          description: '',
          tags: [],
          files: [],
          customFields: {},
        });

        // Der Main-Prozess akzeptiert formId derzeit noch nicht direkt beim Anlegen.
        // Darum wird sie hier mit einem sofortigen Update zuverlässig verknüpft.
        let completeEntry = created;
        if (completeEntry.formId !== form.id) {
          try {
            completeEntry = await window.multifile.updateDataset({ ...completeEntry, formId: form.id });
          } catch (linkError) {
            // Ohne formId wäre der Eintrag später unsichtbar. Da er noch leer ist,
            // wird er in diesem Fehlerfall wieder entfernt, statt Datenmüll zu hinterlassen.
            await window.multifile.deleteDataset(created.id).catch(() => undefined);
            throw new Error(
              `Der neue Eintrag konnte nicht mit dem Formular verknüpft werden: ${errorText(linkError)}`,
            );
          }
        }

        newEntriesRef.current[form.id] = completeEntry;
        if (mountedRef.current) {
          upsertDatasetInList(completeEntry);
          if (selectedFormIdRef.current === form.id && dataModeRef.current === 'new') {
            setDataset(completeEntry);
          }
        }
        return completeEntry;
      } catch (err) {
        if (mountedRef.current) {
          setDataError(`Der neue Eintrag konnte nicht angelegt werden: ${errorText(err)}`);
        }
        return null;
      } finally {
        creationPromisesRef.current.delete(form.id);
        if (mountedRef.current) {
          setCreatingEntries((prev) => {
            const next = { ...prev };
            delete next[form.id];
            return next;
          });
        }
      }
    })();

    creationPromisesRef.current.set(form.id, creationPromise);
    return creationPromise;
  };

  const selectForm = (form: FormTemplate) => {
    if (inputsLocked) return;
    if (form.id === selectedFormId) return;

    const hasEntries = datasets.some((entry) => entry.formId === form.id);
    const nextMode: DataMode = hasEntries ? 'saved' : 'new';
    selectedFormIdRef.current = form.id;
    dataModeRef.current = nextMode;
    setSelectedFormId(form.id);
    setDataMode(nextMode);
    setDataset(null);
    setEditingSavedEntry(false);
    setStepHint(null);
    setDataError(null);
  };

  const chooseDataMode = (mode: DataMode) => {
    if (inputsLocked || mode === dataMode) return;
    if (!confirmDiscardUnsavedEntryChanges()) {
      setStepHint(unsavedEntryHint);
      return;
    }
    dataModeRef.current = mode;
    setDataMode(mode);
    setDataset(null);
    setEditingSavedEntry(false);
    setStepHint(null);
    setDataError(null);
    if (mode === 'new' && selectedForm) void ensureNewEntry(selectedForm);
  };

  const selectSavedEntry = (entryId: string) => {
    if (inputsLocked) return;
    if (entryId !== activeDataset?.id && !confirmDiscardUnsavedEntryChanges()) {
      setStepHint(unsavedEntryHint);
      return;
    }
    const entry = formEntries.find((candidate) => candidate.id === entryId);
    setDataset(entry ?? null);
    setEditingSavedEntry(false);
    setStepHint(null);
  };

  const toggleEditingSavedEntry = () => {
    if (editingSavedEntry && !confirmDiscardUnsavedEntryChanges()) {
      setStepHint(unsavedEntryHint);
      return;
    }
    setEditingSavedEntry((current) => !current);
    setStepHint(null);
  };

  const toggleSite = (site: Site, checked: boolean) => {
    if (inputsLocked || site.flows.length === 0) return;
    setSelectedSites((prev) => ({ ...prev, [site.id]: checked }));
    if (checked) {
      setFlowChoices((prev) => {
        const existing = prev[site.id];
        if (existing && site.flows.some((flow) => flow.id === existing)) return prev;
        return { ...prev, [site.id]: site.flows[0].id };
      });
    }
    setStepHint(null);
  };

  const chooseFlow = (siteId: string, flowId: string) => {
    if (inputsLocked) return;
    setFlowChoices((prev) => ({ ...prev, [siteId]: flowId }));
    setStepHint(null);
  };

  const openExternal = (url: string) => {
    window.multifile.openExternal(url).catch((err) => {
      if (mountedRef.current) setPublishError(`Link konnte nicht geöffnet werden: ${errorText(err)}`);
    });
  };

  const abortRun = (runId: string) => {
    void window.multifile.abortRun(runId).catch((err) => {
      if (mountedRef.current) setPublishError(`Lauf konnte nicht abgebrochen werden: ${errorText(err)}`);
    });
  };

  const goBack = () => {
    if (wizardStep === 2 && !confirmDiscardUnsavedEntryChanges()) {
      setStepHint(unsavedEntryHint);
      return;
    }
    setStepHint(null);
    setWizardStep((current) => (current > 1 ? ((current - 1) as WizardStep) : current));
  };

  const goNext = () => {
    setStepHint(null);

    if (wizardStep === 1) {
      if (!selectedForm) {
        setStepHint('Bitte wähle zuerst ein Formular aus.');
        return;
      }
      setWizardStep(2);
      if (dataMode === 'new') void ensureNewEntry(selectedForm);
      return;
    }

    if (wizardStep === 2) {
      if (!selectedForm) {
        setStepHint('Bitte wähle zuerst ein Formular aus.');
        setWizardStep(1);
        return;
      }
      if (!activeDataset) {
        setStepHint(
          dataMode === 'saved'
            ? 'Bitte wähle einen gespeicherten Eintrag aus.'
            : 'Bitte warte, bis der neue Eintrag angelegt wurde, und fülle dann das Formular aus.',
        );
        return;
      }
      if (activeEntryHasUnsavedChanges()) {
        setStepHint(unsavedEntryHint);
        return;
      }
      const missing = missingRequiredField(selectedForm, activeDataset);
      if (missing) {
        setStepHint(missingFieldMessage(missing));
        return;
      }
      setWizardStep(3);
      return;
    }

    if (wizardStep === 3) {
      if (selectedTargets.length === 0) {
        setStepHint('Bitte wähle mindestens eine Seite mit einem Ablauf aus.');
        return;
      }
      setWizardStep(4);
    }
  };

  const startPublishing = async () => {
    const publishDataset = activeDataset;
    if (!selectedForm || !publishDataset) {
      setPublishError('Bitte wähle zuerst ein Formular und einen vollständig gespeicherten Eintrag.');
      setWizardStep(2);
      return;
    }

    const missing = missingRequiredField(selectedForm, publishDataset);
    if (missing) {
      setStepHint(missingFieldMessage(missing));
      setWizardStep(2);
      return;
    }

    if (activeEntryHasUnsavedChanges()) {
      setStepHint(unsavedEntryHint);
      setWizardStep(2);
      return;
    }

    if (selectedTargets.length === 0) {
      setStepHint('Bitte wähle mindestens eine Seite mit einem Ablauf aus.');
      setWizardStep(3);
      return;
    }

    if (publishingRef.current || hasBlockingTargetRuns) return;
    publishingRef.current = true;

    const datasetId = publishDataset.id;
    const session: PublishSession = {
      datasetId,
      formId: selectedForm.id,
      startedAtMs: Date.now(),
      targets: selectedTargets.map((target) => ({
        siteId: target.site.id,
        flowId: target.flow.id,
        siteName: target.site.name,
        flowName: target.flow.name,
        totalSteps: target.flow.steps.length,
      })),
    };
    activePublishSession = session;

    const initialRuns = selectedTargets.map<TargetRunState>((target) => ({
      key: runKey(datasetId, target.site.id, target.flow.id),
      siteId: target.site.id,
      flowId: target.flow.id,
      siteName: target.site.name,
      flowName: target.flow.name,
      totalSteps: target.flow.steps.length,
      status: 'pending',
    }));

    setPublishError(null);
    setTargetRuns(initialRuns);
    setPublishing(true);

    try {
      // Wichtig: bewusst sequentiell — pro Ziel wird der vorherige Lauf vollständig abgewartet.
      for (const target of selectedTargets) {
        const key = runKey(datasetId, target.site.id, target.flow.id);
        updateTargetRun(key, (entry) => ({ ...entry, status: 'running' }));
        try {
          const finishedRun = await window.multifile.runFlow(datasetId, target.site.id, target.flow.id, {
            autoSubmit: false,
            keepOpen: true,
          });
          updateTargetRun(key, (entry) => ({
            ...entry,
            status: finishedRun.status,
            run: finishedRun,
            errorMessage: finishedRun.errorMessage,
          }));
        } catch (err) {
          updateTargetRun(key, (entry) => ({
            ...entry,
            status: 'error',
            errorMessage: errorText(err),
          }));
        }
      }
    } finally {
      if (activePublishSession === session) activePublishSession = null;
      publishingRef.current = false;
      if (mountedRef.current) setPublishing(false);
    }
  };

  const successfulTargetRunCount = targetRuns.filter((entry) => entry.status === 'success').length;
  const errorTargetRunCount = targetRuns.filter((entry) => entry.status === 'error').length;
  const allTargetRunsFinished =
    targetRuns.length > 0 && targetRuns.every((entry) => isFinishedRunStatus(entry.status));
  const summaryColor: 'green' | 'amber' | 'red' =
    successfulTargetRunCount === targetRuns.length
      ? 'green'
      : successfulTargetRunCount === 0 && errorTargetRunCount === targetRuns.length
        ? 'red'
        : 'amber';

  const creatingNewEntry = !!selectedForm && !!creatingEntries[selectedForm.id];
  const nextDisabled = loading || (wizardStep === 1 && !selectedForm) || (wizardStep === 2 && creatingNewEntry);
  const canPublish =
    !loading &&
    !inputsLocked &&
    !!selectedForm &&
    !!activeDataset &&
    selectedTargets.length > 0 &&
    !missingField;

  const goToForms = () => {
    nav.go({ view: 'forms' });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">Veröffentlichen</div>
          <div className="page-subtitle">
            Wähle ein Formular, gib Daten ein oder lade gespeicherte Daten, wähle Ziele und starte die Abläufe.
          </div>
        </div>
      </div>

      {loadError && <ErrorBox message={loadError} onClose={() => setLoadError(null)} />}
      {publishError && <ErrorBox message={publishError} onClose={() => setPublishError(null)} />}
      {dataError && <ErrorBox message={dataError} onClose={() => setDataError(null)} />}

      {loading ? (
        <div className="card flex-center gap-8">
          <Spinner /> Formulare, gespeicherte Daten, Seiten und Läufe werden geladen…
        </div>
      ) : (
        <>
          <WizardProgress currentStep={wizardStep} />

          {wizardStep === 1 && (
            <>
              <h3 className="section-title">1. Formular wählen</h3>
              {forms.length === 0 ? (
                <EmptyState
                  icon="📝"
                  title="Noch keine Formulare vorhanden"
                  text="Ein Formular legt fest, welche Angaben du für eine Veröffentlichung brauchst — zum Beispiel Titel, Beschreibung, Tags und Bilder."
                  action={
                    <button type="button" className="btn primary" onClick={goToForms}>
                      Formular anlegen
                    </button>
                  }
                />
              ) : (
                <div className="grid-3">
                  {forms.map((form) => {
                    const selected = form.id === selectedFormId;
                    return (
                      <div
                        key={form.id}
                        className="card hoverable"
                        role="button"
                        tabIndex={inputsLocked ? -1 : 0}
                        aria-pressed={selected}
                        style={
                          selected
                            ? { borderColor: 'var(--accent)', background: 'var(--accent-dim)' }
                            : inputsLocked
                              ? { opacity: 0.65, cursor: 'not-allowed' }
                              : undefined
                        }
                        onClick={() => selectForm(form)}
                        onKeyDown={(event) => {
                          if ((event.key === 'Enter' || event.key === ' ') && !inputsLocked) {
                            event.preventDefault();
                            selectForm(form);
                          }
                        }}
                      >
                        <div className="card-header">
                          <div>
                            <div className="card-title">{form.name}</div>
                            <div className="card-meta">
                              {form.fields.length === 1 ? '1 Feld' : `${form.fields.length} Felder`}
                            </div>
                          </div>
                          {selected && <Badge color="blue">Ausgewählt</Badge>}
                        </div>
                        {form.description && <p className="muted mt-8">{form.description}</p>}
                        <div className="tag-list mt-8">
                          {form.fields.map((field, fieldIndex) => (
                            <span className="tag-chip" key={`${field.key}-${fieldIndex}`}>
                              {field.label}
                              {field.required ? ' *' : ''}
                            </span>
                          ))}
                        </div>
                        {form.fields.some((field) => field.required) && <div className="faint mt-8">* Pflichtfeld</div>}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {wizardStep === 2 && selectedForm && (
            <>
              <h3 className="section-title">2. Daten eingeben oder laden</h3>
              <div className="grid-2">
                <label
                  className="card hoverable"
                  style={
                    dataMode === 'saved'
                      ? { borderColor: 'var(--accent)', background: 'var(--accent-dim)' }
                      : formEntries.length === 0
                        ? { opacity: 0.55, cursor: 'not-allowed' }
                        : undefined
                  }
                >
                  <div className="flex-center gap-8">
                    <input
                      type="radio"
                      name="publish-data-mode"
                      checked={dataMode === 'saved'}
                      disabled={inputsLocked || formEntries.length === 0}
                      onChange={() => chooseDataMode('saved')}
                    />
                    <div>
                      <div className="card-title">Gespeicherte Daten laden</div>
                      <div className="card-meta">
                        {formEntries.length === 0
                          ? 'Für dieses Formular gibt es noch keine gespeicherten Einträge.'
                          : entryCountLabel(formEntries.length)}
                      </div>
                    </div>
                  </div>
                </label>

                <label
                  className="card hoverable"
                  style={
                    dataMode === 'new'
                      ? { borderColor: 'var(--accent)', background: 'var(--accent-dim)' }
                      : undefined
                  }
                >
                  <div className="flex-center gap-8">
                    <input
                      type="radio"
                      name="publish-data-mode"
                      checked={dataMode === 'new'}
                      disabled={inputsLocked}
                      onChange={() => chooseDataMode('new')}
                    />
                    <div>
                      <div className="card-title">Neu eingeben</div>
                      <div className="card-meta">Lege einen neuen wiederverwendbaren Eintrag an.</div>
                    </div>
                  </div>
                </label>
              </div>

              <div className="card">
                <div className="flex-center gap-8 mb-8">
                  <Badge color="blue">Formular</Badge>
                  <span className="card-title">{selectedForm.name}</span>
                </div>
                <div className="faint">
                  Die Eingaben werden automatisch gespeichert und können später wiederverwendet werden. Klicke dafür
                  nach dem Ausfüllen auf „Eintrag speichern“; Dateien werden sofort übernommen.
                </div>
              </div>

              {dataMode === 'saved' ? (
                <div className="card">
                  <div className="field">
                    <label>Gespeicherten Eintrag wählen</label>
                    <select
                      className="select"
                      value={activeDataset?.id ?? ''}
                      disabled={inputsLocked || formEntries.length === 0}
                      onChange={(event) => selectSavedEntry(event.target.value)}
                    >
                      <option value="" disabled>
                        Bitte Eintrag wählen…
                      </option>
                      {formEntries.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {(entry.title.trim() || 'Ohne Titel') + ' — ' + formatDateTime(entry.updatedAt)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeDataset ? (
                    <>
                      <div className="card" style={{ background: 'var(--bg-overlay)' }}>
                        <div className="card-header">
                          <div>
                            <div className="card-title">{activeDataset.title.trim() || 'Ohne Titel'}</div>
                            <div className="card-meta">
                              {activeDataset.tags.length === 1 ? '1 Tag' : `${activeDataset.tags.length} Tags`} ·{' '}
                              {imageCount(activeDataset) === 1 ? '1 Bild' : `${imageCount(activeDataset)} Bilder`} ·{' '}
                              {nonImageFileCount(activeDataset) === 1
                                ? '1 Datei'
                                : `${nonImageFileCount(activeDataset)} Dateien`}{' '}
                              · geändert am {formatDateTime(activeDataset.updatedAt)}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn small"
                            disabled={inputsLocked}
                            onClick={toggleEditingSavedEntry}
                          >
                            {editingSavedEntry ? 'Bearbeiten schließen' : 'Eintrag bearbeiten'}
                          </button>
                        </div>
                      </div>

                      {editingSavedEntry && (
                        <EntryForm form={selectedForm} dataset={activeDataset} onSaved={handleDatasetSaved} />
                      )}
                    </>
                  ) : (
                    <div className="faint">Wähle oben einen Eintrag aus, um seine Zusammenfassung zu sehen.</div>
                  )}
                </div>
              ) : (
                <div>
                  {creatingNewEntry && (
                    <div className="card flex-center gap-8">
                      <Spinner /> Neuer Eintrag wird vorbereitet…
                    </div>
                  )}

                  {!creatingNewEntry && !activeDataset && (
                    <div className="card">
                      <div className="flex-between wrap gap-12">
                        <span className="muted">Der neue Eintrag konnte noch nicht vorbereitet werden.</span>
                        <button
                          type="button"
                          className="btn"
                          disabled={inputsLocked}
                          onClick={() => void ensureNewEntry(selectedForm)}
                        >
                          Erneut versuchen
                        </button>
                      </div>
                    </div>
                  )}

                  {activeDataset && (
                    <div className="card">
                      <EntryForm form={selectedForm} dataset={activeDataset} onSaved={handleDatasetSaved} />
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {wizardStep === 3 && (
            <>
              <h3 className="section-title">3. Ziele wählen</h3>
              {sites.length === 0 ? (
                <EmptyState
                  icon="🌐"
                  title="Keine Seiten vorhanden"
                  text="Lege zuerst eine Seite an, logge dich ein und zeichne einen Ablauf auf."
                  action={
                    <button className="btn primary" onClick={() => nav.go({ view: 'sites' })}>
                      Seite anlegen
                    </button>
                  }
                />
              ) : (
                sites.map((site) => {
                  const selected = !!selectedSites[site.id];
                  const chosenFlowId = flowChoices[site.id];
                  const chosenFlow = site.flows.find((flow) => flow.id === chosenFlowId) ?? site.flows[0];
                  const hasFlows = site.flows.length > 0;
                  return (
                    <div className="card" key={site.id}>
                      <label className="flex-center gap-8 wrap">
                        <input
                          type="checkbox"
                          checked={selected}
                          disabled={inputsLocked || !hasFlows}
                          onChange={(event) => toggleSite(site, event.target.checked)}
                        />
                        <span className="card-title">{site.name}</span>
                        <Badge color={hasFlows ? 'blue' : undefined}>{flowCountLabel(site.flows.length)}</Badge>
                        <span className="faint">{site.baseUrl}</span>
                      </label>

                      {!hasFlows ? (
                        <div
                          className="flex-center gap-8 wrap mt-8"
                          style={{
                            paddingLeft: 26,
                            color: 'var(--amber)',
                          }}
                        >
                          <span>Diese Seite hat noch keinen Ablauf und kann deshalb nicht gewählt werden.</span>
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => nav.go({ view: 'siteDetail', siteId: site.id })}
                          >
                            Ablauf anlegen →
                          </button>
                        </div>
                      ) : site.flows.length === 1 ? (
                        <div className="mt-8" style={{ paddingLeft: 26 }}>
                          <span className={selected ? '' : 'faint'}>
                            Ablauf: {site.flows[0].name} ({stepCountLabel(site.flows[0].steps.length)})
                          </span>
                        </div>
                      ) : (
                        <div className="mt-8" style={{ paddingLeft: 26, maxWidth: 460 }}>
                          <div className="field" style={{ marginBottom: 0 }}>
                            <label>Ablauf für diese Seite</label>
                            <select
                              className="select"
                              value={chosenFlow?.id ?? ''}
                              disabled={inputsLocked || !selected}
                              onChange={(event) => chooseFlow(site.id, event.target.value)}
                            >
                              {site.flows.map((flow) => (
                                <option key={flow.id} value={flow.id}>
                                  {flow.name} ({stepCountLabel(flow.steps.length)})
                                </option>
                              ))}
                            </select>
                            {!selected && <div className="hint">Haken setzen, um einen Ablauf zu wählen.</div>}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}

          {wizardStep === 4 && (
            <>
              <h3 className="section-title">4. Senden</h3>
              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">Bereit zum Veröffentlichen?</div>
                    <div className="card-meta">
                      Formular: {selectedForm?.name ?? 'nicht gewählt'} · Eintrag:{' '}
                      {activeDataset?.title.trim() || 'nicht gewählt'} · {targetCountLabel(selectedTargets.length)}
                    </div>
                  </div>
                  <Badge color={inputsLocked ? 'blue' : canPublish ? 'green' : 'amber'}>
                    {inputsLocked ? 'Läuft' : canPublish ? 'Bereit' : 'Noch nicht vollständig'}
                  </Badge>
                </div>

                {selectedTargets.length > 0 && (
                  <div className="mt-8">
                    <div className="faint mb-8">Gewählte Ziele:</div>
                    <div className="flex wrap gap-8">
                      {selectedTargets.map((target) => (
                        <span className="tag-chip" key={`${target.site.id}:${target.flow.id}`}>
                          {target.site.name} — {target.flow.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  className="card mt-16"
                  style={{ borderColor: 'var(--amber)', background: 'var(--amber-dim)', marginBottom: 0 }}
                >
                  <div className="flex-center gap-8 wrap">
                    <Badge color="amber">Wichtig</Badge>
                    <span>
                      Der letzte Absenden-Klick wird nicht automatisch ausgeführt. Du kannst jede Seite vorher prüfen
                      und bestätigst den finalen Klick selbst. Die Browser-Tabs bleiben nach den Läufen geöffnet.
                    </span>
                  </div>
                </div>

                <div className="flex-between wrap gap-12 mt-16">
                  <div className="faint">
                    Die Abläufe starten nacheinander. Du siehst darunter sofort den live aktualisierten Status.
                  </div>
                  <button
                    type="button"
                    className="btn primary large"
                    disabled={!canPublish}
                    onClick={() => void startPublishing()}
                  >
                    {inputsLocked ? 'Veröffentlichung läuft…' : 'Jetzt veröffentlichen'}
                  </button>
                </div>
              </div>
            </>
          )}

          <div className="card flex-between wrap gap-12">
            <button type="button" className="btn ghost" disabled={wizardStep === 1} onClick={goBack}>
              ← Zurück
            </button>
            <div className="flex-center gap-8 wrap">
              {stepHint && <span style={{ color: 'var(--amber)' }}>{stepHint}</span>}
              {wizardStep < 4 && (
                <button type="button" className="btn primary" disabled={nextDisabled} onClick={goNext}>
                  Weiter →
                </button>
              )}
            </div>
          </div>

          {targetRuns.length > 0 && (
            <>
              <h3 className="section-title">Live-Status</h3>
              {allTargetRunsFinished && (
                <div
                  className="card"
                  style={{
                    borderColor: `var(--${summaryColor})`,
                    background: `var(--${summaryColor}-dim)`,
                  }}
                >
                  <div className="flex-center gap-8">
                    <Badge color={summaryColor}>Zusammenfassung</Badge>
                    <span>
                      {successfulTargetRunCount} von {targetRuns.length} Veröffentlichungen erfolgreich
                    </span>
                  </div>
                </div>
              )}
              {targetRuns.some((entry) => entry.status === 'waiting_user') && (
                <div className="card" style={{ borderColor: 'var(--amber)', background: 'var(--amber-dim)' }}>
                  <div className="flex-center gap-8">
                    <Badge color="amber">Hinweis</Badge>
                    <span>
                      Läufe im Wartestatus kannst du im Browser-Fenster manuell fortsetzen —
                      Bestätigungsdialoge erscheinen automatisch.
                    </span>
                  </div>
                </div>
              )}

              {targetRuns.map((entry) => {
                const progress = completedSteps(entry.run, entry.totalSteps);
                const progressPercent = entry.totalSteps > 0 ? Math.round((progress / entry.totalSteps) * 100) : 0;
                const urls = capturedUrls(entry.run);
                const isActive = isActiveRunStatus(entry.status);
                const latestLog = entry.run?.log[entry.run.log.length - 1];
                return (
                  <div className="card" key={entry.key}>
                    <div className="card-header">
                      <div>
                        <div className="card-title">
                          {entry.siteName} — {entry.flowName}
                        </div>
                        <div className="card-meta">
                          Schritt {progress}/{entry.totalSteps}
                          {latestLog?.message ? ` · ${latestLog.message}` : ''}
                        </div>
                      </div>
                      <div className="card-actions">
                        {statusBadge(entry.status)}
                        {isActive && entry.run && (
                          <button className="btn small danger" onClick={() => abortRun(entry.run!.id)}>
                            Abbrechen
                          </button>
                        )}
                      </div>
                    </div>

                    {entry.totalSteps > 0 && (
                      <div
                        style={{
                          height: 6,
                          background: 'var(--bg)',
                          borderRadius: 4,
                          overflow: 'hidden',
                          margin: '10px 0',
                        }}
                      >
                        <div
                          style={{
                            width: `${progressPercent}%`,
                            height: '100%',
                            background:
                              entry.status === 'error'
                                ? 'var(--red)'
                                : entry.status === 'success'
                                  ? 'var(--green)'
                                  : entry.status === 'aborted'
                                    ? 'var(--text-faint)'
                                    : 'var(--amber)',
                            transition: 'width 0.2s ease',
                          }}
                        />
                      </div>
                    )}

                    {isActive && entry.run && entry.run.log.length > 0 && (
                      <div className="log-view mb-8">
                        {entry.run.log.slice(-6).map((logEntry, index) => (
                          <div className={`log-line ${logEntry.status}`} key={`${logEntry.at}-${logEntry.stepId}-${index}`}>
                            <span className="time">{formatLogTime(logEntry.at)}</span>
                            <span className="msg">
                              {logEntry.stepIndex >= 0 ? `Schritt ${logEntry.stepIndex + 1}: ` : ''}
                              {logEntry.message ?? logEntry.stepType}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {entry.status === 'success' && urls.length > 0 && (
                      <div className="mt-8">
                        <div className="faint mb-8">Erkannte URLs:</div>
                        <div className="flex wrap gap-8">
                          {urls.map(({ key, url }) => (
                            <a
                              key={key}
                              href={url}
                              onClick={(event) => {
                                event.preventDefault();
                                openExternal(url);
                              }}
                              style={{
                                color: 'var(--accent)',
                                maxWidth: '100%',
                                overflowWrap: 'anywhere',
                              }}
                            >
                              {key}: {url}
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {(entry.status === 'error' || entry.errorMessage) && (
                      <div className="mt-8" style={{ color: 'var(--red)' }}>
                        {entry.errorMessage ?? entry.run?.errorMessage ?? 'Unbekannter Fehler'}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </>
      )}
    </div>
  );
}
