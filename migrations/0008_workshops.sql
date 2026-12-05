-- Platform: many workshops on one site. Every workshop has its own profile (/w/<handle>), its own works, categories and
-- settings, and its own login. Workshop 1 is USTA: everything that existed before this migration belongs to it, so the
-- USTA site keeps showing exactly what it showed.
-- Additive only: new tables and new columns with a default. No existing row is changed or deleted.
-- (The columns have no REFERENCES clause: SQLite cannot add a foreign-key column with a non-NULL default. The API
-- checks ownership on every request instead.)
CREATE TABLE workshops (
  id INTEGER PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE CHECK (length(handle) BETWEEN 3 AND 30 AND handle NOT GLOB '*[^a-z0-9-]*' AND handle NOT GLOB '-*' AND handle NOT GLOB '*-'),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 40),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','blocked')),
  -- "Site settings" of the workshop's admin panel (lib/site-settings.ts), as JSON.
  settings TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- USTA keeps the settings it already saved in the admin panel.
INSERT INTO workshops (id, handle, name, status, settings, created_at, updated_at)
VALUES (1, 'usta', 'USTA', 'active', COALESCE((SELECT value FROM settings WHERE key = 'site.settings'), '{}'), '2026-12-05T00:00:00.000Z', '2026-12-05T00:00:00.000Z');

-- The owner's login. One account per workshop; the login name is the workshop's handle.
CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  workshop_id INTEGER NOT NULL UNIQUE REFERENCES workshops(id) ON DELETE CASCADE,
  password_hash TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

ALTER TABLE projects ADD COLUMN workshop_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE categories ADD COLUMN workshop_id INTEGER NOT NULL DEFAULT 1;
ALTER TABLE inquiries ADD COLUMN workshop_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX idx_projects_workshop ON projects (workshop_id, published_at DESC, id DESC);
CREATE INDEX idx_categories_workshop ON categories (workshop_id, sort_order);
