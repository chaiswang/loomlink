# Assets and configuration

Original hero and seven product images were requested with Manus Image Generation for their planned use in the landing page and sample catalog. They are illustrative sample products, not claims about live inventory. The application uses the returned managed-storage paths unchanged.

Multilingual web fonts are served by Google Fonts: Noto Sans Lao (https://fonts.google.com/noto/specimen/Noto+Sans+Lao), Noto Sans Thai (https://fonts.google.com/noto/specimen/Noto+Sans+Thai), and Plus Jakarta Sans for Latin text. The Lao and Thai font specimen pages were inspected before use.

The storefront operates with seeded catalog and demo tracking records, exposed through read-only Express APIs. No real carrier integration or live inventory is implied. No live Shopify connection was selected in the approved blueprint.

Set the browser-safe `VITE_WHATSAPP_NUMBER` environment value to the business phone in international format before enabling direct send. Until then, WhatsApp CTAs present the translated, copyable message with a clear setup notice rather than routing users to an invented account. Rates of 50 kg or more require a custom quote; no unsupported rate is invented. The count-based estimator explicitly assumes 0.3 kg per garment and is not a final weighed charge.

MarketMate's public identity uses the generated brand mark selected in `shared/brand.ts`. The standalone HTML exporter embeds that mark from a local `client/public/brand/marketmate-mark.webp` when present, or embeds the referenced managed-storage image from the explicit `--asset-origin`; it never writes the source origin into the HTML. The standalone file remains a sample-data demo without live Admin, MySQL, order creation, transfer-slip reporting, or database writes. Future bus, train, flight, and hotel services are planned and are not currently bookable.
