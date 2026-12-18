-- Run in one transaction on a small store. For large tables use a reviewed concurrent rollout.
SET LOCAL lock_timeout='750ms';
SET LOCAL statement_timeout='8s';
CREATE INDEX IF NOT EXISTS idx_fk_audit_logs_user_id ON shopeasy.audit_logs (user_id);
CREATE INDEX IF NOT EXISTS idx_fk_gift_card_ledger_actor_user_id ON shopeasy.gift_card_ledger (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_fk_gift_cards_issued_by_user_id ON shopeasy.gift_cards (issued_by_user_id);
CREATE INDEX IF NOT EXISTS idx_fk_mollie_refund_intents_created_by_user_id ON shopeasy.mollie_refund_intents (created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_fk_newsletter_campaigns_created_by ON shopeasy.newsletter_campaigns (created_by);
CREATE INDEX IF NOT EXISTS idx_fk_order_returns_order_item_id ON shopeasy.order_returns (order_item_id);
CREATE INDEX IF NOT EXISTS idx_fk_order_returns_processed_by_user_id ON shopeasy.order_returns (processed_by_user_id);
CREATE INDEX IF NOT EXISTS idx_fk_order_returns_user_id ON shopeasy.order_returns (user_id);
CREATE INDEX IF NOT EXISTS idx_fk_order_status_history_actor_user_id ON shopeasy.order_status_history (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_fk_orders_gift_card_id ON shopeasy.orders (gift_card_id);
CREATE INDEX IF NOT EXISTS idx_fk_peppol_submissions_created_by_user_id ON shopeasy.peppol_submissions (created_by_user_id);
CREATE INDEX IF NOT EXISTS idx_fk_product_reviews_user_id ON shopeasy.product_reviews (user_id);
CREATE INDEX IF NOT EXISTS idx_fk_return_requests_order_id ON shopeasy.return_requests (order_id);
CREATE INDEX IF NOT EXISTS idx_fk_return_requests_order_item_id ON shopeasy.return_requests (order_item_id);
CREATE INDEX IF NOT EXISTS idx_fk_return_requests_user_id ON shopeasy.return_requests (user_id);
CREATE INDEX IF NOT EXISTS idx_fk_stories_product_id ON shopeasy.stories (product_id);
