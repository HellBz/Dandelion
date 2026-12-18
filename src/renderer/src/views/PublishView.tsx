import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { Dataset, Flow, FormFieldDef, FormTemplate, PublishRun, RunStatus, Site, SiteLogin } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, BrowserVisibilitySelect, browserVisibilityToOverride, EmptyState, ErrorBox, Field, Modal, Spinner, type BrowserVisibility } from '../components';
import { ScheduleFieldsEditor, buildScheduleFromDraft, defaultScheduleDraft, type ScheduleDraft } from './ScheduleFields';
import { SchedulerSettings } from './SchedulerSettings';
import { MIN_SCHEDULER_INTERVAL_MINUTES, validateSchedulerSchedule } from '@shared/scheduleUtils';
import { clearDirtyGuard, setDirtyGuard } from '../dirtyGuard';
import { EntryForm, isEntryFormDirty } from './EntryForm';
import { staticT as t, staticTp, useI18n, currentLocale, type TranslationKey } from '../i18n';

interface FlowTarget {
  site: Site;
  flow: Flow;
}

interface LoginTarget extends FlowTarget {
  login: SiteLogin;
}

interface TargetRunState {
  key: string;
  siteId: string;
  flowId: string;
  loginId?: string;
  loginName?: string;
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
  loginId?: string;
  loginName?: string;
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

const WIZARD_STEPS: Array<{ step: WizardStep; labelKey: TranslationKey }> = [
  { step: 1, labelKey: 'publish.wizard.form' },
  { step: 2, labelKey: 'publish.wizard.data' },
  { step: 3, labelKey: 'publish.wizard.targets' },
  { step: 4, labelKey: 'publish.wizard.send' },
];

function runKey(datasetId: string | undefined, siteId: string, flowId: string, loginId?: string): string {
  return `${datasetId}:${siteId}:${flowId}:${loginId ?? ''}`;
}

/** Expandiert die Seitenauswahl auf konkrete Läufe: ein Login oder alle Logins pro Seite. */
function expandTargetsWithLogins(
  targets: FlowTarget[],
  logins: SiteLogin[],
  loginChoices: Record<string, string>,
  allLogins: Record<string, boolean>,
): LoginTarget[] {
  const expanded: LoginTarget[] = [];
  for (const target of targets) {
    const siteLogins = logins.filter((login) => login.siteId === target.site.id);
    if (siteLogins.length === 0) continue;
    if (allLogins[target.site.id]) {
      for (const login of siteLogins) expanded.push({ ...target, login });
      continue;
    }
    const chosen =
      siteLogins.find((login) => login.id === loginChoices[target.site.id]) ??
      siteLogins.find((login) => login.isDefault) ??
      siteLogins[0];
    expanded.push({ ...target, login: chosen });
  }
  return expanded;
}

function statusBadge(status: RunStatus) {
  switch (status) {
    case 'running':
      return <Badge color="amber">{t('status.running')}</Badge>;
    case 'waiting_user':
      return <Badge color="amber">{t('status.waitingUser')}</Badge>;
    case 'success':
      return <Badge color="green">{t('status.success')}</Badge>;
    case 'error':
      return <Badge color="red">{t('status.error')}</Badge>;
    case 'aborted':
      return <Badge>{t('status.aborted')}</Badge>;
    case 'pending':
      return <Badge color="blue">{t('status.pending')}</Badge>;
  }
}

function stepCountLabel(count: number): string {
  return staticTp('count.step', count);
}

function flowCountLabel(count: number): string {
  return staticTp('count.flow', count);
}

function targetCountLabel(count: number): string {
  return staticTp('count.target', count);
}

function entryCountLabel(count: number): string {
  return staticTp('count.entry', count);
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
  return date.toLocaleString(currentLocale());
}

function formatLogTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleTimeString(currentLocale());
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
  // Der Titel ist nur dann Pflicht, wenn das Formular ihn überhaupt als
  // Pflichtfeld enthält. Formulare ohne Titel-Feld (insbesondere leere
  // Ablauf-Formulare) dürfen sonst nicht durch eine unsichtbare Regel sperren.
  const titleField = form.fields.find((field) => field.key === 'title');
  if (titleField?.required && dataset.title.trim().length === 0) return titleField;

