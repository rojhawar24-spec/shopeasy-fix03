# EasyShop checkout components

Run commands from `source/`, the Express application's root, using Node 24 and npm.

```sh
npm ci --include=dev
npm run build:order-ui
npm run build:cloudflare
npm test
```

The order UI uses server-rendered React and TypeScript. The shadcn aliases in `components.json` and `tsconfig.json` map `@/components/ui` to `components/ui/` and `@/lib/utils` to `lib/utils.ts`. This keeps reusable components in one predictable location for the CLI. The store supplies the order history and does not ship a tracker demo.

The styles start in `styles/order-ui.css`. The build compiles prefixed Tailwind v4 utilities into the end of `public/css/customer-11d.css`. Keep hand-written storefront rules above the generated marker. The CSS has no global reset. Commit the generated JavaScript under `generated/order-ui/` and the compiled stylesheet. After changing EJS, rebuild the template bundle. Express renders the live tracker on the guest, customer and lookup pages. The POST form owns validation, amount, idempotency key and submission. Only the server can confirm receipt. The checkout cab uses local drawing code. Order and story icons use Lucide with notices in `public/open-source.txt`.

## Starting a separate project

In a fresh React app, install TypeScript, React types and Tailwind with `npm install -D typescript @types/react @types/react-dom tailwindcss`. Configure the app's Tailwind integration and the `@/*` alias, then run `npx shadcn@latest init`. Install `lucide-react clsx tailwind-merge` using npm. This project already has that configuration and uses its own Tailwind build for EJS. Running init again may overwrite the project settings.

## Card availability

Use Manager → Store settings → Payments. Choosing cash only removes the card option. Choosing cash and card requires a configured Mollie merchant, an eligible country and currency, the hosted deployment and live merchant approvals and the private provider configuration. Checkout verifies the amount with the [Mollie methods endpoint](https://docs.mollie.com/reference/list-methods). A new payment checks availability again before stock reservation. Existing payment retries keep their original plan. A local fixture or preview cannot establish live settlement.
