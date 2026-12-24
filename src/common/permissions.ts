// Toutes les permissions disponibles dans l'application
export const PERMISSIONS = {
  // Ventes
  SALES_CREATE: 'sales.create',
  SALES_VIEW_OWN: 'sales.view.own',       // ses propres ventes
  SALES_VIEW_BRANCH: 'sales.view.branch', // toutes les ventes de sa boutique
  SALES_VIEW_ALL: 'sales.view.all',       // toutes les ventes toutes boutiques
  SALES_DELETE: 'sales.delete',

  // Produits
  PRODUCTS_MANAGE: 'products.manage',     // créer, modifier, archiver
  PRODUCTS_VIEW: 'products.view',

  // Rapports
  REPORTS_VIEW_OWN: 'reports.view.own',
  REPORTS_VIEW_BRANCH: 'reports.view.branch',
  REPORTS_VIEW_ALL: 'reports.view.all',
  REPORTS_ADVANCED: 'reports.advanced',

  // Utilisateurs
  USERS_MANAGE: 'users.manage',           // créer, modifier, supprimer des employés

  // Boutiques
  BRANCHES_MANAGE: 'branches.manage',

  // Caisse
  CASH_SESSION_MANAGE: 'cash.session.manage',

  // Factures & tickets
  INVOICES_GENERATE: 'invoices.generate',
  TICKETS_PRINT: 'tickets.print',

  // Abonnement
  SUBSCRIPTION_MANAGE: 'subscription.manage',

  // Paramètres entreprise
  SETTINGS_MANAGE: 'settings.manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

// Permissions par défaut pour chaque rôle
export const ROLE_DEFAULT_PERMISSIONS: Record<string, Permission[]> = {
  admin: [
    PERMISSIONS.SALES_CREATE,
    PERMISSIONS.SALES_VIEW_OWN,
    PERMISSIONS.SALES_VIEW_BRANCH,
    PERMISSIONS.SALES_VIEW_ALL,
    PERMISSIONS.SALES_DELETE,
    PERMISSIONS.PRODUCTS_MANAGE,
    PERMISSIONS.PRODUCTS_VIEW,
    PERMISSIONS.REPORTS_VIEW_OWN,
    PERMISSIONS.REPORTS_VIEW_BRANCH,
    PERMISSIONS.REPORTS_VIEW_ALL,
    PERMISSIONS.REPORTS_ADVANCED,
    PERMISSIONS.USERS_MANAGE,
    PERMISSIONS.BRANCHES_MANAGE,
    PERMISSIONS.CASH_SESSION_MANAGE,
    PERMISSIONS.INVOICES_GENERATE,
    PERMISSIONS.TICKETS_PRINT,
    PERMISSIONS.SUBSCRIPTION_MANAGE,
    PERMISSIONS.SETTINGS_MANAGE,
  ],
  manager: [
    PERMISSIONS.SALES_CREATE,
    PERMISSIONS.SALES_VIEW_OWN,
    PERMISSIONS.SALES_VIEW_BRANCH,
    PERMISSIONS.PRODUCTS_MANAGE,
    PERMISSIONS.PRODUCTS_VIEW,
    PERMISSIONS.REPORTS_VIEW_OWN,
    PERMISSIONS.REPORTS_VIEW_BRANCH,
    PERMISSIONS.CASH_SESSION_MANAGE,
    PERMISSIONS.INVOICES_GENERATE,
    PERMISSIONS.TICKETS_PRINT,
  ],
  cashier: [
    PERMISSIONS.SALES_CREATE,
    PERMISSIONS.SALES_VIEW_OWN,
    PERMISSIONS.PRODUCTS_VIEW,
    PERMISSIONS.REPORTS_VIEW_OWN,
    PERMISSIONS.CASH_SESSION_MANAGE,
    PERMISSIONS.INVOICES_GENERATE,
    PERMISSIONS.TICKETS_PRINT,
  ],
};
