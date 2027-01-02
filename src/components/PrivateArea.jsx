import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../services/api.js";

// Private-area UI copy stays in the client bundle, not MongoDB, so adding a
// module does not require replacing or modifying existing production content.
const copy = {
  it: {
    zone: "Spazio personale",
    logoutFailed: "Impossibile terminare la sessione. Riprova.",
    modules: "I tuoi strumenti",
    home: "Casa intelligente",
    description: "Controlla la casa e consulta le dashboard di Home Assistant.",
    pending: "Accesso remoto non ancora configurato",
    configured: "Collegamento configurato",
    open: "Apri Home Assistant",
    separateLogin: "Si apre in una nuova scheda, con la protezione e il login di Home Assistant.",
    unavailable: "Il collegamento sarà disponibile quando l’accesso remoto sicuro sarà configurato.",
  },
  gb: {
    zone: "Personal space",
    logoutFailed: "Unable to end the session. Please try again.",
    modules: "Your tools",
    home: "Smart home",
    description: "Control your home and view Home Assistant dashboards.",
    pending: "Remote access not yet configured",
    configured: "Link configured",
    open: "Open Home Assistant",
    separateLogin: "Opens in a new tab, with Home Assistant’s own protection and sign-in.",
    unavailable: "This link will be available after secure remote access is configured.",
  },
};

const HomeAssistantCard = ({ url, labels }) => (
  <article className="rounded-2xl border border-white/10 bg-black-100 p-6 sm:p-8">
    <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-300" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-7 w-7">
          <path d="M3 11 12 3l9 8v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
          <path d="M8 16h.01M12 12h.01M16 16h.01M8 16l4-4 4 4M12 12V8" />
        </svg>
      </span>
      <span className="rounded-full border border-white/10 px-3 py-1 text-xs font-medium text-secondary">
        {url ? labels.configured : labels.pending}
      </span>
    </div>
    <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-cyan-300">Home Assistant</p>
    <h3 className="mb-2 text-2xl font-bold text-white">{labels.home}</h3>
    <p className="mb-6 text-sm leading-relaxed text-secondary">{labels.description}</p>
    {url ? (
      <>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-5 py-3 text-center text-sm font-bold text-slate-950 transition hover:bg-cyan-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300 sm:w-auto"
        >
          {labels.open} <span aria-hidden="true">↗</span>
        </a>
        <p className="mt-3 text-xs leading-relaxed text-secondary">{labels.separateLogin}</p>
      </>
    ) : (
      <p className="rounded-xl bg-white/5 px-4 py-3 text-sm text-secondary">{labels.unavailable}</p>
    )}
  </article>
);

const PrivateArea = () => {
  const { logout } = useAuth();
  const { t, i18n } = useTranslation("global");
  const labels = copy[i18n.resolvedLanguage === "it" ? "it" : "gb"];
  const navigate = useNavigate();
  const [access, setAccess] = useState(null);
  const [error, setError] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get("/auth/private")
      .then(({ data }) => {
        if (active) setAccess(data);
      })
      .catch(() => {
        if (active) {
          setAccess(null);
          setError(true);
        }
      });
    return () => { active = false; };
  }, []);

  const handleLogout = async () => {
    if (await logout()) {
      setAccess(null);
      navigate("/login", { replace: true });
    } else {
      setLogoutError(true);
    }
  };

  return (
    <main className="min-h-screen bg-primary px-4 py-14 text-white sm:px-8 sm:py-20">
      <div className="mx-auto max-w-4xl">
        <header className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
          <p className="text-sm font-bold uppercase tracking-widest text-cyan-300">{labels.zone}</p>
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-3 text-sm" aria-label={labels.zone}>
            <Link to="/" className="text-secondary hover:text-white hover:underline">{t("Auth.ReturnToPortfolio")}</Link>
            <button type="button" className="rounded-lg border border-white/20 px-4 py-2 hover:border-white/50" onClick={handleLogout}>{t("Auth.Logout")}</button>
          </nav>
        </header>
        {logoutError && <p role="alert" className="mb-4 text-sm text-red-300">{labels.logoutFailed}</p>}
        <section aria-labelledby="private-area-title" className="mb-8 rounded-2xl bg-black-100 p-6 sm:p-8">
          <h1 id="private-area-title" className="mb-3 text-3xl font-bold sm:text-4xl">{t("Auth.PrivateTitle")}</h1>
          {access ? (
            <>
              <p className="mb-3 text-lg text-secondary">{t("Auth.PrivateWelcome", { name: access.user?.name })}</p>
              <p role="status" className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-2 text-sm text-emerald-300">
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-400" />
                {t("Auth.PrivateReady")}
              </p>
            </>
          ) : error ? (
            <p role="alert" className="text-sm text-red-300">{t("Auth.PrivateError")}</p>
          ) : (
            <p role="status" className="text-sm text-secondary">{t("Auth.VerifyingAccess")}</p>
          )}
        </section>
        {access && (
          <section aria-labelledby="private-modules-title">
            <h2 id="private-modules-title" className="mb-4 text-xl font-bold">{labels.modules}</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <HomeAssistantCard url={access.homeAssistant?.url} labels={labels} />
            </div>
          </section>
        )}
      </div>
    </main>
  );
};

export default PrivateArea;
