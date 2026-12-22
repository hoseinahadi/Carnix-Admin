"""Collect Isaco price rows through the normal, visible B2B web interface.

This helper does not call private endpoints, hide browser automation, or solve
CAPTCHAs. The operator signs in manually in the visible browser window.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import unicodedata
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlencode
from urllib.request import Request, urlopen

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
PRICE_PAGE = f"{BASE_URL}/PriceList"
EPC_PAGE = f"{BASE_URL}/epc"
EPC_SEARCH_PAGE = f"{BASE_URL}/SearchEpc"
PROFILE_DIR = Path.home() / ".isaco-price-collector-profile"
BLOCK_MARKERS = ("captcha", "دسترسی غیرمجاز", "حساب کاربری قفل", "too many requests")
TRANSIENT_MARKERS = ("سرور در دسترس نمیباشد", "سرور در دسترس نمی‌باشد", "server unavailable", "network error", "this site can't be reached", "err_network_changed", "could not be loaded")


class CollectorCancelled(Exception):
    pass


def ensure_not_cancelled(cancel_file: Path | None) -> None:
    if cancel_file is not None and cancel_file.exists():
        raise CollectorCancelled("Cancellation requested by the Admin panel.")


def normalize_digits(value: str) -> str:
    return value.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))


def normalize_code(value: str) -> str:
    value = unicodedata.normalize("NFKC", normalize_digits(value))
    return re.sub(r"[\s\u200c-]", "", value).upper()


def normalize_name(value: str) -> str:
    value = unicodedata.normalize("NFKC", normalize_digits(value)).replace("ي", "ی").replace("ى", "ی").replace("ك", "ک")
    value = re.sub(r"[\u064b-\u065f\u0670]", "", value)
    return re.sub(r"[\s\u200c]+", " ", value).strip().casefold()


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
        raise PlaywrightError("Isaco displayed a temporary server/network error; this product was not marked unmatched.")


def parse_price(value: str) -> int | None:
    digits = normalize_digits(value).replace(",", "").replace("٬", "").strip()
    if not digits:
        return None
    match = re.search(r"\d+", digits)
    return int(match.group()) if match else None


def wait_for_price_page(page: Any, timeout_seconds: int = 600, headless: bool = False, cancel_file: Path | None = None) -> None:
    """Allow an operator to sign in in the visible browser on first run."""
    if headless:
        timeout_seconds = min(timeout_seconds, 180)
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        ensure_not_cancelled(cancel_file)
        try:
            if "isaco.ir" in page.url and page.locator("#WgdsGds").count() == 1:
                return
            body = page.locator("body").inner_text(timeout=5_000).lower()
            if any(marker.casefold() in body.casefold() for marker in TRANSIENT_MARKERS):
                raise PlaywrightError("Isaco is temporarily unavailable while opening the price page.")
            if any(marker.lower() in body for marker in BLOCK_MARKERS):
                raise RuntimeError("The Isaco page shows a CAPTCHA, account restriction, or rate-limit message; the search was stopped.")
        except PlaywrightTimeoutError:
            pass
        time.sleep(2)
    if headless:
        raise RuntimeError("No authenticated Isaco session became available in headless mode. Sign in once with this profile on an interactive desktop, then retry.")
    raise RuntimeError("Sign-in did not finish within 10 minutes. The visible browser session remains available for another attempt.")


def table_rows(page: Any) -> list[list[list[str]]]:
    return page.locator("table").evaluate_all(
        "tables => tables.map(t => Array.from(t.querySelectorAll('tr')).map(r => "
        "Array.from(r.querySelectorAll('th,td')).map(c => (c.innerText || '').trim())))"
    )


def locate_data_table(tables: list[list[list[str]]], headers: set[str]) -> list[list[str]]:
    for index, rows in enumerate(tables):
        normalized = {cell.strip() for row in rows for cell in row}
        if not headers.issubset(normalized):
            continue
        for following in tables[index + 1 :]:
            candidates = [row for row in following if row and not any("اطلاعاتی یافت نشد" in c for c in row)]
            if candidates:
                return candidates
        return []
    return []


def locate_named_data_table(tables: list[list[list[str]]], required_headers: set[str]) -> tuple[list[str], list[list[str]]]:
    """Return a grid's visible header row and its following data rows."""
    for index, rows in enumerate(tables):
        header = next((row for row in rows if required_headers.issubset({cell.strip() for cell in row})), None)
        if header is None:
            continue
        for following in tables[index + 1 :]:
            candidates = [row for row in following if row and not any("اطلاعاتی یافت نشد" in cell for cell in row)]
            if candidates:
                return header, candidates
        return header, []
    return [], []


