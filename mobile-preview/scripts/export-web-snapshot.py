#!/usr/bin/env python3
"""Create a self-contained, clearly demo-only HTML snapshot of LoomLink's built site.

This exporter does not build or modify the website. It inlines the current built
CSS/JS, catalog photos, and Google Fonts files into one HTML file for a native
WebView wrapper, and installs local demo API responses before the app module.
"""
from __future__ import annotations

import argparse
import base64
import concurrent.futures
import hashlib
import html
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    from PIL import Image
except ImportError as exc:  # pragma: no cover - environment diagnostic
    raise SystemExit("Pillow is required to resize and embed the existing product photos") from exc

USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
FONT_IMPORT_RE = re.compile(r'@import\s*(?:url\(\s*)?[\"\'](https://fonts\.googleapis\.com/[^\"\']+)[\"\']\s*\)?\s*;', re.I)
FONT_URL_RE = re.compile(r'url\(\s*[\"\']?(https://fonts\.gstatic\.com/[^\"\')\s]+)[\"\']?\s*\)', re.I)
SCRIPT_TAG_RE = re.compile(r"<script\b[^>]*>.*?</script\s*>", re.I | re.S)


def request_bytes(url: str, timeout: int = 45) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as response:
        if not 200 <= response.status < 300:
            raise RuntimeError(f"Download failed with HTTP {response.status}")
        return response.read()


def load_seed(project_root: Path) -> dict[str, Any]:
    # A finite tsx import is deliberate: keep the snapshot data sourced directly
    # from the authoritative TypeScript exports instead of duplicating it here.
    expression = (
        'import {products,packages,trackingRecords,HERO_IMAGE} from "./shared/shop.ts"; '
        'console.log(JSON.stringify({products,packages,trackingRecords,HERO_IMAGE}));'
    )
    result = subprocess.run(
        ["pnpm", "exec", "tsx", "-e", expression],
        cwd=project_root,
        check=True,
        capture_output=True,
        text=True,
    )
    lines = [line for line in result.stdout.splitlines() if line.strip()]
    if not lines:
        raise RuntimeError("tsx import produced no seed data")
    seed = json.loads(lines[-1])
    for key in ("products", "packages", "trackingRecords", "HERO_IMAGE"):
        if key not in seed:
            raise RuntimeError(f"tsx seed data is missing {key}")
    return seed


def get_built_asset_paths(project_root: Path, source_html: str) -> tuple[Path, Path]:
    js_match = re.search(r'<script\b[^>]*\bsrc=[\"\']([^\"\']+\.js)[\"\'][^>]*>\s*</script\s*>', source_html, re.I)
    css_match = re.search(r'<link\b[^>]*\bhref=[\"\']([^\"\']+\.css)[\"\'][^>]*>', source_html, re.I)
    if not js_match or not css_match:
        raise RuntimeError("Built index.html must reference one CSS bundle and one JS bundle")

    def resolve_url_path(value: str) -> Path:
        parsed = urllib.parse.urlsplit(value)
        if parsed.scheme or parsed.netloc:
            raise RuntimeError("Built bundle unexpectedly references an external asset")
        relative = urllib.parse.unquote(parsed.path).lstrip("/")
        candidates = [project_root / "dist" / "public" / relative, project_root / "dist" / relative]
        for candidate in candidates:
            if candidate.is_file():
                return candidate
        raise RuntimeError(f"Unable to locate built asset {relative}")

    return resolve_url_path(js_match.group(1)), resolve_url_path(css_match.group(1))


def image_data_url(raw: bytes) -> tuple[str, dict[str, Any]]:
    with Image.open(io.BytesIO(raw)) as opened:
        image = opened.copy()
    original_size = list(image.size)
    image.thumbnail((1000, 1000), Image.Resampling.LANCZOS)
    # Preserve transparency if present; otherwise normalize photos to RGB.
    if image.mode in ("RGBA", "LA") or (image.mode == "P" and "transparency" in image.info):
        image = image.convert("RGBA")
    else:
        image = image.convert("RGB")
    buffer = io.BytesIO()
    image.save(buffer, format="WEBP", quality=88, method=6)
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    details = {
        "original_dimensions": original_size,
        "embedded_dimensions": list(image.size),
        "encoded_bytes": len(buffer.getvalue()),
        "sha256": hashlib.sha256(buffer.getvalue()).hexdigest(),
    }
    return "data:image/webp;base64," + encoded, details


