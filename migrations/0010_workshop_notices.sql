-- When the developer was told (in Telegram) about a new workshop waiting for approval. Workshops that exist already
-- count as told, so turning the notices on never sends a burst of old news.
ALTER TABLE workshops ADD COLUMN notified_at TEXT;
UPDATE workshops SET notified_at = created_at;
