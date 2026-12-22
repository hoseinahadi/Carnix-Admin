"""Independent-tab Isaco price collector.

Every Playwright page is an asyncio worker.  A fast page takes its next product
immediately; it never waits for a slower page or for a batch barrier.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from playwright.async_api import Error as PlaywrightError
from playwright.async_api import TimeoutError as PlaywrightTimeoutError
from playwright.async_api import async_playwright

import isaco_price_collector as core


async def table_rows(page: Any) -> list[list[list[str]]]:
    return await page.locator("table").evaluate_all(
        "tables => tables.map(t => Array.from(t.querySelectorAll('tr')).map(r => "
        "Array.from(r.querySelectorAll('th,td')).map(c => (c.innerText || '').trim())))"
    )


def grid_has_no_data(tables: list[list[list[str]]], required_headers: set[str]) -> bool:
    """Detect the completed empty state of one specific Kendo grid."""
    for index, rows in enumerate(tables):
        normalized = {cell.strip() for row in rows for cell in row}
        if not required_headers.issubset(normalized):
            continue
        if index + 1 >= len(tables):
            return False
        return any("اطلاعاتی یافت نشد" in cell for row in tables[index + 1] for cell in row)
    return False


def request_identity(request: Any) -> int:
    # Playwright may create a fresh Python facade when accessed through a
    # Response; its underlying protocol object retains a stable identity.
    return id(getattr(request, "_impl_obj", request))


async def wait_price_page(page: Any, headless: bool, cancel_file: Path | None) -> None:
    deadline = time.monotonic() + (180 if headless else 600)
    while time.monotonic() < deadline:
        core.ensure_not_cancelled(cancel_file)
        if "isaco.ir" in page.url and await page.locator("#WgdsGds").count() == 1:
            return
        await asyncio.sleep(1)
    raise RuntimeError("No authenticated Isaco price-list session became available.")


async def open_price_page(page: Any, headless: bool, cancel_file: Path | None, retries: int = 5) -> None:
    for attempt in range(retries + 1):
        try:
            await page.goto(core.PRICE_PAGE, wait_until="domcontentloaded")
            await wait_price_page(page, headless, cancel_file)
            return
        except (PlaywrightError, OSError):
            if attempt >= retries:
                raise
            await asyncio.sleep(min(20, 2 ** attempt))


def map_price_result(
    tables: list[list[list[str]]], requested_code: str, original_code: str,
    expected_name: str = "", require_expected_name: bool = False,
) -> dict[str, Any] | None:
    part_rows = core.locate_data_table(tables, {"کد اختصاصی کالا", "شرح کد اختصاصی کالا"})
    headers, rows = core.locate_named_data_table(
        tables, {"کد تدارکاتی", "شرح کد تدارکاتی کالا", "فی فروش", "قیمت مصرف کننده", "قیمت با احتساب ارزش افزوده"},
    )
    vehicle_rows = core.locate_data_table(tables, {"گروه خودرو", "شرح مدل خودرو", "تعداد مصرف در خودرو"})
    part = next((row for row in part_rows if any(core.normalize_code(cell) == requested_code for cell in row)), None)
    if headers and not headers[0].strip():
        headers = headers[1:]
    normalized_rows = [row[1:] if len(row) == len(headers) + 1 and not row[0].strip() else row for row in rows]
    candidates = [
        dict(zip(headers, row)) for row in normalized_rows
        if len(row) >= len(headers)
        and core.normalize_code(dict(zip(headers, row)).get("کد تدارکاتی", "")).startswith(requested_code)
    ]
    if not part or not candidates:
        return None
    if expected_name:
        exact = [row for row in candidates if core.normalize_name(row.get("شرح کد تدارکاتی کالا", "")) == core.normalize_name(expected_name)]
        if exact:
            candidates = exact
        elif require_expected_name:
            return None
    options: list[dict[str, Any]] = []
    option_indexes: dict[tuple[Any, ...], int] = {}
    for price in candidates:
        procurement = core.normalize_digits(price.get("کد تدارکاتی", "")).strip()
        name = price.get("شرح کد تدارکاتی کالا", "").strip()
        if not procurement or not name:
            continue
        option = {
            "procurementCode": procurement,
            "name": name,
            "brand": price.get("مارک", "").strip(),
            "unit": price.get("واحد سنجش", "").strip(),
            "salePrice": core.parse_price(price.get("فی فروش", "")),
            "consumerPrice": core.parse_price(price.get("قیمت مصرف کننده", "")),
            "vatPrice": core.parse_price(price.get("قیمت با احتساب ارزش افزوده", "")),
        }
        # Procurement numbers can differ while the actual offer is identical.
        # Collapse only when name, brand/warranty, unit, and all prices match;
        # preserve every procurement number for traceability.
        signature = (
            core.normalize_name(name), core.normalize_name(option["brand"]),
            core.normalize_name(option["unit"]), option["salePrice"], option["consumerPrice"], option["vatPrice"],
        )
        if signature not in option_indexes:
            option["procurementCodes"] = [procurement]
            option_indexes[signature] = len(options)
            options.append(option)
        else:
            existing = options[option_indexes[signature]]
            if procurement not in existing["procurementCodes"]:
                existing["procurementCodes"].append(procurement)
    if not options:
        return None
    # A price row can appear more than once in the grids. Collapse only exact
    # duplicate rows; different marks, warranty, procurement codes, or prices
    # must remain separate choices for the admin review.
    chosen = options[0] if len(options) == 1 else None
    item_name = expected_name or options[0]["name"]
    return {
        "code": original_code, "requestedCode": original_code,
        "procurementCode": chosen["procurementCode"] if chosen else "",
        "name": chosen["name"] if chosen else item_name,
        "brand": chosen["brand"] if chosen else "",
        "unit": chosen["unit"] if chosen else "",
        "salePrice": chosen["salePrice"] if chosen else None,
        "consumerPrice": chosen["consumerPrice"] if chosen else None,
        "vatPrice": chosen["vatPrice"] if chosen else None,
        "priceOptions": options,
        "vehicleApplications": [
            {"vehicleGroup": row[0], "modelDescription": row[1], "quantity": core.parse_price(row[2])}
            for row in vehicle_rows if len(row) >= 3
        ],
        "categoryPath": [], "imageUrls": [], "source": "isaco-b2b-visible-price-list",
        "observedAt": datetime.now(timezone.utc).isoformat(),
    }


async def search_price(
    page: Any, code: str, expected_name: str = "", require_expected_name: bool = False,
    cancel_file: Path | None = None,
) -> dict[str, Any] | None:
    core.ensure_not_cancelled(cancel_file)
    if page.url.rstrip("/") != core.PRICE_PAGE:
        await open_price_page(page, headless=False, cancel_file=cancel_file)
    requested = core.normalize_code(code)
    done_parts, done_prices, price_request_started = asyncio.Event(), asyncio.Event(), asyncio.Event()
    errors: list[str] = []
    current_search_requests: set[int] = set()

    def observe_request(request: Any) -> None:
        if "/api/War/Reports/GetPrcLstWgds" in request.url or "/api/War/Reports/GetPrcLstWgdm" in request.url:
            current_search_requests.add(request_identity(request))
            if "/api/War/Reports/GetPrcLstWgdm" in request.url:
                price_request_started.set()

    def is_current_search(response: Any) -> bool:
        try:
            return request_identity(response.request) in current_search_requests
        except PlaywrightError:
            return False

    def observe(response: Any) -> None:
        # Only count requests that started for this click. A late response from
        # the preceding product must not make an empty grid look final.
        if not is_current_search(response):
            return
        if "/api/War/Reports/GetPrcLstWgds" in response.url:
            done_parts.set()
            if response.status >= 500: errors.append(f"GetPrcLstWgds HTTP {response.status}")
        elif "/api/War/Reports/GetPrcLstWgdm" in response.url:
            done_prices.set()
            if response.status >= 500: errors.append(f"GetPrcLstWgdm HTTP {response.status}")

    try:
        # A stuck Isaco spinner can survive an empty-price response. Do not let
        # that stale overlay hold the worker for 90 seconds; reload the tab
        # once, then proceed with a clean page.
        loading = page.locator(".sweet-loading")
        if await loading.count() and await loading.first.is_visible():
            try:
                await loading.first.wait_for(state="hidden", timeout=1_500)
            except PlaywrightTimeoutError:
                await open_price_page(page, headless=False, cancel_file=cancel_file, retries=1)
        await page.locator("#WgdsGds").fill(requested, timeout=10_000)
        loading = page.locator(".sweet-loading")
        if await loading.count() and await loading.first.is_visible():
            try:
                await loading.first.wait_for(state="hidden", timeout=1_000)
            except PlaywrightTimeoutError:
                await open_price_page(page, headless=False, cancel_file=cancel_file, retries=1)
                await page.locator("#WgdsGds").fill(requested, timeout=10_000)
        page.on("request", observe_request)
        page.on("response", observe)
        await page.get_by_role("button", name="جستجو", exact=True).click(timeout=10_000)

        # Poll the live grids while requests are still in flight. A valid price
        # row is sufficient evidence, so this tab can immediately leave even if
        # an unrelated response or page-wide spinner is still pending.
        search_started = time.monotonic()
        part_response_at: float | None = None
        empty_since: float | None = None
        deadline = search_started + 35
        while time.monotonic() < deadline:
            core.ensure_not_cancelled(cancel_file)
            if errors:
                raise PlaywrightError("; ".join(errors))
            now = time.monotonic()
            if done_parts.is_set() and part_response_at is None:
                part_response_at = now
            tables = await table_rows(page)
            item = map_price_result(tables, requested, code, expected_name, require_expected_name)
            if item is not None:
                return item

            part_empty = grid_has_no_data(tables, {"کد اختصاصی کالا", "شرح کد اختصاصی کالا"})
            prices_empty = grid_has_no_data(tables, {"کد تدارکاتی", "شرح کد تدارکاتی کالا", "فی فروش"})
            part_rows = core.locate_data_table(tables, {"کد اختصاصی کالا", "شرح کد اختصاصی کالا"})
            requested_row_exists = any(any(core.normalize_code(cell) == requested for cell in row) for row in part_rows)
            empty = done_parts.is_set() and prices_empty and (part_empty or requested_row_exists)
            if empty:
                empty_since = empty_since or now
                # If Isaco did not even start the price request, the exact part
                # lookup plus a stable empty price grid is a settled no-price
                # result. If it did start one, wait for that response but never
                # wait for the global spinner to hide.
                request_settled = done_prices.is_set() or (
                    not price_request_started.is_set() and part_response_at is not None and now - part_response_at >= 3.0
                )
                if request_settled and now - empty_since >= 0.5:
                    return None
            else:
                empty_since = None
            if done_parts.is_set() and done_prices.is_set() and part_response_at is not None and now - part_response_at >= 8:
                break
            await asyncio.sleep(0.05)
        raise PlaywrightTimeoutError(f"Isaco price results did not settle for code {requested} within 35 seconds.")
    finally:
        page.remove_listener("request", observe_request)
        page.remove_listener("response", observe)


async def prepare_name_page(page: Any, cancel_file: Path | None, retries: int = 2) -> None:
    """Establish SearchEpc context once; the dedicated name worker keeps it."""
    core.ensure_not_cancelled(cancel_file)
    for attempt in range(retries + 1):
        try:
            await page.goto(core.EPC_PAGE, wait_until="domcontentloaded")
            loading = page.locator(".sweet-loading")
            if await loading.count():
                await loading.first.wait_for(state="hidden", timeout=30_000)
            await page.get_by_role("button", name="جستجو اختصاصی", exact=True).click(timeout=10_000)
            await page.wait_for_url(re.compile(r"/SearchEpc/?$", re.IGNORECASE), timeout=15_000)
            await page.locator("#WgdsFar").wait_for(state="visible", timeout=15_000)
            return
        except (PlaywrightTimeoutError, PlaywrightError, OSError):
            if attempt >= retries:
                raise
            await asyncio.sleep(min(20, 2 ** attempt))


async def search_exact_name_ready(page: Any, name: str, cancel_file: Path | None) -> str | None:
    """Search on a dedicated page that remains in SearchEpc."""
    core.ensure_not_cancelled(cancel_file)
    loading = page.locator(".sweet-loading")
    if await loading.count():
        await loading.first.wait_for(state="hidden", timeout=30_000)
    search_field = page.locator("#WgdsFar")
    await search_field.wait_for(state="visible", timeout=10_000)
    await search_field.fill(name)
    loading = page.locator(".sweet-loading")
    if await loading.count():
        await loading.first.wait_for(state="hidden", timeout=30_000)
    response_done = asyncio.Event()
    response_errors: list[str] = []
    current_search_requests: set[int] = set()

    def observe_request(request: Any) -> None:
        if "/api/Srv/eng/Epc/FncSearch/q" in request.url:
            current_search_requests.add(request_identity(request))

    def observe(response: Any) -> None:
        try:
            is_current = request_identity(response.request) in current_search_requests
        except PlaywrightError:
            is_current = False
        if is_current and "/api/Srv/eng/Epc/FncSearch/q" in response.url:
            response_done.set()
            if response.status >= 500:
                response_errors.append(f"EPC exact-name search HTTP {response.status}")

    # Do not count delayed responses from the preceding name query as this
    # product's response; the prior loading mask has already settled above.
    page.on("request", observe_request)
    page.on("response", observe)
    try:
        await page.get_by_role("button", name="جستجو", exact=True).click(timeout=15_000)
        await asyncio.wait_for(response_done.wait(), timeout=25)
    finally:
        page.remove_listener("request", observe_request)
        page.remove_listener("response", observe)
    if response_errors:
        raise PlaywrightError("; ".join(response_errors))
    # The endpoint can answer before the UI finishes rendering. A visible mask
    # or transient empty row is never accepted as a confirmed no-match.
    loading = page.locator(".sweet-loading")
    if await loading.count() and await loading.first.is_visible():
        await loading.first.wait_for(state="hidden", timeout=20_000)
    render_started = time.monotonic()
    deadline = render_started + 8
    empty_since: float | None = None
    previous_signature: tuple[tuple[str, ...], ...] | None = None
    stable_since: float | None = None
    while time.monotonic() < deadline:
        core.ensure_not_cancelled(cancel_file)
        body = await page.locator("body").inner_text(timeout=10_000)
        if any(marker.casefold() in body.casefold() for marker in core.TRANSIENT_MARKERS):
            raise PlaywrightError("Isaco displayed a temporary error during exact-name search.")
        tables = await table_rows(page)
        rows = core.locate_data_table(tables, {"کد اختصاصی", "شرح اختصاصی"})
        signature = tuple(tuple(row) for row in rows)
        codes = list(dict.fromkeys(
            core.normalize_code(row[0]) for row in rows
            if len(row) >= 2 and core.normalize_name(row[1]) == core.normalize_name(name) and core.normalize_digits(row[0]).strip()
        ))
        if codes:
            return codes[0] if len(codes) == 1 else None
        now = time.monotonic()
        if rows:
            # SearchEpc keeps the previous page visible until the new response
            # is rendered. Once the response has arrived and the result rows
            # are stable, a non-exact result is a confirmed no-match; waiting
            # for the full render deadline here made the name lane crawl.
            if signature == previous_signature:
                stable_since = stable_since or now
                if now - stable_since >= 0.6:
                    return None
            else:
                previous_signature = signature
                stable_since = now
            empty_since = None
            await asyncio.sleep(0.1)
            continue
        empty = grid_has_no_data(tables, {"کد اختصاصی", "شرح اختصاصی"})
        if empty and now - render_started >= 4:
            empty_since = empty_since or now
            if now - empty_since >= 2:
                return None
        else:
            empty_since = None
        await asyncio.sleep(0.1)
    raise PlaywrightTimeoutError(f"Exact-name EPC grid did not settle within 8 seconds for {name!r}.")


async def search_exact_name(page: Any, name: str, cancel_file: Path | None) -> str | None:
    await prepare_name_page(page, cancel_file)
    return await search_exact_name_ready(page, name, cancel_file)


async def collect_one(page: Any, product: dict[str, Any], epc_items: list[dict[str, Any]], retries: int, cancel_file: Path | None) -> dict[str, Any] | None:
    code, name = product["code"], product["name"]
    names = product.get("fallbackNames") or [name]
    unique_name = names[0] if len(names) == 1 else ""
    for attempt in range(retries + 1):
        try:
            item = await search_price(page, code, unique_name, cancel_file=cancel_file) if code else None
            if item is not None or not name:
                return item
            for candidate in names:
                catalog_code = core.find_exact_catalog_code(candidate, epc_items)
                if not catalog_code:
                    catalog_code = await search_exact_name(page, candidate, cancel_file)
                if catalog_code:
                    item = await search_price(page, catalog_code, candidate, True, cancel_file)
                    if item:
                        return item
            return None
        except (PlaywrightTimeoutError, PlaywrightError, OSError) as error:
            if attempt >= retries:
                raise RuntimeError(f"Search stopped at {code or name}: {error}") from error
            await asyncio.sleep(min(30, 2 ** attempt))
    return None


def enrich_item(item: dict[str, Any], product: dict[str, Any], epc_items: list[dict[str, Any]]) -> None:
    resolved = core.normalize_code(str(item.get("requestedCode") or item.get("code") or ""))
    related = [candidate for candidate in epc_items if core.normalize_code(str(candidate.get("code", ""))) == resolved]
    paths = list(dict.fromkeys(tuple(candidate.get("categoryPath", [])) for candidate in related if isinstance(candidate.get("categoryPath"), list)))
    if len(paths) == 1: item["categoryPath"] = list(paths[0])
    elif paths: item["categoryPaths"] = [list(path) for path in paths]
    for field in ("imageFiles", "categoryImageFiles", "replacementCodes", "alternativeCodes"):
        item[field] = list(dict.fromkeys(value for candidate in related for value in candidate.get(field, []) if isinstance(value, str)))
    for field in ("replacementText", "alternativeText", "technicalDescription"):
        item[field] = next((str(candidate[field]) for candidate in related if candidate.get(field)), "")
    item["storeProductKey"] = core.product_key(product)


async def async_main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--catalog-api", required=True)
    parser.add_argument("--api-token", default=os.environ.get("CARNIX_API_TOKEN", ""))
    parser.add_argument("--epc-snapshot", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--job-status", type=Path)
    parser.add_argument("--cancel-file", type=Path)
    parser.add_argument("--profile-dir", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=5)
    parser.add_argument("--network-retries", type=int, default=2)
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--admin-triggered", action="store_true")
    parser.add_argument("--scheduled", action="store_true")
    args = parser.parse_args()
    if not 1 <= args.workers <= 12: parser.error("--workers must be between 1 and 12")

    async def cancellable(awaitable: Any) -> Any:
        operation = asyncio.ensure_future(awaitable)
        while not operation.done():
            if args.cancel_file and args.cancel_file.exists():
                operation.cancel()
                await asyncio.gather(operation, return_exceptions=True)
                raise core.CollectorCancelled("لغو درخواست شد؛ checkpoint قبلی حفظ شد.")
            await asyncio.wait({operation}, timeout=0.1)
        return await operation

    products = await cancellable(asyncio.to_thread(core.fetch_catalog_products, args.catalog_api, args.api_token, args.network_retries, args.cancel_file))
    epc_items = core.read_epc_items(args.epc_snapshot)
    product_keys = [core.product_key(product) for product in products]
    state: dict[str, Any] = {"items": [], "unmatched": [], "unmatchedProducts": [], "failedProducts": [], "unmatchedByKey": {}, "completedKeys": [], "productKeys": product_keys}
    if args.resume and args.checkpoint.is_file():
        loaded = json.loads(args.checkpoint.read_text(encoding="utf-8-sig"))
        if loaded.get("productKeys") == product_keys:
            state = loaded
    items: list[dict[str, Any]] = state.get("items", [])
    missing: list[str] = state.get("unmatched", [])
    unmatched_products: list[dict[str, Any]] = state.get("unmatchedProducts", [])
    failed_products: list[dict[str, Any]] = state.get("failedProducts", [])
    unmatched_by_key: dict[str, str] = state.get("unmatchedByKey", {})
    completed = set(state.get("completedKeys", []))
    if args.resume:
        # Error outcomes are retried on the next run; confirmed unmatched and
        # successful product outcomes remain checkpointed.
        completed.difference_update(str(record.get("storeProductKey", "")) for record in failed_products if isinstance(record, dict))
    existing_details = {str(record.get("storeProductKey", "")) for record in unmatched_products if isinstance(record, dict)}
    for product in products:
        key = core.product_key(product)
        if key in unmatched_by_key and key not in existing_details:
            unmatched_products.append({"storeProductKey": key, "code": product["code"], "name": product["name"], "codeSearch": "not-found" if product["code"] else "not-provided", "nameSearch": "not-found" if product["name"] else "not-provided", "reason": "No price was found by catalog code, and no unique 100% exact-name match produced a price."})

    headless = core.browser_headless()
    async with async_playwright() as playwright:
        context = await cancellable(playwright.chromium.launch_persistent_context(
            str(args.profile_dir), channel=core.browser_channel(), headless=headless,
            accept_downloads=True, viewport={"width": 1440, "height": 1000},
        ))
        remaining_count = max(1, len(products) - len(completed))
        total_workers = min(args.workers, remaining_count)
        if total_workers == 1:
            price_worker_count, name_worker_count = 1, 0
        else:
            # Favor direct price lookups; keep a dedicated exact-name lane for
            # products whose catalog code has no price result.
            # Most products reach this lane only after a code lookup misses.
            # Balance the workers so exact-name fallback does not become the
            # throughput bottleneck on a large catalog.
            name_worker_count = max(1, total_workers // 2)
            price_worker_count = total_workers - name_worker_count

        all_pages = [context.pages[0] if context.pages else await context.new_page()]
        while len(all_pages) < total_workers:
            all_pages.append(await context.new_page())
        for page in all_pages:
            page.set_default_navigation_timeout(90_000)
        price_pages = all_pages[:price_worker_count]
        name_pages = all_pages[price_worker_count:]
        await cancellable(asyncio.gather(*(open_price_page(page, headless, args.cancel_file, args.network_retries) for page in price_pages)))
        await cancellable(asyncio.gather(*(prepare_name_page(page, args.cancel_file, args.network_retries) for page in name_pages)))
        print(f"Pipeline ready: {price_worker_count} price tab(s), {name_worker_count} exact-name tab(s).", flush=True)

        price_queue: asyncio.Queue[tuple[int, dict[str, Any], str, str, bool]] = asyncio.Queue()
        name_queue: asyncio.Queue[tuple[int, dict[str, Any]]] = asyncio.Queue()
        for index, product in enumerate(products, 1):
            if core.product_key(product) not in completed:
                price_queue.put_nowait((index, product, product["code"], "", False))
        state_lock = asyncio.Lock()
        stop_event = asyncio.Event()
        fatal_errors: list[BaseException] = []

        async def recover_worker_page(page: Any, kind: str) -> Any | None:
            """Replace a dead worker tab while preserving the shared browser context."""
            try:
                replacement = await context.new_page()
                replacement.set_default_navigation_timeout(90_000)
                if kind == "price":
                    await open_price_page(replacement, headless, args.cancel_file, args.network_retries)
                else:
                    await prepare_name_page(replacement, args.cancel_file, args.network_retries)
                print(f"Recovered closed {kind} tab with a fresh page.", flush=True)
                return replacement
            except (PlaywrightTimeoutError, PlaywrightError, OSError) as recovery_error:
                fatal_errors.append(RuntimeError(f"Isaco browser context is unavailable; saved price results are preserved for review: {recovery_error}"))
                stop_event.set()
                return None

        async def finalize(product: dict[str, Any], item: dict[str, Any] | None, label: str) -> None:
            key, code, name = core.product_key(product), product["code"], product["name"]
            async with state_lock:
                if key in completed:
                    return
                failed_products[:] = [record for record in failed_products if record.get("storeProductKey") != key]
                if item:
                    enrich_item(item, product, epc_items)
                    items.append(item)
                else:
                    missing.append(code or name)
                    unmatched_by_key[key] = code or name
                    unmatched_products.append({"storeProductKey": key, "code": code, "name": name, "codeSearch": "not-found" if code else "not-provided", "nameSearch": "not-found" if name else "not-provided", "reason": "No price was found by catalog code, and no unique 100% exact-name match produced a price."})
                completed.add(key)
                state.update({"items": items, "unmatched": missing, "unmatchedProducts": unmatched_products, "failedProducts": failed_products, "unmatchedByKey": unmatched_by_key, "completedKeys": sorted(completed), "productKeys": product_keys, "observedAt": datetime.now(timezone.utc).isoformat()})
                await asyncio.to_thread(core.write_json_atomic, args.checkpoint, state)
                core.update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "failed": len(failed_products), "current": f"{label} آماده مورد بعدی"})
                print(f"[{label}] {'found' if item else 'unmatched'}; taking next item immediately", flush=True)
                if len(completed) == len(products):
                    stop_event.set()

        async def price_worker(worker_id: int, page: Any) -> None:
            label = f"price {worker_id}"
            page_recovery_attempts: dict[str, int] = {}
            while not stop_event.is_set():
                try:
                    index, product, search_code, expected_name, from_name = await asyncio.wait_for(price_queue.get(), timeout=0.5)
                except asyncio.TimeoutError:
                    continue
                try:
                    code, name = product["code"], product["name"]
                    core.update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "failed": len(failed_products), "current": f"تب قیمت {worker_id}: {search_code or name}"})
                    print(f"[{label}] [{index}/{len(products)}] {search_code or name}", flush=True)
                    item = None
                    if search_code:
                        for attempt in range(args.network_retries + 1):
                            try:
                                item = await search_price(page, search_code, expected_name or (name if len(product.get("fallbackNames") or [name]) == 1 else ""), from_name, args.cancel_file)
                                break
                            except (PlaywrightTimeoutError, PlaywrightError, OSError):
                                if attempt >= args.network_retries: raise
                                # A failed request can strand Isaco's loading
                                # overlay. Reset only this worker's tab, then
                                # retry its current product without stopping
                                # the other price tabs.
                                try:
                                    await open_price_page(page, headless=False, cancel_file=args.cancel_file, retries=1)
                                except (PlaywrightTimeoutError, PlaywrightError, OSError):
                                    pass
                                await asyncio.sleep(min(30, 2 ** attempt))
                    if item is not None:
                        await finalize(product, item, label)
                    elif from_name or not name:
                        await finalize(product, None, label)
                    else:
                        await name_queue.put((index, product))
                        print(f"[{label}] code empty; queued exact-name search", flush=True)
                except (asyncio.CancelledError, core.CollectorCancelled) as error:
                    fatal_errors.append(error)
                    stop_event.set()
                    raise
                except Exception as error:
                    if "closed" in str(error).lower() or page.is_closed():
                        recovered_page = await recover_worker_page(page, "price")
                        if recovered_page is not None:
                            page = recovered_page
                            key = core.product_key(product)
                            page_recovery_attempts[key] = page_recovery_attempts.get(key, 0) + 1
                            if page_recovery_attempts[key] <= 1:
                                await price_queue.put((index, product, search_code, expected_name, from_name))
                                print(f"[{label}] page recovered; retrying current product from checkpoint-safe boundary", flush=True)
                                continue
                    key = core.product_key(product)
                    async with state_lock:
                        completed.add(key)
                        failed_products[:] = [record for record in failed_products if record.get("storeProductKey") != key]
                        failed_products.append({"storeProductKey": key, "code": product.get("code", ""), "name": product.get("name", ""), "worker": label, "reason": str(error)})
                        state.update({"items": items, "unmatched": missing, "unmatchedProducts": unmatched_products, "failedProducts": failed_products, "unmatchedByKey": unmatched_by_key, "completedKeys": sorted(completed), "productKeys": product_keys, "observedAt": datetime.now(timezone.utc).isoformat()})
                        await asyncio.to_thread(core.write_json_atomic, args.checkpoint, state)
                        core.update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "failed": len(failed_products), "current": f"{label} خطا؛ سایر تب‌ها ادامه می‌دهند"})
                    print(f"[{label}] product deferred after page/network error: {error}; other tabs continue", flush=True)
                    if fatal_errors:
                        break
                    if len(completed) == len(products): stop_event.set()
                finally:
                    price_queue.task_done()

        async def name_worker(worker_id: int, page: Any) -> None:
            label = f"name {worker_id}"
            page_recovery_attempts: dict[str, int] = {}
            while not stop_event.is_set():
                try:
                    index, product = await asyncio.wait_for(name_queue.get(), timeout=0.5)
                except asyncio.TimeoutError:
                    continue
                try:
                    names = product.get("fallbackNames") or [product["name"]]
                    core.update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "failed": len(failed_products), "current": f"{label}: {product.get('code') or product.get('name', '')}"})
                    catalog_code = None
                    matched_name = ""
                    for candidate in names:
                        catalog_code = core.find_exact_catalog_code(candidate, epc_items)
                        if not catalog_code:
                            for attempt in range(args.network_retries + 1):
                                try:
                                    catalog_code = await search_exact_name_ready(page, candidate, args.cancel_file)
                                    break
                                except (PlaywrightTimeoutError, PlaywrightError, OSError):
                                    if attempt >= args.network_retries: raise
                                    await prepare_name_page(page, args.cancel_file, args.network_retries)
                        if catalog_code:
                            matched_name = candidate
                            break
                    if catalog_code:
                        await price_queue.put((index, product, catalog_code, matched_name, True))
                        print(f"[{label}] exact name resolved to {catalog_code}; returned to price queue", flush=True)
                    else:
                        await finalize(product, None, label)
                except (asyncio.CancelledError, core.CollectorCancelled) as error:
                    fatal_errors.append(error)
                    stop_event.set()
                    raise
                except Exception as error:
                    if "closed" in str(error).lower() or page.is_closed():
                        recovered_page = await recover_worker_page(page, "name")
                        if recovered_page is not None:
                            page = recovered_page
                            key = core.product_key(product)
                            page_recovery_attempts[key] = page_recovery_attempts.get(key, 0) + 1
                            if page_recovery_attempts[key] <= 1:
                                await name_queue.put((index, product))
                                print(f"[{label}] page recovered; retrying exact-name product", flush=True)
                                continue
                    key = core.product_key(product)
                    async with state_lock:
                        completed.add(key)
                        failed_products[:] = [record for record in failed_products if record.get("storeProductKey") != key]
                        failed_products.append({"storeProductKey": key, "code": product.get("code", ""), "name": product.get("name", ""), "worker": label, "reason": str(error)})
                        state.update({"items": items, "unmatched": missing, "unmatchedProducts": unmatched_products, "failedProducts": failed_products, "unmatchedByKey": unmatched_by_key, "completedKeys": sorted(completed), "productKeys": product_keys, "observedAt": datetime.now(timezone.utc).isoformat()})
                        await asyncio.to_thread(core.write_json_atomic, args.checkpoint, state)
                        core.update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "failed": len(failed_products), "current": f"{label} خطا؛ سایر تب‌ها ادامه می‌دهند"})
                    print(f"[{label}] product deferred after exact-name error: {error}; other tabs continue", flush=True)
                    if fatal_errors:
                        break
                    if len(completed) == len(products): stop_event.set()
                finally:
                    name_queue.task_done()

        if name_worker_count == 0:
            async def single_tab_worker() -> None:
                page = price_pages[0]
                while not stop_event.is_set():
                    try:
                        index, product, *_ = await asyncio.wait_for(price_queue.get(), timeout=0.5)
                    except asyncio.TimeoutError:
                        continue
                    try:
                        core.update_job_progress(args.job_status, {"completed": len(completed), "total": len(products), "failed": len(failed_products), "current": f"تب قیمت ۱: {product.get('code') or product.get('name', '')}"})
                        item = await collect_one(page, product, epc_items, args.network_retries, args.cancel_file)
                        await finalize(product, item, "تب ۱")
                    except (asyncio.CancelledError, core.CollectorCancelled) as error:
                        fatal_errors.append(error)
                        stop_event.set()
                        raise
                    except Exception as error:
                        key = core.product_key(product)
                        async with state_lock:
                            completed.add(key)
                            failed_products[:] = [record for record in failed_products if record.get("storeProductKey") != key]
                            failed_products.append({"storeProductKey": key, "code": product.get("code", ""), "name": product.get("name", ""), "worker": "price 1", "reason": str(error)})
                            state.update({"items": items, "unmatched": missing, "unmatchedProducts": unmatched_products, "failedProducts": failed_products, "unmatchedByKey": unmatched_by_key, "completedKeys": sorted(completed), "productKeys": product_keys, "observedAt": datetime.now(timezone.utc).isoformat()})
                            await asyncio.to_thread(core.write_json_atomic, args.checkpoint, state)
                        print(f"[price 1] product deferred after page/network error: {error}; checkpoint saved", flush=True)
                    finally:
                        price_queue.task_done()

            tasks = [asyncio.create_task(single_tab_worker())]
        else:
            tasks = [asyncio.create_task(price_worker(index + 1, page)) for index, page in enumerate(price_pages)]
            tasks += [asyncio.create_task(name_worker(index + 1, page)) for index, page in enumerate(name_pages)]

        async def cancel_watch() -> None:
            while not stop_event.is_set() and not fatal_errors:
                if args.cancel_file and args.cancel_file.exists():
                    stop_event.set()
                    for task in tasks:
                        task.cancel()
                    return
                await asyncio.sleep(0.1)
            if fatal_errors:
                stop_event.set()
                for task in tasks:
                    if not task.done():
                        task.cancel()

        cancel_task = asyncio.create_task(cancel_watch())
        try:
            if tasks:
                await asyncio.gather(*tasks, return_exceptions=True)
            if args.cancel_file and args.cancel_file.exists():
                raise core.CollectorCancelled("لغو درخواست شد؛ checkpoint تا آخرین محصول کامل حفظ شد.")
            if fatal_errors:
                raise fatal_errors[0]
        finally:
            cancel_task.cancel()
            await asyncio.gather(cancel_task, return_exceptions=True)
            await context.close()

    if len(completed) != len(products):
        return 1
    output = {"source": "isaco-b2b-visible-price-list", "observedAt": datetime.now(timezone.utc).isoformat(), "sourceItems": items, "unmatchedCodes": missing, "unmatchedProducts": unmatched_products, "failedProducts": failed_products, "completedCount": len(completed), "totalCount": len(products), "complete": True}
    core.write_json_atomic(args.output, output)
    print(f"Saved {len(items)} results and {len(missing)} unmatched products.")
    return 0


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    try:
        return asyncio.run(async_main())
    except core.CollectorCancelled as error:
        print(f"Cancelled: {error}", file=sys.stderr)
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
