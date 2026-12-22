"""Walk the visible Isaco EPC catalog and save its category/part images.

Authentication is performed by the operator in a headed browser. Navigation is
through the site's rendered catalog cards and grid pager; this script does not
call undocumented endpoints, conceal automation, or solve access challenges.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import mimetypes
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    from playwright.sync_api import Error as PlaywrightError
    from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
    from playwright.sync_api import sync_playwright
except ImportError:  # Allow --help and syntax checks before browser dependencies are installed.
    class PlaywrightError(Exception):
        pass

    class PlaywrightTimeoutError(PlaywrightError):
        pass

    sync_playwright = None


BASE_URL = "https://b2b.isaco.ir"
EPC_PAGE = f"{BASE_URL}/epc"
PROFILE_DIR = Path.home() / ".isaco-price-collector-profile"
CARD_SELECTOR = "div[class*='sc-hBbWxd']"
BLOCK_MARKERS = ("captcha", "دسترسی غیرمجاز", "حساب کاربری قفل", "too many requests")
TRANSIENT_MARKERS = ("سرور در دسترس نمیباشد", "سرور در دسترس نمی‌باشد", "server unavailable", "network error", "this site can't be reached", "err_network_changed", "could not be loaded")


class CollectorCancelled(Exception):
    pass


def ensure_not_cancelled(cancel_file: Path | None) -> None:
    if cancel_file is not None and cancel_file.exists():
        raise CollectorCancelled("Cancellation requested by the Admin panel.")


def browser_headless() -> bool:
    """Use an interactive browser on desktops and headless Chromium on display-less servers."""
    configured = os.environ.get("ISACO_HEADLESS", "").strip().lower()
    if configured in {"1", "true", "yes", "on"}:
        return True
    if configured in {"0", "false", "no", "off"}:
        return False
    return os.name != "nt" and not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))


def browser_channel() -> str | None:
    """Prefer the installed Edge on Windows when Playwright's bundled Chromium is unavailable."""
    configured = os.environ.get("ISACO_BROWSER_CHANNEL", "").strip()
    if configured.casefold() in {"bundled", "chromium", "none"}:
        return None
    if configured:
        return configured
    return "msedge" if os.name == "nt" else None


def raise_for_transient_site_error(page: Any) -> None:
    body = page.locator("body").inner_text(timeout=10_000).casefold()
    if any(marker.casefold() in body for marker in TRANSIENT_MARKERS):
        raise PlaywrightError("Isaco displayed a temporary server/network error; the EPC branch will be retried.")


def normalize_digits(value: str) -> str:
    return value.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))


def visible_cards(page: Any) -> list[dict[str, Any]]:
    return page.locator(CARD_SELECTOR).evaluate_all(
        "nodes => nodes.filter(n => n.getClientRects().length).map(n => ({"
        "name:(n.innerText||'').trim(), image:n.querySelector('img')?.src||''}))"
    )


def wait_for_epc_catalog(page: Any, timeout_seconds: int = 600, headless: bool = False, cancel_file: Path | None = None) -> None:
    if headless:
        timeout_seconds = min(timeout_seconds, 180)
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        ensure_not_cancelled(cancel_file)
        try:
            if "isaco.ir" in page.url and (page.locator(CARD_SELECTOR).count() > 0 or page.locator("table.k-grid-table").count() > 0):
                return
            body = page.locator("body").inner_text(timeout=5_000).lower()
            if any(marker.casefold() in body.casefold() for marker in TRANSIENT_MARKERS):
                raise PlaywrightError("Isaco is temporarily unavailable while opening the EPC catalog.")
            if any(marker.lower() in body for marker in BLOCK_MARKERS):
                raise RuntimeError("The Isaco page shows a CAPTCHA, account restriction, or rate-limit message; the EPC crawl was stopped.")
        except PlaywrightTimeoutError:
            pass
        time.sleep(2)
    if headless:
        raise RuntimeError("No authenticated Isaco session became available in headless mode. Sign in once with this profile on an interactive desktop, then retry.")
    raise RuntimeError("Sign-in did not finish within 10 minutes. The visible browser session remains available for another attempt.")


