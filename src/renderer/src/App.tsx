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
import { useI18n, type TranslationKey } from './i18n';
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

type NavIconComponent = () => React.ReactElement;

/**
 * Einheitlicher Nav-Icon-Satz im lucide-Stil: gleiche Grundfläche, Strichstärke
 * und runde Linienenden. Die SVGs liegen bewusst inline, damit keine weitere
 * Icon-Dependency nötig ist und alle Glyphen denselben Navy-/Gold-Farbstrom
 * über currentColor erben.
 */
function NavSvg({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

function HomeIcon(): React.ReactElement {
  return (
    <NavSvg>
      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
      <path d="M9 22V12h6v10" />
    </NavSvg>
  );
}

function GlobeIcon(): React.ReactElement {
  return (
    <NavSvg>
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z" />
    </NavSvg>
  );
}

function FormsIcon(): React.ReactElement {
  return (
    <NavSvg>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11h4" />
      <path d="M12 16h4" />
      <path d="M8 11h.01" />
      <path d="M8 16h.01" />
    </NavSvg>
  );
}

function KeyIcon(): React.ReactElement {
  return (
    <NavSvg>
      <circle cx="7.5" cy="16.5" r="5.5" />
      <path d="m11 13 4.5-4.5" />
      <path d="m15.5 7.5 3 3L22 7l-3-3" />
      <path d="m21 2-2 2" />
    </NavSvg>
  );
}

function PublishIcon(): React.ReactElement {
  return (
    <NavSvg>
      <path d="m22 2-7 20-4-9-9-4Z" />
      <path d="M22 2 11 13" />
    </NavSvg>
  );
}

function ClockIcon(): React.ReactElement {
  return (
    <NavSvg>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </NavSvg>
  );
}

function HistoryIcon(): React.ReactElement {
  return (
    <NavSvg>
      <path d="M3 3v5h5" />
      <path d="M3.05 13A9 9 0 1 0 6 5.3L3 8" />
      <path d="M12 7v5l4 2" />
    </NavSvg>
  );
}

function SettingsIcon(): React.ReactElement {
  return (
    <NavSvg>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
      <circle cx="12" cy="12" r="3" />
    </NavSvg>
  );
}

function HelpIcon(): React.ReactElement {
  return (
    <NavSvg>
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <path d="M12 17h.01" />
    </NavSvg>
  );
}

function LanguagesIcon(): React.ReactElement {
  return (
    <NavSvg>
      <path d="m5 8 6 6" />
      <path d="m4 14 6-6 2-3" />
      <path d="M2 5h12" />
      <path d="M7 2h1" />
      <path d="m22 22-5-10-5 10" />
      <path d="M14 18h6" />
    </NavSvg>
  );
}

function CheckIcon(): React.ReactElement {
  return (
    <NavSvg>
      <path d="M20 6 9 17l-5-5" />
    </NavSvg>
  );
}

function SunIcon(): React.ReactElement {
  return (
    <NavSvg>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </NavSvg>
  );
}

function MoonIcon(): React.ReactElement {
  return (
    <NavSvg>
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </NavSvg>
  );
}

function MonitorIcon(): React.ReactElement {
  return (
    <NavSvg>
      <rect width="20" height="14" x="2" y="3" rx="2" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
    </NavSvg>
  );
}

const NAV_ITEMS: { view: Route['view']; labelKey: TranslationKey; icon: NavIconComponent }[] = [
  { view: 'dashboard', labelKey: 'nav.dashboard', icon: HomeIcon },
  { view: 'sites', labelKey: 'nav.sites', icon: GlobeIcon },
  { view: 'forms', labelKey: 'nav.forms', icon: FormsIcon },
  { view: 'secrets', labelKey: 'nav.secrets', icon: KeyIcon },
  { view: 'publish', labelKey: 'nav.publish', icon: PublishIcon },
  { view: 'scheduler', labelKey: 'nav.scheduler', icon: ClockIcon },
  { view: 'history', labelKey: 'nav.history', icon: HistoryIcon },
];

const NAV_BOTTOM: { view: Route['view']; labelKey: TranslationKey; icon: NavIconComponent }[] = [
  { view: 'docs', labelKey: 'nav.docs', icon: HelpIcon },
  { view: 'settings', labelKey: 'nav.settings', icon: SettingsIcon },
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
  const { t, language, setLanguage, languageOptions } = useI18n();
  const [route, setRoute] = useState<Route>({ view: 'dashboard' });
  const [history, setHistory] = useState<Route[]>([]);

  // Sprach-Schnellwechsler im Nav-Fuß: Aufklapp-Auswahl, die nach oben öffnet.
  // Klick außerhalb oder Escape schließt sie wieder.
  const [langOpen, setLangOpen] = useState(false);
  const utilityRef = React.useRef<HTMLDivElement | null>(null);
  const popoverRef = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    if (!langOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (utilityRef.current && !utilityRef.current.contains(event.target as Node)) setLangOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLangOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [langOpen]);
  // Beim Öffnen die aktive Sprache in die sichtbare Mitte der Liste scrollen —
  // bewusst ohne scrollIntoView, damit keine äußeren Container mitwandern.
  React.useEffect(() => {
    if (!langOpen) return;
    const popover = popoverRef.current;
    if (!popover) return;
    const active = popover.querySelector<HTMLElement>('.nav-lang-option.active');
    if (active) {
      popover.scrollTop = active.offsetTop - popover.clientHeight / 2 + active.clientHeight / 2;
    }
  }, [langOpen]);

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

  const ThemeIcon = theme === 'light' ? SunIcon : theme === 'dark' ? MoonIcon : MonitorIcon;

  return (
    <div className="app-shell">
      <nav className="app-nav">
        <div className="brand" aria-label="Dandelion">
          <img className="brand-wordmark" src={wordmarkUrl} alt="Dandelion" />
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.view}
              className={`nav-item${activeTop === item.view ? ' active' : ''}`}
              onClick={() => go({ view: item.view as Route['view'] } as Route)}
            >
              <span className="icon"><Icon /></span>
              {t(item.labelKey)}
            </button>
          );
        })}
        <div className="nav-spacer" />
        {NAV_BOTTOM.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.view}
              className={`nav-item${activeTop === item.view ? ' active' : ''}`}
              onClick={() => go({ view: item.view as Route['view'] } as Route)}
            >
              <span className="icon"><Icon /></span>
              {t(item.labelKey)}
            </button>
          );
        })}
        <div className="nav-utility" ref={utilityRef}>
          <button
            type="button"
            className={`nav-utility-btn nav-utility-lang${langOpen ? ' open' : ''}`}
            onClick={() => setLangOpen((open) => !open)}
            title={t('nav.utility.language')}
            aria-label={t('nav.utility.language')}
            aria-haspopup="listbox"
            aria-expanded={langOpen}
          >
            <span className="icon"><LanguagesIcon /></span>
            <span className="nav-utility-code">{language.toUpperCase()}</span>
          </button>
          <button
            type="button"
            className="nav-utility-btn nav-utility-theme"
            onClick={() => setTheme(theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system')}
            title={t('nav.utility.themeMode', { mode: t(`nav.theme.${theme}` as TranslationKey) })}
            aria-label={t('nav.utility.themeMode', { mode: t(`nav.theme.${theme}` as TranslationKey) })}
          >
            <span className="icon"><ThemeIcon /></span>
          </button>
          {langOpen && (
            <div className="nav-lang-popover" role="listbox" aria-label={t('nav.utility.language')} ref={popoverRef}>
              {languageOptions.map((option) => (
                <button
                  key={option.code}
                  type="button"
                  role="option"
                  aria-selected={option.code === language}
                  className={`nav-lang-option${option.code === language ? ' active' : ''}`}
                  onClick={() => {
                    setLanguage(option.code);
                    setLangOpen(false);
                  }}
                >
                  <span className="nav-lang-check"><CheckIcon /></span>
                  <span className="nav-lang-name">{option.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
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
