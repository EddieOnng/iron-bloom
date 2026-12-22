# IRON BLOOM

Dark avant-garde storefront — Astro 5 SSR on Cloudflare Workers, D1, R2, PayPal Orders v2.

## Stack
- Astro 5 (SSR) + `@astrojs/cloudflare` adapter → Cloudflare Workers
- Tailwind CSS v4 via `@tailwindcss/vite`
- Cloudflare D1 (SQLite), R2 (images), KV (adapter session)
- PayPal Orders v2 REST + Smart Buttons
- `/admin` and `/api/admin/*` protected by Cloudflare Zero Trust (Access)

## Local dev
```bash
npm install
npm run db:local        # apply schema to local D1
npm run dev             # http://localhost:4321
```

## Deploy to Cloudflare

### 1. Create resources
```bash
npx wrangler d1 create iron-bloom-db
npx wrangler r2 bucket create iron-bloom-images
npx wrangler kv namespace create SESSION
```
Copy the IDs returned by the first and third commands into `wrangler.toml`:
- `database_id` under `[[d1_databases]]`
- `id` under `[[kv_namespaces]]`

### 2. Apply schema
```bash
npx wrangler d1 execute iron-bloom-db --remote --file=./db/schema.sql
```

### 3. Set secrets (never commit these)
```bash
npx wrangler secret put PAYPAL_CLIENT_ID
npx wrangler secret put PAYPAL_CLIENT_SECRET
npx wrangler secret put PAYPAL_WEBHOOK_ID
```
Set `PAYPAL_ENV` in `wrangler.toml` to `sandbox` or `live`.

### 4. Deploy
```bash
npm run deploy
```

Or connect the GitHub repo in Cloudflare Dashboard → Workers & Pages → Create →
Connect to Git, with build command `npm run build` and output directory `dist`.
Bindings (D1/R2/KV) and secrets must be configured in the Dashboard in that case.

## Post-deploy
- Cloudflare Access: add a policy for `/admin/*` and `/api/admin/*`.
- PayPal Developer Dashboard: set the webhook URL to `https://<your-domain>/api/paypal/webhook`,
  subscribe to `PAYMENT.CAPTURE.COMPLETED`, and put the webhook ID into secrets.
- Replace the two Unsplash placeholder images in `db/schema.sql` with R2 URLs.
