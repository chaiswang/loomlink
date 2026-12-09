# MarketMate — TODO

## Brand, navigation, and responsive experience

- [x] Build a full-stack, responsive e-commerce and B2B sourcing agency website for a clean placeholder brand, LoomLink, for a Vietnam-to-Laos Clothing Sourcing Agency combined with a Wholesale & Retail Online Clothing Store.
- [x] Use a Lazada-inspired clean white and light-gray (`#F5F5F5`) interface with vibrant orange (`#F57224`) and deep navy/indigo (`#0F146D`) accents for primary CTAs, badges, and price highlights.
- [x] Make the site mobile-first and responsive on mobile and desktop, with app-like behavior, sticky bottom/top CTAs, and clear product grids.
- [x] The top navigation must provide the brand logo, clothing-product search, the prominent four-language switcher, quick jump to Order & Parcel Tracking, cart drawer icon with item counter, and a direct WhatsApp button.
- [x] The hero banner must highlight both “Direct Clothing Sourcing from Vietnam to Laos” and “Shop Ready-to-Ship Wholesale & Retail Fashion.”
- [x] Provide a sticky floating WhatsApp button at the bottom-right across all pages, and a clean footer with quick links to Packages, Clothing Catalog, Shipping Terms, and Order Tracking, plus a duplicate four-language selector box.

## Four-language interface and translations

- [x] Place a clearly visible and easy-to-tap language-switcher box/selector in the top header bar, visible on both desktop and mobile without being hidden inside a hamburger menu, and also in the footer.
- [x] Support Lao (`ລາວ`), Thai (`ไทย`), English (`EN`), and Vietnamese (`Tiếng Việt`); Lao is the default language on site opening.
- [x] Include a complete built-in `i18n` translation dictionary for all four languages. Selecting a language must immediately translate every headline, menu item, agency package description, product title, tiered-pricing label, shipping-rate note, parcel-tracking status, cart drawer, and WhatsApp checkout message.

## Vietnam sourcing agency packages

- [x] Display three clean, high-converting package pricing cards with inclusions and exclusions:
  - Package 1: Vietnam Wholesale Clothing Market Tour — 6,900 THB. Guided tour of top wholesale & budget clothing markets in Vietnam; professional local interpreter/translator included at no extra cost; accommodation/hotel and flight tickets are NOT included.
  - Package 2: Direct Supplier Contact List (15 Wholesale Shops) — 6,900 THB. Instant access to 15 vetted, direct wholesale clothing suppliers in Vietnam (no need to travel to Vietnam); direct contact details plus initial translation/coordination support.
  - Package 3: Full-Service Clothing Factory & OEM Brand Creation Tour — 16,900 THB. Guided visit to end-to-end garment manufacturing factories in Vietnam to produce and launch your own clothing brand; professional interpreter/translator included at no extra cost; accommodation/hotel and flight tickets are NOT included.
- [ ] Each package card must include a “Book via WhatsApp” button that opens WhatsApp with a pre-filled message in the currently selected language, specifying the package name and price in THB.

## Package Finder

- [x] Add a simple, mobile-friendly Package Finder before the package cards. Let visitors choose among three goals: contact suppliers without traveling, visit a Vietnam market to choose and handle products in person, or explore fabrics and factories for their own brand. After a choice, show one best-fit package, a short reason for the recommendation, and a link to that package's details. Keep all quiz UI translated in Lao, Thai, English, and Vietnamese.

## Product Admin, Database, and Image Uploads

- [x] Connect the existing Express backend to the approved Manus Managed MySQL database and add a persistent product table for localized names/descriptions, category, LAK price tiers, image path, visibility, and timestamps; preserve the existing demo catalog until the database is provisioned and populated.
- [x] Add server-authorized Admin APIs to list, create, update, and soft-delete product records. Public visitors may read only published products; only authenticated users with the admin role may mutate records or upload product images.
- [x] Accept only validated JPEG, PNG, and WebP product image uploads up to 5 MiB, store image bytes in durable Manus object storage, and save only the stable `/manus-storage/...` address with product metadata in MySQL. Never expose storage credentials or presigned URLs to the browser.
- [x] Add an Admin product form that supports image preview/upload and product details, and make the public catalog consume database products while retaining the current sample catalog as a no-database fallback.
- [x] Verify migrations, auth failures/permissions, upload limits and file types, CRUD validation, catalog fallback, and frontend integration using automatic tests, code checks and Preview HTTP requests. Do not publish the website as part of this task.
- [x] Complete the read-only integration/security validation agent review and address confirmed blocking findings. The identified concurrent sparse-PATCH invariant is protected by a transaction and `SELECT FOR UPDATE`, with regression tests for both write orders.
- [ ] Confirm the exact real Manus account with the owner, have that account sign in, grant its database-backed admin role, and verify successful create/edit/upload/soft-delete in a real Admin session. No account has been fabricated or promoted automatically; the owner's requested email is pending.

## Clothing catalog and tiered pricing

- [x] Populate the clothing catalog with 6–8 realistic sample fashion items and placeholder fashion product images so the store is immediately testable.
- [x] Include category filters such as All, Men, Women, Streetwear, and Best Sellers.
- [x] On every product card and product detail modal, clearly display Retail Price (1–2 pcs) and Wholesale Tier Prices (3+ pcs, 5+ pcs, and 10+ pcs), in LAK per piece, with each higher quantity tier progressively lower.
- [x] Provide a real-time quantity selector and price calculator on each product card/cart that automatically switches to the wholesale unit price when a customer selects 3, 5, or 10+ pieces.

## Cart and WhatsApp checkout

- [x] Customers can add multiple clothing items and quantities to a cart.
- [x] Clicking “Order via WhatsApp” generates a clean itemized order summary in the currently selected language, listing product names, quantities, applied retail/wholesale unit prices in LAK, product subtotal in LAK, and the note “+ Separate Vietnam–Laos shipping fee calculated by weight”.
- [ ] Redirect to `https://wa.me/[YOUR_WHATSAPP_NUMBER]` with the checkout text pre-filled; use a clearly identified configurable placeholder phone number until the business number is supplied.

## Cross-border shipping information and estimator

- [x] Provide a dedicated shipping information card explaining that shipping is billed separately from product prices based on parcel weight and item quantity.
- [x] Clearly highlight the standard base rate: Under 50 kg = 500,000 VND, with the note/badge “Quoted in VND — Payable in Lao Kip (LAK)”. Actual payment is settled in Lao Kip (LAK) at the daily exchange rate.
- [x] Provide an interactive shipping estimator where users can enter estimated weight (kg) or garment count to see the estimated shipping tier in VND before chatting on WhatsApp.

## Order and parcel tracking

- [x] Provide a dedicated Order & Parcel Tracking module where a customer can enter a Tracking ID / Order Code and look up shipment progress. Include immediately testable sample records for `VNLA-1001`, `VNLA-1002`, and `VNLA-1003`.
- [x] Show a translated, visual four-step shipment timeline: (1) Order Confirmed & Sourced in Vietnam; (2) Packed & Weighed for Cross-Border Transit; (3) In Transit (Vietnam to Laos); (4) Arrived at Hub / Ready for Delivery in Laos.
- [x] Show Tracking ID, origin/destination route (Vietnam → Laos), weight/parcel summary, estimated shipping-rate reference in VND (payable in LAK), and a “Track on WhatsApp” button for direct help.

## Currency separation and functional completeness

