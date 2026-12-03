import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import PasswordInput from '../PasswordInput';
import { SEARCH_PROVIDERS, type SearchConfigData } from './shared';
import '../usage.css';

export function SearchAdmin() {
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
    if (!r.ok) setError(d.error ?? 'Gagal menyimpan');
    else {
      setBraveKey('');
      setExaKey('');
      setTavilyKey('');
      void load();
    }
  }

  async function uji() {
    setTest('menguji…');
    const r = await fetch('/api/admin/search/test', { method: 'POST' });
    const d = (await r.json()) as { ok?: boolean; error?: string };
    setTest(d.ok ? 'ok — pencarian berjalan' : `gagal: ${d.error ?? 'tak diketahui'}`);
  }

  if (!cfg) return <p className="usage-empty">Memuat…</p>;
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
            placeholder="URL SearXNG, mis. https://searx.example.com"
          />
        )}
        {cfg.provider === 'brave' && (
          <PasswordInput
            value={braveKey}
            onChange={(e) => setBraveKey(e.target.value)}
            placeholder={cfg.hasBrave ? 'key sudah tersimpan — biarkan kosong untuk tetap' : 'BRAVE_API_KEY'}
          />
        )}
        {cfg.provider === 'exa' && (
          <PasswordInput
            value={exaKey}
            onChange={(e) => setExaKey(e.target.value)}
            placeholder={cfg.hasExa ? 'key sudah tersimpan — biarkan kosong untuk tetap' : 'EXA_API_KEY'}
          />
        )}
        {cfg.provider === 'tavily' && (
          <PasswordInput
            value={tavilyKey}
            onChange={(e) => setTavilyKey(e.target.value)}
            placeholder={cfg.hasTavily ? 'key sudah tersimpan — biarkan kosong untuk tetap' : 'TAVILY_API_KEY'}
          />
        )}
        <button type="submit">Simpan</button>
        <button type="button" onClick={() => void uji()}>
          Uji
        </button>
      </form>
      {error && <p className="usage-error">{error}</p>}
      {test && <p className="usage-test">{test}</p>}
    </>
  );
}
