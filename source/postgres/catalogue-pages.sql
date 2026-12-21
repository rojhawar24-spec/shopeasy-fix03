-- For a schema-only restore, preinstall both citext and pg_trgm in the extensions schema before pg_restore.
-- Small installations only. Run in one transaction on a quiet database.
-- For large existing tables, provision pg_trgm separately and use concurrent builds.
SET LOCAL lock_timeout='750ms';
SET LOCAL statement_timeout='8s';
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE INDEX IF NOT EXISTS idx_products_active_recent_page ON shopeasy.products(created_at DESC,id DESC) WHERE active=1;
CREATE INDEX IF NOT EXISTS idx_products_featured_page ON shopeasy.products(featured DESC,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS idx_customers_recent_page ON shopeasy.users(created_at DESC,id DESC) WHERE role='customer';
CREATE INDEX IF NOT EXISTS idx_products_search_trgm ON shopeasy.products USING gin (
  name extensions.gin_trgm_ops, short_description extensions.gin_trgm_ops,
  description extensions.gin_trgm_ops, tags extensions.gin_trgm_ops, sku extensions.gin_trgm_ops
);
