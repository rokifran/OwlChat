// Env config yang dibaca sekali; gagal cepat kalau wajib tidak ada.
// Memuat .env dari working directory bila ada (format KEY=VALUE, tanpa kutip).
import fs from 'node:fs';

for (const file of ['.env', '.dev.vars']) {
  if (!fs.existsSync(file)) continue;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    const [, k, vRaw] = m as [string, string, string];
    let v = vRaw.trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

const required = (name: string): string => {
  const v = process.env[name];
  if (!v) throw new Error(`Env ${name} wajib diset (lihat .env.example)`);
  return v;
};

export const config = {
  get routerBaseUrl(): string {
    return (process.env.ROUTER_BASE_URL ?? '').replace(/\/+$/, '');
  },
  // Opsional sekarang — provider bisa dikonfigurasi murni lewat dashboard admin.
  get routerApiKey(): string {
    return process.env.ROUTER_API_KEY ?? '';
  },
  get defaultModel(): string {
    return process.env.DEFAULT_MODEL ?? 'kerja-utama';
  },
  get authSecret(): string {
    return required('AUTH_SECRET');
  },
  get adminUsername(): string {
    return process.env.ADMIN_USERNAME ?? 'admin';
  },
  get adminPassword(): string | undefined {
    return process.env.ADMIN_PASSWORD;
  },
  get port(): number {
    return Number(process.env.PORT ?? 3000);
  },
};
