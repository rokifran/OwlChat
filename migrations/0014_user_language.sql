-- Bahasa UI per user (popover user, T20). Default: 'id' (Bahasa Indonesia).
ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'id';