- [x] Keep service and item currencies strictly separate, with no automatic conversion: Agency Packages are displayed in THB (บาท); Clothing Products are displayed in LAK (ກີບ) per piece; Cross-Border Shipping is displayed in VND (₫) with a clear note that actual payment is settled in Lao Kip (LAK) at the daily exchange rate.
- [ ] Ensure all interactive elements work seamlessly out of the box: four-language switcher, quantity tier pricing, cart summary, shipping estimator, parcel tracking lookup, and WhatsApp pre-filled links.
- [x] Add the product Admin dashboard in this phase while keeping its APIs protected by actual account roles.

## Delivery status

Managed MySQL is enabled with the user's explicit approval. The existing users migration and additive products/productImages migration were applied to an empty database, and the seven localized sample products were inserted once. A repeated seed skipped without overwriting data. Product changes persist across server restarts. Public catalog reads use MySQL; configured-DB failures return an error rather than silently substituting samples. The static demo fallback remains for environments without a database.

The `/admin` UI, server-authorized CRUD and durable image-storage integration are implemented. TypeScript, unit tests and production build passed. Preview HTTP checks confirmed database readiness, both page routes, seven localized products and a stable image response. Unauthenticated list/create/update/delete/upload and an invalid Bearer token all returned 401. Unit-only identity doubles verified non-admin 403, CSRF enforcement and the upload parser size limit; no Preview authentication bypass exists. Successful runtime upload and CRUD in a real admin session remain pending the exact authorized account's first login and role grant.

The remaining unchecked WhatsApp clauses require the actual business phone number. All translated message generation and copyable preview behavior are ready; real send is intentionally disabled rather than using an invented recipient. Configure `VITE_WHATSAPP_NUMBER` to activate prefilled direct links, package booking, and checkout. Rates for 50 kg and above need a custom quote, and tracking/catalog data are explicitly demos. No Shopify integration was selected. Publication is not enabled automatically.

## Customer orders, payment confirmation, and manual fulfillment

- [x] Add a public storefront checkout that creates persistent orders in Managed MySQL. Require customer name, contact, and delivery details; recalculate totals server-side from published product prices and quantities; preserve immutable localized item/price snapshots; never trust client totals. Create a hard-to-guess order reference for customer lookup and return no private customer details from public status APIs.
- [x] Let a customer report a bank transfer against the order reference. Keep this separate from payment confirmation: only an authorized Staff/Admin may mark the transfer verified or rejected. No online payment gateway, POS, external bot, or carrier integration is included in this phase.
- [x] Add order records and append-only status events with timestamp, actor, old/new state, and optional note. Keep product subtotal in LAK and shipping as a separately entered amount; do not invent exchange rates or customer payment instructions.
- [x] Add localized customer order tracking and an Admin/Staff order queue. Staff may review transfer reports and manually advance fulfillment, but cannot edit products or grant/revoke roles. Admin may manage products, orders, and Staff access for already-synced Manus accounts; do not permit demoting the last Admin.
- [x] Support the manual fulfillment sequence: supplier order placed → in transit from Vietnam → halfway → arrived in Laos → arrived at Laos warehouse → local delivery → delivered successfully. Require verified payment before supplier-ordering and show the timestamped progress to the customer without exposing name, phone, address, or staff-only notes.
- [x] Show an order-sales summary using only verified product payments, separately from any manually entered shipping amount. Translate new customer/Admin/Staff strings in Lao, Thai, English, and Vietnamese.
- [x] Use an additive, reviewed migration; preserve existing products/users; test server repricing, role/CSRF controls, public lookup privacy, transition invariants, event history, and duplicate submissions without writing test orders to the shared managed database. Keep the GitHub Pages `index.html` explicitly static; do not claim the backend is available there or publish the full app as part of this task.

### Order workflow delivery evidence — 30 November 2026

The full app now uses `shared/orders.ts` contracts, validated public order APIs, server-side repricing, immutable item snapshots, private transfer reports, a seven-step manual fulfillment workflow, and a responsive four-language Orders-first Admin/Staff workspace. Only Admin can reach product and account-role APIs. Public responses whitelist status/totals/timestamps and exclude customer details, reports, actors and internal notes. Role/state mutations revalidate actors and serialize under transaction locks; the last Admin cannot be demoted.

`pnpm check`, `pnpm test` (14 files / 77 tests), `pnpm build`, and `git diff --check` passed. Mock-only regressions cover canonical duplicate creates, Drizzle-wrapped duplicate-key errors, all seven fulfillment steps, concurrent same-step advances, verified-only product sales projection, shipping separation, privacy, last-Admin protection, headers/roles, and retry preservation for network/408/429/5xx or malformed HTTP-200 receipts. Transfer-report failures reconcile with a GET rather than automatically resending a mutation.

Reviewed additive migration `0002_manual_orders` was applied successfully; the migration journal has three entries. Existing data counts remained one Admin user, seven products and zero productImages. New InnoDB orders/orderItems/orderEvents tables, unique reference/idempotency keys and snapshot/event foreign keys were confirmed. All three order tables remain empty: no test order, payment report or role grant was written to the shared MySQL database.

Live read-only repository queries returned an empty queue and zero product-sales/shipping totals. Preview HTTP checks returned 200 for `/`, `/admin`, route manifest and health; unknown valid order reference returned 404; absent/invalid sessions returned 401 for protected APIs; missing public CSRF header returned 403 and invalid order input returned 400. The read-only integration/security review was completed and its payment-report retry finding was addressed.

Creating an order, reviewing a transfer and advancing delivery in real customer/Staff sessions have intentionally not been exercised against the shared database. The existing public burst limiter is bounded and per process, not a distributed bot-defense service. The root GitHub Pages `index.html` and dependencies are unchanged; `publishing.auto_publish` remains false and no publication was requested. Usage and API details are documented in `docs/order-workflow.md`.

## Reported one-time Admin error — investigation, 30 November 2026

- [x] Check current Preview health, rendered Admin login state, browser console, and the requested existing account's role without creating orders, editing products, or changing roles. Health is HTTP 200 with database ready; `/admin` renders its normal logged-out UI without a JavaScript error in the inspection browser. Protected read endpoints correctly return 401 without a session. A read-only SELECT confirms `inthachone@gmail.com` remains `admin`.
- [x] Correct a confirmed read-recovery defect: Drizzle wraps mysql2 connection errors in `DrizzleQueryError.cause`, but the old `retryRead` checked only the outer error code. Follow bounded/cycle-safe cause chains, still retry only one read and never a write. Mock-only regression tests reproduce the wrapped-error failure before the fix; non-connection errors, repeated failures, cycles and overly deep wrappers are covered.
- [ ] Identify or reproduce the exact error previously seen by the user in a real authenticated Admin session. The inspection browser is not logged in; no authentication bypass or fabricated account is used. Current health and a retry fix do not prove that the historical error has been identified or cannot recur. A screenshot/exact message and the tab/action/time, or an authorized real-session exercise, are still needed.

The server log contains development-time restarts and older build/HMR failures that recovered, not evidence tying the user's one-time error to a particular cause. A current read-only database check now sees one existing order, unlike the empty-table snapshot recorded at initial delivery above; no order was created or changed by this investigation. The standalone GitHub Pages `index.html` is untouched and auto-publication remains disabled.

After the narrow fix, `pnpm check`, all 15 test files / 93 tests (including 16 new database-free retry regressions), `pnpm build`, and `git diff --check` passed. A read-only call through the real order repository returned one queue row, valid created/updated dates, one total order and zero verified product-sales/shipping totals. The independent read-only reviewer confirmed the wrapped-error retry defect and found no concrete initial-load crash in the reviewed Admin/Orders render paths. Neither result identifies the historical user error; authenticated browser verification remains pending.

