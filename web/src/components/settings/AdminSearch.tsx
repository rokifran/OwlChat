import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import PasswordInput from '../PasswordInput';
import { SEARCH_PROVIDERS, type SearchConfigData } from './shared';
import { useLang } from '../../contexts/LanguageContext';
import '../usage.css';

export function SearchAdmin() {
  const { t } = useLang();
  const [cfg, setCfg] = useState<SearchConfigData | null>(null);
  const [searxngUrl, setSearxngUrl] = useState('');
  const [braveKey, setBraveKey] = useState('');
  const [exaKey, setExaKey] = useState('');
  const [tavilyKey, setTavilyKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [test, setTest] = useState<string | null>(null);

  async function load() {
    const r = await fetch('/api/admin/search');
    if (r.ok) {
      const d = (await r.json()) as SearchConfigData;
      setCfg(d);
      setSearxngUrl(d.searxngUrl);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  async function simpan(provider: string) {
    setError(null);
    const r = await fetch('/api/admin/search', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider,
        searxngUrl,
        braveApiKey: braveKey,
        exaApiKey: exaKey,
        tavilyApiKey: tavilyKey,
      }),
    });
    const d = (await r.json()) as { error?: string };
    if (!r.ok) setError(d.error ?? t('saveFailed'));
    else {
      setBraveKey('');
      setExaKey('');
      setTavilyKey('');
      void load();
    }
  }

  async function uji() {
    setTest(t('testing'));
    const r = await fetch('/api/admin/search/test', { method: 'POST' });
    const d = (await r.json()) as { ok?: boolean; error?: string };
    setTest(d.ok ? t('search.ok') : t('testFail', { err: d.error ?? t('prov.testFailUnknown') }));
  }

  if (!cfg) return <p className="usage-empty">{t('loading')}</p>;
  return (
    <>
      <form
        className="usage-form"
        onSubmit={(e) => {
          e.preventDefault();
          void simpan(cfg.provider);
        }}
      >
        <span className="usage-select-wrap">
          <select
            value={cfg.provider}
            onChange={(e) => {
              setCfg({ ...cfg, provider: e.target.value });
              void simpan(e.target.value);
            }}
          >
            {SEARCH_PROVIDERS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <ChevronDown className="usage-select-chevron" size={16} aria-hidden="true" />
        </span>
        {cfg.provider === 'searxng' && (
          <input
            value={searxngUrl}
            onChange={(e) => setSearxngUrl(e.target.value)}
            placeholder={t('search.phSearxng')}
          />
        )}
        {cfg.provider === 'brave' && (
          <PasswordInput
            value={braveKey}
            onChange={(e) => setBraveKey(e.target.value)}
            placeholder={cfg.hasBrave ? t('search.keySaved') : 'BRAVE_API_KEY'}
          />
        )}
        {cfg.provider === 'exa' && (
          <PasswordInput
            value={exaKey}
            onChange={(e) => setExaKey(e.target.value)}
            placeholder={cfg.hasExa ? t('search.keySaved') : 'EXA_API_KEY'}
          />
        )}
        {cfg.provider === 'tavily' && (
          <PasswordInput
            value={tavilyKey}
            onChange={(e) => setTavilyKey(e.target.value)}
            placeholder={cfg.hasTavily ? t('search.keySaved') : 'TAVILY_API_KEY'}
          />
        )}
        <button type="submit">{t('save')}</button>
        <button type="button" onClick={() => void uji()}>
          {t('test')}
        </button>
      </form>
      {error && <p className="usage-error">{error}</p>}
      {test && <p className="usage-test">{test}</p>}
    </>
  );
}
