# EasyShop editable source · revision 3 · 23 December 2026

This is a technical review copy of the Node.js storefront and Manager. Read RIGHTS-CLEARANCE-REGISTER.md before distribution. It contains no customer database, live uploads, active credentials, subscription or activation requirement. The licence for an individual dependency applies to that dependency.

## Verify and run in a separate local folder

Use Node.js 24.22.2 or newer in the 24.x line with npm 11. Open the extracted EasyShop directory in VS Code. Verify the untouched extraction before installing anything. In PowerShell run

~~~powershell
node scripts/verify-source.mjs
npm ci --include=dev
npm run licenses:generate
npm run check
npm test
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
~~~

Keep the generated value private and enter it for MFA_ENCRYPTION_KEY in the local .env. Set MANAGER_EMAIL and a unique MANAGER_PASSWORD of at least 20 random characters. Preserve the MFA key for future logins. Use an empty local database for the first start. Keep demo seeding off. Then run

~~~powershell
npm start
~~~

Open http://localhost:3000 and use /login for the initial manager. Complete MFA enrollment and keep recovery codes private. Clear the bootstrap email and password after verifying access. Configure your identity, policies, taxes, shipping, currency and payment options using your own information. Validate configuration and payment processing separately before enabling sales.

## Editing

Run `npm run build:order-ui` after changing TSX and `npm run build:design-css` after changing design layers. Node renders the files in views. After editing views run `node scripts/compile-views.mjs` to update the generated snapshot before tests. The bundled view snapshot is for the alternate worker runtime and should be regenerated before any worker deployment. The package targets local persistent Node. It contains PostgreSQL source for review, with no default project. It excludes the original hosting configuration, developer CI, historic demos, screenshots, and seller data. Use a separate production deployment plan with HTTPS, a protected environment, tested backups and appropriate persistence. The included database backup tools target the SQLite/libSQL path only.

Installed packages are fetched from the locked sources by npm. Preserve third-party/, THIRD-PARTY-NOTICES.generated.txt, public/open-source.txt and public/fonts/ with the code. Never send an installed working directory to another person.

## Local storage and updates

The install is locked to the two private npm overrides in vendor/. The local database uses the SQLite engine supplied by Node itself. No additional native npm binaries should be present. Keep package.json, package-lock.json and both vendor folders together. Use npm ci from this directory. Do not copy node_modules or substitute another package manager that ignores the overrides. Test a new driver or Node version in isolation. Never install against a live database as a test.

This driver supports the shop's standard SQLite files. It does not implement a local encrypted/replicated libSQL engine. Remote access continues through the upstream JS client. Local backup encryption uses a separate BACKUP_ENCRYPTION_KEY. Protect this key and your MFA key independently of backups. Restore only to a new empty isolated destination. The included test uses disposable files and does not connect to a hosted database.