def page_signature(page: Any) -> str:
    return page.locator("body").evaluate(
        "b => JSON.stringify(["
        "[...b.querySelectorAll(\"div[class*='sc-hBbWxd']\")].filter(n=>n.getClientRects().length).map(n=>(n.innerText||'').trim()),"
        "[...b.querySelectorAll('table.k-grid-table tbody tr')].map(r=>(r.innerText||'').trim()),"
        "b.querySelectorAll('table.k-grid-table').length])"
    )


def wait_catalog_change(page: Any, previous: str, timeout_ms: int) -> bool:
    try:
        page.wait_for_function(
            "before => JSON.stringify(["
            "[...document.querySelectorAll(\"div[class*='sc-hBbWxd']\")].filter(n=>n.getClientRects().length).map(n=>(n.innerText||'').trim()),"
            "[...document.querySelectorAll('table.k-grid-table tbody tr')].map(r=>(r.innerText||'').trim()),"
            "document.querySelectorAll('table.k-grid-table').length]) !== before",
            arg=previous,
            timeout=timeout_ms,
        )
        return True
    except PlaywrightTimeoutError:
        return False


def save_data_image(data_uri: str, asset_dir: Path) -> str | None:
    match = re.fullmatch(r"data:(image/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)", data_uri or "")
    if not match:
        return None
    mime, encoded = match.groups()
    try:
        raw = base64.b64decode(re.sub(r"\s+", "", encoded), validate=True)
    except (ValueError, base64.binascii.Error):
        return None
    if not raw:
        return None
    if raw.startswith((b"GIF87a", b"GIF89a")):
        extension = ".gif"
    elif raw.startswith(b"\xff\xd8\xff"):
        extension = ".jpg"
    elif raw.startswith(b"\x89PNG\r\n\x1a\n"):
        extension = ".png"
    elif raw.startswith(b"RIFF") and raw[8:12] == b"WEBP":
        extension = ".webp"
    else:
        extension = mimetypes.guess_extension(mime) or ".img"
    if extension == ".jpe":
        extension = ".jpg"
    digest = hashlib.sha256(raw).hexdigest()
    asset_dir.mkdir(parents=True, exist_ok=True)
    target = asset_dir / f"{digest[:24]}{extension}"
    if not target.exists():
        temporary = target.with_suffix(target.suffix + ".partial")
        temporary.write_bytes(raw)
        temporary.replace(target)
    return str(target)


def extract_categories(cards: list[dict[str, Any]], path: list[str], asset_dir: Path) -> list[dict[str, Any]]:
    records = []
    for card in cards:
        image_path = save_data_image(card.get("image", ""), asset_dir)
        records.append({
            "name": card["name"],
            "parentPath": path,
            "path": [*path, card["name"]],
            "imageFile": image_path,
            "source": "isaco-b2b-visible-epc",
        })
    return records


def extract_grid_rows(page: Any) -> list[dict[str, str]]:
    return page.locator("table.k-grid-table tbody tr.k-master-row").evaluate_all(
        "rows => rows.map(row => Array.from(row.querySelectorAll(':scope > td')).map(cell=>(cell.innerText||'').trim()))"
    )


def parse_vehicle_configuration(path: list[str]) -> dict[str, Any] | None:
    # EPC card levels: vehicle group, model, body/submodel, exact variant.
    if len(path) < 4:
        return None
    variant = path[3]
    match = re.match(r"\s*(\d+)\s*-\s*(.*)", variant)
    tail = match.group(2).strip() if match else variant
    code_match = re.match(r"(\d{5,12})\s+(.*)", tail)
    return {
        "isacoVehicleVariantId": match.group(1) if match else "",
        "isacoVehicleCode": code_match.group(1) if code_match else "",
        "vehicleGroup": path[0],
        "vehicleModel": path[1],
        "vehicleSubmodel": path[2],
        "description": code_match.group(2).strip() if code_match else tail,
        "catalogPath": path[:4],
    }


