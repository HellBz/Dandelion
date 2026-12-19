import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { PublishRun, RunStatus, StepLogEntry } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Spinner } from '../components';
import { stepTypeLabel } from '../stepUtils';
import { staticT as t, useI18n, currentLocale } from '../i18n';

type RunFilter = 'all' | RunStatus;
type SortKey = 'time' | 'entry' | 'site' | 'status';
type SortDirection = 'asc' | 'desc';

interface SortState {
  key: SortKey;
  direction: SortDirection;
}

const RUN_STATUSES: RunStatus[] = ['pending', 'running', 'waiting_user', 'success', 'error', 'aborted'];
const STATUS_SORT_ORDER: Record<RunStatus, number> = {
  running: 0,
  waiting_user: 1,
  pending: 2,
  success: 3,
  error: 4,
  aborted: 5,
};
const DEFAULT_SORT: SortState = { key: 'time', direction: 'desc' };
const HISTORY_FILTER_STORAGE_KEY = 'dandelion-history-filter';
const HISTORY_SORT_STORAGE_KEY = 'dandelion-history-sort';

function isRunFilter(value: unknown): value is RunFilter {
  return value === 'all' || (typeof value === 'string' && (RUN_STATUSES as string[]).includes(value));
}

function isSortKey(value: unknown): value is SortKey {
  return value === 'time' || value === 'entry' || value === 'site' || value === 'status';
}

function readInitialFilter(): RunFilter {
  try {
    const stored = window.localStorage.getItem(HISTORY_FILTER_STORAGE_KEY);
    return isRunFilter(stored) ? stored : 'all';
  } catch {
    return 'all';
  }
}

function readInitialSort(): SortState {
  try {
    const raw = window.localStorage.getItem(HISTORY_SORT_STORAGE_KEY);
    if (!raw) return DEFAULT_SORT;
    const parsed = JSON.parse(raw) as { key?: unknown; direction?: unknown };
    if (!isSortKey(parsed.key)) return DEFAULT_SORT;
    return { key: parsed.key, direction: parsed.direction === 'asc' ? 'asc' : 'desc' };
  } catch {
    return DEFAULT_SORT;
  }
}

function runEntryTitle(run: PublishRun, fallback: string): string {
  return run.datasetTitle ?? fallback;
}

function compareText(first: string, second: string): number {
  return first.localeCompare(second, currentLocale(), { sensitivity: 'base', numeric: true });
}

function compareRuns(first: PublishRun, second: PublishRun, sort: SortState, noDatasetTitle: string): number {
  const firstTime = Date.parse(first.startedAt);
  const secondTime = Date.parse(second.startedAt);
  let compared = 0;

  switch (sort.key) {
    case 'time':
      compared = firstTime - secondTime;
      break;
    case 'entry':
      compared = compareText(runEntryTitle(first, noDatasetTitle), runEntryTitle(second, noDatasetTitle));
      break;
    case 'site':
      compared = compareText(first.siteName, second.siteName) || compareText(first.flowName, second.flowName);
      break;
    case 'status':
      compared = STATUS_SORT_ORDER[first.status] - STATUS_SORT_ORDER[second.status];
      break;
  }

  if (compared !== 0) return sort.direction === 'asc' ? compared : -compared;

  // Gleichstände bleiben nachvollziehbar: neue Läufe zuerst, danach Eintrag/Seite.
  const timeTieBreak = secondTime - firstTime;
  if (timeTieBreak !== 0) return timeTieBreak;
  return (
    compareText(runEntryTitle(first, noDatasetTitle), runEntryTitle(second, noDatasetTitle)) ||
    compareText(first.siteName, second.siteName) ||
    first.id.localeCompare(second.id)
  );
}

function HistoryEmptyIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 3v5h5" />
      <path d="M3.05 13A9 9 0 1 0 6 5.3L3 8" />
      <path d="M12 7v5l4 2" />
    </svg>
  );
}

