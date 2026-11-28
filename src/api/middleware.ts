import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';
import { verifyToken } from '../lib/auth.js';

export interface AuthUser {
  id: number;
  username: string;
  isAdmin: boolean;
}

export function getAuthUser(c: Context): AuthUser | null {
  const header = c.req.header('Authorization');
  let token: string | undefined;
  if (header?.startsWith('Bearer ')) token = header.slice(7);
  if (!token) {
    const cookie = getCookie(c, 'owlchat_token');
    if (cookie) token = cookie;
  }
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  return { id: payload.userId, username: payload.username, isAdmin: false };
}

// requireAuth memastikan user ada dan aktif; hasil disimpan di c.set('user').
export async function requireAuth(c: Context, next: Next): Promise<Response | void> {
  const user = getAuthUser(c);
  if (!user) return c.json({ error: 'Tidak terautentikasi' }, 401);
  const row = c.get('db')
    .prepare('SELECT is_active, is_admin FROM users WHERE id = ?')
    .get(user.id) as { is_active: number; is_admin: number } | undefined;
  if (!row) return c.json({ error: 'Tidak terautentikasi' }, 401);
  if (!row.is_active) return c.json({ error: 'Akun dinonaktifkan' }, 403);
  c.set('user', { ...user, isAdmin: row.is_admin === 1 });
  await next();
}

// Data milik user lain → 404 (bukan 403, supaya tidak membocorkan keberadaan).
export async function requireAdmin(c: Context, next: Next): Promise<Response | void> {
  const user = c.get('user') as AuthUser | undefined;
  if (!user?.isAdmin) return c.json({ error: 'Tidak ditemukan' }, 404);
  await next();
}
