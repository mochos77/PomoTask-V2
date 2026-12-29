import { useEffect, useState } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';

const THEME_STORAGE_KEY = 'pomotask_theme';

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'system';
}

export function resolveDarkState(preference: ThemePreference): boolean {
  if (preference === 'dark') return true;
  if (preference === 'light') return false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function applyThemePreference(preference: ThemePreference): boolean {
  const isDark = resolveDarkState(preference);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // Ignore storage errors
    }
  }
  return isDark;
}

export function useThemePreference(): {
  preference: ThemePreference;
  isDark: boolean;
  setPreference: (next: ThemePreference) => void;
} {
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    getStoredThemePreference()
  );
  const [isDark, setIsDark] = useState<boolean>(() =>
    resolveDarkState(getStoredThemePreference())
  );

  useEffect(() => {
    setIsDark(applyThemePreference(preference));

    if (preference !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return;
    }

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      setIsDark(applyThemePreference('system'));
    };

    media.addEventListener('change', handleMediaChange);
    return () => media.removeEventListener('change', handleMediaChange);
  }, [preference]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY) {
        const next = getStoredThemePreference();
        setPreferenceState(next);
        setIsDark(applyThemePreference(next));
      }
    };
    const handleCustom = (e: Event) => {
      const detail = (e as CustomEvent<ThemePreference>).detail;
      if (detail === 'light' || detail === 'dark' || detail === 'system') {
        setPreferenceState(detail);
        setIsDark(applyThemePreference(detail));
      }
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('pomotask-theme-change', handleCustom as EventListener);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('pomotask-theme-change', handleCustom as EventListener);
    };
  }, []);

  const setPreference = (next: ThemePreference) => {
    setPreferenceState(next);
    setIsDark(applyThemePreference(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent<ThemePreference>('pomotask-theme-change', { detail: next }));
    }
  };

  return { preference, isDark, setPreference };
}
