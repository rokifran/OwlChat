-- Allowlist model per user (JSON array of string).
-- NULL / kosong = semua model diizinkan (backward compat, user lama tak terpengaruh).
ALTER TABLE users ADD COLUMN allowed_models TEXT;
