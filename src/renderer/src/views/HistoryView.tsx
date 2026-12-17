import { Fragment, useEffect, useMemo, useState } from 'react';
import type { PublishRun, RunStatus, StepLogEntry } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Spinner } from '../components';
import { stepTypeLabel } from '../stepUtils';
import { staticT as t, useI18n, currentLocale } from '../i18n';

type RunFilter = 'all' | 'success' | 'error';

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
  const [filter, setFilter] = useState<RunFilter>('all');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [runToDelete, setRunToDelete] = useState<PublishRun | null>(null);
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

  const filteredRuns = useMemo(() => {
    switch (filter) {
      case 'success':
        return runs.filter((run) => run.status === 'success');
      case 'error':
        return runs.filter((run) => run.status === 'error');
      case 'all':
        return runs;
    }
  }, [runs, filter]);

  const runStats = useMemo(() => {
    const total = runs.length;
    const successful = runs.filter((run) => run.status === 'success').length;
    const failed = runs.filter((run) => run.status === 'error').length;
    const aborted = runs.filter((run) => run.status === 'aborted').length;
    const successRate = total > 0 ? (successful / total) * 100 : null;
    return { total, successful, failed, aborted, successRate };
  }, [runs]);

  const toggleExpanded = (runId: string) => {
    setExpanded((prev) => ({ ...prev, [runId]: !prev[runId] }));
  };

  const confirmDeleteRun = async () => {
    const run = runToDelete;
    if (!run || deleteBusy) return;

    setDeleteBusy(true);
    setError(null);
    try {
      await window.multifile.deleteRun(run.id);
      setRuns((prev) => prev.filter((entry) => entry.id !== run.id));
      setExpanded((prev) => {
        const next = { ...prev };
        delete next[run.id];
        return next;
      });
      setRunToDelete(null);
    } catch (err) {
      setRunToDelete(null);
      setError(t('errors.runDelete', { error: errorText(err) }));
    } finally {
      setDeleteBusy(false);
    }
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
        <div className="actions">
          <select
            className="select"
            style={{ width: 190 }}
            value={filter}
            onChange={(e) => setFilter(e.target.value as RunFilter)}
            aria-label={t('history.filter.aria')}
          >
            <option value="all">{t('history.filter.all')}</option>
            <option value="success">{t('history.filter.success')}</option>
            <option value="error">{t('history.filter.error')}</option>
          </select>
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

      {loading ? (
        <div className="card flex-center gap-8">
          <Spinner /> {t('history.loading')}</div>
      ) : runs.length === 0 ? (
        <EmptyState
          icon="📋"
          title={t('history.empty.title')}
          text={t('history.empty.text')}
        />
      ) : filteredRuns.length === 0 ? (
        <div className="card muted">{t('history.emptyFilter')}</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>{t('history.table.time')}</th>
                <th>{t('history.table.entry')}</th>
                <th>{t('history.table.siteFlow')}</th>
                <th>{t('history.table.status')}</th>
                <th>{t('history.table.result')}</th>
                <th>{t('status.error')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredRuns.map((run) => {
                const urls = capturedUrls(run);
                const firstUrl = urls[0];
                const resultUrl = resultHttpUrl(run);
                // Erfasste URLs, die nicht ohnehin schon als Ergebnis-Link gezeigt werden.
                const otherUrls = resultUrl ? urls.filter((entry) => entry.url !== resultUrl) : urls;
                const isExpanded = !!expanded[run.id];
                return (
                  <Fragment key={run.id}>
                    <tr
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
                            {otherUrls.length > 0 && <Badge color="blue">+{otherUrls.length} weitere</Badge>}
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
                            {urls.length > 1 && <Badge color="blue">+{urls.length - 1} weitere</Badge>}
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
                        <td colSpan={7} style={{ cursor: 'default' }}>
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
    </div>
  );
}
