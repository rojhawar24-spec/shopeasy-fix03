# Step 13 — security and payments (in progress)

Baseline: commit b66e7cb316e879f8f5a3257b3a5aa053880cabd0; GitHub Actions run 49383811529 passed 13/13 jobs. Its technical archive contains 1361 verified files. This is not a production deployment.

## Payment input hardening

- Reject accidental JavaScript coercion of payment amounts, order identifiers, credentials, currencies, base URLs and checkout tokens. Canonical positive integer strings remain supported for database-driver compatibility.
- Use integer arithmetic for converting provider money values; reject malformed values, trailing line terminators, and overflow. Preserve legitimate zero-decimal and two-decimal currencies and verified legacy checkout request parameters.
- Add three regression tests covering exact amounts, invalid provider configurations, and rejection before external payment calls.
- Retain the complete 13-job CI matrix and both identical workflow copies. The new commit requires its own CI result; no test is removed or bypassed.

## Remaining release conditions

- Hosted Mollie card/Bancontact code does not establish a real merchant account, live credential, method activation, settlement or public HTTPS readiness. No real payment or refund is sent during this audit.
- The PostgreSQL preview currently restricts payment methods; existing production and staging safety gates remain in force. Refund write orchestration remains deliberately test-only. Do not treat these as verified production features.
- The dedicated native security scanner is unavailable in this environment. Existing source and dependency checks and manual source inspection do not constitute a full security certification.
- Review remaining authentication, authorization, checkout, webhook, and refund boundaries; resolve concrete findings; require 13/13 successful jobs with no skipped tests before step 14. Live provider and operational acceptance are separate gates.