def click_search_and_wait(page: Any) -> None:
    """Wait for the real Isaco search response before reading a potentially stale grid."""
    with page.expect_response(
        lambda response: "isaco.ir" in response.url
        and response.request.resource_type in {"xhr", "fetch", "document"},
        timeout=120_000,
    ) as response_info:
        page.get_by_role("button", name="جستجو", exact=True).click()
    response = response_info.value
    if response.status >= 500:
        raise PlaywrightError(f"Isaco search returned HTTP {response.status}.")
    page.wait_for_timeout(750)
    raise_for_transient_site_error(page)


def first_value(row: list[str], pattern: str) -> str | None:
    for value in row:
        if re.fullmatch(pattern, normalize_digits(value).replace(" ", "")):
            return value.strip()
    return None


def read_products(path: Path) -> list[dict[str, Any]]:
    """Read code-only lines or tab-separated local-code/name rows."""
    products: list[dict[str, Any]] = []
    by_key: dict[str, dict[str, Any]] = {}
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        code, separator, name = line.partition("\t")
        code = normalize_code(code)
        name = name.strip() if separator else ""
        if not code and not normalize_name(name):
            continue
        identity = code or f"name:{normalize_name(name)}"
        product = by_key.get(identity)
        if product is None:
            product = {"code": code, "name": name, "fallbackNames": []}
            by_key[identity] = product
            products.append(product)
        if name and name not in product["fallbackNames"]:
            product["fallbackNames"].append(name)
    return products


def fetch_catalog_products(base_url: str, api_token: str = "", network_retries: int = 5, cancel_file: Path | None = None) -> list[dict[str, Any]]:
    """Read the Carnix product catalog through its existing filtered-products API."""
    products: list[dict[str, Any]] = []
    by_key: dict[str, dict[str, Any]] = {}
    page = 1
    total_pages = 1
    page_limit = 1000
    while page <= total_pages and page <= page_limit:
        ensure_not_cancelled(cancel_file)
        query = urlencode({"page": page, "pageSize": 100, "includeInactive": "true"})
        url = f"{base_url.rstrip('/')}/api/Product/filtered?{query}"
        headers = {"Accept": "application/json"}
        if api_token:
            headers["Authorization"] = f"ApiToken {api_token}"
        request = Request(url, headers=headers)
        for attempt in range(network_retries + 1):
            ensure_not_cancelled(cancel_file)
            try:
                with urlopen(request, timeout=15) as response:
                    payload = json.loads(response.read().decode("utf-8-sig"))
                break
            except Exception as error:
                status = getattr(error, "code", None)
                if status in (400, 401, 403, 404) or attempt >= network_retries:
                    raise RuntimeError(f"Could not read store products from {url}: {error}") from error
                delay = min(60.0, 2.0 * (2 ** attempt))
                print(f"Store API page {page} temporarily unavailable; retrying in {delay:.0f}s ({attempt + 1}/{network_retries})", file=sys.stderr)
                wait_until = time.monotonic() + delay
                while time.monotonic() < wait_until:
                    ensure_not_cancelled(cancel_file)
                    time.sleep(min(0.1, wait_until - time.monotonic()))

        data = payload.get("data", payload.get("Data", payload)) if isinstance(payload, dict) else payload
        if isinstance(data, dict):
            rows = data.get("items", data.get("Items", []))
            total_pages = int(data.get("totalPages", data.get("TotalPages", 1)) or 1)
            if total_pages > page_limit:
                raise RuntimeError(f"Store catalog has {total_pages} pages; collector limit is {page_limit}. Raise the limit before continuing.")
        elif isinstance(data, list):
            rows = data
            total_pages = page
        else:
            raise RuntimeError("The store products API returned an unknown response shape.")
        if not isinstance(rows, list):
            raise RuntimeError("The store products API did not return an items array.")
        for row in rows:
            if not isinstance(row, dict):
                continue
            code = normalize_code(str(row.get("productCode", row.get("ProductCode", "")) or ""))
            name = str(row.get("productName", row.get("ProductName", "")) or "").strip()
            if code or name:
                identity = code or f"name:{normalize_name(name)}"
                product = by_key.get(identity)
                if product is None:
                    product = {"code": code, "name": name, "fallbackNames": []}
                    by_key[identity] = product
                    products.append(product)
                if name and name not in product["fallbackNames"]:
                    product["fallbackNames"].append(name)
        if not rows:
            break
        page += 1
    return products


def find_exact_catalog_code(name: str, epc_items: list[dict[str, Any]]) -> str | None:
    """Accept a unique exact name from a previously collected visible EPC snapshot."""
    wanted = normalize_name(name)
    candidates = list(dict.fromkeys(
        normalize_code(str(item.get("code", "")))
        for item in epc_items
        if normalize_name(str(item.get("name", ""))) == wanted and item.get("code")
    ))
    return candidates[0] if len(candidates) == 1 else None


