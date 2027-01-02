import React, { useContext, useEffect, useState } from "react";
import { api } from "../services/api.js";

const AuthContext = React.createContext(undefined);
const STORAGE_KEY = "portfolioUser";
const clearLegacySession = () => localStorage.removeItem(STORAGE_KEY);
const isGoogleOwner = (value) => value?.authProvider === "google" && value?.portalAccess === true;

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
};

const readStoredUser = () => {
  try {
    const user = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (typeof user?.token === "string" && user.token) return user;
  } catch { /* Invalid legacy session: remove it, do not log its contents. */ }
  clearLegacySession();
  return null;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const storedUser = readStoredUser();
    const pathname = window.location.pathname.replace(/\/$/, "");
    const portalEntry = pathname === "/private" || pathname === "/login";
    if (!storedUser && !portalEntry) {
      setLoading(false);
      return () => { active = false; };
    }

    // Same-origin HttpOnly Google session cookie is sent automatically; no
    // Google token is accessible to this frontend or persisted in localStorage.
    api.get("/auth/me")
      .then(({ data }) => {
        if (!active) return;
        if (isGoogleOwner(data)) {
          clearLegacySession();
          setUser({ ...data });
        } else if (storedUser) {
          const currentUser = { ...data, token: storedUser.token };
          setUser(currentUser);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(currentUser));
        } else {
          setUser(null);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          clearLegacySession();
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const login = async (email, password) => {
    setLoading(true);
    try {
      // Explicit legacy sign-in still works, without keeping a Google cookie
      // that could silently take precedence over the newly chosen identity.
      if (isGoogleOwner(user)) await api.post("/auth/google-logout");
      const { data } = await api.post("/auth/login", { email, password });
      setUser(data);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return { success: true };
    } catch (error) {
      return {
        success: false,
        code: error.response?.data?.code,
        message: error.response?.data?.message || "Unable to log in. Please try again.",
      };
    } finally { setLoading(false); }
  };

  const logout = async () => {
    try {
      if (isGoogleOwner(user)) await api.post("/auth/google-logout");
      setUser(null);
      clearLegacySession();
      return true;
    } catch { return false; }
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
};
