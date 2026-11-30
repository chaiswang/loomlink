# MarketMate — Vietnam–Laos Agency & Commerce

React / Express / tRPC / Drizzle starter, adapted from the Sandbox web-db-user template.

MarketMate combines sourcing-agency services with retail and wholesale clothing commerce. Bus, train, flight and hotel services are planned for the future and are not currently bookable.

- `pnpm dev`: development server; honors `PORT` (default 3000).
- `pnpm build` / `pnpm start`: build and serve `dist/index.js` and `dist/public/`.
- `pnpm db:migrate`: apply checked-in migrations. `pnpm db:push`: generate and apply new schema changes.
- `pnpm check` / `pnpm test`: types and application tests.

Start with the Webdev skill's default-template guide. Platform login, storage, payments and service contracts live in its shared references; read the relevant capability before extending its helper.

`server/_core/publicConfig.ts` exposes only named public runtime values. Private keys stay server-side. On Manus-managed hosting, the platform serves `/manus-storage/` assets and the application does not register a second proxy. The cPanel-only bootstrap explicitly opts into the restricted external-host resolver described below.

Platform configuration is readable and editable through `webdev.config`. Default settings are initial values, not enforced constraints. The agent may modify the files, commands and configuration or follow the flexible guide for another stack.

## Install MarketMate as a web app

The connected full-stack site includes a Web App Manifest and install icons. On Android, open it in Chrome and choose **Install app** or **Add to Home screen**. On iPhone/iPad, open it in Safari, tap **Share**, then **Add to Home Screen**. Installation requires a browser-supported secure HTTPS origin with a trusted certificate; the repository change alone does not deploy the site or repair a domain certificate.

The service worker caches only public static assets and a small offline help page. It does not cache API responses, Admin/session pages, customer data, orders, payment reports, transfer slips, uploads, or object-storage responses. Orders, tracking, transfer reports, and Admin continue to require an internet connection. The installed PWA shows a brief MarketMate launch screen while React initializes; normal browser visits skip it. The repository-root `index.html` remains a static demo without the live backend; install the connected full application for real business functions.

The square app icon contains the MarketMate symbol and wordmark. If you already added an older icon to the home screen, remove that shortcut and add it again after the updated full application is deployed.

## Product administration

The `/admin` route uses Manus OAuth and the database-backed `admin` role. Products, localized text and upload metadata persist in managed MySQL; image bytes live in Manus object storage. See [the product admin guide](docs/product-admin.md) for usage, soft-delete/storage limitations and account grants.

`pnpm db:seed` inserts the seven sample products only into an empty product table and never overwrites edits or resurrects deleted rows. `pnpm admin:grant --email <confirmed-existing-account-email>` grants access to exactly one existing OAuth-synced account; no public grant endpoint or first-login admin bootstrap is provided. Run checked-in migrations with `pnpm db:migrate` before starting a new deployment.

Preview and published environments share this database. Database edits are durable, but saving product data or a code checkpoint does not publish the website.

## Orders and manual fulfillment

The full React/Express app supports persistent website orders, customer transfer reports, manual Staff/Admin verification, and sequential fulfillment updates. Admins manage products and account roles; Staff can operate the order queue but cannot manage products or permissions. See [the order workflow guide](docs/order-workflow.md) for the Thai operating guide and API reference.

Product prices are snapshotted and recalculated on the server in LAK. Shipping is quoted separately. A transfer report is **not a confirmed payment**. There is no POS, online payment gateway, external bot, or carrier connection in this workflow.

The repository-root `index.html` is a standalone GitHub Pages demo containing sample catalog/tracking data. It does not run Express, authenticate Admin/Staff, access MySQL, create orders, report transfer slips, or save product/order changes. Use the connected full application for those backend functions. Tests use isolated mocks and must never create test orders in the shared managed database.

After the parent frontend build is ready, set `MARKETMATE_ASSET_ORIGIN` to the actual HTTP(S) origin that can serve the existing `/manus-storage/` sample images, then run `pnpm build:static && python3 scripts/export-static-demo.py --asset-origin "$MARKETMATE_ASSET_ORIGIN"`. The exporter does not guess or persist the origin. The script writes only the root `index.html`; it does not deploy the file.

## cPanel full-stack preparation — not deployed

`pnpm build:cpanel` creates the tracked-ready `production/` Application Manager root with `app.js`, `package.json`, `package-lock.json`, the complete React/PWA output and the production Express backend. Choose Node.js 22.12+ (the current build minimum), set Application Root to this folder and Startup File to `app.js`; enable npm dependencies on the cPanel host. The folder does not contain `.env`, node_modules or the source tree and must live outside every public document root.

See [the Thai cPanel deployment guide](docs/cpanel-deployment.md). Node.js/Passenger availability, supported OAuth redirect/credentials, external MySQL connectivity/data migration and storage access still need confirmation. The cPanel package opts into a public-image-only storage resolver; private payment slips remain behind the existing authorized API. On Manus, the platform-owned storage gateway remains unchanged.

The checked-in `.cpanel.yml` is preparation-only: it echoes a message and does not copy files, build, restart or activate the app. After pulling the repository in cPanel, set Application Root to the repository's `production/` directory, not the repository root; `app.js` and `package.json` are at that folder's root. Pulling source alone does not register/restart Passenger or change the live site. Database migration and cleanup of old public source files require separate planning and approval.
