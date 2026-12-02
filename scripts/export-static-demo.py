#!/usr/bin/env python3
"""Export the built MarketMate storefront as one demo-only static HTML file.

Run after the frontend build. The output is a sample-data demo, not a live app:
Admin, MySQL, orders, and transfer-slip writes are unavailable. Sample images
come from an explicit asset origin, or may be reused from a verified existing
standalone demo; this tool never guesses or persists an asset origin.
"""
from __future__ import annotations

import argparse
import base64
import importlib.util
import json
import mimetypes
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
BUILDER = ROOT / "scripts" / "bundle-static-demo.mjs"
DIST = ROOT / "dist" / "public"
STATIC_CSS = r"""
.static-demo-banner{display:flex;justify-content:space-between;align-items:center;gap:14px;padding:11px max(20px,calc((100vw - 1160px)/2));background:#edf4f1;color:#0b5d57;font-size:11px;line-height:1.8;border-bottom:1px solid #d2dfdb}
.static-demo-banner button{flex-shrink:0;font-size:11px;font-weight:700;border:1px solid #b9cbc5;padding:7px 12px;border-radius:6px;background:white;min-height:38px}
.static-admin-help{padding:22px 26px}.static-admin-help p{line-height:1.95;margin:0 0 18px;color:#68697a}.static-admin-help .button{margin-top:8px}
@media(max-width:600px){.static-demo-banner{flex-direction:column;align-items:stretch;gap:8px}.static-demo-banner button{align-self:flex-end}.static-admin-help{padding:18px}}
"""
REMOTE_ASSET_RE = re.compile(r"(?P<quote>['\"])(?P<path>/manus-storage/[^'\"\\\s]+)(?P=quote)")
LOCAL_BRAND_RE = re.compile(
    r"(?P<quote>['\"])(?P<path>/brand/[A-Za-z0-9._/-]+\.(?:webp|png|jpe?g|avif|svg))(?P=quote)",
    re.I,
)
IMAGE_DATA_RE = re.compile(r"data:image/[A-Za-z0-9.+-]+;base64,[A-Za-z0-9+/=]+")


