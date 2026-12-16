import { useEffect, useRef, useState } from 'react';
import type { Flow, Site, SiteSessionStatus } from '@shared/types';
import type { ViewProps } from '../nav';
import { setDirtyGuard, clearDirtyGuard } from '../dirtyGuard';
import { Badge, ConfirmDialog, EmptyState, ErrorBox, Field, Modal, Spinner } from '../components';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

function validateSiteInput(name: string, baseUrl: string, loginUrl: string): string | null {
  if (!name.trim() || !baseUrl.trim() || !loginUrl.trim()) {
    return 'Bitte fülle alle Felder aus.';
  }
  if (!isHttpUrl(baseUrl) || !isHttpUrl(loginUrl)) {
    return 'Basis-URL und Login-URL müssen mit http:// oder https:// beginnen.';
  }
  return null;
}

function validateFlowInput(name: string, startUrl: string): string | null {
  if (!name.trim() || !startUrl.trim()) {
    return 'Bitte fülle alle Felder aus.';
  }
  if (!isHttpUrl(startUrl)) {
    return 'Die Start-URL muss mit http:// oder https:// beginnen.';
  }
  return null;
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('de-DE');
}

function stepCountLabel(count: number): string {
  return count === 1 ? '1 Schritt' : `${count} Schritte`;
}

function LoginStatusBadge({ status, loading }: { status?: SiteSessionStatus; loading?: boolean }) {
  if (loading || status?.checking) {
    return (
      <Badge>
        <Spinner />
      </Badge>
    );
  }
  if (status?.loggedIn === 'yes') return <Badge color="green">Angemeldet</Badge>;
  return (
    <span title="Genau wissen wir es erst, wenn du den Browser öffnest">
      <Badge color="amber">Nicht eingeloggt?</Badge>
    </span>
  );
}

