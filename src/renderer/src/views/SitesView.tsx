import { useCallback, useEffect, useRef, useState } from 'react';
import type { Site, SiteSessionStatus } from '@shared/types';
import type { ViewProps } from '../nav';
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

function flowCountLabel(count: number): string {
  return count === 1 ? '1 Ablauf' : `${count} Abläufe`;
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

export function SitesView({ nav }: ViewProps) {
  const [sites, setSites] = useState<Site[]>([]);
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
      const list = await window.multifile.listSites();
      if (!isCurrent()) return;
      setSites(list);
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
            statusErrors.push(`${site.name}: ${errorMessage(err)}`);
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
        setError(`Anmeldestatus konnte nicht für alle Seiten geladen werden: ${statusErrors.join('; ')}`);
      }
    } catch (err) {
      if (isCurrent()) {
        setError(`Seiten konnten nicht geladen werden: ${errorMessage(err)}`);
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
      setCreateError(`Seite konnte nicht erstellt werden: ${errorMessage(err)}`);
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
      setError(`Seite konnte nicht gelöscht werden: ${errorMessage(err)}`);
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
          <div className="page-title">Seiten</div>
          <div className="page-subtitle">Verwalte die Webseiten, auf denen du veröffentlichen möchtest</div>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={openCreateModal}>
            + Neue Seite
          </button>
        </div>
      </div>

      {error && <ErrorBox message={error} onClose={() => setError(null)} />}

      {loading ? (
        <div className="card">
          <div className="flex-center gap-8">
            <Spinner />
            <span className="muted">Seiten werden geladen…</span>
          </div>
        </div>
      ) : sites.length === 0 ? (
        <EmptyState
          icon="🌐"
          title="Noch keine Seiten"
          text="Lege deine erste Seite an, um Anmeldung und Abläufe für eine Webseite zentral zu verwalten."
          action={
            <button className="btn primary" onClick={openCreateModal}>
              Erste Seite anlegen
            </button>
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
                  Öffnen
                </button>
                <button
                  className="btn small danger"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSiteToDelete(site);
                  }}
                >
                  Löschen
                </button>
              </div>
            </div>
          </div>
        ))
      )}

      {createOpen && (
        <Modal
          title="Neue Seite anlegen"
          onClose={() => {
            if (!creating) setCreateOpen(false);
          }}
          footer={
            <>
              <button className="btn ghost" onClick={() => setCreateOpen(false)} disabled={creating}>
                Abbrechen
              </button>
              <button className="btn primary" onClick={() => void submitCreate()} disabled={creating}>
                {creating && <Spinner />}
                {creating ? 'Erstelle…' : 'Seite anlegen'}
              </button>
            </>
          }
        >
          {createError && <ErrorBox message={createError} onClose={() => setCreateError(null)} />}
          <Field label="Name">
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="z. B. Creality Cloud"
              autoFocus
            />
          </Field>
          <Field label="Basis-URL" hint="Die Startadresse der Webseite, z. B. https://www.crealitycloud.com">
            <input
              className="input"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://www.crealitycloud.com"
            />
          </Field>
          <Field label="Login-URL" hint="Diese Seite wird geöffnet, damit du dich einmal im Browser einloggen kannst.">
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
          title="Seite löschen"
          message={`Möchtest du die Seite „${siteToDelete.name}“ wirklich löschen? Alle zugehörigen Abläufe werden ebenfalls entfernt.`}
          confirmLabel={deleting ? 'Lösche…' : 'Löschen'}
          danger
          onConfirm={() => void confirmDeleteSite()}
          onCancel={() => setSiteToDelete(null)}
        />
      )}
    </div>
  );
}