function TriStateCheckbox(props: {
  checked: boolean;
  indeterminate: boolean;
  onChange: () => void;
  ariaLabel: string;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = props.indeterminate;
  }, [props.indeterminate]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className={props.className}
      checked={props.checked}
      aria-label={props.ariaLabel}
      onChange={props.onChange}
    />
  );
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat(currentLocale(), { maximumFractionDigits: 1 }).format(value);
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

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function capturedUrls(run: PublishRun): { key: string; url: string }[] {
  return Object.entries(run.captured)
    .filter(([, value]) => /^https?:\/\//i.test(value))
    .map(([key, url]) => ({ key, url }));
}

/** Finale URL des Laufs — nur wenn sie wirklich eine abrufbare Web-Adresse ist. */
function resultHttpUrl(run: PublishRun): string | null {
  return run.resultUrl && /^https?:\/\//i.test(run.resultUrl) ? run.resultUrl : null;
}

function shortenMiddle(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const keep = Math.max(4, Math.floor((maxLength - 1) / 2));
  return `${text.slice(0, keep)}…${text.slice(-keep)}`;
}

function logStatusLabel(status: StepLogEntry['status']): string {
  switch (status) {
    case 'ok':
      return t('logStatus.ok');
    case 'error':
      return t('status.error');
    case 'skipped':
      return t('logStatus.skipped');
  }
}

function LogLine({ entry }: { entry: StepLogEntry }) {
  const { t, tp, locale } = useI18n();
  const stepLabel = entry.stepIndex >= 0 ? t('common.stepNumber', { number: entry.stepIndex + 1 }) : t('common.start');
  const typeLabel = stepTypeLabel(entry.stepType, t);
  const duration = entry.durationMs !== undefined ? `${entry.durationMs} ms` : t('common.durationUnknown');
  return (
    <div className={`log-line ${entry.status}`}>
      <span className="time">{new Date(entry.at).toLocaleTimeString(currentLocale())}</span>
      <span className="msg">
        {stepLabel} · {typeLabel} · {logStatusLabel(entry.status)} · {duration}
        {entry.message ? ` — ${entry.message}` : ''}
      </span>
    </div>
  );
}

export function HistoryView(_props: ViewProps) {
  const { t, tp, locale } = useI18n();
  const [runs, setRuns] = useState<PublishRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<RunFilter>(readInitialFilter);
  const [sort, setSort] = useState<SortState>(readInitialSort);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [runToDelete, setRunToDelete] = useState<PublishRun | null>(null);
  const [bulkDeleteRequested, setBulkDeleteRequested] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    window.multifile
      .listRuns()
      .then((runList) => {
        if (cancelled) return;
        setRuns(runList);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(errorText(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return window.multifile.onRunUpdate((run) => {
      setRuns((prev) => {
        const index = prev.findIndex((entry) => entry.id === run.id);
        if (index < 0) return [run, ...prev];
        const next = [...prev];
        next[index] = run;
        return next;
      });
    });
  }, []);

  // Filter und Sortierung bleiben für diese Installation erhalten — bewusst
  // nur als lokale View-Einstellung, nicht als Nutzerdaten im Main-Prozess.
  useEffect(() => {
    try {
      window.localStorage.setItem(HISTORY_FILTER_STORAGE_KEY, filter);
    } catch {
      // Die Ansicht funktioniert auch ohne schreibbaren localStorage.
    }
  }, [filter]);

  useEffect(() => {
    try {
      window.localStorage.setItem(HISTORY_SORT_STORAGE_KEY, JSON.stringify(sort));
    } catch {
      // Die Ansicht funktioniert auch ohne schreibbaren localStorage.
    }
  }, [sort]);

  const filteredRuns = useMemo(
    () => (filter === 'all' ? runs : runs.filter((run) => run.status === filter)),
    [runs, filter],
  );

  const noDatasetTitle = t('settings.scheduler.noDataset');
  const visibleRuns = useMemo(
    () => [...filteredRuns].sort((first, second) => compareRuns(first, second, sort, noDatasetTitle)),
    [filteredRuns, sort, noDatasetTitle],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<RunFilter, number> = {
      all: runs.length,
      pending: 0,
      running: 0,
      waiting_user: 0,
      success: 0,
      error: 0,
      aborted: 0,
    };
    for (const run of runs) counts[run.status] += 1;
    return counts;
  }, [runs]);

  const runStats = useMemo(() => {
    const total = runs.length;
    const successful = runs.filter((run) => run.status === 'success').length;
    const failed = runs.filter((run) => run.status === 'error').length;
    const aborted = runs.filter((run) => run.status === 'aborted').length;
    const successRate = total > 0 ? (successful / total) * 100 : null;
    return { total, successful, failed, aborted, successRate };
  }, [runs]);

  // Auswahlen beziehen sich bewusst immer nur auf sichtbare Einträge. Wechselt
  // der Filter oder verändert ein Live-Update die sichtbare Menge, fallen
  // unsichtbare Auswahlen automatisch heraus — so löscht niemand blind mit.
  useEffect(() => {
    const visibleIds = new Set(visibleRuns.map((run) => run.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (visibleIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [visibleRuns]);

  const selectedCount = selectedIds.size;
  const visibleSelectedCount = visibleRuns.reduce(
    (count, run) => count + (selectedIds.has(run.id) ? 1 : 0),
    0,
  );
  const allVisibleSelected = visibleRuns.length > 0 && visibleSelectedCount === visibleRuns.length;
  const someVisibleSelected = visibleSelectedCount > 0 && !allVisibleSelected;

  const filterOptions: { value: RunFilter; label: string }[] = [
    { value: 'all', label: t('history.filter.all') },
    { value: 'success', label: t('status.success') },
    { value: 'error', label: t('history.stats.failed') },
    { value: 'aborted', label: t('status.aborted') },
    { value: 'running', label: t('status.running') },
    { value: 'waiting_user', label: t('status.waitingUser') },
    { value: 'pending', label: t('status.pending') },
  ];

  const toggleExpanded = (runId: string) => {
    setExpanded((prev) => ({ ...prev, [runId]: !prev[runId] }));
  };

  const toggleSort = (key: SortKey) => {
    setSort((prev) => {
      if (prev.key === key) {
        return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { key, direction: key === 'time' ? 'desc' : 'asc' };
    });
  };

  const toggleRunSelected = (runId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(runId)) next.delete(runId);
      else next.add(runId);
      return next;
    });
  };

  const toggleAllVisibleSelected = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const run of visibleRuns) next.delete(run.id);
      } else {
        for (const run of visibleRuns) next.add(run.id);
      }
      return next;
    });
  };

  const forgetRuns = (ids: Iterable<string>) => {
    const removed = new Set(ids);
    if (removed.size === 0) return;
    setRuns((prev) => prev.filter((entry) => !removed.has(entry.id)));
    setExpanded((prev) => {
      const next = { ...prev };
      for (const id of removed) delete next[id];
      return next;
    });
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of removed) next.delete(id);
      return next;
    });
  };

  const confirmDeleteRun = async () => {
    const run = runToDelete;
    if (!run || deleteBusy) return;

    setDeleteBusy(true);
    setError(null);
    try {
      await window.multifile.deleteRun(run.id);
      forgetRuns([run.id]);
      setRunToDelete(null);
    } catch (err) {
      setRunToDelete(null);
      setError(t('errors.runDelete', { error: errorText(err) }));
    } finally {
      setDeleteBusy(false);
    }
  };

  const confirmDeleteSelected = async () => {
    if (deleteBusy) return;
    // Die IPC-Schnittstelle kann bewusst nur Einzel-Löschen. Weil jede
    // Löschung dieselbe runs.json liest und neu schreibt, wird hier strikt
    // seriell iteriert — parallele Writes könnten sich sonst gegenseitig
    // überschreiben.
    const idsToDelete = visibleRuns.filter((run) => selectedIds.has(run.id)).map((run) => run.id);
    if (idsToDelete.length === 0) {
      setBulkDeleteRequested(false);
      return;
    }

    setDeleteBusy(true);
    setError(null);
    const deletedIds: string[] = [];
    let failureMessage: string | null = null;
    for (const id of idsToDelete) {
      try {
        await window.multifile.deleteRun(id);
        deletedIds.push(id);
      } catch (err) {
        failureMessage = errorText(err);
        break;
      }
    }

    forgetRuns(deletedIds);
    setBulkDeleteRequested(false);
    if (failureMessage !== null) {
      setError(t('errors.runsDelete', { error: failureMessage }));
    }
    setDeleteBusy(false);
  };

  const renderSortableHeader = (key: SortKey, label: string) => {
    const active = sort.key === key;
    const ariaSort = active
      ? sort.direction === 'asc'
        ? ('ascending' as const)
        : ('descending' as const)
      : ('none' as const);
    return (
      <th aria-sort={ariaSort}>
        <button
          type="button"
          className={`table-sort-button${active ? ' active' : ''}`}
          data-sort-key={key}
          onClick={() => toggleSort(key)}
        >
          <span>{label}</span>
          <span className="sort-arrow" aria-hidden="true">
            {active ? (sort.direction === 'asc' ? '↑' : '↓') : '↕'}
          </span>
        </button>
      </th>
    );
  };

  const openExternal = (url: string) => {
    window.multifile.openExternal(url).catch((err) => {
      setError(t('errors.linkOpen', { error: errorText(err) }));
    });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">{t('nav.history')}</div>
          <div className="page-subtitle">{t('history.subtitle')}</div>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {!loading && (
        <div className="history-stats" aria-label={t('history.stats.aria')}>
          <div className="history-stat">
            <span className="label">{t('history.stats.total')}</span>
            <span className="value">{runStats.total.toLocaleString(currentLocale())}</span>
          </div>
          <div className="history-stat success">
            <span className="label">{t('status.success')}</span>
            <span className="value">{runStats.successful.toLocaleString(currentLocale())}</span>
          </div>
          <div className="history-stat error">
            <span className="label">{t('history.stats.failed')}</span>
            <span className="value">{runStats.failed.toLocaleString(currentLocale())}</span>
          </div>
          <div className="history-stat aborted">
            <span className="label">{t('status.aborted')}</span>
            <span className="value">{runStats.aborted.toLocaleString(currentLocale())}</span>
          </div>
          <div
            className="history-stat rate"
            title={t('history.stats.rateHint')}
          >
            <span className="label">{t('history.stats.rate')}</span>
            <span className="value">
              {runStats.successRate === null ? '—' : `${formatPercent(runStats.successRate)} %`}
            </span>
          </div>
        </div>
      )}

      {!loading && runs.length > 0 && (
        <div className="history-filter-bar" role="group" aria-label={t('history.filter.aria')}>
          {filterOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              data-filter={option.value}
              className={`history-filter-chip${filter === option.value ? ' active' : ''}`}
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
            >
              <span>{option.label}</span>
              <span className="history-filter-count">
                {filterCounts[option.value].toLocaleString(currentLocale())}
              </span>
            </button>
          ))}
        </div>
      )}

      {selectedCount > 0 && (
        <div className="history-selection-bar">
          <span className="history-selection-count">{tp('count.selected', selectedCount)}</span>
          <button
            type="button"
            className="btn small danger history-delete-selected"
            disabled={deleteBusy}
            onClick={() => setBulkDeleteRequested(true)}
          >
            {t('common.delete')} ({selectedCount.toLocaleString(currentLocale())})
          </button>
        </div>
      )}

      {loading ? (
        <div className="card flex-center gap-8">
          <Spinner /> {t('history.loading')}</div>
      ) : runs.length === 0 ? (
        <EmptyState
          icon={<HistoryEmptyIcon />}
          title={t('history.empty.title')}
          text={t('history.empty.text')}
        />
      ) : visibleRuns.length === 0 ? (
        <div className="card muted">{t('history.emptyFilter')}</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th className="history-select-column">
                  <TriStateCheckbox
                    className="history-select-all"
                    checked={allVisibleSelected}
                    indeterminate={someVisibleSelected}
                    onChange={toggleAllVisibleSelected}
                    ariaLabel={t('history.select.allVisible')}
                  />
                </th>
                {renderSortableHeader('time', t('history.table.time'))}
                {renderSortableHeader('entry', t('history.table.entry'))}
                {renderSortableHeader('site', t('history.table.siteFlow'))}
                {renderSortableHeader('status', t('history.table.status'))}
                <th>{t('history.table.result')}</th>
                <th>{t('status.error')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visibleRuns.map((run) => {
                const urls = capturedUrls(run);
                const firstUrl = urls[0];
                const resultUrl = resultHttpUrl(run);
                // Erfasste URLs, die nicht ohnehin schon als Ergebnis-Link gezeigt werden.
                const otherUrls = resultUrl ? urls.filter((entry) => entry.url !== resultUrl) : urls;
                const isExpanded = !!expanded[run.id];
                const isSelected = selectedIds.has(run.id);
                return (
                  <Fragment key={run.id}>
                    <tr
                      data-run-id={run.id}
                      className={isSelected ? 'history-row-selected' : undefined}
                      onClick={() => toggleExpanded(run.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          toggleExpanded(run.id);
                        }
                      }}
                      tabIndex={0}
                      aria-expanded={isExpanded}
                      style={{ cursor: 'pointer' }}
                    >
                      <td
                        className="history-select-cell"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          className="history-run-checkbox"
                          data-run-id={run.id}
                          checked={isSelected}
                          aria-label={t('history.select.run', { title: runEntryTitle(run, noDatasetTitle) })}
                          onChange={() => toggleRunSelected(run.id)}
                        />
                      </td>
                      <td className="mono">{new Date(run.startedAt).toLocaleString(currentLocale())}</td>
                      <td>{run.datasetTitle ?? t('settings.scheduler.noDataset')}</td>
                      <td>
                        {run.siteName} — {run.flowName}
                        {run.loginName && (
                          <div className="faint" style={{ fontSize: 12 }}>
                            {t('logins.label')}: {run.loginName}
                          </div>
                        )}
                      </td>
                      <td>{statusBadge(run.status)}</td>
                      <td>
                        {resultUrl ? (
                          <span className="flex-center gap-4">
                            <a
                              href={resultUrl}
                              title={resultUrl}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                openExternal(resultUrl);
                              }}
                              style={{ color: 'var(--accent-text)', fontWeight: 600, whiteSpace: 'nowrap' }}
                            >
                              {t('history.openModel')}</a>
                            {otherUrls.length > 0 && <Badge color="blue">{t('history.moreUrls', { count: otherUrls.length })}</Badge>}
                          </span>
                        ) : firstUrl ? (
                          <span className="flex-center gap-4">
                            <a
                              href={firstUrl.url}
                              title={firstUrl.url}
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                openExternal(firstUrl.url);
                              }}
                              style={{ color: 'var(--accent-text)' }}
                            >
                              {shortenMiddle(firstUrl.url, 48)}
                            </a>
                            {urls.length > 1 && <Badge color="blue">{t('history.moreUrls', { count: urls.length - 1 })}</Badge>}
                          </span>
                        ) : (
                          <span className="faint">—</span>
                        )}
                      </td>
                      <td>
                        {run.errorMessage ? (
                          <span
                            title={run.errorMessage}
                            style={{
                              display: 'inline-block',
                              maxWidth: 240,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              color: 'var(--red)',
                              verticalAlign: 'bottom',
                            }}
                          >
                            {run.errorMessage}
                          </span>
                        ) : (
                          <span className="faint">—</span>
                        )}
                      </td>
                      <td className="text-right">
                        <button
                          className="btn small danger"
                          onClick={(e) => {
                            e.stopPropagation();
                            setRunToDelete(run);
                          }}
                        >
                          {t('common.delete')}</button>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr>
                        <td colSpan={8} style={{ cursor: 'default' }}>
                          {(resultUrl || otherUrls.length > 0) && (
                            <div style={{ marginBottom: 12 }}>
                              {resultUrl && (
                                <div
                                  className="flex-center gap-8 wrap"
                                  style={{ marginBottom: otherUrls.length > 0 ? 10 : 0 }}
                                >
                                  <a
                                    href={resultUrl}
                                    title={resultUrl}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      openExternal(resultUrl);
                                    }}
                                    style={{ color: 'var(--accent-text)', fontWeight: 600, whiteSpace: 'nowrap' }}
                                  >
                                    {t('history.openModel')}</a>
                                  <span className="faint mono" style={{ overflowWrap: 'anywhere' }}>
                                    {resultUrl}
                                  </span>
                                </div>
                              )}
                              {otherUrls.length > 0 && (
                                <div>
                                  <div className="faint mb-8">{t('history.detectedUrls')}</div>
                                  <div className="flex wrap gap-8">
                                    {otherUrls.map(({ key, url }) => (
                                      <div className="file-pill" key={key}>
                                        <span className="kind">{key}</span>
                                        <a
                                          href={url}
                                          title={url}
                                          onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            openExternal(url);
                                          }}
                                          style={{ color: 'var(--accent-text)', overflowWrap: 'anywhere' }}
                                        >
                                          {shortenMiddle(url, 64)}
                                        </a>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                          <div className="log-view">
                            {run.log.length === 0 ? (
                              <div className="log-line info">
                                <span className="msg">{t('history.noLogs')}</span>
                              </div>
                            ) : (
                              run.log.map((entry, index) => (
                                <LogLine key={`${entry.stepId}-${entry.at}-${index}`} entry={entry} />
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {runToDelete && (
        <ConfirmDialog
          title={t('history.delete.title')}
          message={t('confirm.deleteRun', { title: runToDelete.datasetTitle ?? t('settings.scheduler.noDataset'), site: runToDelete.siteName })}
          confirmLabel={deleteBusy ? t('common.deleting') : t('common.delete')}
          danger
          onConfirm={() => void confirmDeleteRun()}
          onCancel={() => {
            if (!deleteBusy) setRunToDelete(null);
          }}
        />
      )}

      {bulkDeleteRequested && (
        <ConfirmDialog
          title={t('history.deleteSelected.title')}
          message={t('confirm.deleteRuns', { count: selectedCount })}
          confirmLabel={
            deleteBusy
              ? t('common.deleting')
              : `${t('common.delete')} (${selectedCount.toLocaleString(currentLocale())})`
          }
          danger
          onConfirm={() => void confirmDeleteSelected()}
          onCancel={() => {
            if (!deleteBusy) setBulkDeleteRequested(false);
          }}
        />
      )}
    </div>
  );
}
