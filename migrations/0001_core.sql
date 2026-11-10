-- Core catalog. SQLite/D1 compatible. Adding a language = INSERT into locales (no schema change).
CREATE TABLE locales (
  code TEXT PRIMARY KEY CHECK (length(code) BETWEEN 2 AND 8),
  name TEXT NOT NULL,
  is_required INTEGER NOT NULL DEFAULT 1 CHECK (is_required IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0
);
INSERT INTO locales (code, name, is_required, sort_order) VALUES ('uz', 'Oʻzbekcha', 1, 1), ('ru', 'Русский', 1, 2);

CREATE TABLE categories (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE category_translations (
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  PRIMARY KEY (category_id, locale)
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  slug TEXT NOT NULL UNIQUE,
  year INTEGER,
  is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0,1)),
  published_at TEXT,
  deleted_at TEXT,
  purged_at TEXT,   -- set when the 30-day trash window ended: public variants removed, originals KEPT
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_projects_feed ON projects (published_at DESC, id DESC)
  WHERE deleted_at IS NULL AND published_at IS NOT NULL;
CREATE INDEX idx_projects_category ON projects (category_id);
CREATE INDEX idx_projects_trash ON projects (deleted_at) WHERE deleted_at IS NOT NULL;

CREATE TABLE project_translations (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  locale TEXT NOT NULL REFERENCES locales(code),
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (project_id, locale)
);