def prepare_exact_name_search(page: Any) -> None:
    """Enter the EPC search through its required visible catalog action."""
    if page.url.rstrip("/") != EPC_SEARCH_PAGE:
        # Isaco rejects a direct /SearchEpc navigation. Enter through the
        # visible EPC catalog's «جستجو اختصاصی» action so server-side context
        # and breadcrumb state are established exactly like a human session.
        page.goto(EPC_PAGE, wait_until="domcontentloaded")
        page.get_by_role("button", name="جستجو اختصاصی", exact=True).click(timeout=30_000)
        page.wait_for_url(re.compile(r"/SearchEpc/?$", re.IGNORECASE), timeout=30_000)
        page.locator("#WgdsFar").wait_for(state="visible", timeout=30_000)


def begin_exact_name_search(page: Any, name: str) -> dict[str, Any]:
    """Start an exact-name EPC search without waiting so several tabs overlap."""
    page.locator("#WgdsFar").fill(name)
    ticket: dict[str, Any] = {"name": name}
    ticket["renderToken"] = page.evaluate(
        "() => { const tables=[...document.querySelectorAll('table')]; "
        "const i=tables.findIndex(t=>(t.innerText||'').includes('کد اختصاصی')&&(t.innerText||'').includes('شرح اختصاصی')); "
        "const target=i>=0 ? tables[i+1] : null; if(!target) return null; "
        "const token=(window.__isacoEpcRenderSerial||0)+1; window.__isacoEpcRenderSerial=token; "
        "const observer=new MutationObserver(()=>{window.__isacoEpcRendered=token; observer.disconnect();}); "
        "observer.observe(target,{subtree:true,childList:true,characterData:true}); return token; }"
    )
    page.get_by_role("button", name="جستجو", exact=True).click()
    return ticket


def finish_exact_name_search(page: Any, ticket: dict[str, Any], timeout_seconds: int = 120, cancel_file: Path | None = None) -> str | None:
    """Finish a started EPC search and accept only one 100% exact-name code."""
    name = ticket["name"]
    ensure_not_cancelled(cancel_file)
    render_token = ticket.get("renderToken")
    if render_token is not None:
        try:
            page.wait_for_function(
                "token => window.__isacoEpcRendered === token",
                arg=render_token, timeout=min(1_500, timeout_seconds * 1_000),
            )
        except PlaywrightTimeoutError:
            # Some Kendo updates replace the observed table node. The search
            # itself can still be complete, so continue to the result poll.
            pass
    else:
        page.wait_for_timeout(750)
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        ensure_not_cancelled(cancel_file)
        body = page.locator("body").inner_text(timeout=10_000)
        if any(marker.casefold() in body.casefold() for marker in TRANSIENT_MARKERS):
            raise PlaywrightError("Isaco displayed a temporary server/network error; the name was not marked unmatched.")
        if any(marker.lower() in body.lower() for marker in BLOCK_MARKERS):
            raise RuntimeError("صفحه پیام CAPTCHA، محدودیت درخواست، یا منع دسترسی نشان می‌دهد؛ جمع‌آوری متوقف شد.")
        tables = table_rows(page)
        rows = locate_data_table(tables, {"کد اختصاصی", "شرح اختصاصی"})
        exact_codes = list(dict.fromkeys(
            normalize_code(row[0])
            for row in rows
            if len(row) >= 2 and normalize_name(row[1]) == normalize_name(name) and normalize_digits(row[0]).strip()
        ))
        if exact_codes:
            return exact_codes[0] if len(exact_codes) == 1 else None
        # click_search_and_wait has already observed the search response, so this
        # empty state belongs to the completed query rather than a pending request.
        if "اطلاعاتی یافت نشد" in body:
            return None
        time.sleep(1)
    raise PlaywrightTimeoutError(f"جست‌وجوی نام در کاتالوگ ایساکو بیش از {timeout_seconds} ثانیه طول کشید.")


def search_exact_catalog_code(page: Any, name: str, timeout_seconds: int = 120, cancel_file: Path | None = None) -> str | None:
    """Search the visible Isaco EPC form and accept only one exact-name code."""
    prepare_exact_name_search(page)
    ticket = begin_exact_name_search(page, name)
    return finish_exact_name_search(page, ticket, timeout_seconds, cancel_file)


def read_epc_items(path: Path | None) -> list[dict[str, Any]]:
    if path is None:
        return []
    payload = json.loads(path.read_text(encoding="utf-8-sig"))
    items = payload.get("catalogItems", payload.get("sourceItems", [])) if isinstance(payload, dict) else []
    if not isinstance(items, list):
        raise RuntimeError("EPC snapshot must contain a catalogItems or sourceItems array.")
    return [item for item in items if isinstance(item, dict)]


def product_key(product: dict[str, Any]) -> str:
    return normalize_code(product["code"]) or f"name:{normalize_name(product['name'])}"


