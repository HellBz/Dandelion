/** Navigations-Vertrag für alle Views */

export type Route =
  | { view: 'dashboard' }
  | { view: 'sites' }
  | { view: 'siteDetail'; siteId: string }
  | { view: 'flowEditor'; siteId: string; flowId: string }
  | { view: 'datasets' }
  | { view: 'datasetEditor'; datasetId: string }
  | { view: 'publish' }
  | { view: 'history' };

export interface Nav {
  route: Route;
  go(route: Route): void;
  goBack(): void;
}

export interface ViewProps {
  nav: Nav;
}
