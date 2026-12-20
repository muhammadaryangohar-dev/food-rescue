// Viewer preferences: the theme (light / dark / same as the device), kept in this browser only.
// The site is in English (Urdu was removed on 2026-12-20). Screens still call t('text') and
// t('{n} servings', { n }): t fills in the {slots}, so labels with numbers stay in one place.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';

const PreferencesContext = createContext(null);

const read = (key, fallback) => {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
};

/** 'Hello {name}' + { name: 'Ali' } -> 'Hello Ali' */
export const fill = (text, vars) => (vars ? Object.entries(vars).reduce((out, [k, v]) => out.replaceAll(`{${k}}`, String(v)), text) : text);

export function PreferencesProvider({ children }) {
  const [theme, setTheme] = useState(() => read('fr-theme', 'system'));

  useEffect(() => {
    write('fr-theme', theme);
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media?.matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    if (theme !== 'system' || !media) return undefined;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  const value = useMemo(() => ({ language: 'en', theme, setTheme, t: fill }), [theme]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error('usePreferences needs <PreferencesProvider>');
  return ctx;
}

/** t('Find tasks') or t('{n} servings', { n: 40 }). */
export function useT() {
  return fill;
}