## Order pop-ups, automatic payment context, and transfer slips

- [x] After successful order creation, show a receipt pop-up with order number, immutable item/price summary, totals, separate shipping, payment/delivery status and timestamps; prominently ask customers to screenshot/save their order number, with copy and tracking actions. Never show success before a valid server receipt or create duplicate orders on retries.
- [x] After the customer successfully reports a transfer, show a confirmation pop-up with the same order context and clearly say report received / awaiting manual verification, not payment verified. Preserve reconciliation on uncertain failures without automatic mutation resends.
- [x] Auto-fill the order number and available order/delivery context, not request the customer's name/contact/address again. Default the product amount and transfer timestamp while allowing correction to actual transfer details; optional bank transaction ID must not be fabricated from the order number. No customer login or email requirement is introduced.
- [x] Add a JPEG/PNG/WebP slip image chooser with preview and a 5 MiB limit. Validate bytes server-side, store only in private durable object storage, associate metadata with the existing order/payment-report JSON, and allow only authorized Admin/Staff to view the slip through a no-store private download endpoint. Public status responses must not expose slip bytes, keys, URLs, customer PII or staff notes.
- [x] Keep Lao/Thai/English/Vietnamese UI, Admin manual verification and existing seven-step fulfillment intact. Validate with mocks/read-only requests and an independent read-only integration review; do not create real test orders/slips, change roles, alter the standalone GitHub Pages index, or publish the site.

### Receipt and slip evidence — 30 November 2026

Reusable `OrderReceipt` renders server-confirmed snapshot items, separate totals/shipping, reference, states/timestamps, save warning and private share/copy/tracking actions. Checkout preserves the canonical key/payload on ambiguous failures. `OrderTracking` uses per-reference session-only/in-memory delivery context, editable one-time amount/time defaults, optional actual bank ID, preview/removal and required valid slip; successful report or read reconciliation opens the report-received receipt. Public responses and receipt/share text exclude customer contact/address and all payment/slip data. Missing local delivery context is explained without requesting reentry or fetching PII through public APIs.

Backend checks order existence/state before decode/upload and transactionally rechecks before persisting metadata only in existing paymentReport JSON. Sharp validates full image bytes/pixel bounds and strips metadata. AES-256-GCM encrypts new `private/payment-slips/*.bin` objects with project/domain-separated HKDF and order-bound AAD. The role-protected download internally reads a 300-second signed ciphertext URL, decrypts and returns image bytes with private/no-store/nosniff; Admin uses a revocable in-memory blob URL, never a stored/signed image URL. No DDL, gateway-mode or auth-role change is needed.

`pnpm check`, all 18 files / 120 mock-only tests, production build and `git diff --check` passed. After test-only formatting, the affected 23 tests passed again. Checks cover snapshot envelope validation, session/context privacy, receipt text, image validation/encryption/tamper/order binding, preflight/race revalidation, auth/CSRF/body limits, binary Admin download and existing order/payment/fulfillment regressions. Preview health/database and page-route manifest returned 200; absent/invalid sessions returned 401 for the slip endpoint; invalid customer report reference and missing CSRF returned 400/403 before mutation. Current read-only counts remain 1 user, 7 products, 1 existing order and 5 order events, matching the pre-feature snapshot.

No real order, report, slip upload, role change or browser-session end-to-end exercise was performed. Real storage upload/decrypted viewing remains unexercised; mocked integration and a read-only presign readiness check do not prove a live file round-trip. Upload success followed by DB failure may leave an orphaned encrypted object because runtime storage has no deletion API. Rotation of `MANUS_JWT_SECRET` or `MANUS_PROJECT_ID` requires migration/re-encryption of existing slips. Standalone GitHub Pages index, dependencies and `publishing.auto_publish:false` are unchanged; no publication was requested.

The independent read-only reviewer found no confirmed security blocker and traced the receipt → tracking/payment form → report receipt and protected slip viewer end to end in source. A conditional P3 checkout defect was identified: failed session cleanup after success could reuse the consumed key for a later identical order. The helper now invalidates discarded keys in page memory before best-effort cleanup, and both loading/reusing pending requests ignore them. New regressions cover failed removal followed by an identical new order and late cleanup preserving a newer pending request; uncertain create failures still retain their original key and payload. This memory fallback is intentionally not a persistence guarantee across a full page reload while browser storage is malfunctioning.

After the narrow P3 fix, `pnpm check`, the complete 18-file / 122-test suite and production build passed again. Build retains only the existing non-module platform-config script and large-chunk warnings. All five new customer receipt/slip outcomes are complete at code/mock/read-only verification level; the real-session/file-round-trip limitation above remains explicit.

## Direct transfer-report button and manual slip rejection

- [x] The successful order pop-up must have a prominent «แจ้งการโอนเงิน» button that opens the existing order-bound image report form directly. Do not require order/delivery reentry, send a report before image selection/confirmation, or offer reporting when already reported/verified or an uncertain report awaits reconciliation.
- [x] Staff/Admin must see the uploaded image privately, check actual funds and authenticity/readability manually, confirm payment before advancing existing delivery states, or reject the report themselves and let the customer upload a new image against the same order. Rejection cancels the report, not the order; internal reasons/notes remain private and malformed files still fail technical validation.
- [x] Show the customer a clear rejected-slip/upload-again notice and action in tracking and an open receipt; refresh pending-review status by read-only GET every 15 seconds while visible, stopping when verified/rejected. Reset editable amount/time defaults on resubmission, preserve delivery context, no automatic mutation retries, customer login, external notification or auto fraud detection. Keep all four languages, existing role/payment/fulfillment constraints, no real DB/storage test writes, and no publication.

### Follow-up verification — 30 November 2026

Checkout's explicit report CTA preserves the order reference and in-memory/session delivery context through Home into the report form and focuses the image input. Tracking and open receipts show the generic same-order upload-again notice on rejection without leaking internal staff reasons. Pending-review polling uses read-only GET every 15 seconds with background polling disabled and stops for unpaid/verified/rejected states. Report-field cleanup resets the defaults reference so resubmission gets editable fresh amount/time defaults; customer context remains intact. Existing binary private slip viewing and manual payment/fulfillment backend are unchanged.

`pnpm check`, all 18 files / 125 tests, production build, Prettier and `git diff --check` passed. New mocked/SSR regressions cover direct CTA visibility for all payment states, rejected receipt content without pending/verified claims, interval stop conditions, four-language customer/Admin strings and existing retry/encryption/auth/state regressions. Read-only HTTP returned 200 for health/database and the page manifest and 401 for the unauthenticated slip endpoint. The focused independent read-only review confirmed checkout-to-upload wiring, rejected-to-reported transitions, private image access and verified-only fulfillment, with no confirmed blocker or recommended fix.

No browser or real customer/Staff session, actual slip upload/view, database write, migration, role change or publication was performed. The live file-round-trip limitation documented above remains. The standalone GitHub Pages index and dependencies are untouched; `publishing.auto_publish` stays false. Customer notification here means an in-website status message, not email, push or external messaging.

## รีแบรนด์ MarketMate — 30 พฤศจิกายน 2026

