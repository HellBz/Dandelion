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
import { SecretsView } from './views/SecretsView';
import { PublishView } from './views/PublishView';
import { HistoryView } from './views/HistoryView';
import { SettingsView } from './views/SettingsView';
import { DocsView } from './views/DocsView';
import { SchedulerSettings } from './views/SchedulerSettings';
import { useT, type TranslationKey } from './i18n';
import wordmarkUrl from './assets/dandelion-wordmark.png';

const THEME_STORAGE_KEY = 'dandelion-theme';
const LEGACY_THEME_STORAGE_KEY = 'multipublish-theme';

function initialTheme(): string {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) ?? localStorage.getItem(LEGACY_THEME_STORAGE_KEY) ?? 'system';
  } catch {
    return 'system';
  }
}

const NAV_ITEMS: { view: Route['view']; labelKey: TranslationKey; icon: string }[] = [
  { view: 'dashboard', labelKey: 'nav.dashboard', icon: '⌂' },
  { view: 'sites', labelKey: 'nav.sites', icon: '🌐' },
  { view: 'forms', labelKey: 'nav.forms', icon: '📋' },
  { view: 'secrets', labelKey: 'nav.secrets', icon: '🔑' },
  { view: 'publish', labelKey: 'nav.publish', icon: '🚀' },
  { view: 'scheduler', labelKey: 'nav.scheduler', icon: '⏰' },
  { view: 'history', labelKey: 'nav.history', icon: '📋' },
];

const NAV_BOTTOM: { view: Route['view']; labelKey: TranslationKey; icon: string }[] = [
  { view: 'settings', labelKey: 'nav.settings', icon: '⚙' },
  { view: 'docs', labelKey: 'nav.docs', icon: '❓' },
];

export function App() {
  // Drei Modi: light/dark/system. Bei system folgt die App dem OS und
  // reagiert live auf Umstellungen, solange der Modus aktiv ist.
  const [theme, setTheme] = React.useState<string>(initialTheme);
  React.useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolved = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = resolved;
    };
    apply();
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    if (theme !== 'system') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
  const t = useT();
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
    if (!confirmNavigationIfDirty(t('confirm.unsavedNavigation'))) return;
    setHistory((h) => [...h, route]);
    setRoute(r);
  }, [route, t]);

  const goBack = useCallback(() => {
    if (!confirmNavigationIfDirty(t('confirm.unsavedNavigation'))) return;
    setHistory((h) => {
      const copy = [...h];
      const prev = copy.pop();
      if (prev) setRoute(prev);
      return copy;
    });
  }, [t]);

  const nav: Nav = { route, go, goBack };

  const activeTop = (() => {
    switch (route.view) {
      case 'dashboard': return 'dashboard';
      case 'sites': case 'siteDetail': case 'flowEditor': return 'sites';
      case 'forms': case 'formDetail': case 'entryEditor': return 'forms';
      case 'secrets': return 'secrets';
      case 'publish': return 'publish';
      case 'scheduler': return 'scheduler';
      case 'history': return 'history';
      case 'settings': return 'settings';
      case 'docs': return 'docs';
    }
  })();

  return (
    <div className="app-shell">
      <nav className="app-nav">
        <div className="brand" aria-label="Dandelion">
          <img className="brand-wordmark" src={wordmarkUrl} alt="Dandelion" />
        </div>
        {NAV_ITEMS.map((item) => (
          <button
            key={item.view}
            className={`nav-item${activeTop === item.view ? ' active' : ''}`}
            onClick={() => go({ view: item.view as Route['view'] } as Route)}
          >
            <span className="icon">{item.icon}</span>
            {t(item.labelKey)}
          </button>
        ))}
        <div className="nav-spacer" />
        {NAV_BOTTOM.map((item) => (
          <button
            key={item.view}
            className={`nav-item${activeTop === item.view ? ' active' : ''}`}
            onClick={() => go({ view: item.view as Route['view'] } as Route)}
          >
            <span className="icon">{item.icon}</span>
            {t(item.labelKey)}
          </button>
        ))}
        <button
          className="nav-item nav-theme-toggle"
          onClick={() => setTheme(theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system')}
          title={t(`nav.theme.${theme}` as TranslationKey)}
        >
          <span className="icon">{theme === 'light' ? '☀️' : theme === 'dark' ? '🌙' : '🖥️'}</span>
          {t(`nav.theme.${theme}` as TranslationKey)}
        </button>
      </nav>
      <main className="app-main">
        {route.view === 'dashboard' && <Dashboard nav={nav} />}
        {route.view === 'sites' && <SitesView nav={nav} />}
        {route.view === 'siteDetail' && <SiteDetail nav={nav} siteId={route.siteId} />}
        {route.view === 'flowEditor' && <FlowEditor nav={nav} siteId={route.siteId} flowId={route.flowId} />}
        {route.view === 'forms' && <FormsView nav={nav} />}
        {route.view === 'formDetail' && <FormDetail nav={nav} formId={route.formId} />}
        {route.view === 'entryEditor' && <EntryEditor nav={nav} formId={route.formId} datasetId={route.datasetId} />}
        {route.view === 'secrets' && <SecretsView />}
        {route.view === 'publish' && <PublishView nav={nav} />}
        {route.view === 'scheduler' && <SchedulerSettings />}
        {route.view === 'history' && <HistoryView nav={nav} />}
        {route.view === 'settings' && <SettingsView nav={nav} />}
        {route.view === 'docs' && <DocsView nav={nav} />}
      </main>
      <InteractionHost />
    </div>
  );
}
