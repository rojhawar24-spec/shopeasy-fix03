# Disposable buyer browser QA

Run this workflow from the extracted project root. It creates a fresh, exclusive temporary directory, initializes a synthetic SQLite store, starts the imported application in `NODE_ENV=test` on loopback with an operating-system-selected port, runs Chromium, and removes its temporary directory on exit. It does not need a real account, private browser-state file, `.env`, production database, or an existing `.venv`. Synthetic credentials, session cookies, verification/reset tokens, TOTP secrets and recovery codes remain private and must not appear in reports or screenshots.

Use a fresh extracted source copy. Before copying runtime files, the runner refuses an existing `.env`, populated `data`, `.venv` or `public/uploads` directories, and source symlinks. It inspects only path/directory-entry metadata for this guard and never opens private file contents. Empty directories and `.gitkeep` markers are permitted. The installed `node_modules` dependency directory may use a directory alias; runtime source/assets may not. The runner never deletes existing store data. A separate buyer-created `.qa-venv` remains supported.

The buyer runtime is **Python 3.13**, **Playwright 1.62.0** and **Node.js 24.22.2**. Install application dependencies using the shipped lockfile and QA dependencies using the exact pins in `requirements-qa.txt`. Chromium is either Playwright's matching installed build or an explicitly configured executable. Browser versions other than Playwright's matching build can behave differently.

The runner validates the selected `--node` executable and uses it for both the application fixture and Playwright's Python-to-browser driver through the pinned SDK's supported `PLAYWRIGHT_NODEJS_PATH` setting. It verifies the SDK resolver and the executable of the actual running driver subprocess, recording its version/hash and booleans rather than arguments, environment values or credentials. An earlier inherited driver setting is restored when the runner exits, including on failure. The wheel's separate bundled Node is not selected merely because it is present. This selection is not a vulnerability scan of Chromium, the operating system or every bundled tool component; their documented coverage limits still apply.

## Windows PowerShell 5.1 setup

These are the supported setup instructions; **actual Windows execution is NOT TESTED** in the R27 Linux audit environment. Install Python 3.13 and Node.js 24.22.2 first, then open PowerShell 5.1 in the project root:

```powershell
node --version
py -3.13 --version
npm ci
py -3.13 -m venv .qa-venv
& .\.qa-venv\Scripts\python.exe -m pip install -r requirements-qa.txt
& .\.qa-venv\Scripts\python.exe -m playwright install chromium
npm install --prefix .qa-tools --no-save --ignore-scripts axe-core@4.11.0
& .\.qa-venv\Scripts\python.exe .\qa\run-browser-qa.py --node node --axe-path .\.qa-tools\node_modules\axe-core\axe.min.js --output .\qa-output
```

The runner does not discover or read an application `.venv`. The explicit `.qa-venv` above is a buyer-created QA interpreter environment. PowerShell activation is unnecessary, so the commands do not require changing its execution policy. Keep dependency installation separate from runs so failures are attributable to setup or application behavior.

## Linux/macOS setup

Use Python 3.13 and Node.js 24.22.2. Install any operating-system browser libraries required by Playwright on your machine.

```sh
npm ci
python3.13 -m venv .qa-venv
.qa-venv/bin/python -m pip install -r requirements-qa.txt
.qa-venv/bin/python -m playwright install chromium
npm install --prefix .qa-tools --no-save --ignore-scripts axe-core@4.11.0
.qa-venv/bin/python qa/run-browser-qa.py --node node --axe-path .qa-tools/node_modules/axe-core/axe.min.js --output qa-output
```

macOS execution is also NOT TESTED in the R27 Linux audit environment.

## Configuration and narrower checks

`--help` describes the current CLI. All paths can be relative to the command's working directory or absolute. No private or machine-specific `/tmp` paths are prerequisites.