- [x] เปลี่ยนชื่อที่ผู้ใช้เห็นเป็น MarketMate ออกแบบชื่อ ฟอนต์ โลโก้ และสีใหม่ให้เหมาะกับเอเจนซี่และการขายสินค้า และรองรับการขยายไปบริการเดินทางโดยไม่ใส่เครื่องหมายจดทะเบียนที่ไม่มีข้อมูลยืนยัน
- [x] คงจุดประสงค์เดิม Agency และขายของ พร้อมตะกร้า ออร์เดอร์ แจ้งโอน/อัปโหลดสลิป ติดตามสถานะ และสิทธิ์ Admin/Staff เดิมโดยไม่เปลี่ยนฐานข้อมูลหรือรหัสออร์เดอร์
- [x] แสดงเป้าหมายอนาคตทั้งจองตั๋วรถบัส รถไฟ เครื่องบิน และโรงแรม เป็นหมวดบริการที่เตรียมพัฒนาอย่างชัดเจน ไม่สร้างภาพว่ารับจองหรือรับชำระได้แล้ว และมีข้อความครบลาว ไทย อังกฤษ เวียดนาม
- [x] อัปเดต metadata เอกสาร และ HTML demo ที่อัปโหลดไปโฮสต์ได้ให้เป็นชื่อ MarketMate โดยยังเตือนข้อจำกัด Backend ของ static HTML
- [x] ตรวจ types/tests/build และบันทึกการแก้โค้ดขึ้น GitHub เดิมตามคำสั่ง โดยไม่เปลี่ยนชื่อ repository ไม่ตั้งค่าโดเมน/SSL และไม่สั่ง Publish

หลักฐาน HTML demo: สร้าง `index.html` แบบไฟล์เดียว โดยฝังโลโก้ MarketMate รูปตัวอย่าง 8 รายการและฟอนต์ 10 ไฟล์ไว้ภายใน; คำขอเขียนข้อมูลใน static demo ถูกปฏิเสธด้วย HTTP 503 และ Admin แสดงคำอธิบายว่าไม่มี Backend. ซิงก์ snapshot เดียวกันให้ Android WebView; หมวดเดินทางยังแสดงเป็นแผนในอนาคตเท่านั้น. `pnpm check`, 129 tests, production build และ `git diff --check` ผ่าน.

สถานะ GitHub: commit `72f5110b5bb1106f417ef3554b9f6b08f776962a` ถูก push ไปยัง `origin/main` ของ `chaiswang/loomlink` และบันทึกเป็น checkpoint. ไม่มีการเปลี่ยนชื่อ repository, DNS/SSL หรือ Publish.

## MarketMate Web App / PWA — 30 พฤศจิกายน 2026

- [x] เพิ่ม Web App Manifest สำหรับ MarketMate ด้วยชื่อ/ชื่อสั้น ไอคอน 192×192, 512×512 และ maskable, สีแบรนด์, start URL และ standalone display; เพิ่ม metadata/ไอคอนสำหรับ Add to Home Screen บน iOS
- [x] ลงทะเบียน root-scoped Service Worker เฉพาะ production build; ให้เบราว์เซอร์เพิ่ม MarketMate บนหน้าจอหลักได้โดยไม่ต้องเผยแพร่ผ่าน app store และแสดงหน้าแจ้งการเชื่อมต่อเมื่อ offline
- [x] แคชได้เฉพาะไฟล์สาธารณะที่ versioned และ offline help; ห้าม cache API, HTML/session responses, Admin/customer account, PII, orders, payment reports, slips หรือ uploads; ระบุว่าการทำรายการและ Backend ต้องออนไลน์
- [x] ตรวจ types/tests/build, manifest, icons, worker/offline response ด้วย Preview HTTP แบบอ่านอย่างเดียว; push โค้ดขึ้น GitHub เดิม โดยไม่สร้าง APK, Publish, เปลี่ยน DNS/SSL หรือเขียนฐานข้อมูล

ข้อจำกัด deployment: การเพิ่มไอคอนจากเบราว์เซอร์ต้องเปิดเว็บผ่าน HTTPS ที่มีใบรับรองเชื่อถือได้; source PWA ยังไม่เปลี่ยน live domain เอง. `index.html` ที่ root เป็น static demo ไม่มี Backend และไม่ใช่ PWA ของแอปเต็ม.

หลักฐาน: manifest และไอคอน 3 ขนาดตอบ HTTP 200; `service-worker.js` และ offline page ตอบ 200. `pnpm check`, 132 tests, build, JSON validation, worker syntax validation และ `git diff --check` ผ่าน. Source regression tests ยืนยัน standalone manifest, prod-only registration และการแยก API/storage/navigation ออกจาก cache.

สถานะส่งมอบ PWA: commit `cca905ac1f1b7d0b0c0fccffce9051923147cb63` ถูก push ไปยัง `origin/main` และบันทึกเป็น checkpoint. ไม่ได้ publish เว็บไซต์ เปลี่ยน DNS/SSL หรือสร้าง APK.

### ปรับภาพไอคอนเต็มแบรนด์ — 30 พฤศจิกายน 2026

- [x] รักษาสัญลักษณ์ MarketMate m เดิมที่ผู้ใช้ชอบ แต่ขยายให้เด่นในกรอบ app icon เติมสี teal/orange และใส่ wordmark “MarketMate” ในภาพไอคอน
- [x] สร้าง raster sizes สำหรับ Android/iOS PWA รวม maskable-safe icon; เปลี่ยน manifest/apple-touch icon references และอัปเดต Service Worker cache version/explicit allowlist
- [x] ตรวจภาพ final หนึ่งครั้ง, manifest paths/MIME, checks/build และ push asset/source changes ขึ้น GitHub เดิม; ไม่ Publish, สร้าง APK หรือเปลี่ยน DNS/SSL

หลัง deploy เว็บตัวเต็มแล้ว ผู้ที่เพิ่มไอคอนเดิมไว้แล้วอาจต้องลบและเพิ่มใหม่เพื่อเห็น artwork ล่าสุด.

หลักฐานไอคอน: ตรวจภาพ standard และ maskable แล้วว่าสัญลักษณ์เดิมและชื่อ MarketMate ครบ. สคริปต์แปลง WebP ต้นฉบับเป็น PNG ก่อนฝังใน SVG เพื่อให้ renderer แสดงโลโก้ได้จริง; สร้าง PNG 180/192/512 และ maskable 512 พร้อม alias สำหรับ URLs เดิมโดยคง favicon เดิม. Build ผ่าน; HTTP แบบอ่านอย่างเดียวคืน 200 และ MIME/ขนาด PNG ถูกต้องสำหรับ manifest, worker v2, offline page และไอคอนใหม่. ไม่มีการแก้ฐานข้อมูลหรือทดสอบติดตั้งบนโทรศัพท์จริง.

ก่อนส่งมอบ `pnpm check`, 20 test files / 132 tests, production build, Prettier, syntax validation และ `git diff --check` ผ่าน. ผู้ตรวจทานอิสระยืนยันการเชื่อม Android/iOS, safe area และ cache safety; ข้อพบเรื่องแผนเดิมถูกแทนที่ได้รับการแก้โดยรักษาแผนเดิมทั้งหมดและต่อท้ายแผนไอคอนใหม่. ตรวจแล้ว `publishing.auto_publish:false`; ส่งชุดแก้ไขไป `origin/main` โดยไม่สั่ง Publish.

## PWA launch splash — 30 พฤศจิกายน 2026

- [x] เมื่อเปิด MarketMate จากไอคอน PWA บน Android/iOS ให้เห็นโลโก้และชื่อ MarketMate บน launch screen ที่ดูสง่างามในสีแบรนด์ประมาณ 1–2 วินาทีระหว่างที่ React เริ่มทำงาน
- [x] แสดงเฉพาะ standalone PWA ไม่แสดงเมื่อเข้าชมผ่าน browser ปกติ; ไม่ซ่อนเนื้อหาแอปก่อน first render, มี fallback ปิด splash เมื่อ startup ขัดข้อง และเคารพ `prefers-reduced-motion`

