"""Run one Isaco collector job with durable status, logs, and a process lock."""

from __future__ import annotations

import argparse
import math
import json
import os
import shutil
import subprocess
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class JobCancelled(Exception):
    """Raised when the Admin requests a cooperative crawler cancellation."""


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def atomic_json(path: Path, value: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(path)


def process_is_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def acquire_lock(lock_path: Path) -> bool:
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    for _ in range(2):
        try:
            descriptor = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            with os.fdopen(descriptor, "w", encoding="utf-8") as lock_file:
                lock_file.write(str(os.getpid()))
            return True
        except FileExistsError:
            try:
                pid = int(lock_path.read_text(encoding="utf-8").strip())
            except (OSError, ValueError):
                pid = -1
            if process_is_alive(pid):
                return False
            try:
                lock_path.unlink()
            except OSError:
                return False
    return False


def normalize_code(value: Any) -> str:
    text = str(value or "").translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))
    return "".join(char for char in unicodedata.normalize("NFKC", text).upper() if not char.isspace() and char not in "\u200c-")


def normalize_name(value: Any) -> str:
    text = unicodedata.normalize("NFKC", str(value or "")).translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))
    text = text.replace("ي", "ی").replace("ى", "ی").replace("ك", "ک")
    text = "".join(char for char in text if unicodedata.category(char) != "Mn")
    return " ".join(text.split()).casefold()


def api_request(base_url: str, token: str, path: str, method: str = "GET") -> Any:
    for attempt in range(5):
        request = urllib.request.Request(
            f"{base_url.rstrip('/')}/{path.lstrip('/')}",
            headers={"Accept": "application/json", "Authorization": f"ApiToken {token}"},
            method=method,
        )
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                body = response.read().decode("utf-8").strip()
                return json.loads(body) if body else None
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 4:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == 4:
                raise
        time.sleep(min(30, 2 ** attempt))


def unwrap_api_list(payload: Any) -> tuple[list[dict[str, Any]], int]:
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)], 1
    if not isinstance(payload, dict):
        raise RuntimeError("The product API returned an unsupported response shape.")
    data = payload.get("data", payload.get("Data", payload.get("result", payload.get("Result", payload))))
    if isinstance(data, list):
        return [item for item in data if isinstance(item, dict)], 1
    if not isinstance(data, dict):
        raise RuntimeError("The product API did not return an items list.")
    rows = next((data.get(key) for key in ("items", "Items", "records", "Records", "mainResults", "MainResults", "value", "Value") if isinstance(data.get(key), list)), None)
    if rows is None:
        raise RuntimeError("The product API did not return an items list.")
    total_pages = data.get("totalPages", data.get("TotalPages", 1))
    try:
        total_pages = max(1, int(total_pages))
    except (TypeError, ValueError):
        total_pages = 1
    if total_pages > 1000:
        raise RuntimeError(f"Store product catalog has {total_pages} pages, above the supported limit of 1000; no price updates were applied.")
    return [item for item in rows if isinstance(item, dict)], total_pages


# Match the storefront: round up to the next 100,000 toman.
RIAL_PER_ROUNDING_STEP = 1_000_000
TOMAN_ROUNDING_STEP = 100_000


def store_price_from_rial(price: int | float) -> int:
    return math.ceil(price / RIAL_PER_ROUNDING_STEP) * TOMAN_ROUNDING_STEP


