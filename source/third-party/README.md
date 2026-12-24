# Offline dependency notice evidence

`provenance.json` binds every locked dependency path to its expected package name, version, tarball URL, lock integrity, reviewed notice-file list and SHA-256 text hashes. `texts/` contains full captured notices. `evidence/` contains exact-package metadata snapshots for the packages whose npm archives omit a standalone license. These are source observations, not a legal opinion or proof of first-party ownership.

After `npm ci`, run `npm run licenses:generate`. The generator uses local files only, verifies installed identities, checks lock fields and notice hashes, and writes `THIRD-PARTY-NOTICES.generated.txt`. It checks nested package names correctly and preserves additional notices such as TypeScript’s `ThirdPartyNoticeText.txt`. Required missing packages, changed versions, missing/modified notice files, or a changed package set cause a non-zero exit and a visible unresolved report. Output is deterministic for the same lock, sources and installed platform.

The supplementary source chains are:

- `@libsql/client@0.18.0` and `@libsql/core@0.18.0`: MIT text at the common npm-recorded upstream commit `9496c782af413f6380235c7f5d0c97b5371f49b7` in `tursodatabase/libsql-client-ts`.
- `@libsql/isomorphic-ws@0.1.5`: MIT text at npm-recorded upstream commit `87331abc53d4e77deb2f3d6384438d4804a07e0a` in `libsql/isomorphic-ts`.
- `cookie-signature@1.0.6`: full MIT section copied verbatim from `Readme.md` in the exact SRI-verified tarball. The full installed README hash is checked as well.
- `qrcode-generator@2.0.4`: MIT text at npm-recorded upstream commit `83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8`; copyright/trademark headers from all seven `dist/` files are also preserved, including the 2011 and 2016 notices. Full installed source-file hashes bind those excerpts.
The other text snapshots were captured from installed exact-name/version packages. Their notice hashes are now fixed in the manifest. Hashes detect changes to the reviewed texts; matching identities alone does not prove every installed file matches its tarball. Use a clean `npm ci` and retain installation/SRI evidence for the actual release.

When dependencies or required notices change, inspect the new exact package source, preserve every applicable copyright/license/NOTICE, review upstream supplemental sources at the package’s recorded commit, and update the provenance deliberately. Do not regenerate hashes merely to silence a failed check. Re-run the behavioral tests and generator, and review every unresolved/native item. Do not copy an old notice bundle to describe a new lock.

Keep this directory and the notice bundle with any distribution containing covered dependency code. Source and asset ownership, buyer modification/rebranding rights and contract acceptance remain UNKNOWN/OPEN in `../RIGHTS-CLEARANCE-REGISTER.md`; collection success would not close those gates.

## Private application modules

The project uses two local aliases. The FIFO queue is in vendor/promise-limit. The Node SQLite interface is in vendor/node-store. Both are pinned by SHA-256 in provenance.json. No registry libsql native driver or platform binary is part of this lock. The official JS packages remain licensed separately. Recheck notices and source origins if you change the lock. The original capturedAt field records historical notice collection. This archive was reconciled on 23 December 2026.

The PostgreSQL packages retain their original notice records. The pg-types and pgpass README licence sections and corresponding file hashes are checked by the generator. See the parent directory for the separately documented font and store-source review.
