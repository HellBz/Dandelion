import { useCallback, useEffect, useRef, useState } from 'react';
import type { Site, SiteSessionStatus } from '@shared/types';
import type { ViewProps } from '../nav';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Field, Modal, Spinner } from '../components';
import { CreationImportButton } from './creationImport';
import { staticT as t, staticTp, useI18n } from '../i18n';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

function validateSiteInput(name: string, baseUrl: string, loginUrl: string): string | null {
  if (!name.trim() || !baseUrl.trim() || !loginUrl.trim()) {
    return t('validation.fillAllFields');
  }
  if (!isHttpUrl(baseUrl) || !isHttpUrl(loginUrl)) {
    return t('validation.httpUrls');
  }
  return null;
}

function flowCountLabel(count: number): string {
  return staticTp('count.flow', count);
}

function LoginStatusBadge({ status, loading }: { status?: SiteSessionStatus; loading?: boolean }) {
  const { t, tp, locale } = useI18n();
  if (loading || status?.checking) {
    return (
      <Badge>
        <Spinner />
      </Badge>
    );
  }
  if (status?.loggedIn === 'yes') return <Badge color="green">{t('sites.loggedIn')}</Badge>;
  return (
    <span title={t('sites.loginUnknownHint')}>
      <Badge color="amber">{t('sites.notLoggedIn')}</Badge>
    </span>
  );
}