def read_part_details(page: Any, row_index: int, code: str) -> dict[str, Any]:
    """Read the visible details dialog, including replacement/alternative codes."""
    dialog = page.locator(".k-widget.k-window.k-dialog")
    try:
        row = page.locator("table.k-grid-table tbody tr.k-master-row").nth(row_index)
        row.locator("img[title='جزئیات']").click()
        dialog.wait_for(state="visible", timeout=12_000)
        pairs = dialog.locator("table tr").evaluate_all(
            "rows => rows.map(row => Array.from(row.querySelectorAll(':scope > td')).map(cell=>(cell.innerText||'').trim()))"
        )
        fields: dict[str, str] = {}
        for pair in pairs:
            for label, value in zip(pair[::2], pair[1::2]):
                if label:
                    fields[label.strip()] = value.strip()
        replacement_text = fields.get("قطعات جایگزین", "")
        alternative_text = fields.get("آلترناتیو", "")
        code_pattern = re.compile(r"(?<!\d)(\d{5,12})(?!\d)")
        result = {
            "detailsObserved": True,
            "technicalDescription": fields.get("شرح تکمیلی", ""),
            "wiringNumber": fields.get("شماره وایرینگ", ""),
            "wiringHarnessNumber": fields.get("شماره دسته سیم", ""),
            "partStatus": fields.get("وضعیت", ""),
            "replacementText": replacement_text,
            "replacementCodes": list(dict.fromkeys(code_pattern.findall(normalize_digits(replacement_text)))),
            "alternativeText": alternative_text,
            "alternativeCodes": list(dict.fromkeys(code_pattern.findall(normalize_digits(alternative_text)))),
            "warrantyEligible": fields.get("گارانتی پذیر", ""),
            "rescueEligible": fields.get("امداد پذیر", ""),
        }
        dialog.get_by_role("button", name="انصراف", exact=True).click()
        dialog.wait_for(state="hidden", timeout=5_000)
        return result
    except (PlaywrightTimeoutError, PlaywrightError) as error:
        if dialog.count() and dialog.is_visible():
            close = dialog.locator("a[aria-label='Close']")
            if close.count():
                close.click()
        return {"detailsObserved": False, "detailsError": str(error), "code": code}


def extract_diagram(page: Any, asset_dir: Path) -> str | None:
    button = page.get_by_role("button", name="بزرگنمایی", exact=True)
    if button.count() == 0:
        return None
    button.click()
    try:
        image = page.locator("img.lb-img")
        image.wait_for(state="visible", timeout=5_000)
        return save_data_image(image.get_attribute("src") or "", asset_dir)
    except PlaywrightTimeoutError:
        return None
    finally:
        close = page.locator(".lb-button.close")
        if close.count():
            close.click()