| Option | Purpose |
| --- | --- |
| `--node PATH` | Node.js executable; defaults to `node` on `PATH`. |
| `--app-root PATH` | Optional application root for checking another source copy; defaults to the extracted project root. Only the documented runtime directories are copied. |
| `--browser-executable PATH` | Optional Chromium executable; omit to use Playwright's installed Chromium. |
| `--axe-path PATH` | Explicit path to the pinned axe-core 4.11.0 `axe.min.js` installed above. |
| `--output PATH` | Public, redacted result directory. Use a separate directory for each retained run. |
| `--suite all` | Default complete workflow. Other choices: `auth`, `commerce`, `public`, `manager`, `security`. Required synthetic prerequisites run automatically. |
| `--locales en,ckb,ar,nl,fr,kmr` | Public and authenticated Manager route locale matrix; all six by default, including RTL Badini. Auth, order placement and commerce accessibility run in the first listed locale. CI uses a separate isolated job per locale so those workflows run in all six languages. |
| `--widths 390,768,1440` | Public and Manager viewport-width matrix. |
| `--screenshots` | Optional synthetic, non-sensitive page screenshots. No authentication, TOTP, recovery-code or token-bearing page is captured. |
| `--simulated-email` | Exercise verification/reset using the local intercepted provider. This is a simulation and is never evidence of actual inbox delivery. |
| `--cart-drawer` | Enable the disposable fixture's cart-drawer appearance option and add keyboard/focus-return groups at the requested minimum/maximum widths. The default run covers the ordinary appearance configuration. |

The runner requires Node.js **24.22.2** and the exact Python package pins above. `--output` must name a new directory; the default is a timestamped directory under `qa-output`. Each report records runtime versions, runner/fixture/shared-oracle hashes and a hash of its copied application runtime. `application-runtime-manifest.json` records each copied file's SHA-256. The source-copy allowlist is `src`, `views`, `public` (excluding uploads), `generated` and `package.json`; dependency resolution uses the installed application `node_modules`. Private files are never copied or opened.

For example:

```powershell
& .\.qa-venv\Scripts\python.exe .\qa\run-browser-qa.py --suite security --axe-path .\.qa-tools\node_modules\axe-core\axe.min.js --output .\qa-output-security
& .\.qa-venv\Scripts\python.exe .\qa\run-browser-qa.py --suite all --simulated-email --screenshots --axe-path .\.qa-tools\node_modules\axe-core\axe.min.js --output .\qa-output-all
```

The older `verify-*.py` entry points are thin compatibility wrappers around this runner. They no longer accept or require private session JSON, fixed SQLite files, hardcoded seeded row IDs or `/usr/bin/chromium`. They accept the same CLI options, including a caller-selected `--suite`.

## What a run establishes

The synthetic workflow covers pending customer signup, verified login, logout and password change; Manager password authentication with real computed TOTP enrollment and recovery-code replay rejection; variant selection, cart and COD checkout; owned and unauthorized order access; configured public routes, locales and widths; seller-name preservation in quick preview; and Manager page smoke checks. With email disabled, the runner first authenticates its synthetic Manager and approves the pending customer through the actual ownership-confirmation form with a fresh password. It checks that the original pending password cannot sign in, then continues customer checkout using the new credential. No database shortcut activates the customer. This Manager prerequisite also runs for the offline `commerce` suite. With `--simulated-email`, the intercepted verification link opens a read-only form. The runner enters the original registration password and submits the protected confirmation form before signing in; a GET or mail-scanner visit alone cannot activate the account. When an axe path is supplied, commerce also scans the filled cart, filled checkout, COD success and owned order. The shared `qa/login_oracle.py` no-JavaScript Login check requires HTTP 200, the expected localized heading, the Login form/action, required controls and a nonempty CSRF token. An error page or wrong-language page must fail that oracle.

Accessibility results retain both axe `violations` and `incomplete` items, including affected selectors and visible/ARIA label text. The configured rules include WCAG tags plus best-practice rules, including `label-content-name-mismatch`. A violation fails its scan and the run. Incomplete items remain pending manual disposition and are counted separately. An empty violation list does not resolve incomplete items or certify WCAG conformance. Axe is instrumented through Playwright evaluation. A separate browser context with CSP bypass disabled inserts scripts into the DOM and requires actual browser inline/external script blocking and security-policy violation events.

