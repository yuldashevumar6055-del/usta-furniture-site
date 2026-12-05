-- Platform safety: new profiles wait for the developer's approval, owners can recover a forgotten password with their
-- recovery code, and a workshop's inquiries stay in its own inbox. Additive only: no existing row is removed.

-- NULL = waiting for approval: the page is not shown to visitors yet, the owner can already fill it in.
-- Every workshop that exists now (USTA, and any made before this version) counts as approved.
ALTER TABLE workshops ADD COLUMN approved_at TEXT;
UPDATE workshops SET approved_at = created_at WHERE approved_at IS NULL;

-- Hash of the one-time recovery code the owner got at registration ('' = none).
ALTER TABLE accounts ADD COLUMN recovery_hash TEXT NOT NULL DEFAULT '';

-- The workshop's own inbox: when the owner has looked at an inquiry.
ALTER TABLE inquiries ADD COLUMN seen_at TEXT;
CREATE INDEX idx_inquiries_workshop ON inquiries (workshop_id, created_at DESC);
