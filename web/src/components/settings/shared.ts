// Tipe & konstanta bersama halaman Pengaturan — dipindah dari Usage.tsx.
export interface Spent {
  spent: Record<string, number>;
  limits: Record<string, number>;
  byModel?: { model: string; prompt_tokens: number; completion_tokens: number; cost_usd: number }[];
}

export const PERIOD_LABEL: Record<string, string> = {
  daily: 'Hari ini',
  weekly: 'Minggu ini',
  monthly: 'Bulan ini',
};

export const usd = (v: number) => `$${v.toFixed(4)}`;

export const lalu = (ms: number) => {
  if (!ms) return '—';
  const m = Math.floor((Date.now() - ms) / 60_000);
  return m < 1 ? 'baru saja' : `${m} mnt lalu`;
};

export interface CredentialField {
  key: string;
  label: string;
  required: boolean;
}

export interface McpServer {
  id: number;
  name: string;
  command: string;
  credentials_json: string;
  enabled_count: number;
}

export interface McpConn {
  userId: number;
  username: string;
  serverId: number;
  serverName: string;
  tools: number;
  lastUsed: number;
  pid: number | null;
  error: string | null;
}

export interface UserMcpServer {
  id: number;
  name: string;
  enabled: number;
  credentials: (CredentialField & { terisi: boolean })[];
  lengkap: boolean;
  tersambung: boolean;
  gagal: string | null;
}

export interface ApiProvider {
  id: number;
  name: string;
  baseUrl: string;
  hasKey: boolean;
  isActive: boolean;
}

export const SEARCH_PROVIDERS: { value: string; label: string }[] = [
  { value: 'ddg', label: 'DuckDuckGo (gratis, bawaan)' },
  { value: 'searxng', label: 'SearXNG (self-host)' },
  { value: 'brave', label: 'Brave Search (key)' },
  { value: 'exa', label: 'Exa (key)' },
  { value: 'tavily', label: 'Tavily (key)' },
];

export interface SearchConfigData {
  provider: string;
  searxngUrl: string;
  hasBrave: boolean;
  hasExa: boolean;
  hasTavily: boolean;
}

export interface Skill {
  id: number;
  name: string;
  description: string;
  enabled: number;
  enabled_count: number;
  files: number;
  hasScripts: number | boolean;
}
