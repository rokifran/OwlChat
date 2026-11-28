-- Menyimpan teks reasoning/thinking dari model (jika provider mengirimnya)
ALTER TABLE messages ADD COLUMN thinking TEXT;
