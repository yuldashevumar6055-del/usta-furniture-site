-- Originals (private bucket) carry THREE separate statuses: upload, integrity, backup.
CREATE TABLE images (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  is_cover INTEGER NOT NULL DEFAULT 0 CHECK (is_cover IN (0,1)),
  original_name TEXT NOT NULL,
  original_key TEXT,
  original_size INTEGER NOT NULL CHECK (original_size > 0),
  original_sha256 TEXT NOT NULL CHECK (length(original_sha256) = 64),
  upload_kind TEXT NOT NULL CHECK (upload_kind IN ('single','multipart')),
  upload_status TEXT NOT NULL DEFAULT 'pending' CHECK (upload_status IN ('pending','uploading','stored','failed')),
  integrity_status TEXT NOT NULL DEFAULT 'unverified' CHECK (integrity_status IN ('unverified','transport_checked','verified','failed')),
  integrity_method TEXT CHECK (integrity_method IS NULL OR integrity_method IN ('r2_put_sha256','md5_parts_etag','independent_sha256')),
  integrity_verified_at TEXT,
  integrity_note TEXT,
  backup_status TEXT NOT NULL DEFAULT 'none' CHECK (backup_status IN ('none','copied','verified','failed')),
  backup_verified_at TEXT,
  last_audit_at TEXT,
  last_audit_result TEXT CHECK (last_audit_result IS NULL OR last_audit_result IN ('ok','mismatch','missing')),
  created_at TEXT NOT NULL,
  -- Database-level enforcement of the integrity rules (defence in depth):
  CHECK (integrity_status <> 'verified' OR (upload_status = 'stored' AND integrity_method IS NOT NULL AND integrity_verified_at IS NOT NULL)),
  CHECK (NOT (upload_kind = 'multipart' AND integrity_status = 'verified' AND integrity_method <> 'independent_sha256')),
  CHECK (integrity_status <> 'transport_checked' OR upload_status = 'stored'),
  CHECK (backup_status <> 'verified' OR integrity_status = 'verified')
);
CREATE INDEX idx_images_project ON images (project_id, position);
CREATE INDEX idx_images_audit ON images (last_audit_at);

CREATE TABLE required_variant_widths (width INTEGER PRIMARY KEY);
INSERT INTO required_variant_widths (width) VALUES (480), (960), (1600);

CREATE TABLE image_variants (
  image_id TEXT NOT NULL REFERENCES images(id) ON DELETE CASCADE,
  width INTEGER NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('webp','jpeg')),
  key TEXT NOT NULL,
  size INTEGER NOT NULL CHECK (size > 0),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','failed')),
  verified_at TEXT,
  PRIMARY KEY (image_id, width),
  CHECK (status <> 'verified' OR verified_at IS NOT NULL)
);

-- A project is "ready" only with all required translations AND at least one image
-- AND every image has every required variant verified.
CREATE VIEW project_publishability AS
SELECT p.id AS project_id,
  NOT EXISTS (
    SELECT 1 FROM locales l WHERE l.is_required = 1 AND NOT EXISTS (
      SELECT 1 FROM project_translations t
      WHERE t.project_id = p.id AND t.locale = l.code
        AND length(trim(t.title)) > 0 AND length(trim(t.description)) > 0)
  ) AS translations_ok,
  (SELECT COUNT(*) FROM images i WHERE i.project_id = p.id) AS image_count,
  (SELECT COUNT(*) FROM images i CROSS JOIN required_variant_widths w
    WHERE i.project_id = p.id AND NOT EXISTS (
      SELECT 1 FROM image_variants v
      WHERE v.image_id = i.id AND v.width = w.width AND v.status = 'verified')) AS missing_variants,
  CASE WHEN
    NOT EXISTS (SELECT 1 FROM locales l WHERE l.is_required = 1 AND NOT EXISTS (
      SELECT 1 FROM project_translations t WHERE t.project_id = p.id AND t.locale = l.code
        AND length(trim(t.title)) > 0 AND length(trim(t.description)) > 0))
    AND (SELECT COUNT(*) FROM images i WHERE i.project_id = p.id) > 0
    AND (SELECT COUNT(*) FROM images i CROSS JOIN required_variant_widths w
      WHERE i.project_id = p.id AND NOT EXISTS (
        SELECT 1 FROM image_variants v WHERE v.image_id = i.id AND v.width = w.width AND v.status = 'verified')) = 0
  THEN 1 ELSE 0 END AS ready
FROM projects p;

CREATE VIEW public_projects AS
SELECT p.* FROM projects p JOIN project_publishability pp ON pp.project_id = p.id
WHERE p.published_at IS NOT NULL AND p.deleted_at IS NULL AND pp.ready = 1;

CREATE TRIGGER trg_publish_guard BEFORE UPDATE OF published_at ON projects
WHEN NEW.published_at IS NOT NULL AND (SELECT ready FROM project_publishability WHERE project_id = NEW.id) = 0
BEGIN SELECT RAISE(ABORT, 'project_not_publishable'); END;
CREATE TRIGGER trg_publish_guard_ins BEFORE INSERT ON projects
WHEN NEW.published_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'project_not_publishable'); END;