Logout checks replay the prior session cookies in a fresh browser context to establish server revocation. The security suite separately requires a non-cacheable missing-CSRF registration error with a fresh nonempty token and the intended stale-Login recovery redirect with cleared password and preserved safe destination. The checkout restoration probe dispatches a persisted `pageshow` event; actual browser back/forward cache restoration is **NOT TESTED** by that probe.

The integrated release workflow now runs isolated full browser suites for all six locales in separate jobs, plus English and Badini cart-drawer/simulated-email suites. Each uses 390, 768 and 1440 CSS-pixel widths. The independent browser evidence oracle rejects missing public/Manager route, keyboard, accessibility and commerce/authentication records; actual document language and direction are verified at login, MFA, customer account, cart, checkout and order stages. Its negative-control tests intentionally remove individual records or substitute an incorrect language/direction. Mobile navigation clicks an unobscured real compare control and verifies its action and focus without forcing a covered click; filter drawer behavior is tested separately. CI retains only the redacted JSON report and source fingerprint, not browser storage or screenshots. This is a new gate; do not claim that it passed until its exact commit has completed all jobs successfully.

Failures are reported as failures. A completed route or assertion count is not a claim of 100% application coverage. Historical JSON/screenshots elsewhere in `qa/` remain historical artifacts; they are not proof that the current source ran. Use the new output directory and its run metadata when assessing fresh results.

## Evidence limits

This workflow uses disposable synthetic data and COD. Live inbox delivery, real payment checkout/webhooks/settlement/refunds, production Peppol delivery, provider account ownership, external browsers/devices, full manual contrast review, screen-reader behavior and all WCAG success criteria are **NOT TESTED** by this workflow. Optional intercepted email is explicitly **SIMULATED**, even when verification/reset browser transitions succeed. Application source ownership remains **UNKNOWN**; running QA does not establish ownership or distribution rights.

Do not publish secrets from a debug session, Playwright traces or raw browser storage. The shipped runner intentionally avoids those artifacts. Its temporary fixture is removed after the application exits; an operating-system crash or forced process termination may require ordinary OS temporary-file cleanup.

