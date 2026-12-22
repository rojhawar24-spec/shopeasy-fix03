# ShopEasy source and asset review · 2026-12-22

**Overall status: OPEN.** This record describes the working release. It does not certify ownership, exclusivity, trademark availability or a right to resell the complete package. Historical commits, copies, deployment caches and separately uploaded media have different scopes.

## Store interface

| Area | Source and disposition |
|---|---|
| Submit indicator | Removed the previous implementation credited to Code And Chill, its generated JS and old animation rules. The new front-facing cab in `components/ui/dispatch-mark.tsx` indicates a pending native form submission alongside the localized status and total. |
| Order history | Replaced the old timeline and removed the example dataset. The new list in `components/ui/order-tracking.tsx` renders recorded and upcoming milestones from the store. Its icons come from Lucide. |
| Store stories | The server emits store-specific media controls from the database. Playback uses a measured travel distance and Web Animations in `public/js/app.js`. No demo videos, third-party card or marquee dependency is distributed. |
| Brand and fallbacks | `scripts/store-symbols.mjs` defines all 13 SVGs in `public/assets` using local shape primitives. It includes a shopping-bag monogram, category, product and story fallbacks, a static preview cover, and four sample items under both preview and seed URLs. The prior 13 files were replaced and the unused editorial WebP was removed. |
| Font | Noto Sans Arabic 5.3.0 and the unmodified OFL text are committed. The hashes, source package and copyright are in [the font record](public/fonts/README-FONTS.md). Other text uses system fonts. |
| Store uploads | Outside this source tree. Record the creator, source, permission, scope for advertising and redistribution, and any expiry for each image, video, audio track and logo. Omit unverified uploads from any customer handover. |
| QA materials | Historical screenshots and test fixtures are evidence for internal testing. Do not repurpose them as customer marketing assets. |

The replacement graphics, tracking layout and motion code were authored in this AI-assisted revision without importing marketplace art. These records describe creation, not an assignment. The names and original license listings for earlier components are [Depot](https://dev.21st.dev/@codeandchill/components/depot-order-button) and [Order tracking](https://preview.21st.dev/@javierdev0/components/order-tracking). Both community listings display MIT. They do not establish the terms of a paid extension, unrelated media or an earlier archive. Preserve prior notices and review any past distributions separately.

## Reproduction and review

Use Node 24 from the application root. Run `npm ci`, `npm run build:order-ui`, `npm run licenses:generate` and `node --test test/store-source-review.test.js test/rights-clearance-inventory.test.js`. To regenerate the SVGs and browser notices from reviewed sources, use `node scripts/store-symbols.mjs --write` and `node scripts/store-notices.mjs --write`. Inspect the diff and retain the exact upstream notices. The build rejects unregistered asset files, stale drawing output, selected retired template identifiers, new unreviewed license types and missing browser notices. A source scan cannot establish the origin of arbitrary pasted code.

The PostgreSQL build runs the isolated integration tests first, then prunes optional dependencies and fails if native Node binaries remain under node_modules. The separate local SQLite development path still uses native drivers. Do not ship an installed dependency tree. Preserve the [complete notices](THIRD-PARTY-NOTICES.generated.txt), [rights register](RIGHTS-CLEARANCE-REGISTER.md) and upstream licenses in the handover.
