CREATE TABLE inquiry_rate_limits (
  bucket TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  hits INTEGER NOT NULL CHECK (hits > 0)
);
CREATE INDEX idx_inquiry_rate_limits_expiry ON inquiry_rate_limits (expires_at);