หลักฐาน: `pnpm check`, production build และ 133 tests ผ่าน; regression ยืนยัน standalone gates, minimum 1.45 วินาที, app-ready signal, safety timeout และ reduced-motion styles. ยังไม่ได้ทดสอบติดตั้งเปิดแอปบนโทรศัพท์จริง.

## เตรียม cPanel สำหรับ PWA และ Backend — 30 พฤศจิกายน 2026

- [x] เตรียมแพ็กเกจ build สำหรับ PWA แอปตัวเต็มพร้อม Express/tRPC Backend; แยก production static serving จาก dev-only Vite imports พร้อม startup สำหรับ Passenger, lockfile และ dependency policy โดยไม่บรรจุ source tree, credentials หรือ node_modules และไม่คัดลอก root HTML demo ไปเป็นแอปจริง
- [x] ปิด `.cpanel.yml` ที่คัดลอก repository root เข้า public_html ให้เป็น preparation-only no-op และเตรียมคู่มือตั้งค่า private app root, public assets, Node.js, MySQL, Manus OAuth/Storage และการเก็บ encryption key/ข้อมูลเดิมโดยไม่อ้างว่าการย้ายพร้อมใช้งานก่อนยืนยัน hosting
- [x] เตรียม opt-in resolver เฉพาะ public storage บน external host บล็อก private/ และ key ผิดรูปแบบ และตัวตรวจ environment ที่ไม่พิมพ์ secret/ไม่เชื่อมเครือข่าย; ยืนยันด้วย mocks และ local artifact smoke checks โดยไม่เขียน DB/storage หรือเปลี่ยน auth/roles
- [x] ไม่ Publish/Deploy, ไม่เปลี่ยน DNS/SSL/document root, ไม่ migration/seed/เขียนฐานข้อมูล และรออนุญาตก่อนเปลี่ยนเว็บจริง
- [ ] ยืนยันว่าแพ็กเกจ cPanel มี Node.js/Application Manager/Passenger, เวอร์ชัน Node ที่เหมาะสม, เส้นทาง app/document root จริง และไม่มี auto-deploy ที่ขัดกับข้อจำกัด ก่อนเริ่มการติดตั้งจริงเมื่อได้รับอนุญาต

หลักฐานชุดเตรียม: `pnpm check`, 22 test files / 157 tests แบบ mock-only, `pnpm build`, `pnpm build:cpanel` และ `git diff --check` ผ่าน. แพ็กเกจแยกใน `/tmp` ติดตั้ง `pnpm 10.18.0 install --prod --frozen-lockfile` สำเร็จ; `pnpm ignored-builds` แสดง None, runtime โหลด sharp ได้ และไม่มี Vite ติดตั้งใน production dependencies. Startup ปฏิเสธ env ไม่ครบ; เมื่อใช้ค่าทดสอบปลอมและฐานข้อมูล localhost ที่เชื่อมไม่ได้ เปิด `/`, `/admin`, manifest, worker, offline, routes JSON และ PNG icons ได้ 200/MIME ถูกต้อง, runtime public config ไม่แสดง secret, protected product API ได้ 401, private storage/missing API/assets/.env/package.json ได้ 404. Health ได้ 503 ตามคาดเมื่อใช้ DB ปลอม ไม่ได้เชื่อม/เขียนฐานข้อมูลร่วมจริง. ปิด test process แล้ว ไม่มี service เพิ่มค้างอยู่. ทั้งหมดเป็น local startup ไม่ใช่การทดสอบ Passenger/บัญชีจริง/OAuth redirect/Storage round-trip หรือ Deploy บน cPanel.

ผลตรวจ implementation แบบอ่านอย่างเดียว: ไม่พบ concrete blocker ใน CommonJS startup → ESM backend, dependency/lockfile layout, public-only storage resolver, private-slip authorization, no-op cPanel tasks หรือ Preview default behavior. การติดตั้งและ startup แยกด้วยค่าทดสอบของ parent ผ่านตามหลักฐานด้านบน แต่ยังไม่ได้ทดสอบ Passenger/Node บนโฮสต์จริง, app/document-root mapping, target-OS sharp, credentials, MySQL/schema/data, OAuth callback และ Storage permissions. HEAD และ remote main ยังคง `2b84196fb216c98d6a70bfc6c3b59371126a7547`; ชุดแก้ไขนี้ยังเป็น local workspace ที่ไม่ถูก commit/push/checkpoint หรือ Deploy. ส่งแพ็กเกจ build และคู่มือภาษาไทยโดยไม่ใส่ secrets.

## Push ที่ผู้ใช้อนุญาตเพิ่มเติม — 30 พฤศจิกายน 2026 เวลา 20:42

- [x] ส่งชุดเตรียม cPanel ล่าสุดที่ตรวจแล้วไป `origin/main` ตามคำสั่งใหม่ของผู้ใช้ โดยไม่ Publish/Deploy เว็บไซต์ ไม่เขียน DB หรือเปลี่ยน DNS/SSL. ให้คำแนะนำสั้น ๆ ว่า cPanel ใช้ Git Version Control → Manage → Pull or Deploy → Update from Remote; `.cpanel.yml` ของ commit ใหม่นี้เป็น no-op การดึงหรือ Deploy HEAD ไม่เปิดแอปจริง/เปลี่ยนไอคอนให้เอง ยังต้องตั้ง Node/Passenger และบริการที่เกี่ยวข้องก่อน. TypeScript และ 157 tests ผ่านซ้ำก่อน commit; ผล push ยืนยันจาก Git transport/checkpoint receipt ไม่ใช่จากเครื่องหมายในเอกสารนี้

## Application Manager package structure update — 30 November 2026

- [x] `pnpm build:cpanel` writes a commit-ready `production/` directory at the GitHub repository root. Application Manager's Application Root must point to `.../production`, where `app.js`, `package.json`, and `package-lock.json` are siblings; the built ESM backend and PWA assets are under `dist/`. No source, `.env`, or `node_modules` are in the app root.
- [x] Use Node.js 22.12+ (satisfies user's “20 or above” guidance and this build's stated engine), startup `app.js`, Production environment, private app root outside public_html, and Enable Dependencies/npm lockfile on host. Do not imply pull alone activates Passenger or updates the live domain.
- [x] Rebuild and test the `production/` artifact; `npm ci --omit=dev` succeeded in an isolated copy, sharp loaded, missing env rejected, and app served PWA/home/admin/icons with correct responses using fake values only. No real database/storage was contacted.
- [x] Commit/push this additional structure after final diff and secret review, without deploying or changing the live cPanel domain/database. Commit `f230eee3c6670c339d2de52408d58cd1b5b073c3` pushed to `origin/main`; no live cPanel setting, domain or database was changed.

## Manifest JSON และ production build สำหรับ PWA — 30 พฤศจิกายน 2026

- [x] สร้าง `client/public/manifest.json` ชื่อ `Marketmate`, display `standalone`, start URL/scope `/` และไอคอน 192/512/maskable ใช้ไฟล์นี้จาก HTML และคง webmanifest alias ให้เหมือนกัน พร้อมรักษา Apple touch icon และ launch splash เดิม
- [x] รวม manifest, frontend build, backend bundle และ bootstrap/package files ใน `production/` และแก้ ignore rule ให้ `production/dist/**` อยู่ใน GitHub จริง โดยไม่รวม `.env`, node_modules หรือ root dist
- [x] ทดสอบ JSON/icons/source regression, TypeScript/tests/build และ isolated npm startup ด้วยค่าปลอม ตรวจ output ครบ โดยส่งเฉพาะ main ไม่ Deploy หรือเขียนฐานข้อมูล/Storage จริง

