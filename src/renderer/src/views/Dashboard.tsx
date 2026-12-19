import { useEffect, useMemo, useState } from 'react';
import type { Dataset, PublishRun, RunStatus, Site } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ErrorBox, Spinner } from '../components';
import { staticT as t, useI18n, currentLocale } from '../i18n';
import mascotSittingUrl from '../assets/dandelion-mascot-sitting.jpg';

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

function StatCard(props: { label: string; value: string; detail?: string }) {
  const { t, tp, locale } = useI18n();
  return (
    <div className="card">
      <div className="faint">{props.label}</div>
      <div style={{ fontSize: 28, fontWeight: 700, marginTop: 4 }}>{props.value}</div>
      {props.detail && <div className="card-meta">{props.detail}</div>}
    </div>
  );
}

export function Dashboard({ nav }: ViewProps) {
  const { t, tp, locale } = useI18n();
  const [sites, setSites] = useState<Site[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [runs, setRuns] = useState<PublishRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([window.multifile.listSites(), window.multifile.listDatasets(), window.multifile.listRuns()])
      .then(([siteList, datasetList, runList]) => {
        if (cancelled) return;
        setSites(siteList);
        setDatasets(datasetList);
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

  const latestRuns = useMemo(() => runs.slice(0, 5), [runs]);
  const last20 = useMemo(() => runs.slice(0, 20), [runs]);
  const successCount = last20.filter((run) => run.status === 'success').length;
  const successRate = last20.length > 0 ? Math.round((successCount / last20.length) * 100) : null;
  const hasSuccessfulRun = runs.some((run) => run.status === 'success');
  const hasFlowWithSteps = sites.some((site) => site.flows.some((flow) => flow.steps.length > 0));
  const showOnboarding = !hasSuccessfulRun;

  const openFlowOnboardingTarget = () => {
    const siteWithEmptyFlow = sites.find((site) => site.flows.some((flow) => flow.steps.length === 0));
    const emptyFlow = siteWithEmptyFlow?.flows.find((flow) => flow.steps.length === 0);
    if (siteWithEmptyFlow && emptyFlow) {
      nav.go({ view: 'flowEditor', siteId: siteWithEmptyFlow.id, flowId: emptyFlow.id });
      return;
    }
    if (sites[0]) {
      nav.go({ view: 'siteDetail', siteId: sites[0].id });
      return;
    }
    nav.go({ view: 'sites' });
  };

  const onboardingSteps = [
    {
      done: sites.length > 0,
      title: t('dashboard.onboarding.site.title'),
      description: t('dashboard.onboarding.site.description'),
      actionLabel: t('dashboard.onboarding.site.action'),
      action: () => nav.go({ view: 'sites' }),
    },
    {
      done: hasFlowWithSteps,
      title: t('dashboard.onboarding.flow.title'),
      description: t('dashboard.onboarding.flow.description'),
      actionLabel: t('dashboard.onboarding.flow.action'),
      action: openFlowOnboardingTarget,
    },
    {
      done: datasets.length > 0,
      title: t('dashboard.onboarding.form.title'),
      description: t('dashboard.onboarding.form.description'),
      actionLabel: t('dashboard.onboarding.form.action'),
      action: () => nav.go({ view: 'forms' }),
    },
    {
      done: runs.length > 0,
      title: t('dashboard.onboarding.publish.title'),
      description: t('dashboard.onboarding.publish.description'),
      actionLabel: t('dashboard.onboarding.publish.action'),
      action: () => nav.go({ view: 'publish' }),
    },
  ];
  const completedOnboardingSteps = onboardingSteps.filter((step) => step.done).length;

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">{t('nav.dashboard')}</div>
          <div className="page-subtitle">{t('dashboard.subtitle')}</div>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {loading ? (
        <div className="card flex-center gap-8">
          <Spinner /> {t('dashboard.loading')}</div>
      ) : (
        <>
          {showOnboarding && (
            <div
              className="card"
              style={{ borderColor: 'var(--accent)', background: 'var(--accent-dim)', padding: 20 }}
            >
              <div className="flex-between wrap gap-12 mb-16">
                <div className="grow" style={{ minWidth: 240 }}>
                  <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 4 }}>{t('dashboard.welcome.title')}</div>
                  <div className="muted">
                    {t('dashboard.welcome.text')}</div>
                </div>
                <div className="dashboard-welcome-side">
                  <Badge color={completedOnboardingSteps === onboardingSteps.length ? 'amber' : 'blue'}>
                    {t('dashboard.welcome.progress', { done: completedOnboardingSteps, total: onboardingSteps.length })}
                    {completedOnboardingSteps === onboardingSteps.length ? t('dashboard.welcome.successPending') : ''}
                  </Badge>
                  <img
                    className="dashboard-mascot"
                    src={mascotSittingUrl}
                    alt=""
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div>
                {onboardingSteps.map((step, index) => (
                  <div
                    key={step.title}
                    className="flex-between gap-12 wrap"
                    style={{
                      padding: '10px 0',
                      borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                    }}
                  >
                    <div className="flex-center gap-12 grow" style={{ minWidth: 0 }}>
                      <span
                        className="step-num"
                        style={step.done ? { background: 'var(--green-dim)', color: 'var(--green)' } : undefined}
                      >
                        {step.done ? '✓' : index + 1}
                      </span>
                      <div>
                        <strong>{step.title}</strong>
                        <div className="faint">{step.description}</div>
                      </div>
                    </div>
                    {!step.done && (
                      <button type="button" className="btn small" onClick={step.action}>
                        {step.actionLabel}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid-3">
            <StatCard label={t('nav.sites')} value={sites.length.toLocaleString(currentLocale())} />
            <StatCard label={t('dashboard.stats.entries')} value={datasets.length.toLocaleString(currentLocale())} />
            <StatCard
              label={t('dashboard.stats.successRate')}
              value={successRate === null ? '—' : `${successRate} %`}
              detail={
                last20.length > 0
                  ? t('dashboard.stats.successDetail', { success: successCount, total: last20.length, runs: runs.length.toLocaleString(currentLocale()) })
                  : t('dashboard.stats.noRuns')
              }
            />
          </div>

          <div className="card mt-16" style={{ borderColor: 'var(--accent)' }}>
            <div className="flex-between wrap gap-12">
              <div>
                <div className="card-title">{t('dashboard.quickstart.title')}</div>
                <div className="card-meta">
                  {t('dashboard.quickstart.text')}</div>
              </div>
              <button className="btn primary" onClick={() => nav.go({ view: 'publish' })}>
                {t('dashboard.quickstart.action')}</button>
            </div>
          </div>

          <div className="card">
            <div className="card-header mb-8">
              <div className="card-title">{t('dashboard.latestRuns.title')}</div>
              <button className="btn ghost small" onClick={() => nav.go({ view: 'history' })}>
                {t('dashboard.latestRuns.showAll')}</button>
            </div>
            {latestRuns.length === 0 ? (
              <div className="muted">{t('dashboard.latestRuns.empty')}</div>
            ) : (
              latestRuns.map((run, index) => (
                <div
                  key={run.id}
                  className="flex-between gap-12"
                  style={{
                    padding: '9px 0',
                    borderTop: index === 0 ? 'none' : '1px solid var(--border)',
                  }}
                >
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="flex-center gap-8 wrap">
                      <span className="mono faint">
                        {new Date(run.startedAt).toLocaleString(currentLocale())}
                      </span>
                      <strong>{run.datasetTitle ?? t('settings.scheduler.noDataset')}</strong>
                    </div>
                    <div className="faint">
                      {run.siteName} — {run.flowName}
                    </div>
                  </div>
                  {statusBadge(run.status)}
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