  for (const field of form.fields) {
    if (!field.required || field.key === 'title') continue;
    if (isFieldValueMissing(field, dataset)) return field;
  }
  return null;
}

function missingFieldMessage(field: FormFieldDef): string {
  return t('publish.missingField', { name: field.label });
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
    key: runKey(run.datasetId, run.siteId, run.flowId, run.loginId),
    siteId: run.siteId,
    flowId: run.flowId,
    loginId: run.loginId,
    loginName: run.loginName,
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
  if (target.loginId && run.loginId !== target.loginId) return false;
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
    key: runKey(session.datasetId, target.siteId, target.flowId, target.loginId),
    siteId: target.siteId,
    flowId: target.flowId,
    loginId: target.loginId,
    loginName: target.loginName,
    siteName: target.siteName,
    flowName: target.flowName,
    totalSteps: target.totalSteps,
    status: 'pending',
  };
}

function WizardProgress({ currentStep }: { currentStep: WizardStep }) {
  const { t, tp, locale } = useI18n();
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
                    color: active ? 'var(--on-accent)' : done ? 'var(--green)' : 'var(--text-dim)',
                    border: `1px solid ${active ? 'var(--accent)' : done ? 'var(--green)' : 'var(--border)'}`,
                  }}
                >
                  {done ? '✓' : item.step}
                </span>
                <span style={{ fontWeight: active ? 700 : 500 }}>{t(item.labelKey)}</span>
              </div>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

