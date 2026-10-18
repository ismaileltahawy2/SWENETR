-- Additive storefront support: soft-delete products without breaking order history.
ALTER TABLE products ADD COLUMN deleted_at TEXT;
CREATE INDEX IF NOT EXISTS idx_products_visible_owner ON products(owner_id, deleted_at, status);
CREATE TABLE IF NOT EXISTS public_messages (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('contact','suggestion')),
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','closed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_public_messages_kind_created ON public_messages(kind, created_at DESC);
