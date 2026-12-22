# Step 12 — backend and database audit

Baseline: 11J commit 8d11cf66c3feb679938f8ce1a3b185fcd5edc109, GitHub Actions run 49377280802. That baseline passed 13 of 13 jobs. The step 12 branch requires a new complete CI run; baseline success does not certify the new commit.

## Changes requiring verification

- PostgreSQL adapter rejects a COMMIT response unless the protocol command tag confirms COMMIT. A failed statement followed by an aborted transaction must not look like persisted data. Test the actual PostgreSQL rollback and a mock missing command tag.
- Static local SQLite configuration audit uses the installed driver's file configuration parser, rejects remote or serverless configurations, and no longer treats an installed optional PostgreSQL client as a mandatory hosted subscription. It does not open a database or establish the number of running instances.
- Aggregate-only integrity inspection checks twelve inventory, relationship, gift-card balance and duplicate-reference conditions. The caller must explicitly supply a database transaction. Shared synthetic SQLite and PostgreSQL fixtures verify a clean snapshot, six intentionally inconsistent conditions and rollback. No automatic repair of real records is performed.
- PostgreSQL CI builds the same server role/policies, exercises the runtime as a non-superuser, checks that public client roles cannot read shop tables, and requires complete non-skipped test evidence.
- Native backup/restore CI compares the table set, row counts, content digests and sequence state in disposable databases. It prints only table names and aggregate row counts, not data. The legacy SQLite encrypted backup and restore regression tests remain mandatory.
- All existing CI jobs and exact-source package validation remain mandatory. No paid app subscription or product/staff plan limits are introduced.

## Release boundaries

The checks are technical controls on the checked-out source and isolated synthetic databases. This is not a security certification or a live database audit. No production credentials, live customers, payments, backups or deployment are accessed. Production access controls, native backup retention and recovery targets, live operational capacity, manual accessibility findings and actual provider payment flows require separate verification before launch. The specialized native repository security scanner was unavailable in the authoring environment; the existing source and dependency checks remain enabled.

## Acceptance

Inspect the final commit's GitHub Actions run: 13/13 successful jobs, zero failures or skipped jobs, complete SQLite and PostgreSQL test evidence, successful native restore and exact-source ZIP. Any failing gate blocks promotion. Do not equate synthetic fixture success with verification of production data.
