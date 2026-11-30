import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BRAND_DIR = path.join(ROOT, "client/public/brand");
const SOURCE_LOGO = path.join(BRAND_DIR, "marketmate-mark.webp");
const logoPng = await sharp(await readFile(SOURCE_LOGO))
  .png()
  .toBuffer();
const logoHref = `data:image/png;base64,${logoPng.toString("base64")}`;

function appIconSvg(maskable = false) {
  const contentTransform = maskable
    ? ' transform="translate(56.32 56.32) scale(0.78)"'
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B5D57" />
      <stop offset="0.58" stop-color="#08716B" />
      <stop offset="1" stop-color="#154D59" />
    </linearGradient>
    <radialGradient id="warm-glow">
      <stop offset="0" stop-color="#F47735" stop-opacity="0.34" />
      <stop offset="1" stop-color="#F47735" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="cool-glow">
      <stop offset="0" stop-color="#5AD2C3" stop-opacity="0.24" />
      <stop offset="1" stop-color="#5AD2C3" stop-opacity="0" />
    </radialGradient>
    <filter id="card-shadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#052E2C" flood-opacity="0.24" />
    </filter>
    <clipPath id="mark-clip"><rect x="96" y="58" width="320" height="320" rx="70" /></clipPath>
  </defs>
  <rect width="512" height="512" fill="url(#tile)" />
  <circle cx="446" cy="82" r="182" fill="url(#warm-glow)" />
  <circle cx="60" cy="472" r="194" fill="url(#cool-glow)" />
  <g${contentTransform}>
    <rect x="82" y="42" width="348" height="352" rx="82" fill="#F8F5EE" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="2" filter="url(#card-shadow)" />
    <image x="96" y="58" width="320" height="320" preserveAspectRatio="xMidYMid meet" clip-path="url(#mark-clip)" xlink:href="${logoHref}" />
    <text x="256" y="462" text-anchor="middle" font-family="'Plus Jakarta Sans', 'Noto Sans', sans-serif" font-size="45" font-weight="800" letter-spacing="-1.6" fill="#F8F5EE">MarketMate<tspan fill="#F47735">.</tspan></text>
  </g>
</svg>
`;
}

const variants = [
  { name: "marketmate-app-icon.svg", svg: appIconSvg(false) },
  { name: "marketmate-app-icon-maskable.svg", svg: appIconSvg(true) },
];
for (const { name, svg } of variants) {
  await writeFile(path.join(BRAND_DIR, name), svg, "utf8");
}

const standardSvg = Buffer.from(appIconSvg(false));
for (const size of [180, 192, 512]) {
  await sharp(standardSvg)
    .resize(size, size)
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toFile(path.join(BRAND_DIR, `marketmate-app-icon-${size}.png`));
}
await sharp(Buffer.from(appIconSvg(true)))
  .resize(512, 512)
  .png({ compressionLevel: 9, adaptiveFiltering: true })
  .toFile(path.join(BRAND_DIR, "marketmate-app-icon-maskable-512.png"));

const legacyAliases = [
  ["marketmate-app-icon-180.png", "apple-touch-icon.png"],
  ["marketmate-app-icon-192.png", "marketmate-192.png"],
  ["marketmate-app-icon-512.png", "marketmate-512.png"],
  ["marketmate-app-icon-maskable-512.png", "marketmate-maskable-512.png"],
];
for (const [source, alias] of legacyAliases) {
  await writeFile(
    path.join(BRAND_DIR, alias),
    await readFile(path.join(BRAND_DIR, source))
  );
}

console.log("Generated branded PWA icons (180, 192, 512, maskable 512)");
