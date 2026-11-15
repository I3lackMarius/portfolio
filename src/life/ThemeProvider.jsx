import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { themeTokens } from "./designTokens.js";
import { Button } from "./components/Button.jsx";

const ThemeContext = createContext(undefined);
export const THEME_STORAGE_KEY = "life2-theme";

const readStoredTheme = () => {
  if (typeof window === "undefined") return "light";

  try {
    const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    return Object.hasOwn(themeTokens, storedTheme) ? storedTheme : "light";
  } catch (error) {
    console.error("Unable to read the Life2.0 theme preference", error);
    return "light";
  }
};

export const ThemeProvider = ({ children, initialTheme }) => {
  const [theme, setThemeState] = useState(
    () => initialTheme ?? readStoredTheme(),
  );

  if (!Object.hasOwn(themeTokens, theme)) {
    throw new RangeError(`Unknown Life2.0 theme: ${theme}`);
  }

  const setTheme = useCallback((nextTheme) => {
    setThemeState((currentTheme) => {
      const resolvedTheme =
        typeof nextTheme === "function" ? nextTheme(currentTheme) : nextTheme;
      if (!Object.hasOwn(themeTokens, resolvedTheme)) {
        throw new RangeError(`Unknown Life2.0 theme: ${resolvedTheme}`);
      }
      return resolvedTheme;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((currentTheme) =>
      currentTheme === "light" ? "dark" : "light",
    );
  }, []);

  useEffect(() => {
    document.body.classList.add("life-active");
    return () => document.body.classList.remove("life-active");
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
      console.error("Unable to save the Life2.0 theme preference", error);
    }
  }, [theme]);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};

export const LifeShell = ({ children, className = "", ...props }) => {
  const { theme } = useTheme();
  const classes = ["life-shell", className].filter(Boolean).join(" ");

  return (
    <main
      className={classes}
      data-theme={theme}
      style={themeTokens[theme]}
      {...props}
    >
      {children}
    </main>
  );
};

export const ThemeToggleButton = ({
  lightLabel = "Light theme",
  darkLabel = "Dark theme",
  ...props
}) => {
  const { theme, toggleTheme } = useTheme();
  const label = theme === "light" ? darkLabel : lightLabel;

  return (
    <Button
      aria-label={label}
      onClick={toggleTheme}
      variant="secondary"
      {...props}
    >
      {label}
    </Button>
  );
};