หลักฐาน: TypeScript และ 22 test files / 159 tests ผ่าน; `pnpm build:cpanel` สำเร็จ. `production/` มี 33 ไฟล์ รวม app.js/package.json/lockfile และ dist/backend/frontend; ตรวจ PNG dimensions และ manifest alias ตรงกัน. ตรวจ Git ignore จริงยืนยันว่า production/dist ถูกนำเข้าได้ แต่ root dist, .env และ node_modules ยังถูกเว้น. ตรวจ output ไม่พบค่าที่ตรงกับ runtime secrets ใน environment. `npm ci --omit=dev` ในสำเนาแยกผ่าน, sharp โหลดได้ และ runtime ไม่มี Vite. HTTP ตรวจ manifest.json ได้ 200/application/json/no-cache, standalone และชื่อ Marketmate; หน้าแรก/admin/splash/ไอคอน/worker ผ่าน; missing/private paths ได้ 404 และ health ได้ 503 ตามคาดเมื่อใช้ DB ปลอม localhost:1 เท่านั้น. ปิด test process แล้ว. ผู้ตรวจทานพบไฟล์ root หายชั่วคราวระหว่าง build; หลัง build จบยืนยันว่าถูกสร้างกลับครบ จึงไม่ใช่ blocker. ยังไม่ได้ deploy หรือทดสอบ Passenger/บัญชีจริงบน cPanel; การส่ง main ยืนยันด้วยผล Git transport หลังบันทึกไฟล์นี้.

## ชื่อ PWA MarketMate และการตรวจเซิร์ฟเวอร์จริง — 30 พฤศจิกายน 2026 เวลา 21:43

- [x] ตั้ง `name` และ `short_name` ใน manifest JSON และ compatibility alias เป็น `MarketMate` ตามคำขอล่าสุด พร้อมชื่อ Add to Home Screen ของ iOS ที่ตรงกัน โดยไม่เปลี่ยนโลโก้หรือชื่อธุรกิจส่วนอื่น
- [x] ตรวจ path ไอคอน `/brand/` กับไฟล์จริง สร้าง production build ที่มี manifest ใหม่ ทดสอบ TypeScript และ 159 tests ผ่าน แล้วเตรียมส่ง GitHub main
- [ ] Deploy ไป cPanel ที่ดูแล marketmate.la ตามคำขอใหม่ แล้วตรวจ manifest และไอคอนผ่าน HTTPS; ขั้นตอนนี้ยังไม่สำเร็จเพราะรอลิงก์เข้าระบบ cPanel ไม่ถือว่าการ push คือ deploy และไม่ใช้ Manus Publish แทนการ deploy โดเมนนี้

ผลตรวจเว็บจริงก่อนแก้: เวลา 21:45 วันที่ 30 พฤศจิกายน 2026 `https://marketmate.la/manifest.json`, `/manifest.webmanifest` และไอคอน `/brand/marketmate-app-icon-192.png`, `/brand/marketmate-app-icon-512.png`, `/brand/marketmate-app-icon-maskable-512.png` ตอบ HTTP 404 ทั้งหมด. เป็นหลักฐานว่า URL เหล่านี้ยังไม่เสิร์ฟไฟล์จาก production build ไม่ได้สรุปว่าเป็นปัญหา cache อย่างเดียว. ไม่แก้ DNS/SSL/database/login/roles และไม่ migration/seed. รอบนี้ manifest และ production build ตั้งชื่อ `MarketMate` แล้ว และไอคอน 192/512/maskable ยืนยันว่า path ใต้ `/brand/` มีอยู่จริงใน source/build. TypeScript, 159 tests และ `pnpm build:cpanel` ผ่าน. ยังไม่ Deploy เพราะยังไม่มี URL หรือ session เข้าถึง cPanel ที่ดูแลโดเมนนี้; รอลิงก์ที่ถามผู้ใช้ไว้.

## Checklist ทดสอบ PWA บนมือถือ — 30 พฤศจิกายน 2026

- [x] จัดทำ checklist หลัง cPanel Deploy ครอบคลุมตรวจ URL/HTTP/MIME ของหน้า, manifest, iOS touch icon, service worker และไอคอนใน `/brand/`; วิธีติดตั้งและตรวจผลบน iPhone/Safari กับ Android/Chrome; ทดสอบ offline อย่างปลอดภัยและไม่สร้างธุรกรรมจริง

ไฟล์: `docs/pwa-mobile-test-checklist.md`. อ้างอิง Apple Support, Google Chrome Help, Chrome Developers และ web.dev. แสดงผลตรวจล่าสุดของ marketmate.la ก่อน deploy ว่าหน้าเป็น HTML demo และ manifest/service worker/icon ยังตอบ 404 เพื่อให้ผู้ใช้หยุดที่ server checks จนกว่า cPanel จะเสิร์ฟ build ใหม่ได้.

## Dark mode พร้อมปุ่มเปิด/ปิด — 2 ธันวาคม 2026

- [x] เพิ่มปุ่มสลับโหมดมืด/โหมดสว่างที่เห็นและกดง่ายทั้งมือถือและเดสก์ท็อปในหน้าร้านและ Admin; ป้าย/คำอธิบายปุ่มรองรับลาว ไทย อังกฤษ เวียดนาม และบอกสถานะเปิด/ปิดอย่างเข้าถึงได้
- [x] จำโหมดที่เลือกไว้ข้ามการโหลดใหม่; หาก localStorage ใช้ไม่ได้ยังสลับโหมดได้โดยไม่ทำให้หน้าเว็บล่ม และเริ่มจากโหมดสว่างเมื่อยังไม่มีค่าที่เลือก
- [x] ปรับพื้นหลัง ตัวอักษร ฟอร์ม การ์ด ตะกร้า หน้าต่าง popup และหน้า Admin ให้เข้าโหมดมืดโดยคงสีแบรนด์และรูปสินค้าเดิม; sync UI เดียวกันใน root HTML demo และ production build สำหรับ cPanel
- [x] ตรวจ TypeScript/unit tests/build และบันทึกโค้ดขึ้น GitHub เดิม โดยไม่ Deploy cPanel, Publish หรือแก้ฐานข้อมูล/สิทธิ์ผู้ใช้

## ปิด blocker สำหรับ cPanel staging — 3 ธันวาคม 2026

