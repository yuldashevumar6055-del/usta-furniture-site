-- Adds the two categories the real portfolio needs (doors and staircases), matching apps/web/lib/content.ts.
-- Additive only: INSERT OR IGNORE never overwrites or deletes a row. The 0006 categories stay in the database even
-- where the public site currently has no projects for them (bathrooms, workspaces, hallways).
INSERT OR IGNORE INTO categories (id, slug, sort_order, created_at) VALUES
  (8, 'doors', 8, '2026-11-11T00:00:00.000Z'),
  (9, 'stairs', 9, '2026-11-11T00:00:00.000Z');

INSERT OR IGNORE INTO category_translations (category_id, locale, name) VALUES
  (8, 'uz', 'Eshiklar'), (8, 'ru', 'Двери'),
  (9, 'uz', 'Zinapoyalar'), (9, 'ru', 'Лестницы');