def inline_fonts(css: str) -> tuple[str, int, list[dict[str, Any]]]:
    match = FONT_IMPORT_RE.search(css)
    if not match:
        # Unquoted url() imports may still contain semicolons in font weights.
        match = re.search(r'@import\s+url\(\s*(https://fonts\.googleapis\.com/[^\)\s]+)\s*\)\s*;', css, re.I)
    if not match:
        raise RuntimeError("No Google Fonts import was found in the built CSS")
    font_css_url = match.group(1)
    font_css = request_bytes(font_css_url).decode("utf-8")
    families = urllib.parse.parse_qs(urllib.parse.urlsplit(font_css_url).query).get("family", [])
    for family in families:
        name = family.split(":", 1)[0]
        if not re.search(r"font-family:\s*['\"]?" + re.escape(name), font_css):
            raise RuntimeError(f"Requested font family was not returned: {name}")
    font_urls = list(dict.fromkeys(FONT_URL_RE.findall(font_css)))
    if not font_urls:
        raise RuntimeError("Google Fonts CSS did not contain downloadable font files")

    # Keep downloads bounded; this may include multiple unicode subsets per
    # family so Lao, Thai, and Latin all render without network access.
    font_bytes: dict[str, bytes] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futures = {pool.submit(request_bytes, url): url for url in font_urls}
        for future in concurrent.futures.as_completed(futures):
            url = futures[future]
            font_bytes[url] = future.result()

    font_manifest: list[dict[str, Any]] = []
    for url in font_urls:
        data = font_bytes[url]
        parsed = urllib.parse.urlsplit(url)
        ext = Path(parsed.path).suffix.lower()
        mime = {".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf"}.get(ext, "application/octet-stream")
        data_url = f"data:{mime};base64," + base64.b64encode(data).decode("ascii")
        font_css = font_css.replace(url, data_url)
        font_manifest.append({
            "file": Path(parsed.path).name,
            "format": ext.lstrip(".") or "unknown",
            "encoded_bytes": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
        })

    css = css[:match.start()] + font_css + css[match.end():]
    # Google may return relative CSS metadata, but source URLs must never be
    # retained after embedding. Also ensure every font source is a data URL.
    residual_google_font_urls = re.findall(r"https?://fonts\.(?:googleapis|gstatic)\.com/[^\s)\"']+", css, re.I)
    if residual_google_font_urls:
        raise RuntimeError("Unembedded Google Fonts URLs remain in snapshot CSS")
    return css, len(font_urls), font_manifest