- [x] แยก cPanel staging build เป็น `production-stage/` และ base `/marketmate-stage2/`; ไม่ build ทับ `production/` และคง `.cpanel.yml` เป็น no-op
- [x] ปรับ React routes, API calls, auth/session routes, image/storage URLs, session/state cookie names และ cookie path ให้รองรับ staging prefix โดยคง production root path และ Dark Mode/ไอคอน MarketMate
- [x] ปรับ manifest, service worker, offline page และ asset URLs ให้ติดตั้ง PWA ได้ภายใต้ `/marketmate-stage2/`; เพิ่ม test สำหรับ root/staging scopes และแยก service-worker cache namespace ระหว่างสองแอปที่ใช้ hostname เดียวกัน
- [x] เพิ่ม migration runner แบบ manual ใน staging package เท่านั้น; ปฏิเสธชื่อฐานข้อมูลที่ไม่มี stage/staging/test token แบบแยกส่วนหรือมี production-like token (รวม `prodbackup_stage`), ต้องยืนยันชื่อฐานข้อมูลตรงตัวผ่าน `--confirm-staging=<exact_db_name>` และตรวจ `SELECT DATABASE()`; เอกสารย้ำให้ตรวจ staging DB ว่าแยกจาก production ใน cPanel ด้วยตนเอง; ไม่มี seed, grant role, order หรือ migration ตอน startup
- [x] ปรับ cPanel env-sync helper ให้ยอมรับ application root ที่ตรงกับ absolute/relative path staging ที่คาดไว้ โดยไม่พิมพ์ค่า secret หรือ URL
- [x] ตรวจ local build/typecheck/tests และ isolated npm install ของ staging runtime; ตรวจ HTTP assets ผ่าน local staging start ด้วยค่า DB ปลอมที่เชื่อมต่อไม่ได้เท่านั้น
- [ ] เข้า cPanel staging เมื่อ session พร้อม แล้วตั้ง Firebase และ Manus Storage/encryption variables ผ่าน cPanel โดยตรง; restart เฉพาะ staging และยืนยัน presence โดยไม่เปิดเผยค่า
- [x] Manus OAuth callback allowlist ถูก supersede แล้วสำหรับ staging เพราะผู้ใช้เลือก Firebase Email/Password; ไม่ต้องเพิ่ม callback Manus. Firebase Authorized Domains เป็นการตั้งค่าแยกสำหรับ redirect domain หาก flow ใช้
- [ ] ตรวจชื่อ/การแยกฐานข้อมูล staging และ health `/api/health` จริงอีกครั้งหลัง config; Firebase auth ไม่ต้อง migration เพิ่ม; ห้าม seed หรือย้ายข้อมูล production ไป staging
- [ ] ตรวจ Admin account ที่ผู้ใช้กำหนด, real login/logout/role guards, storage round-trip, `/`, `/admin`, PWA assets/HTTP MIME และ rollback บน staging ก่อนพิจารณา production; ห้าม cutover production ก่อนผ่านทั้งหมด

หลักฐาน sandbox ล่าสุด: `pnpm check`, `pnpm test` (31 ไฟล์/226 tests), `pnpm build`, `pnpm build:cpanel:stage`, Prettier check และ `git diff --check` ผ่าน. ติดตั้ง `production-stage/` ใน temp copy ด้วย `npm ci --omit=dev` สำเร็จ 258 packages; env checker ผ่านด้วยค่าปลอม; local HTTP smoke ได้ 200 สำหรับ staging home/Admin/manifest/Firebase CSRF; health 503 ตามคาดเพราะ DATABASE_URL ปลอมชี้ localhost:1. ไม่ได้เชื่อม Firebase หรือฐานข้อมูลจริง. ยืนยัน Firebase Admin SDK และ provisioning script อยู่ใน stage package เท่านั้น และ fingerprint ของ `production/` ไม่เปลี่ยน. ยังไม่ได้ตั้ง Firebase project/provider/credentials, provision บัญชี, เข้าทดสอบ login จริง, restart cPanel staging, ทดสอบ storage round-trip หรือ rollback; production ไม่ถูกเปลี่ยน.

## Firebase Email/Password — staging เท่านั้น (อนุมัติ 3 ธันวาคม 2026)

- [x] เพิ่มหน้า Admin staging สำหรับ Email/Password, email verification และ password reset ครบลาว/ไทย/อังกฤษ/เวียดนาม พร้อม Dark Mode เดิม; ไม่มี signup form และ browser config มีเฉพาะ public Firebase Web fields.
- [x] เพิ่ม Firebase token/session exchange ที่ตรวจ fresh password login, verified email, expiry/revocation/disabled user พร้อม CSRF/rate/body limits และ HttpOnly/Secure staging-scoped cookie; role อ่านจาก MySQL เท่านั้น, ไม่มี email-only linking/admin auto-grant หรือ Manus fallback ใน Firebase mode.
- [x] Firebase provider opt-in เฉพาะ `/marketmate-stage2`; Preview/default auth, production package, DNS, document root และ Manus keys สำหรับสลิปเดิมไม่เปลี่ยน. เพิ่ม exact staging DB guard และ explicit email/role arguments ใน provisioning command.
- [ ] ตั้ง Firebase project/provider/web config/service-account credential ผ่าน console และ cPanel โดยไม่ส่ง password/private key ในแชต; ให้เจ้าของสร้างและยืนยันบัญชี `inthachone@gmail.com` พร้อมตั้งรหัสผ่านเอง; provision UID/role แล้วทดสอบ real login/logout/Admin/Staff guards ก่อนกล่าวว่าพร้อมใช้งานจริง.
- [x] ผ่าน `pnpm check`, `pnpm test` (31 files / 226 tests), `pnpm build`, `pnpm build:cpanel:stage`, Prettier check และ `git diff --check`; independent read-only security review ไม่พบ blocker. ยืนยัน Firebase Admin/provisioning อยู่เฉพาะ staging และ `production/` ไม่เปลี่ยน.
- [x] Push commit `11418cc` ไป `origin/main` ตามที่ผู้ใช้อนุญาต; ไม่มี Publish/Deploy. Storage round-trip และ staging rollback ยังต้องผ่านแยกก่อน cutover.

## cPanel deployment tasks — เฉพาะ stage2 (4 ธันวาคม 2026)

- [x] เปลี่ยน `.cpanel.yml` จาก no-op เป็น deployment แบบ in-place สำหรับ `/home/ztcpszw1/repositories/loomlink/production-stage` และ URL `/marketmate-stage2` เท่านั้น; ตรวจ staging artifacts และ dependencies ก่อนสร้าง Passenger restart marker เฉพาะแอปนี้. ไม่ copy/build ทับ `production/`, ไม่เปลี่ยน environment, DB, DNS หรือ document root และไม่รัน migration/seed/account provisioning.
- [x] ปรับต้นแบบคู่มือและ `production-stage/CPANEL-SETUP.md` ให้ตรงกับ task ใหม่; ตรวจ YAML/shell และ guard ใน sandbox ครบแล้วเพื่อส่ง GitHub ตามสิทธิ์เดิม. ไม่กด cPanel Deploy ในคำขอนี้; HTTP 503/database unavailable และ staging acceptance gates ยังไม่ถือว่าผ่าน.

หลักฐาน: PyYAML อ่าน deployment.tasks เป็น shell string เดียว, `bash -n` และ Prettier ผ่าน; ตรวจ artifact จริง 14 ไฟล์และ base-path marker ผ่าน; fixture 13 กรณีผ่าน รวม missing/empty/symlinked artifacts, marker/startup ผิด, dependencies หาย, app/tmp/restart symlink และ restart ที่เป็น directory. ทุกกรณีตรวจว่า production sentinel ไม่เปลี่ยน; `production/` ใน repository ไม่มี diff และ restart marker ถูก ignore อยู่แล้ว. ไม่รัน task ด้วย cPanel path จริง, ไม่ build ใหม่, ไม่แตะ secrets/DB และไม่ restart cPanel.


## Username/Password Admin และสิทธิ์รายบัญชี — Stage 2 เท่านั้น (อนุมัติ 5 ธันวาคม 2026)

