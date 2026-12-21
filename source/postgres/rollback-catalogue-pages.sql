-- Leave pg_trgm intact, as other schemas or indexes may depend on it.
SET LOCAL lock_timeout='750ms';
DROP INDEX IF EXISTS shopeasy.idx_products_active_recent_page;
DROP INDEX IF EXISTS shopeasy.idx_products_featured_page;
DROP INDEX IF EXISTS shopeasy.idx_customers_recent_page;
DROP INDEX IF EXISTS shopeasy.idx_products_search_trgm;
