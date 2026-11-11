-- Seeds the seven categories the public site already uses (apps/web/lib/content.ts), with Uzbek and Russian names.
-- Additive only: INSERT OR IGNORE never overwrites or deletes an existing row, so it is safe on a database that
-- already has categories. Slugs are the same string ids the frontend uses, so URLs like ?category=kitchens keep working.
INSERT OR IGNORE INTO categories (id, slug, sort_order, created_at) VALUES
  (1, 'kitchens', 1, '2026-11-11T00:00:00.000Z'),
  (2, 'storage', 2, '2026-11-11T00:00:00.000Z'),
  (3, 'bedrooms', 3, '2026-11-11T00:00:00.000Z'),
  (4, 'living', 4, '2026-11-11T00:00:00.000Z'),
  (5, 'bathrooms', 5, '2026-11-11T00:00:00.000Z'),
  (6, 'workspaces', 6, '2026-11-11T00:00:00.000Z'),
  (7, 'hallways', 7, '2026-11-11T00:00:00.000Z');

INSERT OR IGNORE INTO category_translations (category_id, locale, name) VALUES
  (1, 'uz', 'Oshxonalar'), (1, 'ru', 'Кухни'),
  (2, 'uz', 'Shkaflar'), (2, 'ru', 'Шкафы'),
  (3, 'uz', 'Yotoqxona'), (3, 'ru', 'Спальни'),
  (4, 'uz', 'Mehmonxona'), (4, 'ru', 'Гостиные'),
  (5, 'uz', 'Hammomlar'), (5, 'ru', 'Ванные'),
  (6, 'uz', 'Ish joylari'), (6, 'ru', 'Рабочие зоны'),
  (7, 'uz', 'Dahliz'), (7, 'ru', 'Прихожие');
