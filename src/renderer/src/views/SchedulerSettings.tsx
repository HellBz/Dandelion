import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Dataset, SchedulerJob, SchedulerJobInput, SchedulerSchedule, SchedulerScheduleType, Site, SiteLogin } from '@shared/types';
import {
  MIN_SCHEDULER_INTERVAL_MINUTES,
  nextScheduledRunAt,
  validateSchedulerSchedule,
  type SchedulerScheduleValidationError,
} from '@shared/scheduleUtils';
import { Badge, ConfirmDialog, ErrorBox, Field, Modal, Spinner, Toggle } from '../components';
import { ScheduleFieldsEditor, buildScheduleFromDraft as buildSchedule, defaultScheduleDraft as defaultSchedule, safeIntlLocale, useWeekdayLabels } from './ScheduleFields';
import { useI18n } from '../i18n';

const ALL_LOGINS_VALUE = '__all_logins__';
const DEFAULT_SCHEDULE_TIME = '09:00';
const DEFAULT_INTERVAL_MINUTES = '60';
interface SchedulerJobDraft {
  id?: string;
  siteId: string;
  flowId: string;
  loginSelection: string;
  datasetId: string;
  enabled: boolean;
  scheduleType: SchedulerScheduleType;
  time: string;
  weekdays: number[];
  /** Als String im Draft, damit leere/unvollständige Eingaben validierbar bleiben */
  intervalMinutes: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function firstSelectableSite(sites: Site[]): Site | undefined {
  return sites.find((site) => site.flows.length > 0);
}

function defaultsForSite(site: Site | undefined, logins: SiteLogin[]): Pick<SchedulerJobDraft, 'flowId' | 'loginSelection'> {
  const flowId = site?.flows[0]?.id ?? '';
  const siteLogins = logins.filter((login) => login.siteId === site?.id);
  const fallbackLogin = siteLogins.find((login) => login.isDefault) ?? siteLogins[0];
  return { flowId, loginSelection: fallbackLogin?.id ?? '' };
}

function draftForJob(job: SchedulerJob): SchedulerJobDraft {
  return {
    id: job.id,
    siteId: job.siteId,
    flowId: job.flowId,
    loginSelection: job.allLogins ? ALL_LOGINS_VALUE : job.loginId ?? '',
    datasetId: job.datasetId ?? '',
    enabled: job.enabled,
    scheduleType: job.schedule.type,
    time: job.schedule.time ?? DEFAULT_SCHEDULE_TIME,
    weekdays: job.schedule.weekdays && job.schedule.weekdays.length > 0
      ? [...job.schedule.weekdays]
      : [new Date().getDay()],
    intervalMinutes: String(job.schedule.intervalMinutes ?? Number(DEFAULT_INTERVAL_MINUTES)),
  };
}

function formatDateTime(date: Date, locale: string): string {
  const options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };
  try {
    return new Intl.DateTimeFormat(safeIntlLocale(locale), options).format(date);
  } catch {
    return new Intl.DateTimeFormat('de-DE', options).format(date);
  }
}

/**
 * Zeitplan-Bereich der Einstellungen. Die Karte ist bewusst eigenständig:
 * Sie lädt Sites/Logins/Einträge nur für die Job-Verwaltung und hält den
 * restlichen Einstellungen-Code frei von der Editor-Logik.
 */