def js_string(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def bridge_and_fetch_script(seed: dict[str, Any]) -> str:
    products = seed["products"]
    packages = seed["packages"]
    records = seed["trackingRecords"]
    data_literal = js_string({"products": products, "packages": packages, "trackingRecords": records})
    return r'''/* LoomLink DEMO SNAPSHOT bridge and local mock APIs; no live backend. */
(() => {
  "use strict";
  const DEMO = __SNAPSHOT_SEED__;
  const nativeBridge = () => window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === "function";
  const post = (payload) => {
    if (!nativeBridge()) return false;
    try { window.ReactNativeWebView.postMessage(JSON.stringify(payload)); return true; }
    catch (error) { console.warn("Snapshot bridge message failed", error); return false; }
  };

  // Preserve platform clipboard behavior in ordinary browsers; in the native
  // wrapper the parent receives the documented {type, text} message.
  const originalClipboard = navigator.clipboard;
  const originalWriteText = originalClipboard && typeof originalClipboard.writeText === "function"
    ? originalClipboard.writeText.bind(originalClipboard) : null;
  const pendingCopies = new Map();
  let copySequence = 0;
  window.__loomlinkCopyResult = (id, ok) => {
    const pending = pendingCopies.get(String(id));
    if (!pending) return;
    pendingCopies.delete(String(id));
    clearTimeout(pending.timer);
    if (ok) pending.resolve();
    else pending.reject(new Error("Native clipboard copy failed"));
  };
  const clipboardProxy = new Proxy(originalClipboard || {}, {
    get(target, property) {
      if (property === "writeText") return (text) => {
        if (nativeBridge()) return new Promise((resolve, reject) => {
          const id = `loomlink-copy-${Date.now().toString(36)}-${(++copySequence).toString(36)}`;
          const timer = setTimeout(() => {
            pendingCopies.delete(id);
            reject(new Error("Native clipboard acknowledgement timed out"));
          }, 10000);
          pendingCopies.set(id, { resolve, reject, timer });
          if (!post({ type: "copy", text: String(text), id })) {
            clearTimeout(timer);
            pendingCopies.delete(id);
            reject(new Error("Native clipboard bridge is unavailable"));
          }
        });
        if (originalWriteText) return originalWriteText(text);
        return Promise.reject(new Error("Clipboard is unavailable"));
      };
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    }
  });
  try { Object.defineProperty(navigator, "clipboard", { configurable: true, get: () => clipboardProxy }); }
  catch (_) {
    try { if (originalClipboard) originalClipboard.writeText = clipboardProxy.writeText; }
    catch (_) { /* Keep original browser clipboard when the property is locked. */ }
  }

  const originalOpen = window.open.bind(window);
  window.open = function(url, target, features) {
    if (nativeBridge()) { post({ type: "open", url: String(url ?? "") }); return null; }
    return originalOpen(url, target, features);
  };
  document.addEventListener("click", (event) => {
    if (!nativeBridge() || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!anchor) return;
    let url;
    try { url = new URL(anchor.href, window.location.href); } catch (_) { return; }
    if ((url.protocol === "http:" || url.protocol === "https:") && url.origin !== window.location.origin) {
      event.preventDefault();
      post({ type: "open", url: url.href });
    }
  }, true);

  const response = (payload, status = 200) => new Response(JSON.stringify(payload), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-LoomLink-Snapshot": "demo" }
  });
  const originalFetch = window.fetch.bind(window);
  window.fetch = async function(input, init) {
    let url;
    try { url = new URL(input instanceof Request ? input.url : String(input), window.location.href); }
    catch (_) { return originalFetch(input, init); }
    if (url.pathname === "/api/catalog") {
      return response({ products: DEMO.products, packages: DEMO.packages, demo: true });
    }
    const tracking = url.pathname.match(/^\/api\/tracking\/([^/]+)\/?$/);
    if (tracking) {
      let id;
      try { id = decodeURIComponent(tracking[1]).toUpperCase(); } catch (_) { return response({ error: "Invalid tracking ID", demo: true }, 400); }
      if (!/^VNLA-\d{4}$/.test(id)) return response({ error: "Invalid tracking ID", demo: true }, 400);
      const record = DEMO.trackingRecords.find((entry) => entry.id === id);
      return record ? response({ record, demo: true }, 200) : response({ error: "Tracking record not found", demo: true }, 404);
    }
    if (url.pathname === "/api/shipping-estimate") {
      let body = {};
      try {
        const source = init && init.body !== undefined ? init.body : (input instanceof Request ? await input.clone().text() : "{}");
        body = typeof source === "string" ? JSON.parse(source || "{}") : source || {};
      } catch (_) { return response({ valid: false, error: "Invalid request body", demo: true }, 400); }
      if (typeof body === "number") body = { garments: body };
      const isCount = body.mode === "count" || body.garments !== undefined || body.garmentCount !== undefined || body.count !== undefined || body.quantity !== undefined;
      const raw = isCount
        ? (body.garments ?? body.garmentCount ?? body.count ?? body.quantity ?? body.value)
        : (body.weight ?? body.value);
      const value = Number(raw);
      const valid = Number.isFinite(value) && value > 0 && (!isCount || Number.isInteger(value));
      const weight = isCount ? value * 0.3 : value;
      return response({ valid, weight: valid ? weight : null, rate: valid && weight < 50 ? 500000 : null, demo: true });
    }
    return originalFetch(input, init);
  };
  window.__LOOMLINK_SNAPSHOT__ = Object.freeze({ demo: true, liveBackend: false });
  const announceReady = () => post({ type: "ready" });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", announceReady, { once: true });
  else queueMicrotask(announceReady);
})();'''.replace("__SNAPSHOT_SEED__", data_literal)


def safe_inline_script(source: str) -> str:
    # The HTML tokenizer closes a script element even inside JS string literals.
    return re.sub(r"</script", r"<\\/script", source, flags=re.I)


def strip_external_scaffolding(source_html: str) -> str:
    # Delete bundle tags; they are inserted inline below. Remove platform config,
    # debug collectors, manifests/icons, external preconnects, and any dev HMR.
    source_html = re.sub(
        r'<script\b(?=[^>]*(?:src=[\"\'][^\"\']*(?:/api/platform/config\.js|/__manus__/|/@vite/|vite/client|assets/)[^\"\']*[\"\'])|[^>]*data-vite-dev-id)[^>]*>.*?</script\s*>',
        "", source_html, flags=re.I | re.S,
    )
    source_html = re.sub(
        r'<link\b(?=[^>]*(?:rel=[\"\'](?:icon|manifest|preconnect|dns-prefetch)[\"\']|href=[\"\'][^\"\']*manus-routes\.json))[^>]*>',
        "", source_html, flags=re.I,
    )
    source_html = re.sub(r'<link\b[^>]*\brel=[\"\']stylesheet[\"\'][^>]*>', "", source_html, flags=re.I)
    # Remove any remaining source-based JS entries, including unexpected Vite HMR.
    source_html = SCRIPT_TAG_RE.sub(lambda m: "" if re.search(r"\bsrc\s*=", m.group(0), re.I) else m.group(0), source_html)
    source_html = re.sub(r"\s*<script\s+type=[\"\']module[\"\']\s*>\s*</script\s*>", "", source_html, flags=re.I)
    source_html = re.sub(r"\s*<link\b[^>]*\brel=[\"\']icon[\"\'][^>]*>", "", source_html, flags=re.I)
    return source_html


def build_snapshot(project_root: Path, output: Path, asset_origin: str) -> dict[str, Any]:
    source_html_path = project_root / "dist" / "public" / "index.html"
    source_html = source_html_path.read_text(encoding="utf-8")
    js_path, css_path = get_built_asset_paths(project_root, source_html)
    js_source = js_path.read_text(encoding="utf-8")
    css_source = css_path.read_text(encoding="utf-8")
    seed = load_seed(project_root)

    # Enforce an origin-only input, accepting it only to download the known
    # stable /manus-storage/ source paths. Never persist this origin in output.
    parsed_origin = urllib.parse.urlsplit(asset_origin)
    if parsed_origin.scheme not in ("http", "https") or not parsed_origin.netloc or parsed_origin.path not in ("", "/") or parsed_origin.query or parsed_origin.fragment:
        raise ValueError("--asset-origin must be an http(s) origin without a path, query, or fragment")
    origin = f"{parsed_origin.scheme}://{parsed_origin.netloc}"
    image_paths = list(dict.fromkeys([seed["HERO_IMAGE"], *(p["image"] for p in seed["products"])]))
    if len(image_paths) != 8:
        raise RuntimeError(f"Expected the hero and seven product photos (8 unique paths), found {len(image_paths)}")
    for path in image_paths:
        parsed = urllib.parse.urlsplit(path)
        if parsed.scheme or parsed.netloc or not parsed.path.startswith("/manus-storage/async-images/"):
            raise RuntimeError(f"Refusing unexpected image path in authoritative seed data: {path}")

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        futures = {pool.submit(request_bytes, origin + path): path for path in image_paths}
        downloaded: dict[str, bytes] = {}
        for future in concurrent.futures.as_completed(futures):
            downloaded[futures[future]] = future.result()

    replacements: dict[str, str] = {}
    image_manifest: list[dict[str, Any]] = []
    for path in image_paths:
        data_url, details = image_data_url(downloaded[path])
        replacements[path] = data_url
        image_manifest.append({"asset": Path(path).name, **details})

    # Replace only the exact image resource strings in this built snapshot bundle.
    for path, data_url in replacements.items():
        count = js_source.count(path)
        if count < 1:
            raise RuntimeError(f"Built JS did not contain seeded image path {Path(path).name}")
        js_source = js_source.replace(path, data_url)

    css_source, font_count, font_manifest = inline_fonts(css_source)
    if re.search(r"https?://fonts\.(?:googleapis|gstatic)\.com/", css_source, re.I):
        raise RuntimeError("External font dependencies remain in CSS")

    snapshot = strip_external_scaffolding(source_html)
    css_tag = "<style>\n" + css_source.replace("</style", "<\\/style") + "\n</style>"
    snapshot = re.sub(r"</head\s*>", css_tag + "\n</head>", snapshot, count=1, flags=re.I)
    demo_seed = {
        **seed,
        "products": [{**product, "image": replacements[product["image"]]} for product in seed["products"]],
    }
    bridge = safe_inline_script(bridge_and_fetch_script(demo_seed))
    bundled_js = safe_inline_script(js_source)
    scripts = (
        "\n<!-- Demo-only local API and native bridge must run before the React app. -->\n"
        "<script>" + bridge + "</script>\n"
        "<script type=\"module\">" + bundled_js + "</script>\n"
    )
    snapshot = re.sub(r"</body\s*>", lambda match: scripts + "</body>", snapshot, count=1, flags=re.I)
    if "</head>" not in snapshot.lower() or "</body>" not in snapshot.lower():
        raise RuntimeError("Could not inject inlined resources into the built HTML")
    if re.search(r"<script\b[^>]*\bsrc\s*=", snapshot, re.I):
        raise RuntimeError("External script source remains in generated snapshot")
    if re.search(r"<link\b[^>]*\brel=[\"\'](?:preconnect|icon|manifest)[\"\']", snapshot, re.I):
        raise RuntimeError("External scaffold link remains in generated snapshot")
    if re.search(r"https?://fonts\.(?:googleapis|gstatic)\.com/", snapshot, re.I):
        raise RuntimeError("Remote Google Fonts URL remains in generated snapshot")

    # Mark the artifact as a demo snapshot without changing the React application.
    snapshot = snapshot.replace(
        "<title>LoomLink | Vietnam–Laos Clothing &amp; Sourcing Services</title>",
        "<title>LoomLink | DEMO SNAPSHOT — offline sample data</title>",
    )
    if "<title>" in snapshot and "DEMO SNAPSHOT" not in snapshot:
        snapshot = re.sub(r"<title>.*?</title>", "<title>LoomLink | DEMO SNAPSHOT — offline sample data</title>", snapshot, count=1, flags=re.I | re.S)
    snapshot = snapshot.replace("<head>", '<head>\n    <meta name="loomlink-snapshot-status" content="DEMO SNAPSHOT: offline sample data; not a live backend" />', 1)
    snapshot = "<!-- LoomLink static DEMO SNAPSHOT. All API responses are local mock data, not a live backend. -->\n" + snapshot

    snapshot = re.sub(r"(?m)^[ \t]+$", "", snapshot)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(snapshot, encoding="utf-8")
    commit_result = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=project_root, check=True, capture_output=True, text=True
    )
    manifest = {
        "artifact": output.name,
        "kind": "source-only static demo snapshot",
        "backend": "mock responses; not live",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source_website_commit": commit_result.stdout.strip(),
        "embedded_image_count": len(image_manifest),
        "embedded_font_file_count": font_count,
        "embedded_images": image_manifest,
        "embedded_fonts": font_manifest,
        "source_built_js_bytes": js_path.stat().st_size,
        "source_built_css_bytes": css_path.stat().st_size,
        "snapshot_html_bytes": output.stat().st_size,
    }
    manifest_path = output.with_name("site.manifest.json")
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return manifest


def main() -> int:
    default_root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project-root", type=Path, default=default_root, help="LoomLink website project root (default: exporter-relative root)")
    parser.add_argument("--output", type=Path, default=default_root / "mobile-preview" / "assets" / "site.html", help="Snapshot HTML output (default: mobile-preview/assets/site.html)")
    parser.add_argument("--asset-origin", required=True, help="Temporary Preview origin used only to retrieve existing image bytes; never saved")
    args = parser.parse_args()
    root = args.project_root.expanduser().resolve()
    output = args.output.expanduser()
    if not output.is_absolute():
        output = (root / output).resolve()
    else:
        output = output.resolve()
    manifest = build_snapshot(root, output, args.asset_origin)
    print(json.dumps({
        "status": "generated",
        "html": str(output),
        "manifest": str(output.with_name("site.manifest.json")),
        "source_website_commit": manifest["source_website_commit"],
        "embedded_images": manifest["embedded_image_count"],
        "embedded_fonts": manifest["embedded_font_file_count"],
        "html_bytes": manifest["snapshot_html_bytes"],
    }, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"snapshot exporter failed: {exc}", file=sys.stderr)
        raise
