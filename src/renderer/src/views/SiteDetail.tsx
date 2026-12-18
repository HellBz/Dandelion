import { useEffect, useRef, useState } from 'react';
import type { CreationExportResult, Flow, LoginSessionData, Site, SiteLogin, SiteSessionStatus } from '@shared/types';
import type { ViewProps } from '../nav';
import { setDirtyGuard, clearDirtyGuard } from '../dirtyGuard';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Field, Modal, Notice, Spinner } from '../components';
import { staticT as t, staticTp, useI18n, currentLocale } from '../i18n';

/** Maskierung sensibler Werte: erste 4 + … + letzte 2 Zeichen */
function maskValue(value: string): string {
  if (!value) return '(leer)';
  if (value.length <= 8) return '••••••';
  return `${value.slice(0, 4)}…${value.slice(-2)}`;
}

/**
 * Aufklappbare Session-Daten-Anzeige eines Logins: Cookies und localStorage
 * des Browser-Profils, Werte maskiert, Klick kopiert den vollständigen Wert.
 */
function SessionDataPanel(props: { siteId: string; login: SiteLogin }) {
  const [data, setData] = useState<LoginSessionData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setData(await window.multifile.readSessionData(props.siteId, props.login.id));
    } catch (err) {
      setError(t('siteDetail.sessionData.error', { error: errorMessage(err) }));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.login.id]);

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1500);
    } catch { /* Zwischenablage nicht verfügbar — ignorieren */ }
  }

  if (loading) {
    return (
      <div className="flex-center gap-8 mt-8">
        <Spinner />
        <span className="muted">{t('siteDetail.sessionData.loading')}</span>
      </div>
    );
  }
  if (error) {
    return <div className="hint mt-8" style={{ color: 'var(--red)' }}>{error}</div>;
  }
  if (!data) return null;

  const isEmpty = data.cookies.length === 0 && data.localStorage.length === 0;

  return (
    <div className="mt-8" style={{ fontSize: 13 }}>
      <div className="notice-box warning mb-8" role="note">
        {t('siteDetail.sessionData.warning')}
      </div>
      <div className="faint mb-8">{t('siteDetail.sessionData.maskedHint')}</div>
      {isEmpty ? (
        <div className="faint">{t('siteDetail.sessionData.empty')}</div>
      ) : (
        <>
          {data.cookies.length > 0 && (
            <>
              <div className="faint mt-8 mb-8"><strong>{t('siteDetail.sessionData.cookies')}</strong> ({data.cookies.length})</div>
              <div className="mono" style={{ fontSize: 12, maxHeight: 180, overflowY: 'auto' }}>
                {data.cookies.map((cookie) => {
                  const key = `c:${cookie.name}`;
                  return (
                    <div key={key} className="flex gap-8" style={{ padding: '2px 0' }}>
                      <span style={{ minWidth: 180, overflowWrap: 'anywhere' }}>{cookie.name}</span>
                      <button
                        type="button"
                        className="btn ghost small mono"
                        style={{ padding: '0 6px', fontSize: 12 }}
                        title={copiedKey === key ? t('siteDetail.sessionData.copied') : undefined}
                        onClick={() => void copyValue(key, cookie.value)}
                      >
                        {copiedKey === key ? t('siteDetail.sessionData.copied') : maskValue(cookie.value)}
                      </button>
                      <span className="faint">
                        {cookie.expires > 0
                          ? formatDate(new Date(cookie.expires * 1000).toISOString())
                          : t('siteDetail.sessionData.sessionCookie')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          {data.localStorage.length > 0 && (
            <>
              <div className="faint mt-8 mb-8"><strong>{t('siteDetail.sessionData.localStorage')}</strong> ({data.localStorage.length})</div>
              <div className="mono" style={{ fontSize: 12, maxHeight: 180, overflowY: 'auto' }}>
                {data.localStorage.map((entry) => {
                  const key = `l:${entry.key}`;
                  return (
                    <div key={key} className="flex gap-8" style={{ padding: '2px 0' }}>
                      <span style={{ minWidth: 180, overflowWrap: 'anywhere' }}>{entry.key}</span>
                      <button
                        type="button"
                        className="btn ghost small mono"
                        style={{ padding: '0 6px', fontSize: 12 }}
                        onClick={() => void copyValue(key, entry.value)}
                      >
                        {copiedKey === key ? t('siteDetail.sessionData.copied') : maskValue(entry.value)}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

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

function validateFlowInput(name: string, startUrl: string): string | null {
  if (!name.trim() || !startUrl.trim()) {
    return t('validation.fillAllFields');
  }
  if (!isHttpUrl(startUrl)) {
    return t('validation.startHttpUrl');
  }
  return null;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString(currentLocale());
}

function stepCountLabel(count: number): string {
  return staticTp('count.step', count);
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

export function SiteDetail({ nav, siteId }: ViewProps & { siteId: string }) {
  const { t, tp, locale } = useI18n();
  const [site, setSite] = useState<Site | null>(null);
  const [status, setStatus] = useState<SiteSessionStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const statusRequestVersionRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [openingLoginId, setOpeningLoginId] = useState<string | 'default' | null>(null);
  const [closingBrowser, setClosingBrowser] = useState(false);

  const [logins, setLogins] = useState<SiteLogin[]>([]);
  const [loginsLoading, setLoginsLoading] = useState(true);
  const [loginModalMode, setLoginModalMode] = useState<'create' | 'rename' | null>(null);
  const [editingLogin, setEditingLogin] = useState<SiteLogin | null>(null);
  const [loginName, setLoginName] = useState('');
  const [loginModalError, setLoginModalError] = useState<string | null>(null);
  const [savingLogin, setSavingLogin] = useState(false);
  const [loginToDelete, setLoginToDelete] = useState<SiteLogin | null>(null);
  const [deletingLogin, setDeletingLogin] = useState(false);
  const [sessionDataOpenFor, setSessionDataOpenFor] = useState<string | null>(null);

  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  const notesDirtyRef = useRef(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBaseUrl, setEditBaseUrl] = useState('');
  const [editLoginUrl, setEditLoginUrl] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [createFlowOpen, setCreateFlowOpen] = useState(false);
  const [flowName, setFlowName] = useState('');
  const [flowStartUrl, setFlowStartUrl] = useState('');
  const [flowError, setFlowError] = useState<string | null>(null);
  const [creatingFlow, setCreatingFlow] = useState(false);

  const [duplicatingFlowId, setDuplicatingFlowId] = useState<string | null>(null);
  const [flowToDelete, setFlowToDelete] = useState<Flow | null>(null);
  const [deletingFlow, setDeletingFlow] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<CreationExportResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    let siteLoadFailed = false;

    setLoading(true);
    setError(null);
    setSite(null);
    setStatus(null);
    setStatusLoading(true);
    setLogins([]);
    setLoginsLoading(true);
    setNotes('');
    setNotesSaved(false);

    async function loadSite() {
      try {
        const sites = await window.multifile.listSites();
        const found = sites.find((candidate) => candidate.id === siteId);
        if (!found) {
          throw new Error(t('siteDetail.notFound.error'));
        }
        if (cancelled) return;
        setSite(found);
        setNotes(found.notes ?? '');
      } catch (err) {
        siteLoadFailed = true;
        if (!cancelled) {
          setError(t('errors.siteLoad', { error: errorMessage(err) }));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    async function loadLogins() {
      try {
        const nextLogins = await window.multifile.listLogins(siteId);
        if (!cancelled) setLogins(nextLogins);
      } catch (err) {
        if (!cancelled && !siteLoadFailed) {
          setError(t('errors.loginsLoad', { error: errorMessage(err) }));
        }
      } finally {
        if (!cancelled) setLoginsLoading(false);
      }
    }

    async function loadStatus() {
      const requestVersion = ++statusRequestVersionRef.current;
      const isCurrent = () => !cancelled && requestVersion === statusRequestVersionRef.current;

      try {
        const nextStatus = await window.multifile.sessionStatus(siteId);
        if (!isCurrent()) return;
        setStatus(nextStatus);
      } catch (err) {
        if (isCurrent()) {
          setStatus(null);
          if (!siteLoadFailed) {
            setError(t('errors.sessionStatusLoad', { error: errorMessage(err) }));
          }
        }
      } finally {
        if (isCurrent()) setStatusLoading(false);
      }
    }

    void loadSite();
    void loadLogins();
    void loadStatus();
    return () => {
      cancelled = true;
      statusRequestVersionRef.current += 1;
    };
  }, [siteId]);

  const notesDirty = site ? notes !== (site.notes ?? '') : false;

  useEffect(() => {
    notesDirtyRef.current = notesDirty;
  }, [notesDirty]);

  useEffect(() => {
    setDirtyGuard(() => notesDirtyRef.current);
    return () => clearDirtyGuard();
  }, []);

  async function refreshSessionStatus() {
    const requestVersion = ++statusRequestVersionRef.current;
    const isCurrent = () => requestVersion === statusRequestVersionRef.current;

    setStatusLoading(true);
    try {
      const nextStatus = await window.multifile.sessionStatus(siteId);
      if (!isCurrent()) return;
      setStatus(nextStatus);
    } catch (err) {
      if (isCurrent()) {
        setStatus(null);
        setError(t('errors.sessionStatusRefresh', { error: errorMessage(err) }));
      }
    } finally {
      if (isCurrent()) setStatusLoading(false);
    }
  }

  async function refreshLogins() {
    try {
      setLogins(await window.multifile.listLogins(siteId));
    } catch (err) {
      setError(t('errors.loginsLoad', { error: errorMessage(err) }));
    }
  }

  async function handleOpenLogin(loginId?: string) {
    if (openingLoginId) return;
    setOpeningLoginId(loginId ?? 'default');
    setError(null);
    try {
      await window.multifile.openLogin(siteId, loginId);
      await Promise.all([refreshSessionStatus(), refreshLogins()]);
    } catch (err) {
      setError(t('errors.loginOpen', { error: errorMessage(err) }));
    } finally {
      setOpeningLoginId(null);
    }
  }

  async function handleCloseBrowser() {
    if (closingBrowser) return;
    setClosingBrowser(true);
    setError(null);
    try {
      await window.multifile.closeBrowser(siteId);
      await refreshSessionStatus();
    } catch (err) {
      setError(t('errors.browserClose', { error: errorMessage(err) }));
    } finally {
      setClosingBrowser(false);
    }
  }

  function openCreateLoginModal() {
    setLoginModalMode('create');
    setEditingLogin(null);
    setLoginName('');
    setLoginModalError(null);
  }

  function openRenameLoginModal(login: SiteLogin) {
    setLoginModalMode('rename');
    setEditingLogin(login);
    setLoginName(login.name);
    setLoginModalError(null);
  }

  async function submitLoginModal() {
    if (!loginModalMode || savingLogin) return;
    const name = loginName.trim();
    if (!name) {
      setLoginModalError(t('validation.loginNameRequired'));
      return;
    }
    setSavingLogin(true);
    setLoginModalError(null);
    try {
      if (loginModalMode === 'create') {
        await window.multifile.createLogin(siteId, { name });
      } else if (editingLogin) {
        await window.multifile.renameLogin(editingLogin.id, name);
      }
      await refreshLogins();
      setLoginModalMode(null);
      setEditingLogin(null);
    } catch (err) {
      setLoginModalError(
        loginModalMode === 'create'
          ? t('errors.loginCreate', { error: errorMessage(err) })
          : t('errors.loginRename', { error: errorMessage(err) }),
      );
    } finally {
      setSavingLogin(false);
    }
  }

  async function confirmDeleteLogin() {
    const target = loginToDelete;
    if (!target || deletingLogin) return;
    setDeletingLogin(true);
    setError(null);
    try {
      await window.multifile.deleteLogin(target.id);
      await Promise.all([refreshLogins(), refreshSessionStatus()]);
      setLoginToDelete(null);
    } catch (err) {
      setLoginToDelete(null);
      setError(t('errors.loginDelete', { error: errorMessage(err) }));
    } finally {
      setDeletingLogin(false);
    }
  }

  async function saveNotes() {
    const current = site;
    if (!current || !notesDirty || savingNotes) return;

    setSavingNotes(true);
    setError(null);
    try {
      const updated = await window.multifile.updateSite({
        ...current,
        notes: notes.trim().length > 0 ? notes : undefined,
      });
      setSite(updated);
      setNotes(updated.notes ?? '');
      setNotesSaved(true);
    } catch (err) {
      setError(t('errors.notesSave', { error: errorMessage(err) }));
    } finally {
      setSavingNotes(false);
    }
  }

  function openEditModal() {
    if (!site) return;
    setEditName(site.name);
    setEditBaseUrl(site.baseUrl);
    setEditLoginUrl(site.loginUrl);
    setEditError(null);
    setEditOpen(true);
  }

  async function submitEdit() {
    const current = site;
    if (!current || savingEdit) return;

    const validationError = validateSiteInput(editName, editBaseUrl, editLoginUrl);
    if (validationError) {
      setEditError(validationError);
      return;
    }

    setSavingEdit(true);
    setEditError(null);
    try {
      const updated = await window.multifile.updateSite({
        ...current,
        name: editName.trim(),
        baseUrl: editBaseUrl.trim(),
        loginUrl: editLoginUrl.trim(),
      });
      setSite(updated);
      setEditOpen(false);
    } catch (err) {
      setEditError(t('errors.changesSave', { error: errorMessage(err) }));
    } finally {
      setSavingEdit(false);
    }
  }

  function openCreateFlowModal() {
    setFlowName('');
    setFlowStartUrl('');
    setFlowError(null);
    setCreateFlowOpen(true);
  }

  async function submitCreateFlow() {
    if (!site || creatingFlow) return;

    const validationError = validateFlowInput(flowName, flowStartUrl);
    if (validationError) {
      setFlowError(validationError);
      return;
    }

    const now = new Date().toISOString();
    const flow: Flow = {
      id: crypto.randomUUID(),
      name: flowName.trim(),
      startUrl: flowStartUrl.trim(),
      steps: [],
      autoSubmit: false,
      createdAt: now,
      updatedAt: now,
    };

    setCreatingFlow(true);
    setFlowError(null);
    try {
      const updated = await window.multifile.saveFlow(siteId, flow);
      setSite(updated);
      setCreateFlowOpen(false);
      nav.go({ view: 'flowEditor', siteId, flowId: flow.id });
    } catch (err) {
      setFlowError(t('errors.flowCreate', { error: errorMessage(err) }));
    } finally {
      setCreatingFlow(false);
    }
  }

  async function duplicateFlow(flow: Flow) {
    if (!site || duplicatingFlowId) return;

    setDuplicatingFlowId(flow.id);
    setError(null);
    const now = new Date().toISOString();
    const copiedSteps = flow.steps.map((step) => {
      const copiedStep = structuredClone(step);
      copiedStep.id = crypto.randomUUID();
      return copiedStep;
    });
    const copy: Flow = {
      ...flow,
      id: crypto.randomUUID(),
      name: `${flow.name} (Kopie)`,
      steps: copiedSteps,
      createdAt: now,
      updatedAt: now,
    };

    try {
      const updated = await window.multifile.saveFlow(siteId, copy);
      setSite(updated);
    } catch (err) {
      setError(t('errors.flowDuplicate', { error: errorMessage(err) }));
    } finally {
      setDuplicatingFlowId(null);
    }
  }

  async function confirmDeleteFlow() {
    const target = flowToDelete;
    if (!target || deletingFlow) return;

    setDeletingFlow(true);
    setError(null);
    try {
      const updated = await window.multifile.deleteFlow(siteId, target.id);
      setSite(updated);
      setFlowToDelete(null);
    } catch (err) {
      setFlowToDelete(null);
      setError(t('errors.flowDelete', { error: errorMessage(err) }));
    } finally {
      setDeletingFlow(false);
    }
  }

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    setError(null);
    setExportResult(null);
    try {
      const result = await window.multifile.exportSite(siteId);
      // null = Nutzer hat den Speicherdialog abgebrochen — dann bleibt alles ruhig.
      if (result) setExportResult(result);
    } catch (err) {
      setError(t('share.exportFailed', { error: errorMessage(err) }));
    } finally {
      setExporting(false);
    }
  }

  const backButton = (
    <button className="btn ghost mb-16" onClick={() => nav.goBack()}>
      {t('common.back')}</button>
  );

  if (loading) {
    return (
      <div>
        {backButton}
        <div className="card">
          <div className="flex-center gap-8">
            <Spinner />
            <span className="muted">{t('siteDetail.loading')}</span>
          </div>
        </div>
      </div>
    );
  }

  if (!site) {
    return (
      <div>
        {backButton}
        {error && <ErrorBox message={error} onClose={() => setError(null)} />}
        <EmptyState
          icon="🌐"
          title={t('siteDetail.notFound.title')}
          text={t('siteDetail.notFound.text')}
          action={
            <button className="btn" onClick={() => nav.go({ view: 'sites' })}>
              {t('siteDetail.notFound.action')}</button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      {backButton}

      <div className="page-header">
        <div>
          <div className="page-title">{site.name}</div>
          <div className="page-subtitle mono" style={{ overflowWrap: 'anywhere' }}>
            {site.baseUrl}
          </div>
        </div>
        <div className="actions">
          <button className="btn" onClick={openEditModal}>
            {t('common.edit')}</button>
          <button
            className="btn"
            onClick={() => void handleExport()}
            disabled={exporting}
            title={t('share.exportSiteHint')}
          >
            {exporting && <Spinner />}
            {exporting ? t('share.exporting') : t('share.export')}</button>
          <button className="btn primary" onClick={() => void handleOpenLogin()} disabled={openingLoginId !== null}>
            {openingLoginId === 'default' && <Spinner />}
            {openingLoginId === 'default' ? t('siteDetail.openingLogin') : t('siteDetail.openLogin')}
          </button>
          <button
            className="btn"
            onClick={() => void handleCloseBrowser()}
            disabled={closingBrowser || status?.browserOpen === false}
            title={t('siteDetail.closeBrowserHint')}
          >
            {closingBrowser && <Spinner />}
            {closingBrowser ? t('siteDetail.closingBrowser') : t('siteDetail.closeBrowser')}
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {exportResult && (
        <>
          <Notice kind="success" onClose={() => setExportResult(null)}>
            {t('share.exported', { name: site.name, file: exportResult.filePath })}
          </Notice>
          {exportResult.warnings.length > 0 && (
            <Notice kind="warning">
              <strong>{t('share.exportWarningsTitle')}</strong>
              <ul>
                {exportResult.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </Notice>
          )}
        </>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">{t('siteDetail.info.title')}</div>
            <div className="card-meta">{t('siteDetail.info.subtitle')}</div>
          </div>
          <LoginStatusBadge status={status ?? undefined} loading={statusLoading} />
        </div>

        <div className="grid-2 mt-16">
          <div>
            <div className="faint">{t('sites.loginUrl')}</div>
            <div className="mono" style={{ overflowWrap: 'anywhere' }}>
              {site.loginUrl}
            </div>
          </div>
          <div>
            <div className="faint">{t('siteDetail.createdAt')}</div>
            <div>{formatDate(site.createdAt)}</div>
          </div>
          <div>
            <div className="faint">{t('siteDetail.sessionStatus')}</div>
            <div className="mt-8">
              <LoginStatusBadge status={status ?? undefined} loading={statusLoading} />
            </div>
          </div>
          <div>
            <div className="faint">{t('sites.baseUrl')}</div>
            <div className="mono" style={{ overflowWrap: 'anywhere' }}>
              {site.baseUrl}
            </div>
          </div>
        </div>

        <hr className="divider" />

        <Field label={t('siteDetail.notes')} hint={t('siteDetail.notes.hint')}>
          <textarea
            className="textarea"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setNotesSaved(false);
            }}
            placeholder={t('siteDetail.notes.placeholder')}
            rows={4}
          />
        </Field>
        <div className="flex-center gap-8">
          <button className="btn" onClick={() => void saveNotes()} disabled={!notesDirty || savingNotes}>
            {savingNotes && <Spinner />}
            {savingNotes ? 'Speichere…' : t('siteDetail.notes.save')}
          </button>
          {notesSaved && !notesDirty && <span className="faint">{t('common.saved')}</span>}
        </div>
      </div>

      {!statusLoading && status?.loggedIn !== 'yes' && (
        <div className="card" style={{ borderColor: 'var(--amber)', background: 'var(--amber-dim)' }}>
          <div className="flex-between gap-16 wrap">
            <div className="grow">
              {t('siteDetail.loginWarning')}</div>
            <button className="btn primary" onClick={() => void handleOpenLogin()} disabled={openingLoginId !== null}>
              {openingLoginId === 'default' && <Spinner />}
              {t('siteDetail.loginNow')}</button>
          </div>
        </div>
      )}

      <div className="card mt-24">
        <div className="card-header">
          <div>
            <div className="card-title">{t('logins.title')}</div>
            <div className="card-meta">{t('logins.subtitle')}</div>
          </div>
          <button className="btn primary" onClick={openCreateLoginModal}>
            {t('logins.new')}</button>
        </div>

        {loginsLoading ? (
          <div className="flex-center gap-8 mt-16">
            <Spinner />
            <span className="muted">{t('common.loading')}</span>
          </div>
        ) : logins.length === 0 ? (
          <div className="faint mt-16">—</div>
        ) : (
          <div className="mt-16">
            {logins.map((login, index) => (
              <div
                key={login.id}
                style={{ padding: '12px 0', borderTop: index === 0 ? 'none' : '1px solid var(--line)' }}
              >
                <div className="flex-between gap-16 wrap">
                  <div className="grow">
                    <div className="flex-center gap-8 wrap">
                      <strong>{login.name}</strong>
                      {login.isDefault && <Badge color="blue">{t('logins.defaultBadge')}</Badge>}
                    </div>
                    <div className="faint mt-8">
                      {login.lastUsedAt
                        ? t('logins.lastUsed', { date: formatDate(login.lastUsedAt) })
                        : t('logins.lastUsedNever')}
                    </div>
                  </div>
                  <div className="card-actions">
                    <button
                      className="btn small primary"
                      onClick={() => void handleOpenLogin(login.id)}
                      disabled={openingLoginId !== null}
                    >
                      {openingLoginId === login.id && <Spinner />}
                      {openingLoginId === login.id ? t('siteDetail.openingLogin') : t('siteDetail.loginNow')}
                    </button>
                    <button
                      className="btn small"
                      onClick={() => setSessionDataOpenFor(sessionDataOpenFor === login.id ? null : login.id)}
                    >
                      {t('siteDetail.sessionData.title')}</button>
                    <button className="btn small" onClick={() => openRenameLoginModal(login)}>
                      {t('common.edit')}</button>
                    <button
                      className="btn small danger"
                      onClick={() => setLoginToDelete(login)}
                      disabled={logins.length <= 1}
                      title={logins.length <= 1 ? t('logins.lastDeleteHint') : undefined}
                    >
                      {t('common.delete')}</button>
                  </div>
                </div>
                {sessionDataOpenFor === login.id && (
                  <SessionDataPanel siteId={siteId} login={login} />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex-between mt-24 mb-8">
        <h3 className="section-title" style={{ margin: 0 }}>
          {t('siteDetail.flows')}</h3>
        <button className="btn primary" onClick={openCreateFlowModal}>
          {t('siteDetail.newFlow')}</button>
      </div>

      {site.flows.length === 0 ? (
        <EmptyState
          icon="⚙️"
          title={t('siteDetail.noFlows.title')}
          text={t('siteDetail.noFlows.text')}
          action={
            <button className="btn primary" onClick={openCreateFlowModal}>
              {t('siteDetail.noFlows.action')}</button>
          }
        />
      ) : (
        site.flows.map((flow) => (
          <div className="card" key={flow.id}>
            <div className="card-header">
              <div>
                <div className="flex-center gap-8 wrap">
                  <div className="card-title">{flow.name}</div>
                  <Badge color={flow.autoSubmit ? 'green' : undefined}>
                    {flow.autoSubmit ? t('siteDetail.autoSubmit') : t('siteDetail.manualSubmit')}
                  </Badge>
                </div>
                <div className="card-meta mono" style={{ overflowWrap: 'anywhere' }}>
                  {flow.startUrl}
                </div>
                <div className="card-meta">
                  {stepCountLabel(flow.steps.length)} · Aktualisiert: {formatDate(flow.updatedAt)}
                </div>
              </div>
              <div className="card-actions">
                <button className="btn small" onClick={() => nav.go({ view: 'flowEditor', siteId, flowId: flow.id })}>
                  {t('common.edit')}</button>
                <button
                  className="btn small"
                  onClick={() => void duplicateFlow(flow)}
                  disabled={duplicatingFlowId !== null}
                >
                  {duplicatingFlowId === flow.id ? t('common.duplicating') : t('common.duplicate')}
                </button>
                <button className="btn small danger" onClick={() => setFlowToDelete(flow)}>
                  {t('common.delete')}</button>
              </div>
            </div>
          </div>
        ))
      )}

      {loginModalMode && (
        <Modal
          title={loginModalMode === 'create' ? t('logins.createTitle') : t('logins.renameTitle')}
          onClose={() => {
            if (!savingLogin) {
              setLoginModalMode(null);
              setEditingLogin(null);
            }
          }}
          footer={
            <>
              <button
                className="btn ghost"
                onClick={() => {
                  setLoginModalMode(null);
                  setEditingLogin(null);
                }}
                disabled={savingLogin}
              >
                {t('common.cancel')}</button>
              <button className="btn primary" onClick={() => void submitLoginModal()} disabled={savingLogin}>
                {savingLogin && <Spinner />}
                {savingLogin ? t('common.saving') : t('common.save')}</button>
            </>
          }
        >
          {loginModalError && <ErrorBox message={loginModalError} onClose={() => setLoginModalError(null)} />}
          <Field label={t('sites.name')}>
            <input
              className="input"
              value={loginName}
              onChange={(e) => setLoginName(e.target.value)}
              autoFocus
            />
          </Field>
        </Modal>
      )}

      {editOpen && (
        <Modal
          title={t('siteDetail.editModal.title')}
          onClose={() => {
            if (!savingEdit) setEditOpen(false);
          }}
          footer={
            <>
              <button className="btn ghost" onClick={() => setEditOpen(false)} disabled={savingEdit}>
                {t('common.cancel')}</button>
              <button className="btn primary" onClick={() => void submitEdit()} disabled={savingEdit}>
                {savingEdit && <Spinner />}
                {savingEdit ? 'Speichere…' : t('siteDetail.editModal.save')}
              </button>
            </>
          }
        >
          {editError && <ErrorBox message={editError} onClose={() => setEditError(null)} />}
          <Field label={t('sites.name')}>
            <input
              className="input"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder={t('siteDetail.name.placeholder')}
              autoFocus
            />
          </Field>
          <Field label={t('sites.baseUrl')}>
            <input
              className="input"
              value={editBaseUrl}
              onChange={(e) => setEditBaseUrl(e.target.value)}
              placeholder="https://www.example.com"
            />
          </Field>
          <Field label={t('sites.loginUrl')}>
            <input
              className="input"
              value={editLoginUrl}
              onChange={(e) => setEditLoginUrl(e.target.value)}
              placeholder="https://www.example.com/login"
            />
          </Field>
        </Modal>
      )}

      {createFlowOpen && (
        <Modal
          title={t('siteDetail.createFlow.title')}
          onClose={() => {
            if (!creatingFlow) setCreateFlowOpen(false);
          }}
          footer={
            <>
              <button className="btn ghost" onClick={() => setCreateFlowOpen(false)} disabled={creatingFlow}>
                {t('common.cancel')}</button>
              <button className="btn primary" onClick={() => void submitCreateFlow()} disabled={creatingFlow}>
                {creatingFlow && <Spinner />}
                {creatingFlow ? t('common.creating') : t('siteDetail.createFlow.action')}
              </button>
            </>
          }
        >
          {flowError && <ErrorBox message={flowError} onClose={() => setFlowError(null)} />}
          <Field label={t('sites.name')}>
            <input
              className="input"
              value={flowName}
              onChange={(e) => setFlowName(e.target.value)}
              placeholder={t('siteDetail.flowName.placeholder')}
              autoFocus
            />
          </Field>
          <Field label={t('siteDetail.startUrl')} hint={t('siteDetail.startUrl.hint')}>
            <input
              className="input"
              value={flowStartUrl}
              onChange={(e) => setFlowStartUrl(e.target.value)}
              placeholder={`${site.baseUrl.replace(/\/+$/, '')}/upload`}
            />
          </Field>
        </Modal>
      )}

      {loginToDelete && (
        <ConfirmDialog
          title={t('logins.deleteTitle')}
          message={t('confirm.deleteLogin', { name: loginToDelete.name })}
          confirmLabel={deletingLogin ? t('common.deleting') : t('common.delete')}
          danger
          onConfirm={() => void confirmDeleteLogin()}
          onCancel={() => setLoginToDelete(null)}
        />
      )}

      {flowToDelete && (
        <ConfirmDialog
          title={t('siteDetail.deleteFlow.title')}
          message={t('confirm.deleteFlow', { name: flowToDelete.name })}
          confirmLabel={deletingFlow ? t('common.deleting') : t('common.delete')}
          danger
          onConfirm={() => void confirmDeleteFlow()}
          onCancel={() => setFlowToDelete(null)}
        />
      )}
    </div>
  );
}