export function PublishView({ nav }: ViewProps) {
  const { t, tp, locale } = useI18n();
  const [forms, setForms] = useState<FormTemplate[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [logins, setLogins] = useState<SiteLogin[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [stepHint, setStepHint] = useState<string | null>(null);
  const [browserVisibility, setBrowserVisibility] = useState<BrowserVisibility>('default');
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [scheduleDraft, setScheduleDraft] = useState<ScheduleDraft>(defaultScheduleDraft());
  const [scheduleSaving, setScheduleSaving] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [scheduleSavedInfo, setScheduleSavedInfo] = useState<string | null>(null);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [dataMode, setDataMode] = useState<DataMode>('new');
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [editingSavedEntry, setEditingSavedEntry] = useState(false);
  const [creatingEntries, setCreatingEntries] = useState<Record<string, boolean>>({});

  const [selectedSites, setSelectedSites] = useState<Record<string, boolean>>({});
  const [flowChoices, setFlowChoices] = useState<Record<string, string>>({});
  const [loginChoices, setLoginChoices] = useState<Record<string, string>>({});
  const [allLogins, setAllLogins] = useState<Record<string, boolean>>({});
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
    const nextLoginChoices: Record<string, string> = {};
    const loginIdsBySite = new Map<string, Set<string>>();
    const rememberLogin = (siteId: string, loginId?: string) => {
      if (!loginId) return;
      nextLoginChoices[siteId] = loginId;
      if (!loginIdsBySite.has(siteId)) loginIdsBySite.set(siteId, new Set());
      loginIdsBySite.get(siteId)!.add(loginId);
    };
    for (const run of activeRuns) {
      const { site, flow } = locateRunFlow(run, siteList);
      if (!site || !flow) continue;
      nextSelectedSites[site.id] = true;
      nextFlowChoices[site.id] = flow.id;
      rememberLogin(site.id, run.loginId);
    }
    if (session) {
      for (const target of session.targets) {
        const site = siteList.find((candidate) => candidate.id === target.siteId);
        const flow = site?.flows.find((candidate) => candidate.id === target.flowId);
        if (!site || !flow) continue;
        nextSelectedSites[site.id] = true;
        nextFlowChoices[site.id] = flow.id;
        rememberLogin(site.id, target.loginId);
      }
    }
    const nextAllLogins: Record<string, boolean> = {};
    for (const [siteId, ids] of loginIdsBySite) {
      if (ids.size > 1) nextAllLogins[siteId] = true;
    }
    setSelectedSites(nextSelectedSites);
    setFlowChoices(nextFlowChoices);
    setLoginChoices(nextLoginChoices);
    setAllLogins(nextAllLogins);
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
        const [datasetList, siteList, runList, loginList] = await Promise.all([
          window.multifile.listDatasets(),
          window.multifile.listSites(),
          window.multifile.listRuns(),
          window.multifile.listLogins(),
        ]);
        if (cancelled) return;

        const nowMs = Date.now();
        const recentActiveRuns = runList.filter((run) => isRecentActiveRun(run, nowMs));
        setForms(formList);
        setDatasets(datasetList);
        setSites(siteList);
        setLogins(loginList);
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
      const key = runKey(run.datasetId, run.siteId, run.flowId, run.loginId);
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

  const executionTargets = useMemo(
    () => expandTargetsWithLogins(selectedTargets, logins, loginChoices, allLogins),
    [selectedTargets, logins, loginChoices, allLogins],
  );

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
    t('publish.unsavedEntryHint');

  const confirmDiscardUnsavedEntryChanges = (): boolean => {
    if (!activeEntryHasUnsavedChanges()) return true;
    return window.confirm(
      t('confirm.discardUnsavedEntry'),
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
          title: form.fields.length === 0 ? t('formDetail.newEntryTitle') : '',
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
              t('errors.newEntryLink', { error: errorText(linkError) }),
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
          setDataError(t('errors.newEntryCreate', { error: errorText(err) }));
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
      const siteLogins = logins.filter((login) => login.siteId === site.id);
      const fallbackLogin = siteLogins.find((login) => login.isDefault) ?? siteLogins[0];
      if (fallbackLogin) {
        setLoginChoices((prev) => (
          prev[site.id] && siteLogins.some((login) => login.id === prev[site.id])
            ? prev
            : { ...prev, [site.id]: fallbackLogin.id }
        ));
      }
    }
    setStepHint(null);
  };

  const chooseFlow = (siteId: string, flowId: string) => {
    if (inputsLocked) return;
    setFlowChoices((prev) => ({ ...prev, [siteId]: flowId }));
    setStepHint(null);
  };

  const chooseLogin = (siteId: string, loginId: string) => {
    if (inputsLocked) return;
    setLoginChoices((prev) => ({ ...prev, [siteId]: loginId }));
    setStepHint(null);
  };

  const toggleAllLogins = (siteId: string, checked: boolean) => {
    if (inputsLocked) return;
    setAllLogins((prev) => ({ ...prev, [siteId]: checked }));
    setStepHint(null);
  };

  const openExternal = (url: string) => {
    window.multifile.openExternal(url).catch((err) => {
      if (mountedRef.current) setPublishError(t('errors.linkOpen', { error: errorText(err) }));
    });
  };

  const abortRun = (runId: string) => {
    void window.multifile.abortRun(runId).catch((err) => {
      if (mountedRef.current) setPublishError(t('errors.runAbort', { error: errorText(err) }));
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
        setStepHint(t('publish.selectFormFirst'));
        return;
      }
      setWizardStep(2);
      if (dataMode === 'new') void ensureNewEntry(selectedForm);
      return;
    }

    if (wizardStep === 2) {
      if (!selectedForm) {
        setStepHint(t('publish.selectFormFirst'));
        setWizardStep(1);
        return;
      }
      if (!activeDataset) {
        setStepHint(
          dataMode === 'saved'
            ? t('publish.selectEntryFirst')
            : t('publish.waitForNewEntry'),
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
        setStepHint(t('publish.selectTargetFirst'));
        return;
      }
      if (executionTargets.length === 0) {
        setStepHint(t('publish.noLogins'));
        return;
      }
      setWizardStep(4);
    }
  };

  const startPublishing = async () => {
    const publishDataset = activeDataset;
    if (!selectedForm || !publishDataset) {
      setPublishError(t('publish.selectCompleteEntry'));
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
      setStepHint(t('publish.selectTargetFirst'));
      setWizardStep(3);
      return;
    }

    if (executionTargets.length === 0) {
      setStepHint(t('publish.noLogins'));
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
      targets: executionTargets.map((target) => ({
        siteId: target.site.id,
        flowId: target.flow.id,
        siteName: target.site.name,
        flowName: target.flow.name,
        totalSteps: target.flow.steps.length,
        loginId: target.login.id,
        loginName: target.login.name,
      })),
    };
    activePublishSession = session;

    const initialRuns = executionTargets.map<TargetRunState>((target) => ({
      key: runKey(datasetId, target.site.id, target.flow.id, target.login.id),
      siteId: target.site.id,
      flowId: target.flow.id,
      siteName: target.site.name,
      flowName: target.flow.name,
      loginId: target.login.id,
      loginName: target.login.name,
      totalSteps: target.flow.steps.length,
      status: 'pending',
    }));

    setPublishError(null);
    setTargetRuns(initialRuns);
    setPublishing(true);

    try {
      // Wichtig: bewusst sequentiell — pro Ziel wird der vorherige Lauf vollständig abgewartet.
      for (const target of executionTargets) {
        const key = runKey(datasetId, target.site.id, target.flow.id, target.login.id);
        updateTargetRun(key, (entry) => ({ ...entry, status: 'running' }));
        try {
          const finishedRun = await window.multifile.runFlow(datasetId, target.site.id, target.flow.id, {
            autoSubmit: false,
            keepOpen: true,
            loginId: target.login.id,
            headlessOverride: browserVisibilityToOverride(browserVisibility),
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
    executionTargets.length > 0 &&
    !missingField;

  const saveAsSchedule = async () => {
    const publishDataset = activeDataset;
    if (!publishDataset || scheduleSaving) return;
    const schedule = buildScheduleFromDraft(scheduleDraft);
    const validationError = validateSchedulerSchedule(schedule);
    if (validationError) {
      setScheduleError(
        validationError === 'timeInvalid'
          ? t('settings.scheduler.validation.timeInvalid')
          : validationError === 'weekdaysRequired'
            ? t('settings.scheduler.validation.weekdaysRequired')
            : validationError === 'intervalInvalid'
              ? t('settings.scheduler.validation.intervalInvalid')
              : t('settings.scheduler.validation.intervalTooSmall', { min: MIN_SCHEDULER_INTERVAL_MINUTES }),
      );
      return;
    }

    setScheduleSaving(true);
    setScheduleError(null);
    try {
      // Pro Ziel-Seite ein Job — allLogins wird aus der Assistenten-Wahl übernommen.
      for (const target of selectedTargets) {
        const useAllLogins = !!allLogins[target.site.id];
        const siteLogins = logins.filter((login) => login.siteId === target.site.id);
        const chosenLogin =
          siteLogins.find((login) => login.id === loginChoices[target.site.id]) ??
          siteLogins.find((login) => login.isDefault) ??
          siteLogins[0];
        await window.multifile.createSchedulerJob({
          siteId: target.site.id,
          flowId: target.flow.id,
          loginId: useAllLogins ? undefined : chosenLogin?.id,
          allLogins: useAllLogins,
          datasetId: publishDataset.id,
          schedule,
          enabled: true,
        });
      }
      setScheduleDialogOpen(false);
      setScheduleSavedInfo(
        t('publish.scheduleDialog.saved', { name: publishDataset.title.trim() || t('common.noTitle') }),
      );
    } catch (err) {
      setScheduleError(t('publish.scheduleDialog.error', { error: errorText(err) }));
    } finally {
      setScheduleSaving(false);
    }
  };

  const goToForms = () => {
    nav.go({ view: 'forms' });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">{t('nav.publish')}</div>
          <div className="page-subtitle">
            {t('publish.subtitle')}</div>
        </div>
      </div>

      {loadError && <ErrorBox message={loadError} onClose={() => setLoadError(null)} />}
      {publishError && <ErrorBox message={publishError} onClose={() => setPublishError(null)} />}
      {dataError && <ErrorBox message={dataError} onClose={() => setDataError(null)} />}

      {loading ? (
        <div className="card flex-center gap-8">
          <Spinner /> {t('publish.loading')}</div>
      ) : (
        <>
          <WizardProgress currentStep={wizardStep} />

          {wizardStep === 1 && (
            <>
              <h3 className="section-title">{t('publish.step1.title')}</h3>
              {forms.length === 0 ? (
                <EmptyState
                  icon="📝"
                  title={t('publish.noForms.title')}
                  text={t('publish.noForms.text')}
                  action={
                    <button type="button" className="btn primary" onClick={goToForms}>
                      {t('forms.create.action')}</button>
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
                              {staticTp('count.field', form.fields.length)}
                            </div>
                          </div>
                          {selected && <Badge color="blue">{t('common.selected')}</Badge>}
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
                        {form.fields.some((field) => field.required) && <div className="faint mt-8">{t('common.requiredLegend')}</div>}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {wizardStep === 2 && selectedForm && (
            <>
              <h3 className="section-title">{t('publish.step2.title')}</h3>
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
                      <div className="card-title">{t('publish.mode.saved')}</div>
                      <div className="card-meta">
                        {formEntries.length === 0
                          ? t('publish.mode.saved.empty')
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
                      <div className="card-title">{t('publish.mode.new')}</div>
                      <div className="card-meta">{t('publish.mode.new.text')}</div>
                    </div>
                  </div>
                </label>
              </div>

              <div className="card">
                <div className="flex-center gap-8 mb-8">
                  <Badge color="blue">{t('publish.wizard.form')}</Badge>
                  <span className="card-title">{selectedForm.name}</span>
                </div>
                <div className="faint">
                  {t('publish.dataNote')}</div>
              </div>

              {dataMode === 'saved' ? (
                <div className="card">
                  <div className="field">
                    <label>{t('publish.chooseEntry')}</label>
                    <select
                      className="select"
                      value={activeDataset?.id ?? ''}
                      disabled={inputsLocked || formEntries.length === 0}
                      onChange={(event) => selectSavedEntry(event.target.value)}
                    >
                      <option value="" disabled>
                        {t('publish.chooseEntry.placeholder')}</option>
                      {formEntries.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {(entry.title.trim() || t('common.noTitle')) + ' — ' + formatDateTime(entry.updatedAt)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {activeDataset ? (
                    <>
                      <div className="card" style={{ background: 'var(--bg-overlay)' }}>
                        <div className="card-header">
                          <div>
                            <div className="card-title">{activeDataset.title.trim() || t('common.noTitle')}</div>
                            <div className="card-meta">
                              {staticTp('count.tag', activeDataset.tags.length)} · {staticTp('count.image', imageCount(activeDataset))} ·{' '}
                              {staticTp('count.file', nonImageFileCount(activeDataset))} ·{' '}
                              {t('publish.entrySummary.updated', { date: formatDateTime(activeDataset.updatedAt) })}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn small"
                            disabled={inputsLocked}
                            onClick={toggleEditingSavedEntry}
                          >
                            {editingSavedEntry ? t('publish.closeEditing') : t('entryEditor.title')}
                          </button>
                        </div>
                      </div>

                      {editingSavedEntry && (
                        <EntryForm form={selectedForm} dataset={activeDataset} onSaved={handleDatasetSaved} />
                      )}
                    </>
                  ) : (
                    <div className="faint">{t('publish.chooseEntryHint')}</div>
                  )}
                </div>
              ) : (
                <div>
                  {creatingNewEntry && (
                    <div className="card flex-center gap-8">
                      <Spinner /> {t('publish.preparingEntry')}</div>
                  )}

                  {!creatingNewEntry && !activeDataset && (
                    <div className="card">
                      <div className="flex-between wrap gap-12">
                        <span className="muted">{t('publish.entryNotPrepared')}</span>
                        <button
                          type="button"
                          className="btn"
                          disabled={inputsLocked}
                          onClick={() => void ensureNewEntry(selectedForm)}
                        >
                          {t('common.retry')}</button>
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
              <h3 className="section-title">{t('publish.step3.title')}</h3>
              {sites.length === 0 ? (
                <EmptyState
                  icon="🌐"
                  title={t('publish.noSites.title')}
                  text={t('publish.noSites.text')}
                  action={
                    <button className="btn primary" onClick={() => nav.go({ view: 'sites' })}>
                      {t('dashboard.onboarding.site.action')}</button>
                  }
                />
              ) : (
                sites.map((site) => {
                  const selected = !!selectedSites[site.id];
                  const chosenFlowId = flowChoices[site.id];
                  const chosenFlow = site.flows.find((flow) => flow.id === chosenFlowId) ?? site.flows[0];
                  const hasFlows = site.flows.length > 0;
                  const siteLogins = logins.filter((login) => login.siteId === site.id);
                  const chosenLogin =
                    siteLogins.find((login) => login.id === loginChoices[site.id]) ??
                    siteLogins.find((login) => login.isDefault) ??
                    siteLogins[0];
                  const useAllLogins = !!allLogins[site.id];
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
                        <Badge color="blue">{tp('count.login', siteLogins.length)}</Badge>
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
                          <span>{t('publish.siteNoFlow')}</span>
                          <button
                            type="button"
                            className="btn small"
                            onClick={() => nav.go({ view: 'siteDetail', siteId: site.id })}
                          >
                            {t('publish.createFlow')}</button>
                        </div>
                      ) : site.flows.length === 1 ? (
                        <div className="mt-8" style={{ paddingLeft: 26 }}>
                          <span className={selected ? '' : 'faint'}>
                            {t('publish.flowLabel', { name: site.flows[0].name, steps: stepCountLabel(site.flows[0].steps.length) })}
                          </span>
                        </div>
                      ) : (
                        <div className="mt-8" style={{ paddingLeft: 26, maxWidth: 460 }}>
                          <div className="field" style={{ marginBottom: 0 }}>
                            <label>{t('publish.flowForSite')}</label>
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
                            {!selected && <div className="hint">{t('publish.enableFlowHint')}</div>}
                          </div>
                        </div>
                      )}

                      {hasFlows && (
                        <div className="mt-8" style={{ paddingLeft: 26, maxWidth: 620 }}>
                          {siteLogins.length === 0 ? (
                            <div style={{ color: 'var(--amber)' }}>{t('publish.noLogins')}</div>
                          ) : (
                            <>
                              <div className="field" style={{ marginBottom: 8 }}>
                                <label>{t('publish.loginForSite')}</label>
                                <select
                                  className="select"
                                  value={chosenLogin?.id ?? ''}
                                  disabled={inputsLocked || !selected || useAllLogins}
                                  onChange={(event) => chooseLogin(site.id, event.target.value)}
                                >
                                  {siteLogins.map((login) => (
                                    <option key={login.id} value={login.id}>
                                      {login.name}{login.isDefault ? ` · ${t('logins.defaultBadge')}` : ''}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <label className="flex-center gap-8" style={{ alignItems: 'flex-start' }}>
                                <input
                                  type="checkbox"
                                  checked={useAllLogins}
                                  disabled={inputsLocked || !selected}
                                  onChange={(event) => toggleAllLogins(site.id, event.target.checked)}
                                />
                                <span>
                                  {t('publish.allLogins')}
                                  <div className="hint">{t('publish.allLoginsHint')}</div>
                                </span>
                              </label>
                            </>
                          )}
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
              <h3 className="section-title">{t('publish.step4.title')}</h3>
              <div className="card">
                <div className="card-header">
                  <div>
                    <div className="card-title">{t('publish.ready.title')}</div>
                    <div className="card-meta">
                      {t('publish.ready.summary', {
                        form: selectedForm?.name ?? t('common.notSelected'),
                        entry: activeDataset?.title.trim() || t('common.notSelected'),
                        targets: staticTp('count.run', executionTargets.length),
                      })}
                    </div>
                  </div>
                  <Badge color={inputsLocked ? 'blue' : canPublish ? 'green' : 'amber'}>
                    {inputsLocked ? t('status.running') : canPublish ? t('publish.ready.ready') : t('publish.ready.incomplete')}
                  </Badge>
                </div>

                {executionTargets.length > 0 && (
                  <div className="mt-8">
                    <div className="faint mb-8">{t('publish.ready.targets')}</div>
                    <div className="flex wrap gap-8">
                      {executionTargets.map((target) => (
                        <span className="tag-chip" key={`${target.site.id}:${target.flow.id}:${target.login.id}`}>
                          {target.site.name} — {target.flow.name} · {target.login.name}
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
                    <Badge color="amber">{t('publish.ready.important')}</Badge>
                    <span>
                      {t('publish.ready.manualSubmit')}</span>
                  </div>
                </div>

                <div className="flex-center gap-8 mt-16 wrap">
                  <span className="faint">{t('publish.browserVisibility')}:</span>
                  <BrowserVisibilitySelect
                    value={browserVisibility}
                    onChange={setBrowserVisibility}
                    disabled={inputsLocked}
                  />
                </div>

                {scheduleSavedInfo && (
                  <div className="hint mt-8" style={{ color: 'var(--green)' }}>{scheduleSavedInfo}</div>
                )}

                <div className="flex-between wrap gap-12 mt-16">
                  <div className="faint">
                    {t('publish.ready.sequence')}</div>
                  <div className="flex-center gap-8 wrap">
                    <button
                      type="button"
                      className="btn"
                      disabled={!canPublish}
                      onClick={() => {
                        setScheduleError(null);
                        setScheduleDraft(defaultScheduleDraft());
                        setScheduleDialogOpen(true);
                      }}
                    >
                      {t('publish.saveSchedule')}</button>
                    <button
                      type="button"
                      className="btn primary large"
                      disabled={!canPublish}
                      onClick={() => void startPublishing()}
                    >
                      {inputsLocked ? t('publish.publishing') : t('dashboard.quickstart.action')}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          <div className="card flex-between wrap gap-12">
            <button type="button" className="btn ghost" disabled={wizardStep === 1} onClick={goBack}>
              {t('common.back')}</button>
            <div className="flex-center gap-8 wrap">
              {stepHint && <span style={{ color: 'var(--amber)' }}>{stepHint}</span>}
              {wizardStep < 4 && (
                <button type="button" className="btn primary" disabled={nextDisabled} onClick={goNext}>
                  {t('common.next')}</button>
              )}
            </div>
          </div>

          {targetRuns.length > 0 && (
            <>
              <h3 className="section-title">{t('publish.liveStatus')}</h3>
              {allTargetRunsFinished && (
                <div
                  className="card"
                  style={{
                    borderColor: `var(--${summaryColor})`,
                    background: `var(--${summaryColor}-dim)`,
                  }}
                >
                  <div className="flex-center gap-8">
                    <Badge color={summaryColor}>{t('publish.summary')}</Badge>
                    <span>
                      {t('publish.summary.success', { success: successfulTargetRunCount, total: targetRuns.length })}
                    </span>
                  </div>
                </div>
              )}
              {targetRuns.some((entry) => entry.status === 'waiting_user') && (
                <div className="card" style={{ borderColor: 'var(--amber)', background: 'var(--amber-dim)' }}>
                  <div className="flex-center gap-8">
                    <Badge color="amber">{t('publish.waitingNotice.title')}</Badge>
                    <span>
                      {t('publish.waitingNotice.text')}</span>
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
                          {entry.loginName ? ` · ${entry.loginName}` : ''}
                        </div>
                        <div className="card-meta">
                          {t('common.step')}{progress}/{entry.totalSteps}
                          {latestLog?.message ? ` · ${latestLog.message}` : ''}
                        </div>
                      </div>
                      <div className="card-actions">
                        {statusBadge(entry.status)}
                        {isActive && entry.run && (
                          <button className="btn small danger" onClick={() => abortRun(entry.run!.id)}>
                            {t('common.cancel')}</button>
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
                              {logEntry.stepIndex >= 0 ? `${t('common.stepNumber', { number: logEntry.stepIndex + 1 })}: ` : ''}
                              {logEntry.message ?? logEntry.stepType}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {entry.status === 'success' && urls.length > 0 && (
                      <div className="mt-8">
                        <div className="faint mb-8">{t('publish.detectedUrls')}</div>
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
                                color: 'var(--accent-text)',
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
                        {entry.errorMessage ?? entry.run?.errorMessage ?? t('common.unknownError')}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </>
      )}

      {/* Zeitplan-Verwaltung gehört zum Veröffentlichen-Ort: Hier entstehen
          manuelle wie automatisierte Läufe. Die Komponente lädt ihre Daten
          eigenständig und ist dieselbe wie früher in den Einstellungen. */}
      <SchedulerSettings />

      {scheduleDialogOpen && (
        <Modal
          title={t('publish.scheduleDialog.title')}
          onClose={() => !scheduleSaving && setScheduleDialogOpen(false)}
        >
          <div className="hint mb-8">{t('publish.scheduleDialog.hint')}</div>
          {scheduleError && <ErrorBox message={scheduleError} onClose={() => setScheduleError(null)} />}
          <ScheduleFieldsEditor
            draft={scheduleDraft}
            onChange={setScheduleDraft}
            disabled={scheduleSaving}
          />
          <div className="flex-center gap-8 mt-16">
            <button
              type="button"
              className="btn ghost"
              disabled={scheduleSaving}
              onClick={() => setScheduleDialogOpen(false)}
            >
              {t('common.cancel')}</button>
            <button
              type="button"
              className="btn primary"
              disabled={scheduleSaving}
              onClick={() => void saveAsSchedule()}
            >
              {scheduleSaving && <Spinner />}
              {scheduleSaving ? t('common.saving') : t('common.save')}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
