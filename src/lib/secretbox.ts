// Enkripsi secret at-rest (AES-256-GCM) untuk API key provider di DB.
// Kunci diturunkan dari AUTH_SECRET (sudah wajib) — tidak ada env baru.
// Trade-off jujur: pelindung untuk file DB yang bocor sendirian (backup,
// salinan), bukan dari akses root penuh ke server (yang bisa baca env).
import crypto from 'node:crypto';
import { config } from './config.js';

const PREFIX = 'enc:v1:'; // penanda format terenkripsi (untuk migrasi plaintext)

function deriveKey(): Buffer {
  // Salt tetap: AUTH_SECRET sudah entropi tinggi milik deployer.
  return crypto.scryptSync(config.authSecret, 'owlchat-provider-secret', 32);
}

export function encryptSecret(plain: string): string {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, enc]).toString('base64');
}

// Gagal dekripsi (mis. AUTH_SECRET berubah) → '' + flag error, bukan crash.
export function decryptSecret(stored: string): { value: string; ok: boolean } {
  if (!stored) return { value: '', ok: true };
  if (!stored.startsWith(PREFIX)) {
    // Plaintext lama — dikembalikan apa adanya (migrasi dijalankan saat start).
    return { value: stored, ok: true };
  }
  try {
    const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const enc = raw.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), iv);
    decipher.setAuthTag(tag);
    return { value: Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8'), ok: true };
  } catch {
    return { value: '', ok: false };
  }
}

export function isEncrypted(stored: string): boolean {
  return stored.startsWith(PREFIX);
}
