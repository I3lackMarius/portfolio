import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../context/AuthContext.jsx";
import { api } from "../services/api.js";

const googleCopy = {
  it: {
    button: "Accedi con Google",
    private: "Riservato all’account Google del proprietario.",
    or: "Oppure usa le credenziali esistenti",
    denied: "Accesso Google non autorizzato o non riuscito. Scegli il tuo account personale e riprova.",
    unavailable: "Accesso Google non ancora configurato.",
  },
  gb: {
    button: "Sign in with Google",
    private: "Available only to the owner's Google account.",
    or: "Or use your existing credentials",
    denied: "Google sign-in was denied or could not be completed. Choose your personal account and try again.",
    unavailable: "Google sign-in is not configured yet.",
  },
};

const Login = () => {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState("");
  const [googleAvailable, setGoogleAvailable] = React.useState(false);
  const { login, loading } = useAuth();
  const { t, i18n } = useTranslation("global");
  const labels = googleCopy[i18n.resolvedLanguage === "it" ? "it" : "gb"];
  const navigate = useNavigate();
  const location = useLocation();
  const googleResult = new URLSearchParams(location.search).get("google");

  React.useEffect(() => {
    let active = true;
    api.get("/auth/google-status").then(({ data }) => {
      if (active) setGoogleAvailable(data.available === true);
    }).catch(() => { if (active) setGoogleAvailable(false); });
    return () => { active = false; };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const result = await login(email, password);
    if (result.success) {
      navigate(location.state?.from?.pathname || "/private", { replace: true });
    } else if (result.code === "INVALID_CREDENTIALS") {
      setError(t("Auth.InvalidCredentials"));
    } else {
      setError(result.message);
    }
  };
  const googleError = googleResult === "denied" ? labels.denied : googleResult === "unavailable" ? labels.unavailable : "";

  return (
    <div className="min-h-screen bg-primary flex items-center justify-center px-4 py-8">
      <div className="bg-black-100 p-6 sm:p-8 rounded-xl shadow-md w-full max-w-md">
        <h2 className="text-2xl font-bold mb-6 text-white">{t("Auth.LoginTitle")}</h2>
        {(error || googleError) && (
          <div className="text-red-400 mb-4" role="alert">{error || googleError}</div>
        )}
        {googleAvailable && (
          <div className="mb-6">
            <a href="/api/auth/google-start" className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-lg bg-white px-4 py-3 text-center text-sm font-semibold text-slate-950 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-300">
              <span aria-hidden="true" className="text-lg font-bold text-blue-600">G</span>
              {labels.button}
            </a>
            <p className="mt-3 text-center text-xs text-secondary">{labels.private}</p>
            <p className="mt-6 border-t border-white/10 pt-5 text-sm text-secondary">{labels.or}</p>
          </div>
        )}
        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block text-white mb-2" htmlFor="email">{t("Auth.Email")}</label>
            <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className="w-full px-3 py-2 border rounded bg-tertiary text-white" required />
          </div>
          <div className="mb-4">
            <label className="block text-white mb-2" htmlFor="password">{t("Auth.Password")}</label>
            <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className="w-full px-3 py-2 border rounded bg-tertiary text-white" required />
          </div>
          <button type="submit" disabled={loading} className="w-full bg-blue-500 text-white py-2 px-4 rounded hover:bg-blue-600 disabled:opacity-50">
            {loading ? t("Auth.LoggingIn") : t("Auth.LoginButton")}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;
