import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useAuth } from './AuthContext';
import id from '../i18n/id';
import en from '../i18n/en';
import type { Dict } from '../i18n/id';

export type Lang = 'id' | 'en';

const DICTS: Record<Lang, Dict> = { id, en };

function browserLang(): Lang {
  return navigator.language.startsWith('en') ? 'en' : 'id';
}

export type Key = keyof Dict;

interface LangState {
  lang: Lang;
  t: (key: Key, vars?: Record<string, string | number>) => string;
}

const LangCtx = createContext<LangState | null>(null);

// Bahasa UI (T20): ikut pilihan user di server (AuthContext) — user belum
// terload/belum login → pakai bahasa browser. Tanpa library i18n (2 bahasa).
export function LanguageProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const lang = user?.language ?? browserLang();
  const t = useCallback(
    (key: Key, vars?: Record<string, string | number>) => {
      let s = DICTS[lang][key] ?? DICTS.id[key];
      if (vars)
        for (const [k, v] of Object.entries(vars))
          s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      return s;
    },
    [lang]
  );
  const value = useMemo(() => ({ lang, t }), [lang, t]);
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export function useLang(): LangState {
  const ctx = useContext(LangCtx);
  if (!ctx) throw new Error('useLang harus di dalam LanguageProvider');
  return ctx;
}
