-- Apply once after runtime-role.sql. Server only, append only.
SET LOCAL lock_timeout='750ms';
SET LOCAL statement_timeout='8s';
CREATE TABLE shopeasy.order_withdrawals (
  order_id BIGINT PRIMARY KEY REFERENCES shopeasy.orders(id) ON DELETE RESTRICT,
  received_at TEXT NOT NULL CHECK (length(received_at)=24),
  locale TEXT NOT NULL CHECK (locale IN ('nl','en','ar','fr','ckb','kmr')),
  statement_text TEXT NOT NULL CHECK (length(statement_text) BETWEEN 1 AND 500)
);
CREATE INDEX idx_order_withdrawals_received ON shopeasy.order_withdrawals(received_at DESC,order_id DESC);
ALTER TABLE shopeasy.order_withdrawals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON shopeasy.order_withdrawals FROM PUBLIC, anon, authenticated, service_role, shopeasy_runtime;
GRANT SELECT, INSERT ON shopeasy.order_withdrawals TO shopeasy_runtime;
CREATE POLICY withdrawal_read ON shopeasy.order_withdrawals FOR SELECT TO shopeasy_runtime USING (true);
CREATE POLICY withdrawal_add ON shopeasy.order_withdrawals FOR INSERT TO shopeasy_runtime WITH CHECK (true);
