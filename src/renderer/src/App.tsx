import React, { useState, useCallback } from 'react';
import type { Route, Nav, NavigationTarget } from './nav';
import { confirmNavigationIfDirty } from './dirtyGuard';
import { InteractionHost } from './InteractionHost';
import { Dashboard } from './views/Dashboard';
import { SitesView } from './views/SitesView';
import { SiteDetail } from './views/SiteDetail';
import { FlowEditor } from './views/FlowEditor';
import { FormsView } from './views/FormsView';
import { FormDetail } from './views/FormDetail';
import { EntryEditor } from './views/EntryEditor';
import { PublishView } from './views/PublishView';
import { HistoryView } from './views/HistoryView';
import { SettingsView } from './views/SettingsView';
import { DocsView } from './views/DocsView';

const NAV_ITEMS: { view: Route['view']; label: string; icon: string }[] = [
  { view: 'dashboard', label: 'Übersicht', icon: '⌂' },
  { view: 'sites', label: 'Seiten', icon: '🌐' },
  { view: 'forms', label: 'Formulare', icon: '📋' },
  { view: 'publish', label: 'Veröffentlichen', icon: '🚀' },
  { view: 'history', label: 'Verlauf', icon: '📋' },
  { view: 'settings', label: 'Einstellungen', icon: '⚙' },
  { view: 'docs', label: 'Hilfe', icon: '❓' },
];

export function App() {
  const [route, setRoute] = useState<Route>({ view: 'dashboard' });
  const [history, setHistory] = useState<Route[]>([]);

  const go = useCallback((target: NavigationTarget) => {
    // Alte Datensatz-Navigation kompatibel auf die neue Formularverwaltung umleiten.
    // Solche Ziele werden nie als Route gespeichert, sondern sofort ersetzt.
    const r: Route =
      target.view === 'datasets' || target.view === 'datasetEditor'
        ? { view: 'forms' }
        : target;

    // keine Selbst-Navigation auf dieselbe View
    if (r.view === route.view && JSON.stringify(r) === JSON.stringify(route)) return;
    if (!confirmNavigationIfDirty()) return;
    setHistory((h) => [...h, route]);
    setRoute(r);
  }, [route]);

  const goBack = useCallback(() => {
    if (!confirmNavigationIfDirty()) return;
    setHistory((h) => {
      const copy = [...h];
      const prev = copy.pop();
      if (prev) setRoute(prev);
      return copy;
    });
  }, []);

  const nav: Nav = { route, go, goBack };

  const activeTop = (() => {
    switch (route.view) {
      case 'dashboard': return 'dashboard';
      case 'sites': case 'siteDetail': case 'flowEditor': return 'sites';
      case 'forms': case 'formDetail': case 'entryEditor': return 'forms';
      case 'publish': return 'publish';
      case 'history': return 'history';
      case 'settings': return 'settings';
      case 'docs': return 'docs';
    }
  })();

  return (
    <div className="app-shell">
      <nav className="app-nav">
        <div className="brand">
          Multi<span>File</span>
        </div>
        {NAV_ITEMS.map((item) => (
          <button
            key={item.view}
            className={`nav-item${activeTop === item.view ? ' active' : ''}`}
            onClick={() => go({ view: item.view as Route['view'] } as Route)}
          >
            <span className="icon">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
      <main className="app-main">
        {route.view === 'dashboard' && <Dashboard nav={nav} />}
        {route.view === 'sites' && <SitesView nav={nav} />}
        {route.view === 'siteDetail' && <SiteDetail nav={nav} siteId={route.siteId} />}
        {route.view === 'flowEditor' && <FlowEditor nav={nav} siteId={route.siteId} flowId={route.flowId} />}
        {route.view === 'forms' && <FormsView nav={nav} />}
        {route.view === 'formDetail' && <FormDetail nav={nav} formId={route.formId} />}
        {route.view === 'entryEditor' && <EntryEditor nav={nav} formId={route.formId} datasetId={route.datasetId} />}
        {route.view === 'publish' && <PublishView nav={nav} />}
        {route.view === 'history' && <HistoryView nav={nav} />}
        {route.view === 'settings' && <SettingsView nav={nav} />}
        {route.view === 'docs' && <DocsView nav={nav} />}
      </main>
      <InteractionHost />
    </div>
  );
}