def sync_prices(output_path: Path, base_url: str, token: str, cancel_path: Path) -> dict[str, Any]:
    """Update only unique exact-code or exact-normalized-name product matches."""
    snapshot = json.loads(output_path.read_text(encoding="utf-8-sig"))
    source_items = snapshot.get("sourceItems", [])
    if not isinstance(source_items, list):
        raise RuntimeError("Price output is missing the sourceItems array.")
    products: list[dict[str, Any]] = []
    page = 1
    while page <= 1000:
        query = urllib.parse.urlencode({"page": page, "pageSize": 100, "includeInactive": "true"})
        payload = api_request(base_url, token, f"api/Product/filtered?{query}")
        rows, total_pages = unwrap_api_list(payload)
        products.extend(rows)
        if not rows or page >= total_pages:
            break
        page += 1

    # Some filtered-product responses repeat a product when related SKU rows
    # cross page boundaries. Deduplicate before exact-match counts and PATCHes
    # so a product is reviewed and updated only once.
    unique_products: list[dict[str, Any]] = []
    seen_product_ids: set[str] = set()
    for product in products:
        product_id = product.get("productId", product.get("ProductId", product.get("id", product.get("Id"))))
        if product_id is None:
            unique_products.append(product)
            continue
        product_id_key = str(product_id)
        if product_id_key not in seen_product_ids:
            seen_product_ids.add(product_id_key)
            unique_products.append(product)
    products = unique_products

    def field(row: dict[str, Any], *names: str) -> Any:
        for name in names:
            if name in row:
                return row[name]
        return None

    by_code: dict[str, list[dict[str, Any]]] = {}
    by_name: dict[str, list[dict[str, Any]]] = {}
    local_code_counts: dict[str, int] = {}
    local_name_counts: dict[str, int] = {}
    for item in source_items:
        if not isinstance(item, dict):
            continue
        code = normalize_code(item.get("requestedCode") or item.get("code"))
        name = normalize_name(item.get("name"))
        if code:
            by_code.setdefault(code, []).append(item)
        if name:
            by_name.setdefault(name, []).append(item)
    for product in products:
        code = normalize_code(field(product, "productCode", "ProductCode"))
        name = normalize_name(field(product, "productName", "ProductName"))
        if code:
            local_code_counts[code] = local_code_counts.get(code, 0) + 1
        if name:
            local_name_counts[name] = local_name_counts.get(name, 0) + 1

    summary: dict[str, Any] = {"updated": 0, "matchedByCode": 0, "matchedByName": 0, "unmatched": 0, "ambiguous": 0, "failed": 0, "failures": []}
    claimed_sources: set[int] = set()
    for product in products:
        if cancel_path.exists():
            raise JobCancelled("لغو اجرا هنگام ثبت قیمت‌ها درخواست شد.")
        product_id = field(product, "productId", "ProductId", "id", "Id")
        try:
            product_id = int(product_id)
        except (TypeError, ValueError):
            summary["unmatched"] += 1
            continue
        code = normalize_code(field(product, "productCode", "ProductCode"))
        name = normalize_name(field(product, "productName", "ProductName"))
        code_candidates = by_code.get(code, []) if code else []
        exact_name_code_candidates = [item for item in code_candidates if normalize_name(item.get("name")) == name]
        source = None
        match_kind = ""
        if len(code_candidates) == 1 and local_code_counts.get(code) == 1:
            source, match_kind = code_candidates[0], "matchedByCode"
        elif len(exact_name_code_candidates) == 1:
            source, match_kind = exact_name_code_candidates[0], "matchedByCode"
        elif not code_candidates and name and local_name_counts.get(name) == 1:
            exact_name_candidates = by_name.get(name, [])
            if len(exact_name_candidates) == 1:
                source, match_kind = exact_name_candidates[0], "matchedByName"
        if source is None:
            summary["ambiguous" if len(code_candidates) > 1 or len(by_name.get(name, [])) > 1 else "unmatched"] += 1
            continue
        # A single catalog product can have several procurement rows (for
        # example different warranty/brand terms). Keep these for Admin
        # review; never let the automatic sync guess which price to apply.
        price_options = source.get("priceOptions", source.get("PriceOptions", []))
        if isinstance(price_options, list) and len(price_options) > 1:
            summary["ambiguous"] += 1
            continue
        if id(source) in claimed_sources:
            summary["ambiguous"] += 1
            continue
        try:
            price = source.get("salePrice")
            if isinstance(price, bool) or not isinstance(price, (int, float)) or not math.isfinite(price) or price < 0:
                raise ValueError("قیمت فروش معتبر نیست")
            query = urllib.parse.urlencode({"newPrice": store_price_from_rial(price)})
            result = api_request(base_url, token, f"api/ProductPricing/{product_id}/base-price?{query}", "PATCH")
            if isinstance(result, dict) and (result.get("isSuccess") is False or result.get("IsSuccess") is False):
                raise RuntimeError(str(result.get("message") or result.get("Message") or "API rejected the price update"))
            claimed_sources.add(id(source))
            summary["updated"] += 1
            summary[match_kind] += 1
        except (urllib.error.URLError, TimeoutError, ValueError, RuntimeError, json.JSONDecodeError) as error:
            summary["failed"] += 1
            if len(summary["failures"]) < 20:
                summary["failures"].append({"productId": product_id, "productCode": str(field(product, "productCode", "ProductCode") or ""), "productName": str(field(product, "productName", "ProductName") or ""), "error": str(error)})
    return summary


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=("Prices", "Epc"), required=True)
    parser.add_argument("--data-dir", type=Path, required=True)
    parser.add_argument("--collector-dir", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=5)
    args = parser.parse_args()
    if args.workers < 1 or args.workers > 12:
        parser.error("--workers must be between 1 and 12")

    data_dir = args.data_dir.resolve()
    collector_dir = args.collector_dir.resolve()
    logs_dir = data_dir / "logs"
    profile_dir = Path(os.environ.get("ISACO_PROFILE_DIR", str(data_dir / "browser-profile"))).expanduser().resolve()
    status_path = data_dir / "crawler-status.json"
    lock_path = data_dir / "crawler.lock"
    cancel_path = data_dir / "crawler.cancel"
    started_at = now()
    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    log_path = logs_dir / f"{args.mode.lower()}-{timestamp}.log"
    output_path = data_dir / (f"prices-{timestamp}.json" if args.mode == "Prices" else "epc-latest.json")
    status: dict[str, Any] = {
        "mode": args.mode,
        "state": "running",
        "startedAt": started_at,
        "updatedAt": started_at,
        "logFile": log_path.name,
        "outputFile": output_path.name,
        "runnerPid": os.getpid(),
        "workers": args.workers if args.mode == "Prices" else 1,
    }

    if not acquire_lock(lock_path):
        try:
            current_status = json.loads(status_path.read_text(encoding="utf-8"))
            if current_status.get("state") == "queued":
                current_status.update({
                    "state": "failed",
                    "updatedAt": now(),
                    "error": "یک فرایند جمع‌آوری دیگر قفل کرولر را در اختیار دارد.",
                })
                atomic_json(status_path, current_status)
        except (OSError, json.JSONDecodeError):
            pass
        print("Another Isaco collection is already running.", file=sys.stderr)
        return 2

    data_dir.mkdir(parents=True, exist_ok=True)
    logs_dir.mkdir(parents=True, exist_ok=True)
    profile_dir.mkdir(parents=True, exist_ok=True)
    atomic_json(status_path, status)
    try:
        base_url = os.environ.get("CARNIX_API_BASE_URL", "").strip()
        if not base_url:
            raise RuntimeError("CARNIX_API_BASE_URL is missing in the environment of the admin server.")

        if args.mode == "Prices":
            checkpoint = data_dir / "prices-checkpoint.json"
            command = [
                sys.executable,
                str(collector_dir / "isaco_price_collector_async.py"),
                "--scheduled",
                "--admin-triggered",
                "--profile-dir", str(profile_dir),
                "--catalog-api", base_url,
                "--output", str(output_path),
                "--checkpoint", str(checkpoint),
                "--job-status", str(status_path),
                "--cancel-file", str(cancel_path),
                "--workers", str(args.workers),
            ]
            epc_snapshot = data_dir / "epc-latest.json"
            if epc_snapshot.is_file():
                command += ["--epc-snapshot", str(epc_snapshot)]
            if checkpoint.is_file():
                try:
                    state = json.loads(checkpoint.read_text(encoding="utf-8"))
                    product_keys = state.get("productKeys", [])
                    completed_keys = state.get("completedKeys", [])
                    failed_products = state.get("failedProducts", [])
                    # Resume an interrupted pass and retry its explicitly
                    # deferred failures; a clean completed checkpoint still
                    # starts a fresh collection on the next button press.
                    if product_keys and (len(set(completed_keys)) < len(product_keys) or bool(failed_products)):
                        command.append("--resume")
                except (OSError, json.JSONDecodeError):
                    pass
        else:
            output_path = data_dir / "epc-latest.json"
            status["outputFile"] = output_path.name
            checkpoint = data_dir / "epc-checkpoint.json"
            command = [
                sys.executable,
                str(collector_dir / "isaco_epc_collector.py"),
                "--scheduled",
                "--profile-dir", str(profile_dir),
                "--output", str(output_path),
                "--checkpoint", str(checkpoint),
                "--assets", str(data_dir / "epc-assets"),
                "--job-status", str(status_path),
                "--admin-triggered",
                "--cancel-file", str(cancel_path),
            ]
            if checkpoint.is_file():
                try:
                    state = json.loads(checkpoint.read_text(encoding="utf-8"))
                    if state.get("pending"):
                        command.append("--resume")
                except (OSError, json.JSONDecodeError):
                    pass
            atomic_json(status_path, status)

        with log_path.open("a", encoding="utf-8", buffering=1) as log:
            log.write(f"[{now()}] Starting {args.mode} collection from admin panel.\n")
            log.write("Browser automation is visible; sign-in is manual.\n")
            log.flush()
            child_environment = {**os.environ, "PYTHONUTF8": "1"}
            completed = subprocess.Popen(
                command, cwd=collector_dir, stdout=log, stderr=subprocess.STDOUT,
                env=child_environment,
            )
            cancellation_seen_at: float | None = None
            while completed.poll() is None:
                if cancel_path.exists():
                    if cancellation_seen_at is None:
                        cancellation_seen_at = time.monotonic()
                        log.write(f"[{now()}] Cancellation requested; waiting for a checkpoint-safe stop.\n")
                        log.flush()
                    # The async collector now cancels in-flight Playwright
                    # waits on a 100ms watcher and closes Chromium cleanly.
                    # Leave enough time for its atomic checkpoint write; a
                    # short forced taskkill used to destroy active pages and
                    # mark unrelated queued products as errors.
                    elif time.monotonic() - cancellation_seen_at > 60:
                        log.write(f"[{now()}] Graceful cancellation exceeded 60 seconds; forcing child shutdown as a last resort.\n")
                        log.flush()
                        if os.name == "nt":
                            subprocess.run(
                                ["taskkill", "/PID", str(completed.pid), "/T", "/F"],
                                stdout=log, stderr=subprocess.STDOUT, check=False,
                            )
                        else:
                            completed.terminate()
                        break
                time.sleep(0.5)
            return_code = completed.wait()
            if cancel_path.exists() or return_code == 130:
                raise JobCancelled("اجرای کرولر با درخواست کاربر لغو شد؛ checkpoint حفظ شد.")
            if return_code != 0:
                raise RuntimeError(f"{args.mode} collector exited with code {completed.returncode}. See {log_path.name}.")

        if args.mode == "Prices":
            latest = data_dir / "prices-latest.json"
            temporary = latest.with_suffix(latest.suffix + ".tmp")
            shutil.copyfile(output_path, temporary)
            temporary.replace(latest)
            token = os.environ.get("CARNIX_API_TOKEN", "").strip()
            latest_snapshot = json.loads(latest.read_text(encoding="utf-8"))
            failed_products = latest_snapshot.get("failedProducts", [])
            if failed_products:
                status["priceSync"] = {"skipped": True, "reason": f"{len(failed_products)} product search(es) need manual review and retry."}
            elif token:
                status.update({"phase": "updating-store-prices", "updatedAt": now(), "message": "Collection complete; applying only unique exact matches."})
                atomic_json(status_path, status)
                sync_summary = sync_prices(output_path, base_url, token, cancel_path)
                status["priceSync"] = sync_summary
                log_line = f"Price updates: {sync_summary['updated']} updated, {sync_summary['unmatched']} unmatched, {sync_summary['ambiguous']} ambiguous, {sync_summary['failed']} failed."
                with log_path.open("a", encoding="utf-8") as log:
                    log.write(f"[{now()}] {log_line}\n")
            else:
                status["priceSync"] = {"skipped": True, "reason": "No Admin API token is available in this run."}

        status.update({"state": "succeeded", "phase": "complete", "updatedAt": now(), "error": ""})
        atomic_json(status_path, status)
        with log_path.open("a", encoding="utf-8") as log:
            log.write(f"[{now()}] Completed {args.mode}. Output: {output_path}\n")
        return 0
    except JobCancelled as error:
        status.update({"state": "cancelled", "phase": "cancelled", "updatedAt": now(), "error": "", "message": str(error)})
        atomic_json(status_path, status)
        try:
            with log_path.open("a", encoding="utf-8") as log:
                log.write(f"[{now()}] CANCELLED: {error}\n")
        except OSError:
            pass
        return 0
    except Exception as error:
        status.update({"state": "failed", "updatedAt": now(), "error": str(error)})
        atomic_json(status_path, status)
        try:
            with log_path.open("a", encoding="utf-8") as log:
                log.write(f"[{now()}] FAILED: {error}\n")
        except OSError:
            pass
        print(str(error), file=sys.stderr)
        return 1
    finally:
        try:
            lock_path.unlink()
        except OSError:
            pass
        try:
            cancel_path.unlink()
        except OSError:
            pass


if __name__ == "__main__":
    raise SystemExit(main())