export function SiteDetail({ nav, siteId }: ViewProps & { siteId: string }) {
  const [site, setSite] = useState<Site | null>(null);
  const [status, setStatus] = useState<SiteSessionStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const statusRequestVersionRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [openingLogin, setOpeningLogin] = useState(false);
  const [closingBrowser, setClosingBrowser] = useState(false);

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

  useEffect(() => {
    let cancelled = false;
    let siteLoadFailed = false;

    setLoading(true);
    setError(null);
    setSite(null);
    setStatus(null);
    setStatusLoading(true);
    setNotes('');
    setNotesSaved(false);

    async function loadSite() {
      try {
        const sites = await window.multifile.listSites();
        const found = sites.find((candidate) => candidate.id === siteId);
        if (!found) {
          throw new Error('Die angeforderte Seite wurde nicht gefunden.');
        }
        if (cancelled) return;
        setSite(found);
        setNotes(found.notes ?? '');
      } catch (err) {
        siteLoadFailed = true;
        if (!cancelled) {
          setError(`Seite konnte nicht geladen werden: ${errorMessage(err)}`);
        }
      } finally {
        if (!cancelled) setLoading(false);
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
            setError(`Anmeldestatus konnte nicht geladen werden: ${errorMessage(err)}`);
          }
        }
      } finally {
        if (isCurrent()) setStatusLoading(false);
      }
    }

    void loadSite();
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
        setError(`Anmeldestatus konnte nicht aktualisiert werden: ${errorMessage(err)}`);
      }
    } finally {
      if (isCurrent()) setStatusLoading(false);
    }
  }

  async function handleOpenLogin() {
    if (openingLogin) return;
    setOpeningLogin(true);
    setError(null);
    try {
      await window.multifile.openLogin(siteId);
      await refreshSessionStatus();
    } catch (err) {
      setError(`Login konnte nicht geöffnet werden: ${errorMessage(err)}`);
    } finally {
      setOpeningLogin(false);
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
      setError(`Browser konnte nicht geschlossen werden: ${errorMessage(err)}`);
    } finally {
      setClosingBrowser(false);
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
      setError(`Notizen konnten nicht gespeichert werden: ${errorMessage(err)}`);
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
      setEditError(`Änderungen konnten nicht gespeichert werden: ${errorMessage(err)}`);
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
      setFlowError(`Ablauf konnte nicht erstellt werden: ${errorMessage(err)}`);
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
      setError(`Ablauf konnte nicht dupliziert werden: ${errorMessage(err)}`);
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
      setError(`Ablauf konnte nicht gelöscht werden: ${errorMessage(err)}`);
    } finally {
      setDeletingFlow(false);
    }
  }

  const backButton = (
    <button className="btn ghost mb-16" onClick={() => nav.goBack()}>
      ← Zurück
    </button>
  );

  if (loading) {
    return (
      <div>
        {backButton}
        <div className="card">
          <div className="flex-center gap-8">
            <Spinner />
            <span className="muted">Seite wird geladen…</span>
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
          title="Seite nicht gefunden"
          text="Die angeforderte Seite existiert nicht mehr oder konnte nicht geladen werden."
          action={
            <button className="btn" onClick={() => nav.go({ view: 'sites' })}>
              Zur Seitenübersicht
            </button>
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
            Bearbeiten
          </button>
          <button className="btn primary" onClick={() => void handleOpenLogin()} disabled={openingLogin}>
            {openingLogin && <Spinner />}
            {openingLogin ? 'Öffne…' : 'Login öffnen'}
          </button>
          <button
            className="btn"
            onClick={() => void handleCloseBrowser()}
            disabled={closingBrowser || status?.browserOpen === false}
            title="Der Login bleibt im Profil gespeichert"
          >
            {closingBrowser && <Spinner />}
            {closingBrowser ? 'Schließe…' : 'Browser schließen'}
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      <div className="card">
        <div className="card-header">
          <div>
            <div className="card-title">Informationen</div>
            <div className="card-meta">Anmeldung und Notizen dieser Seite</div>
          </div>
          <LoginStatusBadge status={status ?? undefined} loading={statusLoading} />
        </div>

        <div className="grid-2 mt-16">
          <div>
            <div className="faint">Login-URL</div>
            <div className="mono" style={{ overflowWrap: 'anywhere' }}>
              {site.loginUrl}
            </div>
          </div>
          <div>
            <div className="faint">Erstellt am</div>
            <div>{formatDate(site.createdAt)}</div>
          </div>
          <div>
            <div className="faint">Anmeldestatus</div>
            <div className="mt-8">
              <LoginStatusBadge status={status ?? undefined} loading={statusLoading} />
            </div>
          </div>
          <div>
            <div className="faint">Basis-URL</div>
            <div className="mono" style={{ overflowWrap: 'anywhere' }}>
              {site.baseUrl}
            </div>
          </div>
        </div>

        <hr className="divider" />

        <Field label="Notizen" hint="Halte Besonderheiten, manuelle Schritte oder Hinweise zum Login für diese Seite fest.">
          <textarea
            className="textarea"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setNotesSaved(false);
            }}
            placeholder="Optionale Notizen zu dieser Seite…"
            rows={4}
          />
        </Field>
        <div className="flex-center gap-8">
          <button className="btn" onClick={() => void saveNotes()} disabled={!notesDirty || savingNotes}>
            {savingNotes && <Spinner />}
            {savingNotes ? 'Speichere…' : 'Notizen speichern'}
          </button>
          {notesSaved && !notesDirty && <span className="faint">Gespeichert</span>}
        </div>
      </div>

      {!statusLoading && status?.loggedIn !== 'yes' && (
        <div className="card" style={{ borderColor: 'var(--amber)', background: 'var(--amber-dim)' }}>
          <div className="flex-between gap-16 wrap">
            <div className="grow">
              Wichtig: Logge dich zuerst ein, bevor du Abläufe aufzeichnest — sonst wird der Login statt des Uploads aufgezeichnet.
            </div>
            <button className="btn primary" onClick={() => void handleOpenLogin()} disabled={openingLogin}>
              {openingLogin && <Spinner />}
              Jetzt einloggen
            </button>
          </div>
        </div>
      )}

      <div className="flex-between mt-24 mb-8">
        <h3 className="section-title" style={{ margin: 0 }}>
          Abläufe
        </h3>
        <button className="btn primary" onClick={openCreateFlowModal}>
          + Neuer Ablauf
        </button>
      </div>

      {site.flows.length === 0 ? (
        <EmptyState
          icon="⚙️"
          title="Noch keine Abläufe"
          text="Ein Ablauf ist eine aufgezeichnete Klickfolge, die MultiPublish später automatisch auf dieser Seite ausführt – zum Beispiel Formular öffnen, Felder ausfüllen, Dateien hochladen und veröffentlichen. Lege zuerst einen Ablauf mit der Upload-URL an und ergänze dann die Schritte im Editor."
          action={
            <button className="btn primary" onClick={openCreateFlowModal}>
              Ersten Ablauf anlegen
            </button>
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
                    {flow.autoSubmit ? 'Auto-Submit' : 'Manueller Submit'}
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
                  Bearbeiten
                </button>
                <button
                  className="btn small"
                  onClick={() => void duplicateFlow(flow)}
                  disabled={duplicatingFlowId !== null}
                >
                  {duplicatingFlowId === flow.id ? 'Dupliziere…' : 'Duplizieren'}
                </button>
                <button className="btn small danger" onClick={() => setFlowToDelete(flow)}>
                  Löschen
                </button>
              </div>
            </div>
          </div>
        ))
      )}

      {editOpen && (
        <Modal
          title="Seite bearbeiten"
          onClose={() => {
            if (!savingEdit) setEditOpen(false);
          }}
          footer={
            <>
              <button className="btn ghost" onClick={() => setEditOpen(false)} disabled={savingEdit}>
                Abbrechen
              </button>
              <button className="btn primary" onClick={() => void submitEdit()} disabled={savingEdit}>
                {savingEdit && <Spinner />}
                {savingEdit ? 'Speichere…' : 'Änderungen speichern'}
              </button>
            </>
          }
        >
          {editError && <ErrorBox message={editError} onClose={() => setEditError(null)} />}
          <Field label="Name">
            <input
              className="input"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Name der Seite"
              autoFocus
            />
          </Field>
          <Field label="Basis-URL">
            <input
              className="input"
              value={editBaseUrl}
              onChange={(e) => setEditBaseUrl(e.target.value)}
              placeholder="https://www.example.com"
            />
          </Field>
          <Field label="Login-URL">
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
          title="Neuen Ablauf anlegen"
          onClose={() => {
            if (!creatingFlow) setCreateFlowOpen(false);
          }}
          footer={
            <>
              <button className="btn ghost" onClick={() => setCreateFlowOpen(false)} disabled={creatingFlow}>
                Abbrechen
              </button>
              <button className="btn primary" onClick={() => void submitCreateFlow()} disabled={creatingFlow}>
                {creatingFlow && <Spinner />}
                {creatingFlow ? 'Erstelle…' : 'Ablauf erstellen'}
              </button>
            </>
          }
        >
          {flowError && <ErrorBox message={flowError} onClose={() => setFlowError(null)} />}
          <Field label="Name">
            <input
              className="input"
              value={flowName}
              onChange={(e) => setFlowName(e.target.value)}
              placeholder="z. B. Modell hochladen"
              autoFocus
            />
          </Field>
          <Field label="Start-URL" hint="Die direkte Upload- oder Erstellungs-URL auf dieser Seite.">
            <input
              className="input"
              value={flowStartUrl}
              onChange={(e) => setFlowStartUrl(e.target.value)}
              placeholder={`${site.baseUrl.replace(/\/+$/, '')}/upload`}
            />
          </Field>
        </Modal>
      )}

      {flowToDelete && (
        <ConfirmDialog
          title="Ablauf löschen"
          message={`Möchtest du den Ablauf „${flowToDelete.name}“ wirklich löschen? Dieser Vorgang kann nicht rückgängig gemacht werden.`}
          confirmLabel={deletingFlow ? 'Lösche…' : 'Löschen'}
          danger
          onConfirm={() => void confirmDeleteFlow()}
          onCancel={() => setFlowToDelete(null)}
        />
      )}
    </div>
  );
}