def collect_leaf(page: Any, category_path: list[str], asset_dir: Path, pause: float) -> list[dict[str, Any]]:
    """Read all visible EPC rows on a leaf page and link each to its page diagram."""
    items: list[dict[str, Any]] = []
    seen_pages: set[str] = set()
    pager_next = page.locator("a.k-pager-nav[title='بعدی']")
    while True:
        rows = extract_grid_rows(page)
        if not rows:
            break
        signature = "\n".join("\t".join(row) for row in rows)
        if signature in seen_pages:
            break
        seen_pages.add(signature)
        diagram = extract_diagram(page, asset_dir)
        for row_index, cells in enumerate(rows):
            if len(cells) < 5:
                continue
            code = normalize_digits(cells[1]).strip()
            name = cells[2].strip()
            if not code or not name:
                continue
            item = {
                "code": code,
                "name": name,
                "imageGuideNumber": normalize_digits(cells[0]).strip(),
                "quantityInVehicle": normalize_digits(cells[3]).strip(),
                "applicationCount": normalize_digits(cells[4]).strip(),
                "categoryPath": list(category_path),
                "imageFiles": [diagram] if diagram else [],
                "source": "isaco-b2b-visible-epc",
            }
            vehicle = parse_vehicle_configuration(category_path)
            if vehicle:
                item["compatibleVehicles"] = [{**vehicle, "quantityInVehicle": item["quantityInVehicle"]}]
                item["vehicleApplications"] = [{
                    "vehicleGroup": vehicle["vehicleGroup"],
                    "modelDescription": vehicle["description"],
                    "quantity": item["quantityInVehicle"],
                }]
            item.update(read_part_details(page, row_index, code))
            items.append(item)
            time.sleep(pause)
        if pager_next.count() == 0 or "k-state-disabled" in (pager_next.get_attribute("class") or ""):
            break
        # wait_catalog_change compares the full catalog signature. Passing the
        # row-only signature here made the condition immediately true and could
        # read the old page again on slow connections.
        before = page_signature(page)
        pager_next.click()
        if not wait_catalog_change(page, before, 15_000):
            break
        time.sleep(pause)
    return items


def write_checkpoint(state: dict[str, Any], checkpoint: Path) -> None:
    state["observedAt"] = datetime.now(timezone.utc).isoformat()
    temporary = checkpoint.with_suffix(checkpoint.suffix + ".tmp")
    temporary.parent.mkdir(parents=True, exist_ok=True)
    temporary.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(checkpoint)


