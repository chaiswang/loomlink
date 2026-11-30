# LoomLink — Vietnam to Laos Fashion

React / Express / tRPC / Drizzle starter, adapted from the Sandbox web-db-user template.

- `pnpm dev`: development server; honors `PORT` (default 3000).
- `pnpm build` / `pnpm start`: build and serve `dist/index.js` and `dist/public/`.
- `pnpm db:migrate`: apply checked-in migrations. `pnpm db:push`: generate and apply new schema changes.
- `pnpm check` / `pnpm test`: types and application tests.

Start with the Webdev skill's default-template guide. Platform login, storage, payments and service contracts live in its shared references; read the relevant capability before extending its helper.

`server/_core/publicConfig.ts` exposes only named public runtime values. Private keys stay server-side. The platform serves managed `/manus-storage/` assets; the application does not register a second proxy.

Platform configuration is readable and editable through `webdev.config`. Default settings are initial values, not enforced constraints. The agent may modify the files, commands and configuration or follow the flexible guide for another stack.

## Product administration

The `/admin` route uses Manus OAuth and the database-backed `admin` role. Products, localized text and upload metadata persist in managed MySQL; image bytes live in Manus object storage. See [the product admin guide](docs/product-admin.md) for usage, soft-delete/storage limitations and account grants.

`pnpm db:seed` inserts the seven sample products only into an empty product table and never overwrites edits or resurrects deleted rows. `pnpm admin:grant --email <confirmed-existing-account-email>` grants access to exactly one existing OAuth-synced account; no public grant endpoint or first-login admin bootstrap is provided. Run checked-in migrations with `pnpm db:migrate` before starting a new deployment.

Preview and published environments share this database. Database edits are durable, but saving product data or a code checkpoint does not publish the website.
