import { useEffect, useMemo, useRef, useState } from 'react';
import type { Dataset, Flow, PublishRun, RunStatus, Site } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, EmptyState, ErrorBox, Spinner } from '../components';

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

function selectionKey(siteId: string, flowId: string): string {
  return `${siteId}:${flowId}`;
}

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

export function PublishView({ nav }: ViewProps) {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);

  const [selectedDatasetId, setSelectedDatasetId] = useState<string | null>(null);
  const [selectedFlows, setSelectedFlows] = useState<Record<string, boolean>>({});
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [keepOpen, setKeepOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [targetRuns, setTargetRuns] = useState<TargetRunState[]>([]);
  const mountedRef = useRef(false);
  const sitesRef = useRef<Site[]>([]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([window.multifile.listDatasets(), window.multifile.listSites(), window.multifile.listRuns()])
      .then(([datasetList, siteList, runList]) => {
        if (cancelled) return;
        const nowMs = Date.now();
        setDatasets(datasetList);
        setSites(siteList);
        sitesRef.current = siteList;
        // Beim erneuten Betreten der View laufende/wartende Läufe der letzten 30 Minuten wieder einblenden.
        setTargetRuns((prev) => {
          const reconstructed = dedupeTargetRuns(
            runList
              .filter((run) => isRecentActiveRun(run, nowMs))
              .map((run) => targetRunStateFromRun(run, siteList)),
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
          for (const entry of reconstructed) mergedByKey.set(entry.key, entry);
          // Events, die während des Ladens ankamen, sind aktueller als der listRuns-Snapshot.
          for (const entry of eventDrivenEntries) mergedByKey.set(entry.key, entry);
          return [...mergedByKey.values()];
        });
        setLoadError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(errorText(err));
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

  const selectedTargets = useMemo(() => {
    const targets: FlowTarget[] = [];
    for (const site of sites) {
      for (const flow of site.flows) {
        if (selectedFlows[selectionKey(site.id, flow.id)]) targets.push({ site, flow });
      }
    }
    return targets;
  }, [sites, selectedFlows]);

  const selectedDataset = datasets.find((dataset) => dataset.id === selectedDatasetId);

  const validationHint = loading
    ? null
    : !selectedDatasetId
      ? 'Bitte zuerst einen Datensatz wählen.'
      : selectedTargets.length === 0
        ? 'Bitte mindestens ein Ziel (Seite/Flow) auswählen.'
        : null;

  const canPublish = !loading && !publishing && !!selectedDatasetId && selectedTargets.length > 0;

  const updateTargetRun = (key: string, update: (entry: TargetRunState) => TargetRunState) => {
    if (!mountedRef.current) return;
    setTargetRuns((prev) => prev.map((entry) => (entry.key === key ? update(entry) : entry)));
  };

  const toggleFlow = (siteId: string, flowId: string, checked: boolean) => {
    const key = selectionKey(siteId, flowId);
    setSelectedFlows((prev) => ({ ...prev, [key]: checked }));
  };

  const toggleSite = (site: Site, checked: boolean) => {
    setSelectedFlows((prev) => {
      const next = { ...prev };
      for (const flow of site.flows) {
        next[selectionKey(site.id, flow.id)] = checked;
      }
      return next;
    });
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

  const startPublishing = async () => {
    const datasetId = selectedDatasetId;
    if (!datasetId || selectedTargets.length === 0 || publishing) return;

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

    // Wichtig: bewusst sequentiell — pro Ziel wird der vorherige Lauf vollständig abgewartet.
    for (const target of selectedTargets) {
      const key = runKey(datasetId, target.site.id, target.flow.id);
      updateTargetRun(key, (entry) => ({ ...entry, status: 'running' }));
      try {
        const finishedRun = await window.multifile.runFlow(datasetId, target.site.id, target.flow.id, {
          autoSubmit,
          keepOpen,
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

    if (mountedRef.current) setPublishing(false);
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

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">Veröffentlichen</div>
          <div className="page-subtitle">
            Wähle einen Datensatz und beliebig viele Ziel-Flows — die Läufe starten nacheinander.
          </div>
        </div>
      </div>

      {loadError && <ErrorBox message={loadError} onClose={() => setLoadError(null)} />}
      {publishError && <ErrorBox message={publishError} onClose={() => setPublishError(null)} />}

      {loading ? (
        <div className="card flex-center gap-8">
          <Spinner /> Lade Datensätze, Seiten und Läufe…
        </div>
      ) : (
        <>
          <h3 className="section-title">1. Datensatz wählen</h3>
          {datasets.length === 0 ? (
            <EmptyState
              icon="📦"
              title="Keine Datensätze vorhanden"
              text="Erstelle zuerst einen Datensatz mit Titel, Tags und Dateien."
              action={
                <button className="btn primary" onClick={() => nav.go({ view: 'datasets' })}>
                  Datensatz erstellen
                </button>
              }
            />
          ) : (
            <div className="grid-3">
              {datasets.map((dataset) => {
                const selected = dataset.id === selectedDatasetId;
                return (
                  <div
                    key={dataset.id}
                    className="card hoverable"
                    role="button"
                    tabIndex={publishing ? -1 : 0}
                    aria-pressed={selected}
                    style={
                      selected
                        ? { borderColor: 'var(--accent)', background: 'var(--accent-dim)' }
                        : publishing
                          ? { opacity: 0.65, cursor: 'not-allowed' }
                          : undefined
                    }
                    onClick={() => {
                      if (!publishing) setSelectedDatasetId(dataset.id);
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && !publishing) {
                        e.preventDefault();
                        setSelectedDatasetId(dataset.id);
                      }
                    }}
                  >
                    <div className="card-header">
                      <div>
                        <div className="card-title">{dataset.title || 'Ohne Titel'}</div>
                        <div className="card-meta">
                          {dataset.tags.length} Tags · {dataset.files.length} Dateien
                        </div>
                      </div>
                      {selected && <Badge color="blue">Ausgewählt</Badge>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <h3 className="section-title">2. Ziele wählen</h3>
          {sites.length === 0 ? (
            <EmptyState
              icon="🌐"
              title="Keine Seiten vorhanden"
              text="Lege zuerst eine Seite an, logge dich ein und zeichne einen Flow auf."
              action={
                <button className="btn primary" onClick={() => nav.go({ view: 'sites' })}>
                  Seite anlegen
                </button>
              }
            />
          ) : (
            sites.map((site) => {
              const siteKeys = site.flows.map((flow) => selectionKey(site.id, flow.id));
              const selectedCount = siteKeys.filter((key) => selectedFlows[key]).length;
              const allSelected = site.flows.length > 0 && selectedCount === site.flows.length;
              const partlySelected = selectedCount > 0 && !allSelected;
              return (
                <div className="card" key={site.id}>
                  <label className="flex-center gap-8">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      disabled={publishing || site.flows.length === 0}
                      ref={(input) => {
                        if (input) input.indeterminate = partlySelected;
                      }}
                      onChange={(e) => toggleSite(site, e.target.checked)}
                    />
                    <span className="card-title">{site.name}</span>
                    <span className="faint">{site.baseUrl}</span>
                  </label>
                  <div className="mt-8">
                    {site.flows.length === 0 ? (
                      <div className="flex-center gap-8 wrap" style={{ paddingLeft: 26 }}>
                        <span className="faint">Diese Seite hat noch keine Abläufe.</span>
                        <button
                          type="button"
                          className="btn small"
                          onClick={() => nav.go({ view: 'siteDetail', siteId: site.id })}
                        >
                          Ablauf anlegen →
                        </button>
                      </div>
                    ) : (
                      site.flows.map((flow) => {
                        const key = selectionKey(site.id, flow.id);
                        return (
                          <label
                            key={flow.id}
                            className="flex-center gap-8"
                            style={{ padding: '6px 0 6px 26px' }}
                          >
                            <input
                              type="checkbox"
                              checked={!!selectedFlows[key]}
                              disabled={publishing}
                              onChange={(e) => toggleFlow(site.id, flow.id, e.target.checked)}
                            />
                            <span>
                              {site.name} — {flow.name}
                            </span>
                            <span className="faint">({stepCountLabel(flow.steps.length)})</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })
          )}

          <h3 className="section-title">3. Optionen</h3>
          <div className="card">
            <label className="flex-center gap-8 mb-8">
              <input
                type="checkbox"
                checked={autoSubmit}
                disabled={publishing}
                onChange={(e) => setAutoSubmit(e.target.checked)}
              />
              <span>
                Absenden-Klicks automatisch ausführen — sonst wartet jeder Lauf vor dem finalen Klick auf deine
                Bestätigung.
              </span>
            </label>
            <label className="flex-center gap-8">
              <input
                type="checkbox"
                checked={keepOpen}
                disabled={publishing}
                onChange={(e) => setKeepOpen(e.target.checked)}
              />
              <span>Browser-Tabs nach dem Lauf offen lassen</span>
            </label>
          </div>

          <div className="card">
            <div className="flex-between wrap gap-12">
              <div>
                <div className="card-title">Bereit zum Veröffentlichen?</div>
                <div className="card-meta">
                  {selectedDataset ? `Datensatz: ${selectedDataset.title || 'Ohne Titel'}` : 'Kein Datensatz gewählt'}
                  {' · '}
                  {selectedTargets.length === 1 ? '1 Ziel' : `${selectedTargets.length} Ziele`}
                </div>
              </div>
              <button
                className="btn primary large"
                disabled={!canPublish}
                onClick={() => void startPublishing()}
              >
                {publishing ? 'Veröffentlichung läuft…' : 'Veröffentlichen'}
              </button>
            </div>
            {validationHint && <div className="faint mt-8">{validationHint}</div>}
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
                          <button
                            className="btn small danger"
                            onClick={() => abortRun(entry.run!.id)}
                          >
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

                    {entry.status === 'success' && urls.length > 0 && (
                      <div className="mt-8">
                        <div className="faint mb-8">Erkannte URLs:</div>
                        <div className="flex wrap gap-8">
                          {urls.map(({ key, url }) => (
                            <a
                              key={key}
                              href={url}
                              onClick={(e) => {
                                e.preventDefault();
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