def load_mobile_exporter():
    helper_path = ROOT / "mobile-preview" / "scripts" / "export-web-snapshot.py"
    spec = importlib.util.spec_from_file_location("marketmate_snapshot_helpers", helper_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Could not load reusable asset helpers: {helper_path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def normalize_asset_origin(value: str | None, needed: bool) -> str | None:
    if not value:
        if needed:
            raise ValueError(
                "Built demo references /manus-storage/ assets. Supply --asset-origin "
                "with the actual HTTP(S) origin that serves those paths; no origin is guessed."
            )
        return None
    parsed = urlsplit(value)
    if (
        parsed.scheme not in ("http", "https")
        or not parsed.netloc
        or parsed.username
        or parsed.password
        or parsed.path not in ("", "/")
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("--asset-origin must be an HTTP(S) origin only, with no credentials or path")
    return f"{parsed.scheme}://{parsed.netloc}"


def local_data_url(path: str, raw: bytes, exporter) -> str:
    suffix = Path(path).suffix.lower()
    if suffix in (".webp", ".png", ".jpg", ".jpeg", ".avif"):
        return exporter.image_data_url(raw)[0]
    mime = mimetypes.guess_type(path)[0] or "application/octet-stream"
    return f"data:{mime};base64," + base64.b64encode(raw).decode("ascii")


def cached_demo_assets(remote_paths: list[str], exporter) -> dict[str, str]:
    previous_path = ROOT / "index.html"
    if not previous_path.is_file():
        raise RuntimeError("Cannot reuse images: the existing root index.html demo is missing")
    previous_html = previous_path.read_text(encoding="utf-8")
    if (
        "MarketMate standalone storefront DEMO" not in previous_html
        or "STATIC_DEMO_NO_BACKEND" not in previous_html
    ):
        raise RuntimeError("Refusing to reuse images from a file that is not the existing demo export")

    image_data = IMAGE_DATA_RE.findall(previous_html)
    brand_path = "brand/marketmate-mark.webp"
    brand_candidates = (DIST / brand_path, ROOT / "client" / "public" / brand_path)
    brand_source = next((candidate for candidate in brand_candidates if candidate.is_file()), None)
    if brand_source is None:
        raise RuntimeError("Cannot verify the current MarketMate brand image for demo cache reuse")
    brand_data = exporter.image_data_url(brand_source.read_bytes())[0]
    if image_data.count(brand_data) != 1:
        raise RuntimeError("The existing demo does not contain exactly one matching current brand image")
    image_data.remove(brand_data)
    if len(image_data) != len(remote_paths):
        raise RuntimeError(
            f"The existing demo contains {len(image_data)} reusable product/hero images, "
            f"but the new bundle needs {len(remote_paths)}; use --asset-origin instead."
        )
    # The existing exporter replaced the authoritative, unique source paths in
    # first-occurrence order. The bundled shop data order is unchanged here.
    return dict(zip(remote_paths, image_data, strict=True))


def replace_embedded_assets(
    js: str,
    asset_origin: str | None,
    exporter,
    cached_assets: dict[str, str] | None = None,
) -> tuple[str, int, int]:
    remote_paths = list(dict.fromkeys(match.group("path") for match in REMOTE_ASSET_RE.finditer(js)))
    local_paths = list(dict.fromkeys(match.group("path") for match in LOCAL_BRAND_RE.finditer(js)))
    replacements: dict[str, str] = {}
    local_count = 0

    for asset_path in local_paths:
        relative = asset_path.lstrip("/")
        candidates = (DIST / relative, ROOT / "client" / "public" / relative)
        source = next((candidate for candidate in candidates if candidate.is_file()), None)
        if source is None:
            raise RuntimeError(
                f"Standalone brand asset {asset_path} is not present in dist/public or client/public"
            )
        replacements[asset_path] = local_data_url(asset_path, source.read_bytes(), exporter)
        local_count += 1

    for asset_path in remote_paths:
        # Prefer the local, version-controlled brand image when the source points
        # at its portable public path. Otherwise fetch only from the explicit origin.
        if asset_path in replacements:
            continue
        origin = asset_origin
        if origin is None:
            if cached_assets is None or asset_path not in cached_assets:
                raise RuntimeError(f"Missing asset origin or verified cached image for {asset_path}")
            replacements[asset_path] = cached_assets[asset_path]
        else:
            raw = exporter.request_bytes(origin + asset_path)
            replacements[asset_path] = exporter.image_data_url(raw)[0]

    for asset_path, data_url in replacements.items():
        if asset_path not in js:
            raise RuntimeError(f"Built demo JS did not contain expected asset path {asset_path}")
        js = js.replace(asset_path, data_url)

    if "/manus-storage/" in js or "/brand/marketmate-mark.webp" in js:
        raise RuntimeError("A non-portable storage or MarketMate brand asset path remains in the demo JS")
    return js, len(remote_paths), local_count


def set_meta(html: str, attr: str, key: str, content: str) -> str:
    selector = re.compile(
        rf"<meta\b(?=[^>]*\b{re.escape(attr)}\s*=\s*(['\"]){re.escape(key)}\1)[^>]*>",
        re.I,
    )
    match = selector.search(html)
    if match:
        tag = match.group(0)
        content_re = re.compile(r"\bcontent\s*=\s*(['\"])[^'\"]*\1", re.I)
        replacement = f'content="{content}"'
        if content_re.search(tag):
            tag = content_re.sub(replacement, tag, count=1)
        else:
            tag = tag[:-1].rstrip(" /") + " " + replacement + ">"
        return html[: match.start()] + tag + html[match.end() :]
    charset = re.search(r"<meta\b[^>]*charset[^>]*>", html, re.I)
    insert_at = charset.end() if charset else html.lower().find("</head>")
    if insert_at < 0:
        raise RuntimeError("Built HTML has no head for metadata")
    return html[:insert_at] + f'\n<meta {attr}="{key}" content="{content}">' + html[insert_at:]


def safe_inline(value: str, closing_tag: str) -> str:
    return re.sub(rf"</{closing_tag}", rf"<\\/{closing_tag}", value, flags=re.I)


def build_snapshot(
    output: Path,
    asset_origin: str | None,
    reuse_existing_demo_assets: bool = False,
) -> dict[str, object]:
    built_html_path = DIST / "index.html"
    if not built_html_path.is_file():
        raise FileNotFoundError(
            f"Missing {built_html_path}; run the parent frontend build first (pnpm build:static)."
        )

    exporter = load_mobile_exporter()
    source_html = built_html_path.read_text(encoding="utf-8")
    theme_init = re.search(
        r"<script\b[^>]*\bdata-marketmate-theme-init(?:\s|>)[\s\S]*?</script\s*>",
        source_html,
        re.I,
    )
    js_path = None
    css_path = None
    # Read the normal built CSS and HTML metadata while using the Home-only static
    # entry to avoid bundling the live app's Admin route into a public demo.
    _, css_path = exporter.get_built_asset_paths(ROOT, source_html)
    css = css_path.read_text(encoding="utf-8")

    with tempfile.TemporaryDirectory(prefix="marketmate-static-demo-") as temporary:
        bundle_path = Path(temporary) / "static-demo.js"
        subprocess.run(["node", str(BUILDER), str(bundle_path)], cwd=ROOT, check=True)
        js = bundle_path.read_text(encoding="utf-8")

        remote_paths = list(dict.fromkeys(match.group("path") for match in REMOTE_ASSET_RE.finditer(js)))
        origin = normalize_asset_origin(asset_origin, False)
        cached_assets = None
        if remote_paths and origin is None:
            if not reuse_existing_demo_assets:
                raise ValueError(
                    "Built demo references /manus-storage/ assets. Supply --asset-origin "
                    "or explicitly use --reuse-existing-demo-assets to reuse the verified root demo."
                )
            cached_assets = cached_demo_assets(remote_paths, exporter)
        js, remote_count, local_count = replace_embedded_assets(js, origin, exporter, cached_assets)

    css, font_count, font_manifest = exporter.inline_fonts(css)
    css += "\n" + STATIC_CSS
    if re.search(r"https?://fonts\.(?:googleapis|gstatic)\.com/", css, re.I):
        raise RuntimeError("Unembedded Google Fonts URLs remain in static demo CSS")

    # Use the built app HTML as metadata/body template, but strip every live or
    # relative resource tag before inlining the standalone code and styles.
    snapshot = re.sub(r"<script\b[^>]*>.*?</script\s*>", "", source_html, flags=re.I | re.S)
    snapshot = re.sub(
        r"<link\b(?=[^>]*(?:rel\s*=\s*['\"](?:stylesheet|icon|apple-touch-icon|manifest|preconnect|dns-prefetch)['\"]|href\s*=\s*['\"][^'\"]*manus-routes\.json))[^>]*>",
        "",
        snapshot,
        flags=re.I,
    )
    snapshot = re.sub(r"<link\b[^>]*\brel\s*=\s*['\"]stylesheet['\"][^>]*>", "", snapshot, flags=re.I)
    snapshot = re.sub(r"<link\b[^>]*\brel\s*=\s*['\"]icon['\"][^>]*>", "", snapshot, flags=re.I)

    snapshot = re.sub(r"<title\b[^>]*>.*?</title\s*>", "<title>MarketMate | HTML demo</title>", snapshot, count=1, flags=re.I | re.S)
    snapshot = set_meta(
        snapshot,
        "name",
        "description",
        "MarketMate static demo with sample agency and retail/wholesale data. Transport and hotel services are planned, not bookable; no live Admin, orders, or slip reports.",
    )
    snapshot = set_meta(snapshot, "property", "og:site_name", "MarketMate")
    snapshot = set_meta(snapshot, "property", "og:title", "MarketMate | HTML demo")
    snapshot = set_meta(
        snapshot,
        "property",
        "og:description",
        "Sample agency and retail/wholesale storefront. Bus, train, flight and hotel services are planned only, not bookable.",
    )
    snapshot = set_meta(snapshot, "name", "twitter:title", "MarketMate | HTML demo")
    snapshot = set_meta(
        snapshot,
        "name",
        "twitter:description",
        "Sample storefront data only; no live Admin, MySQL, order or transfer-slip writes.",
    )
    snapshot = set_meta(snapshot, "name", "marketmate-demo", "sample-data-no-live-backend")

    css_tag = "<style>\n" + safe_inline(css, "style") + "\n</style>"
    if not re.search(r"</head\s*>", snapshot, re.I):
        raise RuntimeError("Could not find closing head in built HTML")
    snapshot = re.sub(r"</head\s*>", lambda _: css_tag + "\n</head>", snapshot, count=1, flags=re.I)
    if theme_init:
        # Preserve just the storage-safe theme bootstrap, before any page styles.
        theme_color_meta = re.search(
            r"<meta\b(?=[^>]*\bname\s*=\s*(['\"])theme-color\1)[^>]*>",
            snapshot,
            re.I,
        )
        insertion = theme_color_meta.end() if theme_color_meta else None
        if insertion is None:
            charset = re.search(r"<meta\b[^>]*charset[^>]*>", snapshot, re.I)
            insertion = charset.end() if charset else snapshot.lower().find("</head>")
        if insertion < 0:
            raise RuntimeError("Could not find a safe head insertion point for theme bootstrap")
        snapshot = (
            snapshot[:insertion]
            + "\n"
            + theme_init.group(0)
            + snapshot[insertion:]
        )
    scripts = "<script>\n" + safe_inline(js, "script") + "\n</script>"
    if not re.search(r"</body\s*>", snapshot, re.I):
        raise RuntimeError("Could not find closing body in built HTML")
    snapshot = re.sub(r"</body\s*>", lambda _: scripts + "\n</body>", snapshot, count=1, flags=re.I)
    snapshot = "<!-- MarketMate standalone storefront DEMO. Sample data only; no live MySQL, Admin, order or transfer-slip writes. -->\n" + snapshot
    snapshot = re.sub(r"(?m)[ \t]+$", "", snapshot)

    if re.search(r"<script\b[^>]*\bsrc\s*=", snapshot, re.I):
        raise RuntimeError("External script sources remain in the generated standalone demo")
    if re.search(r"<link\b[^>]*\brel\s*=\s*['\"](?:stylesheet|icon|preconnect|manifest)['\"]", snapshot, re.I):
        raise RuntimeError("External stylesheet/icon/preconnect references remain in the standalone demo")
    if "/manus-storage/" in snapshot or "®" in snapshot:
        raise RuntimeError("A non-portable storage reference or registration-mark claim remains in the static demo")
    if "STATIC_DEMO_NO_BACKEND" not in snapshot or "method!==\"GET\"" not in snapshot:
        # Minification can parenthesize the method expression differently; the
        # error marker is the essential check, with no success fallback on writes.
        if "STATIC_DEMO_NO_BACKEND" not in snapshot:
            raise RuntimeError("Static no-backend mutation guard is missing")

    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(snapshot, encoding="utf-8")
    return {
        "status": "generated",
        "html": str(output),
        "built_html": str(built_html_path),
        "embedded_remote_assets": remote_count,
        "embedded_local_brand_assets": local_count,
        "embedded_font_files": font_count,
        "html_bytes": output.stat().st_size,
        "backend": "none; static writes return 503",
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--asset-origin",
        help="Explicit HTTP(S) origin serving /manus-storage/ sample assets; never written to output",
    )
    parser.add_argument(
        "--reuse-existing-demo-assets",
        action="store_true",
        help="Reuse images from the existing verified root index.html demo when no asset origin is supplied",
    )
    parser.add_argument("--output", type=Path, default=ROOT / "index.html")
    args = parser.parse_args()
    output = args.output.expanduser()
    if not output.is_absolute():
        output = (ROOT / output).resolve()
    result = build_snapshot(output, args.asset_origin, args.reuse_existing_demo_assets)
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"static demo exporter failed: {exc}", file=sys.stderr)
        raise
