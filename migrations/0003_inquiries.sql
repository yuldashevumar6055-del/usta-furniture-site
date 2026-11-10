CREATE TABLE inquiries (
  id TEXT PRIMARY KEY,
  client_request_id TEXT NOT NULL UNIQUE,      -- idempotency key: a double-tap never creates two inquiries
  created_at TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  phone TEXT NOT NULL CHECK (length(phone) BETWEEN 5 AND 32),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 2000),
  lang TEXT NOT NULL REFERENCES locales(code),
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  notify_status TEXT NOT NULL DEFAULT 'pending' CHECK (notify_status IN ('pending','sent','blocked')),
  notify_attempts INTEGER NOT NULL DEFAULT 0,
  notify_next_at TEXT NOT NULL,
  notify_lease_until TEXT,
  notify_ambiguous INTEGER NOT NULL DEFAULT 0 CHECK (notify_ambiguous IN (0,1)),
  notify_last_error TEXT,
  telegram_message_id INTEGER,
  notified_at TEXT
);
CREATE INDEX idx_inquiries_outbox ON inquiries (notify_status, notify_next_at);