export function SchedulerSettings() {
  const { t, locale } = useI18n();
  const [jobs, setJobs] = useState<SchedulerJob[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [logins, setLogins] = useState<SiteLogin[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<SchedulerJobDraft | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorBusy, setEditorBusy] = useState(false);
  const [jobToDelete, setJobToDelete] = useState<SchedulerJob | null>(null);
  const [jobToRun, setJobToRun] = useState<SchedulerJob | null>(null);
  const [runBusy, setRunBusy] = useState(false);
  const [runNotice, setRunNotice] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [jobList, siteList, loginList, datasetList] = await Promise.all([
        window.multifile.listSchedulerJobs(),
        window.multifile.listSites(),
        window.multifile.listLogins(),
        window.multifile.listDatasets(),
      ]);
      setJobs(jobList);
      setSites(siteList);
      setLogins(loginList);
      setDatasets(datasetList);
      setError(null);
    } catch (err) {
      setError(t('errors.schedulerLoad', { error: errorMessage(err) }));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const sortedDatasets = useMemo(
    () => [...datasets].sort((a, b) => (a.title || t('common.noTitle')).localeCompare(b.title || t('common.noTitle'), locale)),
    [datasets, locale, t],
  );

  const weekdayLabels = useWeekdayLabels();

  const scheduleValidationMessage = (validationError: SchedulerScheduleValidationError): string => {
    switch (validationError) {
      case 'timeInvalid':
        return t('settings.scheduler.validation.timeInvalid');
      case 'weekdaysRequired':
        return t('settings.scheduler.validation.weekdaysRequired');
      case 'intervalInvalid':
        return t('settings.scheduler.validation.intervalInvalid');
      case 'intervalTooSmall':
        return t('settings.scheduler.validation.intervalTooSmall', { min: MIN_SCHEDULER_INTERVAL_MINUTES });
    }
  };

  const openNewEditor = () => {
    const site = firstSelectableSite(sites);
    if (!site) return;
    setEditorError(null);
    setDraft({
      siteId: site.id,
      ...defaultsForSite(site, logins),
      datasetId: '',
      enabled: true,
      ...defaultSchedule(),
    });
  };

  const changeDraftSite = (siteId: string) => {
    const site = sites.find((entry) => entry.id === siteId);
    setDraft((previous) => previous ? {
      ...previous,
      siteId,
      ...defaultsForSite(site, logins),
    } : previous);
  };

  const saveDraft = async () => {
    if (!draft || editorBusy) return;
    if (!draft.siteId || !draft.flowId || !draft.loginSelection) {
      setEditorError(t('validation.fillAllFields'));
      return;
    }

    const schedule = buildSchedule(draft);
    const scheduleError = validateSchedulerSchedule(schedule);
    if (scheduleError) {
      setEditorError(scheduleValidationMessage(scheduleError));
      return;
    }

    const input: SchedulerJobInput = {
      siteId: draft.siteId,
      flowId: draft.flowId,
      loginId: draft.loginSelection === ALL_LOGINS_VALUE ? undefined : draft.loginSelection,
      allLogins: draft.loginSelection === ALL_LOGINS_VALUE,
      datasetId: draft.datasetId || undefined,
      schedule,
      enabled: draft.enabled,
    };

    setEditorBusy(true);
    setEditorError(null);
    try {
      if (draft.id) {
        const original = jobs.find((job) => job.id === draft.id);
        if (!original) throw new Error(t('common.unknownError'));
        await window.multifile.updateSchedulerJob({ ...original, ...input });
      } else {
        await window.multifile.createSchedulerJob(input);
      }
      setDraft(null);
      await load();
    } catch (err) {
      setEditorError(t('errors.schedulerSave', { error: errorMessage(err) }));
    } finally {
      setEditorBusy(false);
    }
  };

  const toggleJob = async (job: SchedulerJob, enabled: boolean) => {
    if (busyJobId) return;
    setBusyJobId(job.id);
    setError(null);
    try {
      const updated = await window.multifile.updateSchedulerJob({ ...job, enabled });
      setJobs((previous) => previous.map((entry) => entry.id === updated.id ? updated : entry));
    } catch (err) {
      setError(t('errors.schedulerSave', { error: errorMessage(err) }));
    } finally {
      setBusyJobId(null);
    }
  };

  // Manueller Testlauf: löst den Job sofort aus, ohne den Zeitplan zu
  // verändern (lastRunAt bleibt unberührt). Die Bestätigung verhindert
  // versehentliche Läufe; die Läufe selbst erscheinen im Verlauf.
  const confirmRunNow = async (): Promise<void> => {
    const job = jobToRun;
    if (!job) return;
    setRunBusy(true);
    try {
      await window.multifile.runSchedulerJobNow(job.id);
      setRunNotice(t('settings.scheduler.runNowStarted'));
      setJobToRun(null);
    } catch (err) {
      setError(errorMessage(err));
      setJobToRun(null);
    } finally {
      setRunBusy(false);
    }
  };

  const confirmDelete = async () => {
    const job = jobToDelete;
    if (!job || deleteBusy) return;
    setDeleteBusy(true);
    setError(null);
    try {
      await window.multifile.deleteSchedulerJob(job.id);
      setJobs((previous) => previous.filter((entry) => entry.id !== job.id));
      setJobToDelete(null);
    } catch (err) {
      setJobToDelete(null);
      setError(t('errors.schedulerDelete', { error: errorMessage(err) }));
    } finally {
      setDeleteBusy(false);
    }
  };

  const describeJob = (job: SchedulerJob) => {
    const site = sites.find((entry) => entry.id === job.siteId);
    const flow = site?.flows.find((entry) => entry.id === job.flowId);
    const login = job.loginId ? logins.find((entry) => entry.id === job.loginId) : undefined;
    const dataset = job.datasetId ? datasets.find((entry) => entry.id === job.datasetId) : undefined;
    return { site, flow, login, dataset };
  };

  const scheduleSummary = (job: SchedulerJob): string => {
    if (job.schedule.type === 'startup') return t('settings.scheduler.scheduleType.startup');
    if (job.schedule.type === 'daily') {
      return t('settings.scheduler.scheduleSummary.daily', { time: job.schedule.time ?? '--:--' });
    }
    if (job.schedule.type === 'weekly') {
      const wanted = new Set(job.schedule.weekdays ?? []);
      const days = weekdayLabels.filter((entry) => wanted.has(entry.day)).map((entry) => entry.label).join(', ');
      return t('settings.scheduler.scheduleSummary.weekly', {
        time: job.schedule.time ?? '--:--',
        days: days || t('settings.scheduler.invalid'),
      });
    }
    return t('settings.scheduler.scheduleSummary.interval', {
      minutes: job.schedule.intervalMinutes ?? '?',
    });
  };

  const nextRunLabel = (job: SchedulerJob): string => {
    if (!job.enabled) return t('common.disabled');
    if (job.schedule.type === 'startup') return t('settings.scheduler.nextRunStartup');
    const nextRun = nextScheduledRunAt(job.schedule, job.lastRunAt, new Date(), job.updatedAt ?? job.createdAt);
    return nextRun ? formatDateTime(nextRun, locale) : t('settings.scheduler.nextRunNever');
  };

  const canCreate = firstSelectableSite(sites) !== undefined;
  const draftSite = draft ? sites.find((site) => site.id === draft.siteId) : undefined;
  const draftLogins = draftSite ? logins.filter((login) => login.siteId === draftSite.id) : [];

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <div className="card-title">{t('settings.scheduler.title')}</div>
          <div className="card-meta">{t('settings.scheduler.subtitle')}</div>
        </div>
        <button type="button" className="btn primary" disabled={!canCreate || loading} onClick={openNewEditor}>
          {t('settings.scheduler.add')}
        </button>
      </div>

      {error && <div className="mt-16"><ErrorBox message={error} onClose={() => setError(null)} /></div>}
      {runNotice && (
        <div className="hint mt-16" style={{ color: 'var(--green)' }} onClick={() => setRunNotice(null)}>
          {runNotice}
        </div>
      )}

      <div className="settings-endpoints mt-16">
        <div className="settings-endpoints-title">{t('settings.headless.notesTitle')}</div>
        {t('settings.scheduler.hint').split('\n').map((line) => (
          <div className="hint mt-8" key={line}>{line}</div>
        ))}
      </div>

      {loading ? (
        <div className="flex-center gap-8 mt-16"><Spinner /> {t('common.loading')}</div>
      ) : jobs.length === 0 ? (
        <div className="faint mt-16">{t('settings.scheduler.empty')}</div>
      ) : (
        <div className="language-pack-list mt-16">
          {jobs.map((job) => {
            const { site, flow, login, dataset } = describeJob(job);
            const invalid = !site || !flow || (!job.allLogins && !login) || (job.datasetId !== undefined && !dataset);
            const loginLabel = job.allLogins
              ? t('publish.allLogins')
              : login?.name ?? t('settings.scheduler.invalid');
            const datasetLabel = !job.datasetId
              ? t('settings.scheduler.noDataset')
              : dataset
                ? dataset.title.trim() || t('common.noTitle')
                : t('settings.scheduler.invalid');
            return (
              <div className="language-pack-row" key={job.id}>
                <div className="grow">
                  <div className="flex-center wrap gap-8">
                    <strong>
                      {site?.name ?? t('settings.scheduler.invalid')} — {flow?.name ?? t('settings.scheduler.invalid')}
                    </strong>
                    {invalid && <Badge color="red">{t('settings.scheduler.invalid')}</Badge>}
                    {job.allLogins && <Badge color="blue">{t('publish.allLogins')}</Badge>}
                    {!job.enabled && <Badge color="amber">{t('common.disabled')}</Badge>}
                  </div>
                  <div className="faint mt-8">
                    {t('logins.label')}: {loginLabel} · {t('history.table.entry')}: {datasetLabel}
                  </div>
                  <div className="faint mt-8">
                    {t('settings.scheduler.scheduleType')}: {scheduleSummary(job)} · {t('settings.scheduler.nextRun')}: {nextRunLabel(job)}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn small"
                  disabled={invalid || busyJobId === job.id}
                  title={invalid ? t('settings.scheduler.runNowInvalidHint') : undefined}
                  onClick={() => setJobToRun(job)}
                >
                  {t('settings.scheduler.runNow')}
                </button>
                <Toggle
                  label={t('settings.scheduler.enableJob')}
                  checked={job.enabled}
                  disabled={busyJobId === job.id}
                  onChange={(enabled) => void toggleJob(job, enabled)}
                />
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    setEditorError(null);
                    setDraft(draftForJob(job));
                  }}
                >
                  {t('common.edit')}
                </button>
                <button type="button" className="btn small danger" onClick={() => setJobToDelete(job)}>
                  {t('common.delete')}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {draft && (
        <Modal
          title={draft.id ? t('settings.scheduler.editTitle') : t('settings.scheduler.newTitle')}
          onClose={() => !editorBusy && setDraft(null)}
          footer={
            <>
              <button type="button" className="btn ghost" disabled={editorBusy} onClick={() => setDraft(null)}>
                {t('common.cancel')}
              </button>
              <button type="button" className="btn primary" disabled={editorBusy} onClick={() => void saveDraft()}>
                {editorBusy ? t('common.saving') : t('common.save')}
              </button>
            </>
          }
        >
          {editorError && <ErrorBox message={editorError} />}

          <Field label={t('settings.scheduler.site')}>
            <select className="select" value={draft.siteId} onChange={(event) => changeDraftSite(event.target.value)}>
              {sites.filter((site) => site.flows.length > 0).map((site) => (
                <option key={site.id} value={site.id}>{site.name}</option>
              ))}
            </select>
          </Field>

          <Field label={t('settings.scheduler.flow')}>
            <select
              className="select"
              value={draft.flowId}
              onChange={(event) => setDraft({ ...draft, flowId: event.target.value })}
            >
              {(draftSite?.flows ?? []).map((flow) => (
                <option key={flow.id} value={flow.id}>{flow.name}</option>
              ))}
            </select>
          </Field>

          <Field label={t('logins.label')} hint={t('publish.allLoginsHint')}>
            <select
              className="select"
              value={draft.loginSelection}
              onChange={(event) => setDraft({ ...draft, loginSelection: event.target.value })}
            >
              {draftLogins.map((login) => (
                <option key={login.id} value={login.id}>
                  {login.name}{login.isDefault ? ` · ${t('logins.defaultBadge')}` : ''}
                </option>
              ))}
              <option value={ALL_LOGINS_VALUE}>{t('publish.allLogins')}</option>
              {draft.loginSelection &&
                draft.loginSelection !== ALL_LOGINS_VALUE &&
                !draftLogins.some((login) => login.id === draft.loginSelection) && (
                  <option value={draft.loginSelection}>{t('settings.scheduler.invalid')}</option>
                )}
            </select>
          </Field>

          <Field label={t('history.table.entry')} hint={t('settings.scheduler.datasetHint')}>
            <select
              className="select"
              value={draft.datasetId}
              onChange={(event) => setDraft({ ...draft, datasetId: event.target.value })}
            >
              <option value="">{t('settings.scheduler.noDataset')}</option>
              {sortedDatasets.map((dataset) => (
                <option key={dataset.id} value={dataset.id}>{dataset.title.trim() || t('common.noTitle')}</option>
              ))}
              {draft.datasetId && !sortedDatasets.some((dataset) => dataset.id === draft.datasetId) && (
                <option value={draft.datasetId}>{t('settings.scheduler.invalid')}</option>
              )}
            </select>
          </Field>

          <ScheduleFieldsEditor
            draft={draft}
            onChange={(next) => setDraft({ ...draft, ...next })}
            disabled={editorBusy}
          />

          {draft.scheduleType === 'startup' && (
            <div className="hint mt-8">{t('settings.scheduler.startupHint')}</div>
          )}

          <div className="flex-center gap-8 mt-16">
            <Toggle
              label={t('settings.scheduler.enableJob')}
              checked={draft.enabled}
              disabled={editorBusy}
              onChange={(enabled) => setDraft({ ...draft, enabled })}
            />
            <span>{t('settings.scheduler.enableJob')}</span>
          </div>
        </Modal>
      )}

      {jobToRun && (
        <ConfirmDialog
          title={t('settings.scheduler.runNowConfirmTitle')}
          message={t('settings.scheduler.runNowConfirmMessage')}
          confirmLabel={runBusy ? t('common.loading') : t('settings.scheduler.runNowConfirm')}
          onConfirm={() => void confirmRunNow()}
          onCancel={() => !runBusy && setJobToRun(null)}
        />
      )}

      {jobToDelete && (
        <ConfirmDialog
          title={t('settings.scheduler.deleteTitle')}
          message={t('settings.scheduler.deleteMessage')}
          confirmLabel={deleteBusy ? t('common.deleting') : t('common.delete')}
          danger
          onConfirm={() => void confirmDelete()}
          onCancel={() => !deleteBusy && setJobToDelete(null)}
        />
      )}
    </div>
  );
}
