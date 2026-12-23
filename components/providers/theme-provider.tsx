"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

type Theme = "night" | "day";

const ThemeContext = createContext<{ theme: Theme; toggle: () => void; setTheme: (t: Theme) => void }>({
  theme: "day",
  toggle: () => {},
  setTheme: () => {}
});

// Older builds persisted night on every visit, including users who never chose a theme.
const STORAGE_KEY = "home-appearance-v1";

/**
 * Wrap the app (inside AppProviders) with <ThemeProvider>. Home is the default.
 * Applies `data-theme="day"` to <html> when in day mode — the exact hook theme.css uses.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("day");

  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      setThemeState(window.localStorage.getItem(STORAGE_KEY) === "night" ? "night" : "day");
    } catch { /* Private browsing may restrict storage. */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = theme;
    try { window.localStorage.setItem(STORAGE_KEY, theme); } catch { /* Optional preference. */ }
  }, [theme, ready]);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);
  const toggle = useCallback(() => setThemeState((t) => (t === "day" ? "night" : "day")), []);

  return <ThemeContext.Provider value={{ theme, toggle, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

/**
 * Inline this in <head> (via a <script dangerouslySetInnerHTML>) to prevent a
 * flash of the wrong theme before hydration:
 *
 *   <script dangerouslySetInnerHTML={{ __html: NO_FLASH_SCRIPT }} />
 */
export const NO_FLASH_SCRIPT = `(function(){try{if(localStorage.getItem('${STORAGE_KEY}')==='night')document.documentElement.dataset.theme='night'}catch(e){}})();`;