def write_json_atomic(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    # A unique temp file prevents concurrent worker status writes from
    # colliding on Windows. Antivirus/indexers can briefly hold the target
    # during replacement, so retry that transient sharing violation.
    temporary = path.with_name(f"{path.name}.{os.getpid()}.{uuid.uuid4().hex}.tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    try:
        for attempt in range(6):
            try:
                temporary.replace(path)
                return
            except PermissionError:
                if attempt == 5:
                    raise
                time.sleep(0.05 * (2 ** attempt))
    finally:
        temporary.unlink(missing_ok=True)


def update_job_progress(path: Path | None, progress: dict[str, Any]) -> None:
    if path is None:
        return
    try:
        status = json.loads(path.read_text(encoding="utf-8"))
        if status.get("state") != "running":
            return
        status["progress"] = progress
        status["updatedAt"] = datetime.now(timezone.utc).isoformat()
        write_json_atomic(path, status)
    except (OSError, json.JSONDecodeError):
        # Progress display is best-effort; it must never interrupt collection.
        return


def scrape_one(
    page: Any,
    code: str,
    pause_seconds: float,
    expected_name: str = "",
    require_expected_name: bool = False,
    cancel_file: Path | None = None,
) -> dict[str, Any] | None:
    ensure_not_cancelled(cancel_file)
    if page.url.rstrip("/") != PRICE_PAGE:
        page.goto(PRICE_PAGE, wait_until="domcontentloaded")
    requested_code = normalize_code(code)
    ticket = begin_price_search(page, requested_code)
    return finish_price_search(
        page, ticket, code, expected_name=expected_name,
        require_expected_name=require_expected_name, cancel_file=cancel_file,
    )


def begin_price_search(page: Any, requested_code: str) -> dict[str, Any]:
    """Start one visible-grid search without waiting, so several tabs can overlap."""
    ticket: dict[str, Any] = {"code": normalize_code(requested_code), "wgds": False, "wgdm": False, "error": None}
    ticket["renderToken"] = page.evaluate(
        "() => { const tables=[...document.querySelectorAll('table')]; "
        "const i=tables.findIndex(t=>(t.innerText||'').includes('کد تدارکاتی')&&(t.innerText||'').includes('فی فروش')); "
        "const target=i>=0 ? tables[i+1] : null; if(!target) return null; "
        "const token=(window.__isacoPriceRenderSerial||0)+1; window.__isacoPriceRenderSerial=token; "
        "const observer=new MutationObserver(()=>{window.__isacoPriceRendered=token; observer.disconnect();}); "
        "observer.observe(target,{subtree:true,childList:true,characterData:true}); return token; }"
    )

    def observe(response: Any) -> None:
        if "/api/War/Reports/GetPrcLstWgds" in response.url:
            ticket["wgds"] = True
            if response.status >= 500:
                ticket["error"] = f"Isaco part search returned HTTP {response.status}."
        elif "/api/War/Reports/GetPrcLstWgdm" in response.url:
            ticket["wgdm"] = True
            if response.status >= 500:
                ticket["error"] = f"Isaco price/model search returned HTTP {response.status}."

    ticket["handler"] = observe
    page.on("response", observe)
    page.locator("#WgdsGds").fill(requested_code)
    page.get_by_role("button", name="جستجو", exact=True).click()
    return ticket


def finish_price_search(
    page: Any,
    ticket: dict[str, Any],
    original_code: str,
    expected_name: str = "",
    require_expected_name: bool = False,
    cancel_file: Path | None = None,
) -> dict[str, Any] | None:
    """Wait for both live Isaco grids and map their labeled columns safely."""
    requested_code = ticket["code"]
    deadline = time.monotonic() + 120
    try:
        while time.monotonic() < deadline and not (ticket["wgds"] and ticket["wgdm"]):
            ensure_not_cancelled(cancel_file)
            page.wait_for_timeout(100)
        if not (ticket["wgds"] and ticket["wgdm"]):
            missing = [name for name in ("GetPrcLstWgds", "GetPrcLstWgdm") if not ticket[name[-4:].lower()]]
            raise PlaywrightTimeoutError(f"Isaco did not finish the required price responses: {', '.join(missing)}")
        if ticket["error"]:
            raise PlaywrightError(ticket["error"])
        if ticket.get("renderToken") is not None:
            try:
                page.wait_for_function(
                    "token => window.__isacoPriceRendered === token",
                    arg=ticket["renderToken"], timeout=750,
                )
            except PlaywrightTimeoutError:
                # The response pair is authoritative; a replaced Kendo table
                # can bypass the observer even though its new rows are ready.
                pass
    finally:
        page.remove_listener("response", ticket["handler"])
    ensure_not_cancelled(cancel_file)
    page.wait_for_function(
        "code => { const fa='۰۱۲۳۴۵۶۷۸۹', ar='٠١٢٣٤٥٦٧٨٩'; "
        "const norm=v=>(v||'').replace(/[۰-۹٠-٩]/g,d=>{const i=fa.indexOf(d);return String(i>=0?i:ar.indexOf(d));})"
        ".replace(/[\\s\\u200c-]/g,'').toUpperCase(); "
        "const tables=[...document.querySelectorAll('table')]; "
        "const header=tables.findIndex(t=>{const x=t.innerText||'';return x.includes('کد اختصاصی کالا')&&x.includes('شرح کد اختصاصی کالا');}); "
        "if(header<0||!tables[header+1]) return false; "
        "const data=tables[header+1]; "
        "return [...data.querySelectorAll('td')].some(cell=>norm(cell.innerText)===code) "
        "|| (data.innerText||'').includes('اطلاعاتی یافت نشد'); }",
        arg=requested_code,
        timeout=120_000,
    )
    # The three Kendo grids are populated by separate responses. The part-code
    # grid can finish before the price grid; allow its render cycle to settle
    # so a previous empty price grid is never mistaken for the current result.
    # Both required API responses and the price-grid mutation have completed.
    # A short paint allowance is enough and, unlike a fixed multi-second delay,
    # does not multiply with the number of parallel tabs.
    page.wait_for_timeout(150)

    visible_text = page.locator("body").inner_text().lower()
    if any(marker.casefold() in visible_text.casefold() for marker in TRANSIENT_MARKERS):
        raise PlaywrightError("Isaco displayed a temporary server/network error; the product was not marked unmatched.")
    if any(marker.lower() in visible_text for marker in BLOCK_MARKERS):
        raise RuntimeError("صفحه پیام CAPTCHA، محدودیت درخواست، یا منع دسترسی نشان می‌دهد؛ جمع‌آوری متوقف شد.")

    tables = table_rows(page)
    part_rows = locate_data_table(tables, {"کد اختصاصی کالا", "شرح کد اختصاصی کالا"})
    price_headers, price_rows = locate_named_data_table(
        tables,
        {"کد تدارکاتی", "شرح کد تدارکاتی کالا", "فی فروش", "قیمت مصرف کننده", "قیمت با احتساب ارزش افزوده"},
    )
    vehicle_rows = locate_data_table(tables, {"گروه خودرو", "شرح مدل خودرو", "تعداد مصرف در خودرو"})

    part = next((row for row in part_rows if any(normalize_code(cell) == requested_code for cell in row)), None)
    # PriceList renders seven cells in this order:
    # procurement code, description, brand, unit, sale, consumer, VAT.
    # Keep the row shape tied to the live table headers; shifted indexes here
    # would silently write a description or unit as a price.
    # Kendo currently renders an unlabeled selection/detail column before the
    # documented fields. Map by the Persian header labels instead of relying
    # on column indexes so a future reorder cannot silently corrupt prices.
    if price_headers and not price_headers[0].strip():
        price_headers = price_headers[1:]
    normalized_price_rows = [row[1:] if len(row) == len(price_headers) + 1 and not row[0].strip() else row for row in price_rows]
    named_price_rows = [dict(zip(price_headers, row)) for row in normalized_price_rows if len(row) >= len(price_headers)]
    price_candidates = [
        row for row in named_price_rows
        if re.search(r"\d", normalize_digits(row.get("کد تدارکاتی", "")))
    ]
    if not part or not price_candidates:
        return None

    if expected_name:
        exact_name_rows = [row for row in price_candidates if normalize_name(row.get("شرح کد تدارکاتی کالا", "")) == normalize_name(expected_name)]
        if len(exact_name_rows) == 1:
            price_candidates = exact_name_rows
        elif require_expected_name:
            return None
    # Never silently use the first of several procurement rows. With an exact
    # local name we can safely narrow them; otherwise leave the product unmatched.
    if len(price_candidates) != 1:
        return None
    price = price_candidates[0]

    procurement_code = normalize_digits(price.get("کد تدارکاتی", "")).strip()
    name = price.get("شرح کد تدارکاتی کالا", "").strip()
    if not procurement_code or not name:
        return None
    if require_expected_name and expected_name and normalize_name(name) != normalize_name(expected_name):
        return None

    return {
        "code": original_code,
        "requestedCode": original_code,
        "procurementCode": procurement_code,
        "name": name,
        "brand": price.get("مارک", "").strip(),
        "unit": price.get("واحد سنجش", "").strip(),
        "salePrice": parse_price(price.get("فی فروش", "")),
        "consumerPrice": parse_price(price.get("قیمت مصرف کننده", "")),
        "vatPrice": parse_price(price.get("قیمت با احتساب ارزش افزوده", "")),
        "vehicleApplications": [
            {"vehicleGroup": row[0], "modelDescription": row[1], "quantity": parse_price(row[2])}
            for row in vehicle_rows if len(row) >= 3
        ],
        "categoryPath": [],
        "imageUrls": [],
        "source": "isaco-b2b-visible-price-list",
        "observedAt": datetime.now(timezone.utc).isoformat(),
    }


def collect_product(
    page: Any,
    product: dict[str, Any],
    epc_items: list[dict[str, Any]],
    pause_seconds: float,
    network_retries: int,
    cancel_file: Path | None = None,
    initial_ticket: dict[str, Any] | None = None,
    allow_name_fallback: bool = True,
) -> dict[str, Any] | None:
    """Resolve one local product, retrying transient failures without losing progress."""
    code = product["code"]
    name = product["name"]
    names = product.get("fallbackNames") or [name]
    unique_local_name = names[0] if len(names) == 1 else ""
    ticket = initial_ticket
    for attempt in range(network_retries + 1):
        try:
            if ticket is not None:
                item = finish_price_search(page, ticket, code, unique_local_name, cancel_file=cancel_file)
                ticket = None
            else:
                item = scrape_one(page, code, pause_seconds, unique_local_name, cancel_file=cancel_file) if code else None
            if item is None and name and allow_name_fallback:
                for candidate_name in names:
                    catalog_code = find_exact_catalog_code(candidate_name, epc_items)
                    if not catalog_code:
                        catalog_code = search_exact_catalog_code(page, candidate_name, cancel_file=cancel_file)
                    if catalog_code:
                        item = scrape_one(page, catalog_code, pause_seconds, candidate_name, require_expected_name=True, cancel_file=cancel_file)
                        if item:
                            break
            return item
        except (PlaywrightTimeoutError, PlaywrightError) as error:
            ticket = None
            if attempt >= network_retries:
                raise RuntimeError(f"Search stopped at {code or name} after {attempt + 1} attempts: {error}") from error
            delay = min(60.0, max(2.0, pause_seconds) * (2 ** attempt))
            print(f"  temporary connection/browser error: {error}; retry {attempt + 1}/{network_retries} in {delay:.0f}s")
            time.sleep(delay)
    return None


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Collect prices through the visible Isaco B2B price list.")
    parser.add_argument("codes", nargs="?", type=Path, help="UTF-8 text file; one code per line, or local code + tab + product name")
    parser.add_argument("--catalog-api", default=os.environ.get("CARNIX_API_BASE_URL", ""), help="Carnix API base URL; when set, products are read from its database")
    parser.add_argument("--api-token", default=os.environ.get("CARNIX_API_TOKEN", ""), help="Optional Carnix API token (or CARNIX_API_TOKEN environment variable)")
    parser.add_argument("--epc-snapshot", type=Path, help="Optional EPC snapshot to enrich price results")
    parser.add_argument("--output", type=Path, default=Path("isaco-snapshot.json"), help="JSON output file")
    parser.add_argument("--checkpoint", type=Path, help="Progress file; defaults to <output>.checkpoint.json")
    parser.add_argument("--job-status", type=Path, help="Admin runner status JSON updated with live collection progress")
    parser.add_argument("--cancel-file", type=Path, help="Admin cancellation marker checked throughout a long run")
    parser.add_argument("--resume", action="store_true", help="Resume completed searches from the checkpoint")
    parser.add_argument("--pause", type=float, default=2.0, help="Seconds to wait between searches (minimum 1)")
    parser.add_argument("--network-retries", type=int, default=5, help="Retries for transient browser/network errors before preserving the checkpoint and stopping")
    parser.add_argument("--workers", type=int, default=5, help="Concurrent visible Isaco tabs (1-12; default 5)")
    parser.add_argument("--profile-dir", type=Path, default=PROFILE_DIR, help="Persistent browser profile for operator login")
    parser.add_argument("--scheduled", action="store_true", help="Use the visible saved session without waiting for keyboard confirmation")
    parser.add_argument("--admin-triggered", action="store_true", help="Wait in the visible browser for an operator to complete a first-time Isaco sign-in")
    args = parser.parse_args()
    if args.codes and not args.codes.is_file():
        parser.error(f"Input file not found: {args.codes}")
    if not args.codes and not args.catalog_api:
        parser.error("Provide an input text file or set --catalog-api / CARNIX_API_BASE_URL")
    if args.epc_snapshot and not args.epc_snapshot.is_file():
        parser.error(f"EPC snapshot not found: {args.epc_snapshot}")
    if args.pause < 1:
        parser.error("--pause must be at least 1 second")
    if args.network_retries < 0 or args.network_retries > 20:
        parser.error("--network-retries must be between 0 and 20")
    if args.workers < 1 or args.workers > 12:
        parser.error("--workers must be between 1 and 12")
    products = fetch_catalog_products(args.catalog_api, args.api_token, args.network_retries) if args.catalog_api else read_products(args.codes)
    epc_items = read_epc_items(args.epc_snapshot)
    if not products:
        parser.error("No store products were returned from the configured input source")
    if sync_playwright is None:
        parser.error("Playwright is not installed. Run: python -m pip install -r requirements-isaco-collector.txt")

    checkpoint = args.checkpoint or args.output.with_suffix(".checkpoint.json")
    product_keys = [product_key(product) for product in products]
    state: dict[str, Any] = {"items": [], "unmatched": [], "unmatchedProducts": [], "unmatchedByKey": {}, "completedKeys": [], "productKeys": product_keys}
    if args.resume:
        if not checkpoint.is_file():
            parser.error(f"Checkpoint not found: {checkpoint}")
        state = json.loads(checkpoint.read_text(encoding="utf-8-sig"))
        if state.get("productKeys") != product_keys:
            backup = checkpoint.with_name(f"{checkpoint.stem}.previous-{datetime.now().strftime('%Y%m%d-%H%M%S')}{checkpoint.suffix}")
            checkpoint.replace(backup)
            state = {"items": [], "unmatched": [], "unmatchedProducts": [], "unmatchedByKey": {}, "completedKeys": [], "productKeys": product_keys}
            print(f"The store product list changed. The prior checkpoint was preserved at {backup.name}; starting a fresh checkpoint for the current catalog.")
    items: list[dict[str, Any]] = state.get("items", [])
    missing: list[str] = state.get("unmatched", [])
    unmatched_products: list[dict[str, Any]] = state.get("unmatchedProducts", [])
    unmatched_by_key: dict[str, str] = state.get("unmatchedByKey", {})
    completed = set(state.get("completedKeys", []))
    recorded_unmatched_keys = {str(record.get("storeProductKey", "")) for record in unmatched_products if isinstance(record, dict)}
    # Upgrade checkpoints written by older collector versions so the final
    # report still contains both local code and name for already-proven misses.
    for product in products:
        key = product_key(product)
        if key not in unmatched_by_key or key in recorded_unmatched_keys:
            continue
        unmatched_products.append({
            "storeProductKey": key,
            "code": product["code"],
            "name": product["name"],
            "codeSearch": "not-found" if product["code"] else "not-provided",
            "nameSearch": "not-found" if product["name"] else "not-provided",
            "reason": "No price was found by catalog code, and no unique 100% exact-name match produced a price.",
        })
    headless = browser_headless()
    print(f"Opening {'headless' if headless else 'interactive'} Chromium. Sign in to {BASE_URL} manually if prompted.")
    if args.admin_triggered:
        print("If prompted, sign in manually in the visible browser. The collection starts automatically after the price page is available.")
        update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "current": "در انتظار ورود و آماده‌شدن لیست قیمت ایساکو"})
    else:
        print("After login, return here and press Enter to start. Close the browser to stop.")
    with sync_playwright() as playwright:
        ensure_not_cancelled(args.cancel_file)
        context = playwright.chromium.launch_persistent_context(
            str(args.profile_dir), channel=browser_channel(), headless=headless,
            accept_downloads=True, viewport={"width": 1440, "height": 1000}
        )
        page = context.pages[0] if context.pages else context.new_page()
        page.set_default_navigation_timeout(90_000)
        try:
            for attempt in range(args.network_retries + 1):
                try:
                    page.goto(PRICE_PAGE, wait_until="domcontentloaded")
                    if args.admin_triggered:
                        wait_for_price_page(page, headless=headless, cancel_file=args.cancel_file)
                    break
                except (PlaywrightError, OSError) as error:
                    if attempt >= args.network_retries:
                        raise RuntimeError(f"Could not open the Isaco price page after {attempt + 1} attempts: {error}") from error
                    delay = min(60.0, max(2.0, args.pause) * (2 ** attempt))
                    print(f"Isaco price page temporarily unavailable; retry {attempt + 1}/{args.network_retries} in {delay:.0f}s")
                    time.sleep(delay)
            if not args.admin_triggered and not args.scheduled:
                input("Press Enter after confirming that the Isaco price-list page is logged in… ")
            update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "current": "نشست ایساکو آماده شد"})
        except CollectorCancelled as error:
            print(f"Cancelled: {error}", file=sys.stderr)
            context.close()
            return 130
        except (RuntimeError, PlaywrightError, OSError) as error:
            print(f"Could not open or authenticate the Isaco price page: {error}", file=sys.stderr)
            context.close()
            return 1
        if "isaco.ir" not in page.url or page.locator("#WgdsGds").count() != 1:
            print("The visible session is not on the Isaco price-list screen. No searches were run.", file=sys.stderr)
            context.close()
            return 2

        try:
            pending = [(index, product) for index, product in enumerate(products, start=1) if product_key(product) not in completed]
            update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "current": ""})
            pages = [page]
            for _ in range(1, min(args.workers, max(1, len(pending)))):
                worker_page = context.new_page()
                worker_page.set_default_navigation_timeout(90_000)
                worker_page.goto(PRICE_PAGE, wait_until="domcontentloaded")
                wait_for_price_page(worker_page, headless=headless, cancel_file=args.cancel_file)
                pages.append(worker_page)
            print(f"Price collection is using {len(pages)} visible tab(s).")

            for offset in range(0, len(pending), len(pages)):
                ensure_not_cancelled(args.cancel_file)
                batch = pending[offset : offset + len(pages)]
                armed: list[tuple[int, dict[str, Any], Any, dict[str, Any] | None]] = []
                labels = []
                for slot, (index, product) in enumerate(batch):
                    worker_page = pages[slot]
                    code = product["code"]
                    name = product["name"]
                    labels.append(code or name)
                    if worker_page.url.rstrip("/") != PRICE_PAGE:
                        worker_page.goto(PRICE_PAGE, wait_until="domcontentloaded")
                        wait_for_price_page(worker_page, headless=headless, cancel_file=args.cancel_file)
                    ticket = begin_price_search(worker_page, code) if code else None
                    armed.append((index, product, worker_page, ticket))
                update_job_progress(args.job_status, {
                    "completed": len(completed), "total": len(products),
                    "current": f"{len(armed)} تب · " + "، ".join(labels[:3]) + ("…" if len(labels) > 3 else ""),
                })

                for index, product, worker_page, ticket in armed:
                    ensure_not_cancelled(args.cancel_file)
                    code = product["code"]
                    name = product["name"]
                    print(f"[{index}/{len(products)}] Searching {code or name}")
                    item = collect_product(
                        worker_page, product, epc_items, args.pause, args.network_retries,
                        cancel_file=args.cancel_file, initial_ticket=ticket,
                    )
                    if item:
                        resolved_code = normalize_code(str(item.get("requestedCode") or item.get("code") or ""))
                        related = [candidate for candidate in epc_items if normalize_code(str(candidate.get("code", ""))) == resolved_code]
                        paths = list(dict.fromkeys(tuple(candidate.get("categoryPath", [])) for candidate in related if isinstance(candidate.get("categoryPath"), list)))
                        if len(paths) == 1:
                            item["categoryPath"] = list(paths[0])
                        elif paths:
                            item["categoryPaths"] = [list(path) for path in paths]
                        for field in ("imageFiles", "categoryImageFiles", "replacementCodes", "alternativeCodes"):
                            item[field] = list(dict.fromkeys(
                                value for candidate in related for value in candidate.get(field, []) if isinstance(value, str)
                            ))
                        for field in ("compatibleVehicles", "vehicleApplications"):
                            values = [value for candidate in related for value in candidate.get(field, []) if isinstance(value, dict)]
                            item[field] = list({json.dumps(value, ensure_ascii=False, sort_keys=True): value for value in values}.values())
                        for field in ("replacementText", "alternativeText", "technicalDescription"):
                            item[field] = next((str(candidate[field]) for candidate in related if candidate.get(field)), "")
                        item["storeProductKey"] = product_key(product)
                        items.append(item)
                        print(f"  found {item['name']} — {item['salePrice']}")
                    else:
                        missing.append(code or name)
                        unmatched_by_key[product_key(product)] = code or name
                        unmatched_products.append({
                            "storeProductKey": product_key(product),
                            "code": code,
                            "name": name,
                            "codeSearch": "not-found" if code else "not-provided",
                            "nameSearch": "not-found" if name else "not-provided",
                            "reason": "No price was found by catalog code, and no unique 100% exact-name match produced a price.",
                        })
                        print("  no price row found")
                    completed.add(product_key(product))
                    state.update({"items": items, "unmatched": missing, "unmatchedProducts": unmatched_products, "unmatchedByKey": unmatched_by_key, "completedKeys": sorted(completed), "productKeys": product_keys})
                    state["observedAt"] = datetime.now(timezone.utc).isoformat()
                    write_json_atomic(checkpoint, state)
                    update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "current": ""})
                if offset + len(batch) < len(pending):
                    time.sleep(max(1.0, args.pause))
        except CollectorCancelled as error:
            print(f"Cancelled: {error}; checkpoint retained at {checkpoint.resolve()}.", file=sys.stderr)
            return 130
        except (KeyboardInterrupt, RuntimeError) as error:
            print(f"Stopped: {error}", file=sys.stderr)
        finally:
            context.close()

    if len(completed) != len(products):
        print(f"Run incomplete ({len(completed)}/{len(products)} searches). The previous final output was preserved; resume with --resume using checkpoint {checkpoint.resolve()}.", file=sys.stderr)
        return 1
    output = {"source": "isaco-b2b-visible-price-list", "observedAt": datetime.now(timezone.utc).isoformat(), "sourceItems": items, "unmatchedCodes": missing, "unmatchedProducts": unmatched_products, "completedCount": len(completed), "totalCount": len(products), "complete": len(completed) == len(products)}
    write_json_atomic(args.output, output)
    print(f"Saved {len(items)} results and {len(missing)} unmatched codes to {args.output.resolve()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
