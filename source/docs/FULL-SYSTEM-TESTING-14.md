# Step 14 — full system testing (in progress)

Baseline commit e03e0f7c0b7064d8397b5cc3c8c7feaa3ac4820f passed all 13 CI jobs in run 49387163511, with 1,795 SQLite tests, 57 PostgreSQL tests, 916 isolated browser checks and a verified 1,362-file technical archive. There were 240 axe incomplete findings across the eight browser runs (not necessarily unique defects); manual review remains required.

## Changes requiring a new CI run

- Exercise real Manager order-action forms for acceptance, dispatch and completion of an isolated COD variant order. Check the customer's view, authorization, cash-confirmation guard, status history and exactly-once stock deduction using read-only synthetic database observations.
- Place and decline a second independent order and verify exactly-once release of its reservation without physical inventory reduction.
- Strengthen the independent evidence oracle, including missing lifecycle flags, wrong status history, invalid axe rule metadata and manual-review status. Maintain all 13 original CI jobs and exact-source packaging.
- The full browser suite remains loopback-only, six locales, three viewport widths, two extra simulated-email/cart-drawer cases. No subscriptions or plan limits added.

## Acceptance and release boundaries

Require 13/13 successful jobs with no failed/skipped tests for the final commit, complete browser evidence and verified release ZIP. Do not equate fixture success with real orders, physical shipment, cash receipt, real provider settlement or refunds. Live provider approval, deployment environment, private operational configuration, independent security scan and manual accessibility review remain separate launch conditions. No production deployment is performed by this branch.

## First Step 14 CI remediation

Run 49388681336: ten jobs passed, two browser jobs failed and the dependent release job was skipped. English offline failed the repeated arrival-link destination locale assertion; Badini simulated-email failed a COD rejection assertion without an HTTP status. The expanded fixture may exhaust the actual shared loopback ingress budget; the original logs do not establish that as the root cause. The remediation keeps all existing assertions, adds actual navigation response/status and rejection checkpoints, and proactively respects the server's real general/admin rate-limit headers before sensitive fixture operations. Only read-only readiness probes can repeat; no POST replay, production limit increase, locale fallback, expected-result relaxation or test skip. New oracle tests cover valid and malformed rate-limit evidence. Require a fresh complete 13-job CI run to verify the remediation.
