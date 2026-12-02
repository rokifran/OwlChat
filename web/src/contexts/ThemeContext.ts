import { useCallback, useEffect, useState } from 'react';

export type Theme = 'system' | 'light' | 'dark';

/** Key baru sesuai design-system-v2; key lama dimigrasi sekali lalu dihapus. */
const THEME_KEY = 'theme';
const LEGACY_KEY = 'owlchat_theme';

function readPref(): Theme {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
    if (!saved) saved = localStorage.getItem(LEGACY_KEY);
  } catch {
    /* private mode — jatuh ke system */
  }
  if (saved === 'light' || saved === 'dark') return saved;
  return 'system';
}

function resolve(pref: Theme): 'light' | 'dark' {
  if (pref !== 'system') return pref;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function useTheme(): [Theme, () => void] {
  const [pref, setPref] = useState<Theme>(readPref);

  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.theme = resolve(pref);
    };
    apply();
    try {
      localStorage.setItem(THEME_KEY, pref);
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      /* private mode */
    }
    // Ikut berubah saat OS ganti tema (hanya relevan untuk pref 'system').
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pref]);

  // Toggle siklik: system → light → dark → system.
  const cycle = useCallback(() => {
    setPref((p) => (p === 'system' ? 'light' : p === 'light' ? 'dark' : 'system'));
  }, []);

  return [pref, cycle];
}