### Step 5 final audit follow-up
The verified baseline commit `543d3cfb888d4aeac922a5f58a044d5b548e8d14` passed all 12 integrated release jobs ([run 46200889721](https://github.com/rojhawar24-spec/shopeasy-fix03/actions/runs/46200889721)): 1,535 Node tests, 796 E2E checks, 24 performance samples, 96 HTTP load requests, zero failures or automated axe violations. The eight reports still contained 258 axe incomplete rule/page records: 120 contrast, 120 hidden-content, eight aria-prohibited-attr, eight label-content-name-mismatch and two p-as-heading. These are repeated rule records, not 258 confirmed distinct defects. A manual audit and real assistive technology remain outstanding. This follow-up corrects the named collection group and quantity control labels; every locale must demonstrate the named group and real keyboard increment/decrement. No incomplete result is removed or marked manually verified by this patch. A new complete CI run is required for the new commit.

#### Cart drawer focus regression
Commit `9c96092cf4148524bacd9a5492adb7da288a3338` passed 11/12 jobs ([run 46201231040](https://github.com/rojhawar24-spec/shopeasy-fix03/actions/runs/46201231040)). The English 390px cart drawer failed the immediate focus-restoration assertion after Escape. The follow-up explicitly handles cancellation and restores visible-opener focus synchronously after closing; a queued close event cannot repeat restoration. The existing focus assertion is retained and both Escape and keyboard-activated Close are exercised three times each, with an additional assertion that deferred close events cannot steal focus. CI must pass on the follow-up commit before closure. Manual accessibility and live-provider checks remain outstanding.

#### Localized quantity-control accessible names
The verified technical baseline `09159c7f9133150acc668a50ff8817bdb7ec7968` passed all 13 integrated release jobs ([run 46203670499](https://github.com/rojhawar24-spec/shopeasy-fix03/actions/runs/46203670499)). Review of its eight redacted axe reports revealed English quantity control accessible names in Dutch, French, Arabic and Sorani, even though the controls operated correctly. The follow-up adds the missing server copy, preserves Badini and English, requires the exact accessible names for all six locales in the browser, and rejects incomplete quantity-control evidence. It does not assert completion of manual accessibility, live payment or production certification. The verified baseline ZIP remains unchanged; this follow-up needs a new complete CI run and separately verified ZIP.

#### Product-detail arrival rail interaction
The product-detail New in the shop strip used duplicated links with percentage-width animated tracks. Focus removed the animation and hid the duplicate group, so the geometry could change under the pointer. The product detail rail now has one original link per product, bounded card widths, native overflow scrolling, localized keyboard-operable controls and optional automatic single-card scrolling only while visible, overflowing and idle. Hover, focus, manual pause, touch interaction and reduced motion stop automatic scrolling. The home marquee is unchanged. The integrated browser runner verifies six unique product links, bounded nonempty cards, pause, stable focus and actual navigation on each configured viewport and locale. The evidence contract rejects missing checks; the exact candidate must pass CI before public deployment.

#### Continuous product arrival movement (follow-up)
The first single-rail candidate `91365dd` can be static when only two products fit into the viewport. The reported public catalogue has precisely two other eligible products on the T-shirt detail page. The follow-up retains the six-or-fewer original links and creates only visual, keyboard-excluded repeats on motion-enabled browsers, filling the viewport even for two items. A 36px/s rightward native-scroll loop is driven by elapsed frame time and wraps at the identical group boundary. Pointer interaction, focus, manual pause, page visibility and reduced motion stop the animation without changing the geometry under a click. Native manual scrolling and arrow controls remain available. A browser-only two-product response fixture reproduces the short catalogue using the real server-rendered links and assets. Both continuous movement and a repeated link's actual navigation are required evidence at each configured width and locale. The CSS bundle and manifest are corrected using the exact locked CleanCSS output logged by the prior CI, not an approximated minifier. New CI must verify the complete candidate before publishing.

#### Locale-aware product arrival navigation evidence
The exact `8f9d1e2` candidate rebuilt CSS successfully and passed SQLite, PostgreSQL, performance and both English browser jobs ([run 46208154627](https://github.com/rojhawar24-spec/shopeasy-fix03/actions/runs/46208154627)). Six non-English jobs timed out in the new rail regression; packaging did not run. Source inspection identified that the test expected the unqualified product URL although the server redirects non-default language product URLs to the canonical `?lang=` address. The follow-up requires the exact canonical destination and verifies its rendered language and direction for both original and repeated links. The two-product response interceptor now matches the canonical URL and forbids hidden redirects during fixture fetch. Checkpoints identify failures at each interaction. This is a test correction, not a bypass: all movement, pause, original-link and repeat-link assertions are retained. The corrected commit requires successful CI before production deployment.

#### Clean arrival-rail controls and hidden horizontal scrollbar
The `f3367eb` candidate passed both RTL browser jobs (Arabic and Sorani) but four language tags in the new test were incorrectly compared with base locale keys rather than the documented regional/script tags. This follow-up verifies the exact tags rendered by the shared header: en-GB, nl-BE, fr-BE, ar, ckb, kmr-Arab. The product-detail rail's visible horizontal scrollbar is removed only after its interactive controls have been initialized. Native overflow scrolling, touch input, arrow navigation, keyboard focus, pause and continuous rightward movement remain. Controls are visually grouped and keep their original 44px targets. The existing homepage marquee and other scroll containers are untouched. Full browser evidence now requires the hidden scrollbar and real overflow on six- and two-product fixtures, plus a no-JavaScript fallback with its native scrollbar and original links. Exact CI and visual confirmation remain required before release.

## Step 14 — additional end-to-end fulfilment evidence

The complete browser suite now exercises actual Manager forms after the existing pending-order route checks. It checks the customer and Manager views, denies unauthorized and premature status changes, requires explicit cash confirmation, validates the exact persisted state/history through a read-only connection to the disposable fixture, and verifies a single inventory deduction. A separate synthetic order is declined and its reservation released without changing physical stock. Repeated terminal actions are rejected. No production order, real delivery, cash receipt or external provider is used. Axe evidence must retain rule-scope metadata and incomplete findings for manual disposition; zero automated violations is not full WCAG certification.
