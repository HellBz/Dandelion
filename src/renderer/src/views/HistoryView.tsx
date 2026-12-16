import { Fragment, useEffect, useMemo, useState } from 'react';
import type { PublishRun, RunStatus, StepLogEntry } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Spinner } from '../components';
import { STEP_TYPE_LABELS } from '../stepUtils';

type RunFilter = 'all' | 'success' | 'error';

const percentFormatter = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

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
      return 'OK';
    case 'error':
      return 'Fehler';
    case 'skipped':
      return 'Übersprungen';
  }
}

function LogLine({ entry }: { entry: StepLogEntry }) {
  const stepLabel = entry.stepIndex >= 0 ? `Schritt ${entry.stepIndex + 1}` : 'Schritt –';
  const typeLabel = STEP_TYPE_LABELS[entry.stepType] ?? entry.stepType;
  const duration = entry.durationMs !== undefined ? `${entry.durationMs} ms` : 'Dauer unbekannt';
  return (
    <div className={`log-line ${entry.status}`}>
      <span className="time">{new Date(entry.at).toLocaleTimeString('de-DE')}</span>
      <span className="msg">
        {stepLabel} · {typeLabel} · {logStatusLabel(entry.status)} · {duration}
        {entry.message ? ` — ${entry.message}` : ''}
      </span>
    </div>
  );
}

export function HistoryView(_props: ViewProps) {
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
      setError(`Lauf konnte nicht gelöscht werden: ${errorText(err)}`);
    } finally {
      setDeleteBusy(false);
    }
  };

  const openExternal = (url: string) => {
    window.multifile.openExternal(url).catch((err) => {
      setError(`Link konnte nicht geöffnet werden: ${errorText(err)}`);
    });
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">Verlauf</div>
          <div className="page-subtitle">Alle Veröffentlichungsläufe — neueste zuerst.</div>
        </div>
        <div className="actions">
          <select
            className="select"
            style={{ width: 190 }}
            value={filter}
            onChange={(e) => setFilter(e.target.value as RunFilter)}
            aria-label="Verlauf filtern"
          >
            <option value="all">Alle</option>
            <option value="success">Nur Erfolgreiche</option>
            <option value="error">Nur Fehler</option>
          </select>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {!loading && (
        <div className="history-stats" aria-label="Statistik aller Läufe">
          <div className="history-stat">
            <span className="label">Läufe gesamt</span>
            <span className="value">{runStats.total.toLocaleString('de-DE')}</span>
          </div>
          <div className="history-stat success">
            <span className="label">Erfolgreich</span>
            <span className="value">{runStats.successful.toLocaleString('de-DE')}</span>
          </div>
          <div className="history-stat error">
            <span className="label">Fehlgeschlagen</span>
            <span className="value">{runStats.failed.toLocaleString('de-DE')}</span>
          </div>
          <div className="history-stat aborted">
            <span className="label">Abgebrochen</span>
            <span className="value">{runStats.aborted.toLocaleString('de-DE')}</span>
          </div>
          <div
            className="history-stat rate"
            title="Anteil erfolgreicher Läufe an allen gespeicherten Läufen"
          >
            <span className="label">Erfolgsquote</span>
            <span className="value">
              {runStats.successRate === null ? '—' : `${percentFormatter.format(runStats.successRate)} %`}
            </span>
          </div>
        </div>
      )}

      {loading ? (
        <div className="card flex-center gap-8">
          <Spinner /> Lade Verlauf…
        </div>
      ) : runs.length === 0 ? (
        <EmptyState
          icon="📋"
          title="Noch keine Veröffentlichungen"
          text="Sobald du etwas veröffentlichst, erscheinen hier alle Läufe mit Status und Log."
        />
      ) : filteredRuns.length === 0 ? (
        <div className="card muted">Keine Läufe für den gewählten Filter.</div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="table">
            <thead>
              <tr>
                <th>Zeitpunkt</th>
                <th>Eintrag</th>
                <th>Seite/Ablauf</th>
                <th>Status</th>
                <th>Ergebnis</th>
                <th>Fehler</th>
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
                      <td className="mono">{new Date(run.startedAt).toLocaleString('de-DE')}</td>
                      <td>{run.datasetTitle}</td>
                      <td>
                        {run.siteName} — {run.flowName}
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
                              style={{ color: 'var(--accent)', fontWeight: 600, whiteSpace: 'nowrap' }}
                            >
                              Zum veröffentlichten Modell ↗
                            </a>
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
                              style={{ color: 'var(--accent)' }}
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
                          Löschen
                        </button>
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
                                    style={{ color: 'var(--accent)', fontWeight: 600, whiteSpace: 'nowrap' }}
                                  >
                                    Zum veröffentlichten Modell ↗
                                  </a>
                                  <span className="faint mono" style={{ overflowWrap: 'anywhere' }}>
                                    {resultUrl}
                                  </span>
                                </div>
                              )}
                              {otherUrls.length > 0 && (
                                <div>
                                  <div className="faint mb-8">Erkannte URLs</div>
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
                                          style={{ color: 'var(--accent)', overflowWrap: 'anywhere' }}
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
                                <span className="msg">Keine Log-Einträge vorhanden.</span>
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
          title="Lauf löschen"
          message={`Möchtest du den Lauf „${runToDelete.datasetTitle}“ auf ${runToDelete.siteName} wirklich löschen? Das Log und alle erfassten Ergebnisse gehen verloren.`}
          confirmLabel={deleteBusy ? 'Löschen…' : 'Löschen'}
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
