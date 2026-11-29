-- Model favorit per user — JSON array of model id, disortir favorit dulu di UI.
ALTER TABLE users ADD COLUMN favorite_models TEXT NOT NULL DEFAULT '[]';