export function SitesView({ nav }: ViewProps) {
  const { t, tp, locale } = useI18n();
  const [sites, setSites] = useState<Site[]>([]);
  const [loginCounts, setLoginCounts] = useState<Record<string, number>>({});
  const [statuses, setStatuses] = useState<Record<string, SiteSessionStatus>>({});
  const [statusesLoading, setStatusesLoading] = useState<Record<string, boolean>>({});
  const statusLoadVersionRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [loginUrl, setLoginUrl] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [siteToDelete, setSiteToDelete] = useState<Site | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadSites = useCallback(async (showSpinner = false) => {
    const loadVersion = ++statusLoadVersionRef.current;
    const isCurrent = () => loadVersion === statusLoadVersionRef.current;

    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const [list, logins] = await Promise.all([
        window.multifile.listSites(),
        window.multifile.listLogins(),
      ]);
      if (!isCurrent()) return;
      setSites(list);
      const nextLoginCounts: Record<string, number> = {};
      for (const login of logins) {
        nextLoginCounts[login.siteId] = (nextLoginCounts[login.siteId] ?? 0) + 1;
      }
      setLoginCounts(nextLoginCounts);
      setLoading(false);

      const nextStatusesLoading: Record<string, boolean> = {};
      for (const site of list) {
        nextStatusesLoading[site.id] = true;
      }
      setStatusesLoading(nextStatusesLoading);
      setStatuses((current) => {
        const retained: Record<string, SiteSessionStatus> = {};
        for (const site of list) {
          if (current[site.id]) retained[site.id] = current[site.id];
        }
        return retained;
      });

      const statusErrors: string[] = [];
      await Promise.all(
        list.map(async (site) => {
          try {
            const nextStatus = await window.multifile.sessionStatus(site.id);
            if (!isCurrent()) return;
            setStatuses((current) => ({ ...current, [site.id]: nextStatus }));
          } catch (err) {
            if (!isCurrent()) return;
            statusErrors.push(t('errors.sessionStatusItem', { name: site.name, error: errorMessage(err) }));
            setStatuses((current) => {
              const next = { ...current };
              delete next[site.id];
              return next;
            });
          } finally {
            if (isCurrent()) {
              setStatusesLoading((current) => ({ ...current, [site.id]: false }));
            }
          }
        }),
      );
      if (!isCurrent()) return;
      if (statusErrors.length > 0) {
        setError(t('errors.sessionStatusPartial', { details: statusErrors.join('; ') }));
      }
    } catch (err) {
      if (isCurrent()) {
        setError(t('errors.sitesLoad', { error: errorMessage(err) }));
      }
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSites(true);
    return () => {
      statusLoadVersionRef.current += 1;
    };
  }, [loadSites]);

  function openCreateModal() {
    setName('');
    setBaseUrl('');
    setLoginUrl('');
    setCreateError(null);
    setCreateOpen(true);
  }

  async function submitCreate() {
    if (creating) return;

    const validationError = validateSiteInput(name, baseUrl, loginUrl);
    if (validationError) {
      setCreateError(validationError);
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      await window.multifile.createSite({
        name: name.trim(),
        baseUrl: baseUrl.trim(),
        loginUrl: loginUrl.trim(),
      });
      setCreateOpen(false);
      await loadSites();
    } catch (err) {
      setCreateError(t('errors.siteCreate', { error: errorMessage(err) }));
    } finally {
      setCreating(false);
    }
  }

  async function confirmDeleteSite() {
    const target = siteToDelete;
    if (!target || deleting) return;

    setDeleting(true);
    setError(null);
    try {
      await window.multifile.deleteSite(target.id);
      setSiteToDelete(null);
      await loadSites();
    } catch (err) {
      setSiteToDelete(null);
      setError(t('errors.siteDelete', { error: errorMessage(err) }));
    } finally {
      setDeleting(false);
    }
  }

  function openSite(site: Site) {
    nav.go({ view: 'siteDetail', siteId: site.id });
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <div className="page-title">{t('nav.sites')}</div>
          <div className="page-subtitle">{t('sites.subtitle')}</div>
        </div>
        <div className="actions">
          <CreationImportButton nav={nav} onError={setError} onImported={() => void loadSites()} />
          <button className="btn primary" onClick={openCreateModal}>
            {t('sites.new')}</button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {loading ? (
        <div className="card">
          <div className="flex-center gap-8">
            <Spinner />
            <span className="muted">{t('sites.loading')}</span>
          </div>
        </div>
      ) : sites.length === 0 ? (
        <EmptyState
          icon="🌐"
          title={t('sites.empty.title')}
          text={t('sites.empty.text')}
          action={
            <button className="btn primary" onClick={openCreateModal}>
              {t('sites.empty.action')}</button>
          }
        />
      ) : (
        sites.map((site) => (
          <div
            key={site.id}
            className="card hoverable"
            role="button"
            tabIndex={0}
            onClick={() => openSite(site)}
            onKeyDown={(e) => {
              if (e.currentTarget === e.target && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                openSite(site);
              }
            }}
          >
            <div className="card-header">
              <div>
                <div className="flex-center gap-8 wrap">
                  <div className="card-title">{site.name}</div>
                  <Badge color="blue">{tp('count.login', loginCounts[site.id] ?? 0)}</Badge>
                  <LoginStatusBadge status={statuses[site.id]} loading={statusesLoading[site.id] ?? false} />
                </div>
                <div className="card-meta mono" style={{ overflowWrap: 'anywhere' }}>
                  {site.baseUrl}
                </div>
                <div className="card-meta">{flowCountLabel(site.flows.length)}</div>
              </div>
              <div className="card-actions">
                <button
                  className="btn small"
                  onClick={(e) => {
                    e.stopPropagation();
                    openSite(site);
                  }}
                >
                  {t('common.open')}</button>
                <button
                  className="btn small danger"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSiteToDelete(site);
                  }}
                >
                  {t('common.delete')}</button>
              </div>
            </div>
          </div>
        ))
      )}

      {createOpen && (
        <Modal
          title={t('sites.create.title')}
          onClose={() => {
            if (!creating) setCreateOpen(false);
          }}
          footer={
            <>
              <button className="btn ghost" onClick={() => setCreateOpen(false)} disabled={creating}>
                {t('common.cancel')}</button>
              <button className="btn primary" onClick={() => void submitCreate()} disabled={creating}>
                {creating && <Spinner />}
                {creating ? t('common.creating') : t('dashboard.onboarding.site.action')}
              </button>
            </>
          }
        >
          {createError && <ErrorBox message={createError} onClose={() => setCreateError(null)} />}
          <Field label={t('sites.name')}>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('sites.name.placeholder')}
              autoFocus
            />
          </Field>
          <Field label={t('sites.baseUrl')} hint={t('sites.baseUrl.hint')}>
            <input
              className="input"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://www.crealitycloud.com"
            />
          </Field>
          <Field label={t('sites.loginUrl')} hint={t('sites.loginUrl.hint')}>
            <input
              className="input"
              value={loginUrl}
              onChange={(e) => setLoginUrl(e.target.value)}
              placeholder="https://www.crealitycloud.com/login"
            />
          </Field>
        </Modal>
      )}

      {siteToDelete && (
        <ConfirmDialog
          title={t('sites.delete.title')}
          message={t('confirm.deleteSite', { name: siteToDelete.name })}
          confirmLabel={deleting ? t('common.deleting') : t('common.delete')}
          danger
          onConfirm={() => void confirmDeleteSite()}
          onCancel={() => setSiteToDelete(null)}
        />
      )}
    </div>
  );
}
