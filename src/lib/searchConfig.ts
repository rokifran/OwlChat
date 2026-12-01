// Config mesin pencari web (tabel search_config) — dibaca Node untuk env child
// Python MCP dan oleh API admin. Fallback: env SEARXNG_URL bila row kosong
// (install lama sebelum fitur ini).
import db from './db.js';
import { decryptSecret } from './secretbox.js';

export const SEARCH_PROVIDERS = ['searxng', 'brave', 'exa', 'tavily', 'ddg'] as const;
export type SearchProvider = (typeof SEARCH_PROVIDERS)[number];

export interface SearchConfig {
  provider: SearchProvider;
  searxngUrl: string;
  braveApiKey: string;
  exaApiKey: string;
  tavilyApiKey: string;
}

export function getSearchConfig(): SearchConfig {
  const row = db.prepare('SELECT * FROM search_config WHERE id = 1').get() as
    | {
        provider: string;
        searxng_url: string;
        brave_api_key: string;
        exa_api_key: string;
        tavily_api_key: string;
      }
    | undefined;
  const provider = SEARCH_PROVIDERS.includes(row?.provider as SearchProvider)
    ? (row?.provider as SearchProvider)
    : 'ddg';
  const searxngUrl = row?.searxng_url || process.env.SEARXNG_URL || '';
  return {
    provider,
    searxngUrl,
    braveApiKey: decryptSecret(row?.brave_api_key ?? '').value,
    exaApiKey: decryptSecret(row?.exa_api_key ?? '').value,
    tavilyApiKey: decryptSecret(row?.tavily_api_key ?? '').value,
  };
}

// Env untuk child Python MCP (dipanggil saat spawn di lib/mcp.ts).
export function searchEnv(): Record<string, string> {
  const cfg = getSearchConfig();
  return {
    SEARCH_PROVIDER: cfg.provider,
    SEARXNG_URL: cfg.searxngUrl,
    BRAVE_API_KEY: cfg.braveApiKey,
    EXA_API_KEY: cfg.exaApiKey,
    TAVILY_API_KEY: cfg.tavilyApiKey,
  };
}
