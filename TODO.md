# LoomLink — TODO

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
- [x] Admin dashboard can be added later in a separate phase.

## Delivery status

Frontend and read-only Express APIs are implemented. TypeScript checking passed; all 17 tests passed, including 10 storefront/i18n tests. HTTP checks confirmed the route manifest, catalog, all three tracking samples, tracking error statuses, and shipping-rate boundaries. The confirmed mobile header WhatsApp visibility issue is fixed.

The remaining unchecked WhatsApp clauses require the actual business phone number. All translated message generation and copyable preview behavior are ready; real send is intentionally disabled rather than using an invented recipient. Configure `VITE_WHATSAPP_NUMBER` to activate prefilled direct links, package booking, and checkout. Rates for 50 kg and above need a custom quote, and tracking/catalog data are explicitly demos. No Shopify integration was selected. Publication is not enabled automatically.
