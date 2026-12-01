-- Toggle memori jangka panjang per user (halaman Pemakaianku). Default: aktif.
ALTER TABLE users ADD COLUMN memory_enabled INTEGER NOT NULL DEFAULT 1;
