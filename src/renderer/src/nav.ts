/** Navigations-Vertrag für alle Views */

export type Route =
  | { view: 'dashboard' }
  | { view: 'sites' }
  | { view: 'siteDetail'; siteId: string }
  | { view: 'flowEditor'; siteId: string; flowId: string }
  | { view: 'forms' }
  | { view: 'formDetail'; formId: string }
  | { view: 'entryEditor'; formId: string; datasetId: string }
  | { view: 'secrets' }
  | { view: 'publish' }
  | { view: 'scheduler' }
  | { view: 'history' }
  | { view: 'settings' }
  | { view: 'docs' };

/**
 * Veraltete Navigationsziele aus der Zeit vor der Formular-Verwaltung.
 * Sie sind bewusst KEINE gültigen Routes mehr, werden aber noch als Eingabe
 * akzeptiert und in App.tsx auf „forms“ umgeleitet. So bleiben ältere,
 * noch nicht umgestellte Aufrufstellen funktionsfähig.
 */
export type LegacyNavigationTarget =
  | { view: 'datasets' }
  | { view: 'datasetEditor'; datasetId: string };

export type NavigationTarget = Route | LegacyNavigationTarget;

export interface Nav {
  route: Route;
  go(route: NavigationTarget): void;
  goBack(): void;
}

export interface ViewProps {
  nav: Nav;
}