- [x] เพิ่ม auth provider `username-password` ที่เปิดได้เฉพาะ `/marketmate-stage2`; Production และ default Manus OAuth คงเดิม. Admin Login รับ username/password ไม่ใช่อีเมล. เก็บ salted password hash เท่านั้น; ตั้ง session cookie แบบ secure/HttpOnly ที่จำกัด path; ตรวจ session, CSRF และ rate limiting ฝั่ง server.
- [x] เพิ่มหน้า setup ใช้ครั้งเดียวก่อนสร้าง Super Admin เท่านั้น; ใช้ username `ztcpszw1_mangostorelao` ตรงตัว และให้เจ้าของกรอกรหัสผ่านเองใน Stage 2 โดยไม่ส่งผ่าน chat. บังคับ one-time server token, ปิด setup หลังสร้างบัญชี และป้องกันการสร้าง/ยึด Super Admin ซ้ำ.
- [x] เพิ่ม permission model ต่อบัญชี: Orders ดู/ตรวจการชำระ/จัดการ fulfillment และ shipping; Products ดู/เพิ่ม/แก้ไข/ลบ; User Accounts ดู/สร้าง/ตั้งหรือรีเซ็ตรหัสผ่าน/แก้สิทธิ์/deactivate. Super Admin ได้ทุกสิทธิ์; บัญชีอื่นได้รับเฉพาะสิทธิ์ที่กำหนด; ตรวจทุก API ฝั่ง backend.
- [x] เพิ่ม Admin UI สำหรับจัดการ user/permissions; การลบทำเป็น deactivate เพื่อรักษา order/audit history. ป้องกันการลบตัวเองและการลบ/ลดสิทธิ์ Super Admin คนสุดท้าย; การสร้าง user ใหม่ให้ตั้ง temporary password และบังคับเปลี่ยนเมื่อเข้าใช้ครั้งแรก.
- [x] เพิ่ม additive migration และ staging-only migration packaging/guard; รักษาบัญชีและข้อมูลเดิม; ยังไม่รัน live migration, bootstrap หรือ Deploy จนกว่าจะยืนยัน staging DB/host/grants และ health พร้อมตามขั้นตอนแยก.
- [ ] เพิ่ม tests ครอบคลุม username normalization/uniqueness, password hashing/login, rate limiting, one-time bootstrap, session/CSRF, role/permission enforcement, account deactivation, last-Super-Admin safeguards และ regression ว่า production/default Manus auth ไม่เปลี่ยน. Build และทดสอบเฉพาะ `production-stage/`; ยืนยัน `production/` ไม่เปลี่ยนและรายงาน blocker live `503` แยกชัดเจน.

### หลักฐานรอบเตรียมโค้ด (ยังไม่เปิดใช้บน cPanel)

โค้ด frontend/backend, one-time setup, granular API guards และ staging-only additive migration บรรจุแล้ว. TypeScript ผ่าน; full mock/unit/loopback-HTTP suite ผ่าน 42 ไฟล์ / 295 tests หลัง regression สุดท้าย และ `pnpm build:cpanel:stage` ผ่าน. Read-only security review พบ non-Super deactivate target ที่มีสิทธิ์สูงกว่า จึงเพิ่ม target-scope guard ฝั่ง backend/UI และ regression. Root migration journal, `.cpanel.yml`, Dark Mode/PWA assets เดิม และทุกไฟล์ใน `production/` ไม่เปลี่ยน (ตรวจ checksum ก่อน/หลัง build). ไม่มีการเรียก migration/seed/สร้างบัญชี/เขียนข้อมูล/Restart/Deploy บน cPanel.

สิ่งที่ยังค้างสำหรับการเปิดใช้จริง: ตรวจ DB health ใหม่หลัง restart (ผลล่าสุดเดิมคือ 503 ก่อน restart), ยืนยัน staging isolation และสิทธิ์ DDL สำหรับ migration, ตั้ง local auth provider/public origin และ secret อิสระใน Stage 2, สำรองและอนุมัติ migration/restart/deploy แยก แล้วเจ้าของทำ setup และทดสอบ login/logout/permissions/storage จริง. ชื่อ DB ของ local runtime ถูกล็อกตรงตัวเป็น `ztcpszw1_marketmate_stage`; username ของ Super Admin เป็นบัญชีแอปคนละส่วนกับ MySQL.

## หลังบ้าน Stage 2 แบบเบา — 9 ธันวาคม 2026

- [x] ปรับหน้า Username/Password Login, one-time setup และหลังบ้านให้เรียบ กระชับ ใช้งานมือถือได้ ตามภาพที่ผู้ใช้ยืนยัน; คง Super Admin `ztcpszw1_mangostorelao`, ผู้ใช้/สิทธิ์, เมนูคำสั่งซื้อ/สินค้า และไม่ใช้อีเมลใน Local Admin Mode.
- [x] ลดข้อมูลที่โหลดเมื่อเข้า Admin: ไม่โหลด storefront component โดยไม่จำเป็น, ไม่โหลดรูปสินค้ารายการทั้งหมดเป็นค่าเริ่มต้นใน Stage 2 และเปิดดูรูปได้เมื่อผู้ใช้ต้องการ; ลด/บีบอัดรูปก่อนอัปโหลดโดยไม่ลดการตรวจไฟล์/สิทธิ์ฝั่งเซิร์ฟเวอร์.
- [x] คงการอัปโหลด/แก้สินค้า ราคา retail และ 3+/5+/10+ ต่อชิ้น สถานะแสดงสินค้า และการตรวจชำระเงิน/จัดส่ง ผ่าน API เดิมที่เชื่อม public catalog และฐานข้อมูลเดียวกัน; คงข้อความบันทึก/ข้อผิดพลาด และไม่รายงานสำเร็จก่อน API ยืนยัน.
- [x] สร้างแพ็กเกจ `production-stage/` และส่งโค้ดขึ้น GitHub เดิมหลัง checks; ไม่แก้ `.cpanel.yml`, `production/`, DNS, env จริง หรือฐานจริง และไม่ Deploy/Restart.
- [ ] ตรวจ host Stage 2 และ login/upload/product/catalog/order-status จริงหลังการเปิดใช้งานที่ได้รับอนุญาตแยก; การเตรียมโค้ดและ unit tests ไม่ใช่หลักฐาน live readiness.

หลักฐาน: TypeScript และ 44 test files / 319 tests ผ่าน (unit/mocked/loopback เท่านั้น); `pnpm build:cpanel:stage` ผ่าน. ตรวจ checksum ทุกไฟล์ Production และ diff `.cpanel.yml` แล้วไม่เปลี่ยน; Stage 2 dependency manifest และ npm lockfile คงเวอร์ชันเดิม. ตรวจ artifacts ว่าครบ base-path ถูกต้องและไม่มี Google font requests หรือไฟล์ `.env`/`.git`/node_modules. ตรวจ backend อิสระยืนยัน Admin และ public catalog ใช้ products repository เดียวกัน; ไม่ได้ทดสอบเขียนข้อมูลจริง.

ผล GET ของ host จริงวันที่ 9 ธันวาคม 2026: `/marketmate-stage2/api/health` HTTP 503 (`database: unavailable`), `/marketmate-stage2/api/auth/local/status` HTTP 404; public config HTTP 200 แต่ไม่มี authProvider. Local Admin ยังไม่ active ที่ runtime ที่ตรวจ และฐานข้อมูลยังเป็น blocker. ยังไม่ได้ Deploy/Restart, migration, สร้างบัญชี หรืออัปโหลดทดลองจริง.

ส่งชุด implementation และแพ็กเกจ Stage 2 ไป GitHub `chaiswang/loomlink`, branch `main`, commit `a1fffea9b0194ed76e4f3010eb1ee09f77059638` สำเร็จ และ `git ls-remote` ยืนยัน SHA ตรงกัน. ไม่ได้เปิดใช้งานบน cPanel; host readiness ข้างต้นยังไม่ผ่าน.