def update_job_progress(path: Path | None, progress: dict[str, Any]) -> None:
    if path is None:
        return
    try:
        status = json.loads(path.read_text(encoding="utf-8"))
        if status.get("state") != "running":
            return
        status["progress"] = progress
        status["updatedAt"] = datetime.now(timezone.utc).isoformat()
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_text(json.dumps(status, ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(path)
    except (OSError, json.JSONDecodeError):
        # Progress display is best-effort; it must never interrupt collection.
        return


def process_catalog_node(page: Any, state: dict[str, Any], indexes: list[int], asset_dir: Path, pause: float) -> None:
    page.goto(EPC_PAGE, wait_until="domcontentloaded", timeout=120_000)
    initial_text = page.locator("body").inner_text().lower()
    if any(marker.casefold() in initial_text.casefold() for marker in TRANSIENT_MARKERS):
        raise PlaywrightError("Isaco displayed a temporary server/network error; the EPC branch will be retried.")
    page.locator(CARD_SELECTOR).first.wait_for(state="visible", timeout=90_000)
    visible_text = page.locator("body").inner_text().lower()
    if any(marker.casefold() in visible_text.casefold() for marker in TRANSIENT_MARKERS):
        raise PlaywrightError("Isaco displayed a temporary server/network error; the EPC branch will be retried.")
    if any(marker.lower() in visible_text for marker in BLOCK_MARKERS):
        raise RuntimeError("The EPC page shows a CAPTCHA, access restriction, or rate-limit message; the crawl was stopped.")
    if "isaco.ir" not in page.url:
        raise RuntimeError("The visible browser is not on the Isaco EPC catalog.")

    path_names: list[str] = []
    for level, card_index in enumerate(indexes):
        cards = visible_cards(page)
        if card_index >= len(cards):
            raise PlaywrightTimeoutError(f"Catalog card {card_index} is missing at depth {level}.")
        parent_names = [entry.get("name", "") for entry in state.get("pathCache", {}).get("/".join(map(str, indexes[:level])), [])]
        signature = page_signature(page)
        page.locator(CARD_SELECTOR).nth(card_index).click(timeout=30_000)
        if not wait_catalog_change(page, signature, 30_000):
            raise PlaywrightTimeoutError(f"No catalog change appeared after selecting card {card_index}.")
        chosen = cards[card_index]["name"]
        state.setdefault("pathCache", {})["/".join(map(str, indexes[:level + 1]))] = [{"name": name} for name in [*parent_names, chosen]]
        path_names = [*parent_names, chosen]
        time.sleep(pause)

    cards = visible_cards(page)
    state["categories"].extend(extract_categories(cards, path_names if indexes else [], asset_dir))
    if cards:
        known_pending = {tuple(path) for path in state["pending"]}
        for child_index in range(len(cards)):
            child_path = [*indexes, child_index]
            if tuple(child_path) not in known_pending and tuple(child_path) not in {tuple(path) for path in state["completed"]}:
                state["pending"].append(child_path)
                known_pending.add(tuple(child_path))
    else:
        state["catalogItems"].extend(collect_leaf(page, path_names if indexes else [], asset_dir, pause))
    state["completed"].append(indexes)


def walk_catalog(page: Any, asset_dir: Path, checkpoint: Path, max_nodes: int, pause: float, resume: bool, network_retries: int, job_status: Path | None = None, cancel_file: Path | None = None) -> dict[str, Any]:
    if resume and checkpoint.is_file():
        state = json.loads(checkpoint.read_text(encoding="utf-8"))
    else:
        state = {"pending": [[]], "completed": [], "categories": [], "catalogItems": [], "unmatched": []}
    completed = {tuple(path) for path in state.get("completed", [])}
    processed = len(completed)

    while state["pending"] and (max_nodes <= 0 or processed < max_nodes):
        ensure_not_cancelled(cancel_file)
        indexes = state["pending"].pop(0)
        if tuple(indexes) in completed:
            continue
        current = " / ".join(map(str, indexes)) or "ریشه کاتالوگ"
        update_job_progress(job_status, {"completedNodes": processed, "pendingBranches": len(state["pending"]) + 1, "current": current})
        try:
            for attempt in range(network_retries + 1):
                try:
                    process_catalog_node(page, state, indexes, asset_dir, pause)
                    break
                except (PlaywrightError, OSError) as error:
                    if attempt >= network_retries:
                        raise RuntimeError(f"EPC branch {indexes} failed after {attempt + 1} attempts: {error}") from error
                    delay = min(120.0, max(2.0, pause) * (2 ** attempt))
                    print(f"Temporary network/browser error in EPC branch {indexes}; retry {attempt + 1}/{network_retries} in {delay:.0f}s")
                    time.sleep(delay)
            completed.add(tuple(indexes))
            processed += 1
        except BaseException:
            if tuple(indexes) not in completed and tuple(indexes) not in {tuple(path) for path in state["pending"]}:
                state["pending"].insert(0, indexes)
            write_checkpoint(state, checkpoint)
            update_job_progress(job_status, {"completedNodes": processed, "pendingBranches": len(state["pending"]), "current": current})
            raise

        # De-duplicate records and durably checkpoint so a long catalog walk can resume.
        state["categories"] = list({tuple(item["path"]): item for item in state["categories"]}.values())
        state["catalogItems"] = list({(item["code"], item["name"], tuple(item["categoryPath"])): item for item in state["catalogItems"]}.values())
        write_checkpoint(state, checkpoint)
        update_job_progress(job_status, {"completedNodes": processed, "pendingBranches": len(state["pending"]), "current": ""})
        if processed % 25 == 0:
            print(f"Progress: {processed} catalog nodes, {len(state['catalogItems'])} part rows, {len(state['categories'])} categories")
    return state


def build_source_items(catalog_items: list[dict[str, Any]], observed_at: str) -> list[dict[str, Any]]:
    """Fold repeated vehicle applications into one safe admin match row."""
    grouped: dict[tuple[str, str], dict[str, Any]] = {}
    array_fields = (
        "categoryPaths", "imageFiles", "categoryImageFiles", "compatibleVehicles",
        "vehicleApplications", "replacementCodes", "alternativeCodes",
    )
    for item in catalog_items:
        key = (item["code"], item["name"])
        source = grouped.setdefault(key, {
            "code": item["code"], "name": item["name"], "categoryPath": item["categoryPath"],
            "categoryPaths": [], "imageFiles": [], "categoryImageFiles": [],
            "compatibleVehicles": [], "vehicleApplications": [], "replacementCodes": [],
            "alternativeCodes": [], "replacementText": "", "alternativeText": "",
            "technicalDescription": "", "source": item.get("source", "isaco-b2b-visible-epc"),
            "imageUrls": [], "observedAt": observed_at,
        })
        for field in array_fields:
            values = item.get(field, [])
            if not isinstance(values, list):
                continue
            existing = {json.dumps(value, ensure_ascii=False, sort_keys=True) for value in source[field]}
            for value in values:
                serialized = json.dumps(value, ensure_ascii=False, sort_keys=True)
                if serialized not in existing:
                    source[field].append(value)
                    existing.add(serialized)
        for field in ("replacementText", "alternativeText", "technicalDescription", "wiringNumber", "wiringHarnessNumber", "partStatus", "warrantyEligible", "rescueEligible"):
            value = item.get(field, "")
            if value and not source.get(field):
                source[field] = value
        source["detailsObserved"] = source.get("detailsObserved", True) and item.get("detailsObserved", False)
    for source in grouped.values():
        if source["categoryPaths"]:
            source["categoryPath"] = source["categoryPaths"][0]
    return list(grouped.values())


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Visible UI crawler for Isaco's vehicle EPC catalog.")
    parser.add_argument("--output", type=Path, default=Path("isaco-epc-snapshot.json"), help="Catalog JSON output")
    parser.add_argument("--assets", type=Path, default=Path("isaco-epc-assets"), help="Directory for category images and diagrams")
    parser.add_argument("--checkpoint", type=Path, help="Resume checkpoint; defaults to <output>.checkpoint.json")
    parser.add_argument("--job-status", type=Path, help="Admin runner status JSON updated with live collection progress")
    parser.add_argument("--cancel-file", type=Path, help="Admin cancellation marker checked throughout a long run")
    parser.add_argument("--resume", action="store_true", help="Continue pending catalog branches from the checkpoint")
    parser.add_argument("--max-nodes", type=int, default=0, help="Stop after this many catalog nodes (0 means until done)")
    parser.add_argument("--pause", type=float, default=1.2, help="Visible UI courtesy pause in seconds (minimum 0.5)")
    parser.add_argument("--profile-dir", type=Path, default=PROFILE_DIR, help="Persistent browser profile for operator login")
    parser.add_argument("--scheduled", action="store_true", help="Run in a scheduled interactive session; requires an already signed-in browser profile")
    parser.add_argument("--admin-triggered", action="store_true", help="Wait in the visible browser for an operator to complete a first-time Isaco sign-in")
    parser.add_argument("--network-retries", type=int, default=5, help="Retries for transient browser/network errors per catalog branch")
    args = parser.parse_args()
    if args.max_nodes < 0 or args.pause < 0.5 or args.network_retries < 0 or args.network_retries > 20:
        parser.error("--max-nodes must be >= 0, --pause must be >= 0.5, and --network-retries must be between 0 and 20")
    checkpoint = args.checkpoint or args.output.with_suffix(".checkpoint.json")

    if sync_playwright is None:
        parser.error("Playwright is not installed. Run: python -m pip install -r requirements-isaco-collector.txt")
    print(f"Opening visible browser for {BASE_URL}. Sign in manually if prompted.")
    if args.scheduled:
        print("Scheduled mode: checking the existing visible browser session; sign-in is never automated.")
    elif args.admin_triggered:
        print("If prompted, sign in manually in the visible browser; the EPC crawl starts automatically after the catalog is available.")
        update_job_progress(args.job_status, {"completedNodes": 0, "pendingBranches": 1, "current": "در انتظار ورود و آماده‌شدن کاتالوگ EPC ایساکو"})
    else:
        print("After login, leave the browser open and press Enter here to begin the catalog walk.")
    try:
        with sync_playwright() as playwright:
            ensure_not_cancelled(args.cancel_file)
            headless = browser_headless()
            context = playwright.chromium.launch_persistent_context(
                str(args.profile_dir), channel=browser_channel(), headless=headless,
                accept_downloads=True, viewport={"width": 1440, "height": 1000}
            )
            try:
                page = context.pages[0] if context.pages else context.new_page()
                page.set_default_navigation_timeout(120_000)
                for attempt in range(args.network_retries + 1):
                    try:
                        page.goto(EPC_PAGE, wait_until="domcontentloaded")
                        if args.admin_triggered:
                            wait_for_epc_catalog(page, headless=headless, cancel_file=args.cancel_file)
                        break
                    except (PlaywrightError, OSError) as error:
                        if attempt >= args.network_retries:
                            raise RuntimeError(f"Could not open the Isaco EPC page after {attempt + 1} attempts: {error}") from error
                        delay = min(120.0, max(2.0, args.pause) * (2 ** attempt))
                        print(f"Isaco EPC page temporarily unavailable; retry {attempt + 1}/{args.network_retries} in {delay:.0f}s")
                        time.sleep(delay)
                if not args.admin_triggered and not args.scheduled:
                    input("Press Enter when the signed-in EPC catalog is visible… ")
                update_job_progress(args.job_status, {"completedNodes": 0, "pendingBranches": 1, "current": "نشست ایساکو آماده شد"})
                if "isaco.ir" not in page.url:
                    raise RuntimeError("The Isaco session is not signed in or the EPC catalog did not load.")
                state = walk_catalog(page, args.assets, checkpoint, args.max_nodes, args.pause, args.resume, args.network_retries, args.job_status, args.cancel_file)
            finally:
                context.close()
        snapshot = {
            "source": "isaco-b2b-visible-epc",
            "observedAt": state.get("observedAt", datetime.now(timezone.utc).isoformat()),
            "categories": state.get("categories", []),
            "catalogItems": state.get("catalogItems", []),
            "sourceItems": [],
            "unmatchedCodes": state.get("unmatched", []),
            "pendingBranches": len(state.get("pending", [])),
            "checkpoint": str(checkpoint.resolve()),
            "assetsDirectory": str(args.assets.resolve()),
            "complete": not state.get("pending"),
        }
        category_images = {
            tuple(category.get("path", [])): category.get("imageFile")
            for category in snapshot["categories"]
            if category.get("imageFile")
        }
        for item in snapshot["catalogItems"]:
            path = item.get("categoryPath", [])
            item["categoryImageFiles"] = list(dict.fromkeys(
                image for depth in range(1, len(path) + 1)
                if (image := category_images.get(tuple(path[:depth])))
            ))
        snapshot["sourceItems"] = build_source_items(snapshot["catalogItems"], snapshot["observedAt"])
        args.output.parent.mkdir(parents=True, exist_ok=True)
        temporary = args.output.with_suffix(args.output.suffix + ".tmp")
        temporary.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(args.output)
        print(f"Saved {len(snapshot['categories']):,} category images and {len(snapshot['catalogItems']):,} part rows to {args.output.resolve()}")
        if snapshot["pendingBranches"]:
            print(f"{snapshot['pendingBranches']:,} branches remain. Continue with --resume.")
        return 0
    except KeyboardInterrupt:
        print(f"Stopped by operator. The checkpoint is retained at {checkpoint.resolve()}; use --resume to continue.", file=sys.stderr)
        return 130
    except CollectorCancelled as error:
        print(f"Cancelled: {error}. The checkpoint is retained at {checkpoint.resolve()}.", file=sys.stderr)
        return 130
    except (OSError, RuntimeError, PlaywrightTimeoutError, PlaywrightError) as error:
        print(f"Stopped: {error}", file=sys.stderr)
        print(f"The checkpoint is retained at {checkpoint.resolve()}; use --resume to continue.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
