import { useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import i18next from "i18next";
import { useAuth } from "../context/AuthContext.jsx";
import { useLife } from "./LifeProvider.jsx";
import { LifeShell, ThemeToggleButton, useTheme } from "./ThemeProvider.jsx";
import { Button, ModuleTheme, StatusBadge } from "./components/index.js";
import "./life.css";

const messages = {
  en: {
    brand: "Life2.0",
    navigation: "Main navigation",
    overview: "Overview",
    settings: "Settings",
    modules: "Modules",
    workspace: "Workspace",
    chooseWorkspace: "Select a workspace",
    noWorkspace: "No workspace",
    loadingWorkspaces: "Loading workspaces...",
    loadingContext: "Verifying workspace access...",
    loadError: "Unable to load workspace information.",
    retry: "Retry",
    openNavigation: "Open navigation",
    closeNavigation: "Close navigation",
    closeNavigationOverlay: "Close navigation menu",
    userMenu: "User menu",
    logout: "Log out",
    logoutError: "Unable to complete sign out.",
    lightTheme: "Light theme",
    darkTheme: "Dark theme",
    overviewIntro: "Your private space and enabled Life2.0 modules.",
    welcome: "Welcome",
    owner: "Owner",
    member: "Member",
    noWorkspacesTitle: "No workspace is available",
    noWorkspacesDescription:
      "You are signed in, but this account has no active workspace.",
    chooseWorkspaceDescription:
      "Choose a workspace to view its modules and settings.",
    available: "Available",
    comingSoon: "Not implemented yet",
    notIncluded: "Not included",
    accessDeniedTitle: "Module access denied",
    noModuleAccess: "This module is not enabled for the selected workspace.",
    moduleUnavailable: "This module is not available yet.",
    modulePlaceholder:
      "The protected route is ready; this milestone does not add module data.",
    settingsIntro: "Account and current workspace information.",
    account: "Account",
    name: "Name",
    email: "Email",
    currentWorkspace: "Current workspace",
    noWorkspaceSelected: "No workspace selected",
    appearance: "Appearance",
    theme: "Theme",
    light: "Light",
    dark: "Dark",
    notFound: "Page not found",
    backToOverview: "Back to overview",
  },
  it: {
    brand: "Life2.0",
    navigation: "Navigazione principale",
    overview: "Panoramica",
    settings: "Impostazioni",
    modules: "Moduli",
    workspace: "Spazio di lavoro",
    chooseWorkspace: "Seleziona uno spazio di lavoro",
    noWorkspace: "Nessuno spazio",
    loadingWorkspaces: "Caricamento degli spazi di lavoro...",
    loadingContext: "Verifica dell'accesso allo spazio...",
    loadError: "Impossibile caricare le informazioni dello spazio.",
    retry: "Riprova",
    openNavigation: "Apri navigazione",
    closeNavigation: "Chiudi navigazione",
    closeNavigationOverlay: "Chiudi il menu di navigazione",
    userMenu: "Menu utente",
    logout: "Esci",
    logoutError: "Impossibile completare la disconnessione.",
    lightTheme: "Tema chiaro",
    darkTheme: "Tema scuro",
    overviewIntro: "Il tuo spazio privato e i moduli Life2.0 abilitati.",
    welcome: "Benvenuto",
    owner: "Proprietario",
    member: "Membro",
    noWorkspacesTitle: "Nessuno spazio di lavoro disponibile",
    noWorkspacesDescription:
      "Hai effettuato l'accesso, ma questo account non ha spazi attivi.",
    chooseWorkspaceDescription:
      "Scegli uno spazio per visualizzarne i moduli e le impostazioni.",
    available: "Disponibile",
    comingSoon: "Non ancora implementato",
    notIncluded: "Non incluso",
    accessDeniedTitle: "Accesso al modulo negato",
    noModuleAccess: "Questo modulo non è abilitato nello spazio selezionato.",
    moduleUnavailable: "Questo modulo non è ancora disponibile.",
    modulePlaceholder:
      "La route protetta è pronta; questa milestone non aggiunge dati al modulo.",
    settingsIntro: "Informazioni sull'account e sullo spazio corrente.",
    account: "Account",
    name: "Nome",
    email: "Email",
    currentWorkspace: "Spazio corrente",
    noWorkspaceSelected: "Nessuno spazio selezionato",
    appearance: "Aspetto",
    theme: "Tema",
    light: "Chiaro",
    dark: "Scuro",
    notFound: "Pagina non trovata",
    backToOverview: "Torna alla panoramica",
  },
};

const getMessages = () =>
  messages[i18next.language?.startsWith("it") ? "it" : "en"];

export const getModuleRouteState = (modules, moduleKey) => {
  if (!Array.isArray(modules)) return "denied";
  const module = modules.find((entry) => entry.key === moduleKey);
  if (!module || !module.entitled) return "denied";
  if (!module.implemented || module.available !== true) {
    return "not-implemented";
  }
  return "available";
};

const modulePath = (moduleKey) => `/private/modules/${moduleKey}`;

const NavigationLink = ({ to, label, shortLabel, end = false }) => (
  <NavLink
    aria-label={label}
    className={({ isActive }) =>
      `life-nav-link${isActive ? " is-active" : ""}`
    }
    end={end}
    to={to}
  >
    <span aria-hidden="true" className="life-nav-link__icon">
      {shortLabel}
    </span>
    <span className="life-nav-link__label">{label}</span>
  </NavLink>
);

export const PlatformShell = () => {
  const {
    workspaces,
    selectedTenantId,
    selectTenant,
    context,
    workspacesLoading,
    error,
    retry,
  } = useLife();
  const { user, logout, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [navigationOpen, setNavigationOpen] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const text = getMessages();
  const selectedWorkspace = workspaces.find(
    (workspace) => workspace.id === selectedTenantId,
  );

  useEffect(() => {
    setNavigationOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!navigationOpen) return undefined;
    const handleEscape = (event) => {
      if (event.key === "Escape") setNavigationOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [navigationOpen]);

  const handleLogout = async () => {
    const result = await logout();
    if (result.success) {
      navigate("/");
    } else {
      setLogoutError(true);
    }
  };

  return (
    <LifeShell className="life-platform-shell">
      <div
        className="life-app-layout"
        data-navigation-open={navigationOpen ? "true" : "false"}
      >
        <button
          aria-label={text.closeNavigationOverlay}
          className="life-nav-overlay"
          onClick={() => setNavigationOpen(false)}
          tabIndex={navigationOpen ? 0 : -1}
          type="button"
        />
        <aside
          aria-label={text.navigation}
          className="life-sidebar"
          id="life-navigation"
        >
          <Link className="life-sidebar__brand" to="/private">
            <span aria-hidden="true" className="life-brand-mark">
              L
            </span>
            <span className="life-sidebar__brand-name">{text.brand}</span>
          </Link>
          <nav aria-label={text.navigation} className="life-sidebar__nav">
            <NavigationLink
              end
              label={text.overview}
              shortLabel="O"
              to="/private"
            />
            {context?.modules.length > 0 && (
              <div className="life-nav-group">
                <p className="life-nav-group__title">{text.modules}</p>
                {context.modules.map((module) =>
                  module.entitled ? (
                    <NavigationLink
                      key={module.key}
                      label={module.name}
                      shortLabel={module.name.slice(0, 1).toUpperCase()}
                      to={modulePath(module.key)}
                    />
                  ) : (
                    <span
                      aria-disabled="true"
                      aria-label={`${module.name}, ${text.notIncluded}`}
                      className="life-nav-link is-disabled"
                      key={module.key}
                      title={text.notIncluded}
                    >
                      <span
                        aria-hidden="true"
                        className="life-nav-link__icon"
                      >
                        {module.name.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="life-nav-link__label">
                        {module.name}
                      </span>
                    </span>
                  ),
                )}
              </div>
            )}
            <div className="life-nav-divider" />
            <NavigationLink
              label={text.settings}
              shortLabel="S"
              to="/private/settings"
            />
          </nav>
          <p className="life-sidebar__footer">{text.brand}</p>
        </aside>

        <div className="life-main">
          <header className="life-topbar">
            <button
              aria-controls="life-navigation"
              aria-expanded={navigationOpen}
              aria-label={
                navigationOpen ? text.closeNavigation : text.openNavigation
              }
              className="life-menu-toggle"
              onClick={() => setNavigationOpen((open) => !open)}
              type="button"
            >
              <svg
                aria-hidden="true"
                height="18"
                viewBox="0 0 18 18"
                width="18"
              >
                <path
                  d={
                    navigationOpen
                      ? "M4 4l10 10M14 4L4 14"
                      : "M3 5h12M3 9h12M3 13h12"
                  }
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeWidth="1.7"
                />
              </svg>
            </button>
            <Link className="life-topbar__brand" to="/private">
              {text.brand}
            </Link>

            <div className="life-workspace-control">
              {workspaces.length > 1 ? (
                <>
                  <label
                    className="life-workspace-control__label"
                    htmlFor="life-workspace"
                  >
                    {text.workspace}
                  </label>
                  <select
                    aria-label={text.workspace}
                    className="life-workspace-select"
                    disabled={workspacesLoading}
                    id="life-workspace"
                    onChange={(event) => selectTenant(event.target.value)}
                    value={selectedTenantId}
                  >
                    <option value="">{text.chooseWorkspace}</option>
                    {workspaces.map((workspace) => (
                      <option key={workspace.id} value={workspace.id}>
                        {workspace.name}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <>
                  <span className="life-workspace-control__label">
                    {text.workspace}
                  </span>
                  <p className="life-workspace-current">
                    {workspacesLoading
                      ? text.loadingWorkspaces
                      : selectedWorkspace?.name || text.noWorkspace}
                  </p>
                </>
              )}
            </div>

            <div className="life-topbar__actions">
              <ThemeToggleButton
                darkLabel={text.darkTheme}
                lightLabel={text.lightTheme}
              />
              <details className="life-user-control">
                <summary
                  aria-label={`${text.userMenu}: ${user?.name || ""}`}
                  className="life-user-control__summary"
                >
                  <span aria-hidden="true" className="life-user-avatar">
                    {user?.name?.slice(0, 1).toUpperCase() || "U"}
                  </span>
                  <span className="life-user-control__name">{user?.name}</span>
                </summary>
                <div className="life-user-menu">
                  <p className="life-user-menu__email">{user?.email}</p>
                  <Button
                    disabled={authLoading}
                    onClick={handleLogout}
                    variant="secondary"
                  >
                    {text.logout}
                  </Button>
                </div>
              </details>
            </div>
          </header>

          {error && (
            <section
              className="life-shell-notice life-shell-notice--error"
              role="alert"
            >
              <p>{text.loadError}</p>
              <Button onClick={retry} variant="secondary">
                {text.retry}
              </Button>
            </section>
          )}
          {logoutError && (
            <p className="life-shell-notice life-inline-error" role="alert">
              {text.logoutError}
            </p>
          )}

          <div className="life-page-content" id="life-page-content">
            <Outlet />
          </div>
        </div>
      </div>
    </LifeShell>
  );
};

export const OverviewPage = () => {
  const {
    workspaces,
    selectedTenantId,
    context,
    workspacesLoading,
    contextLoading,
    error,
  } = useLife();
  const { user } = useAuth();
  const text = getMessages();

  return (
    <section aria-labelledby="life-overview-title" className="life-page">
      <header className="life-page-heading">
        <div>
          <p className="life-eyebrow">{text.welcome}</p>
          <h1 id="life-overview-title">
            {user?.name ? `${text.welcome}, ${user.name}` : text.overview}
          </h1>
          <p className="life-page-heading__description">
            {text.overviewIntro}
          </p>
        </div>
      </header>

      {workspacesLoading && (
        <p className="life-notice" role="status">
          {text.loadingWorkspaces}
        </p>
      )}
      {!workspacesLoading && !error && workspaces.length === 0 && (
        <section className="life-card life-empty" role="status">
          <h2>{text.noWorkspacesTitle}</h2>
          <p>{text.noWorkspacesDescription}</p>
        </section>
      )}
      {!workspacesLoading &&
        !error &&
        workspaces.length > 1 &&
        !selectedTenantId && (
          <p className="life-notice" role="status">
            {text.chooseWorkspaceDescription}
          </p>
        )}
      {contextLoading && (
        <p className="life-notice" role="status">
          {text.loadingContext}
        </p>
      )}
      {context && (
        <section
          aria-labelledby="life-workspace-title"
          className="life-overview-workspace"
        >
          <header className="life-overview-workspace__heading">
            <div>
              <p className="life-eyebrow">{text.workspace}</p>
              <h2 id="life-workspace-title">{context.tenant.name}</h2>
            </div>
            <span className="life-role">
              {context.membership.role === "owner" ? text.owner : text.member}
            </span>
          </header>
          <div className="life-module-grid">
            {context.modules.map((module) => {
              const routeState = getModuleRouteState(
                context.modules,
                module.key,
              );
              const card = (
                <ModuleTheme
                  as="article"
                  className="life-card life-module-card"
                  key={module.key}
                  module={module.key}
                >
                  <div className="life-module-heading">
                    <h3>{module.name}</h3>
                    <StatusBadge
                      status={
                        routeState === "available"
                          ? "success"
                          : module.entitled
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {routeState === "available"
                        ? text.available
                        : module.entitled
                          ? text.comingSoon
                          : text.notIncluded}
                    </StatusBadge>
                  </div>
                  <p className="life-muted">
                    {module.entitled ? text.comingSoon : text.notIncluded}
                  </p>
                </ModuleTheme>
              );
              return module.entitled ? (
                <Link
                  aria-label={`${module.name}: ${
                    routeState === "available" ? text.available : text.comingSoon
                  }`}
                  className="life-module-card-link"
                  key={module.key}
                  to={modulePath(module.key)}
                >
                  {card}
                </Link>
              ) : (
                <div className="life-module-card-link" key={module.key}>
                  {card}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </section>
  );
};

export const ModulePage = () => {
  const { moduleKey } = useParams();
  const {
    workspaces,
    selectedTenantId,
    context,
    workspacesLoading,
    contextLoading,
    error,
  } = useLife();
  const text = getMessages();
  const module = context?.modules?.find((entry) => entry.key === moduleKey);
  const routeState = getModuleRouteState(context?.modules, moduleKey);

  if (workspacesLoading || contextLoading) {
    return (
      <p className="life-notice" role="status">
        {workspacesLoading ? text.loadingWorkspaces : text.loadingContext}
      </p>
    );
  }

  if (error) return null;

  if (!selectedTenantId && workspaces.length > 1) {
    return (
      <p className="life-notice" role="status">
        {text.chooseWorkspaceDescription}
      </p>
    );
  }

  if (routeState === "denied") {
    return (
      <section className="life-card life-access-denied" role="alert">
        <h1>{text.accessDeniedTitle}</h1>
        <p>{text.noModuleAccess}</p>
        <Link className="life-link" to="/private">
          {text.backToOverview}
        </Link>
      </section>
    );
  }

  if (routeState === "not-implemented") {
    return (
      <section
        aria-labelledby="life-module-title"
        className="life-page life-module-page"
      >
        <header className="life-page-heading">
          <div>
            <p className="life-eyebrow">{text.modules}</p>
            <h1 id="life-module-title">{module.name}</h1>
          </div>
          <StatusBadge status="warning">{text.comingSoon}</StatusBadge>
        </header>
        <ModuleTheme
          as="article"
          className="life-card"
          module={module.key}
        >
          <p>{text.moduleUnavailable}</p>
        </ModuleTheme>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="life-module-title"
      className="life-page life-module-page"
    >
      <header className="life-page-heading">
        <div>
          <p className="life-eyebrow">{text.modules}</p>
          <h1 id="life-module-title">{module.name}</h1>
        </div>
        <StatusBadge status="success">{text.available}</StatusBadge>
      </header>
      <ModuleTheme as="article" className="life-card" module={module.key}>
        <p>{text.modulePlaceholder}</p>
      </ModuleTheme>
    </section>
  );
};

export const SettingsPage = () => {
  const { user } = useAuth();
  const { workspaces, selectedTenantId } = useLife();
  const { theme } = useTheme();
  const text = getMessages();
  const selectedWorkspace = workspaces.find(
    (workspace) => workspace.id === selectedTenantId,
  );

  return (
    <section aria-labelledby="life-settings-title" className="life-page">
      <header className="life-page-heading">
        <div>
          <p className="life-eyebrow">{text.brand}</p>
          <h1 id="life-settings-title">{text.settings}</h1>
          <p className="life-page-heading__description">{text.settingsIntro}</p>
        </div>
      </header>
      <div className="life-settings-grid">
        <article className="life-card">
          <h2>{text.account}</h2>
          <dl className="life-settings-list">
            <div>
              <dt>{text.name}</dt>
              <dd>{user?.name}</dd>
            </div>
            <div>
              <dt>{text.email}</dt>
              <dd>{user?.email}</dd>
            </div>
          </dl>
        </article>
        <article className="life-card">
          <h2>{text.currentWorkspace}</h2>
          <p className="life-settings-value">
            {selectedWorkspace?.name || text.noWorkspaceSelected}
          </p>
          {selectedWorkspace && (
            <p className="life-muted">
              {selectedWorkspace.role === "owner" ? text.owner : text.member}
            </p>
          )}
        </article>
        <article className="life-card">
          <h2>{text.appearance}</h2>
          <dl className="life-settings-list">
            <div>
              <dt>{text.theme}</dt>
              <dd>{theme === "dark" ? text.dark : text.light}</dd>
            </div>
          </dl>
        </article>
      </div>
    </section>
  );
};

export const PrivateNotFoundPage = () => {
  const text = getMessages();

  return (
    <section className="life-card life-not-found" role="status">
      <h1>{text.notFound}</h1>
      <Link className="life-link" to="/private">
        {text.backToOverview}
      </Link>
    </section>
  );
};
