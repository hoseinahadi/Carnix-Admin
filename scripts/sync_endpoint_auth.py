#!/usr/bin/env python3
"""Refresh API Center auth labels from the checked-out backend controllers."""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path


ADMIN_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BACKEND_CONTROLLERS = ADMIN_ROOT.parent / "Carnix-Back" / "Carnix" / "Controllers"
MANIFEST_PATH = ADMIN_ROOT / "src" / "lib" / "endpoints.json"


def class_auth(source: str, controller: str) -> str:
    declaration = re.search(rf"\bclass\s+{re.escape(controller)}\b", source)
    if not declaration:
        return "anonymous"
    prefix = source[max(0, declaration.start() - 1200) : declaration.start()]
    attrs = prefix[prefix.rfind("}") + 1 :]
    return auth_from_attributes(attrs)


def auth_from_attributes(attributes: str) -> str:
    if re.search(r"\[\s*AllowAnonymous(?:Attribute)?\b", attributes, re.IGNORECASE):
        return "anonymous"
    if re.search(
        r"RequireAdminOrSuperAdmin|RequireAdminRole",
        attributes,
        re.IGNORECASE,
    ):
        return "admin"
    if re.search(r"\[\s*Authorize(?:Attribute)?\b", attributes, re.IGNORECASE):
        return "auth"
    return "anonymous"


def endpoint_attributes(source: str, action: str) -> str | None:
    method = re.search(
        rf"\bpublic\b[^{{;]*?\b{re.escape(action)}\s*\(", source, re.DOTALL
    )
    if not method:
        return None
    prefix = source[: method.start()]
    # Attributes for an action follow the preceding method's closing brace or
    # expression-body semicolon. This also handles multiline expression bodies.
    boundaries = [match.end() for match in re.finditer(r"[};]\s*(?:\r?\n|$)", prefix)]
    boundary = max(boundaries, default=0)
    return source[boundary:method.start()]


def endpoint_auth(source: str, controller: str, action: str) -> str | None:
    method_attributes = endpoint_attributes(source, action)
    if method_attributes is None:
        return None
    class_level = class_auth(source, controller)
    if re.search(r"\[\s*AllowAnonymous(?:Attribute)?\b", method_attributes, re.IGNORECASE):
        return "anonymous"
    method_level = auth_from_attributes(method_attributes)
    if method_level == "admin" or class_level == "admin":
        return "admin"
    if method_level == "auth" or class_level == "auth":
        return "auth"
    return "anonymous"


def route_candidates(source: str, controller: str, action: str) -> tuple[str, set[str]] | None:
    attributes = endpoint_attributes(source, action)
    declaration = re.search(rf"\bclass\s+{re.escape(controller)}\b", source)
    if attributes is None or declaration is None:
        return None
    class_prefix = source[max(0, declaration.start() - 1200) : declaration.start()]
    route_match = re.search(r'\bRoute\s*\(\s*"([^"]*)"', class_prefix, re.IGNORECASE)
    base = route_match.group(1) if route_match else ""
    base = re.sub(r"\[controller\]", controller.removesuffix("Controller"), base, flags=re.IGNORECASE)
    routes: set[str] = set()
    verbs: set[str] = set()
    for match in re.finditer(
        r'\bHttp(Get|Post|Put|Delete|Patch)\s*(?:\(\s*"([^"]*)"[^)]*\))?',
        attributes,
        re.IGNORECASE,
    ):
        verbs.add(match.group(1).upper())
        route = match.group(2) or ""
        combined = route.lstrip("/") if route.startswith("/") else "/".join(part.strip("/") for part in (base, route) if part)
        routes.add(combined)
    return ",".join(sorted(verbs)), routes


def normalized_route(path: str) -> str:
    path = re.sub(r"\{([^}:]+):[^}]+\}", r"{\1}", path)
    return path.strip("/").casefold()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--backend-controllers",
        type=Path,
        default=DEFAULT_BACKEND_CONTROLLERS,
        help="Path to Carnix-Back/Carnix/Controllers",
    )
    parser.add_argument(
        "--write",
        action="store_true",
        help="Write the refreshed endpoint auth labels to endpoints.json",
    )
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8-sig"))
    changes: list[tuple[str, str, str, str]] = []
    missing: list[str] = []
    route_mismatches: list[str] = []

    for controller_entry in manifest:
        source_path = args.backend_controllers / controller_entry["file"]
        if not source_path.is_file():
            missing.append(str(source_path))
            continue
        source = source_path.read_text(encoding="utf-8-sig")
        controller_name = controller_entry["controller"]
        controller_entry["controllerAuth"] = class_auth(source, controller_name) != "anonymous"
        for endpoint in controller_entry.get("endpoints", []):
            auth = endpoint_auth(source, controller_name, endpoint["action"])
            if auth is None:
                missing.append(f"{controller_name}.{endpoint['action']}")
                continue
            candidates = route_candidates(source, controller_name, endpoint["action"])
            if candidates is None:
                missing.append(f"route {controller_name}.{endpoint['action']}")
                continue
            verbs, routes = candidates
            if endpoint["method"].upper() not in verbs or normalized_route(endpoint["path"]) not in {normalized_route(route) for route in routes}:
                route_mismatches.append(
                    f"{controller_name}.{endpoint['action']}: manifest {endpoint['method']} {endpoint['path']} ; code {verbs} {sorted(routes)}"
                )
            previous = endpoint.get("auth", "anonymous")
            if previous != auth:
                changes.append((controller_name, endpoint["action"], previous, auth))
                endpoint["auth"] = auth

    for controller, action, previous, current in changes:
        print(f"{controller}.{action}: {previous} -> {current}")
    print(f"Updated labels: {len(changes)}")
    if missing:
        print("Could not inspect:")
        for item in missing:
            print(f"  - {item}")
        return 1
    if route_mismatches:
        print("Manifest routes that differ from controller attributes:")
        for item in route_mismatches:
            print(f"  - {item}")
        return 1
    if args.write:
        MANIFEST_PATH.write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"Wrote {MANIFEST_PATH}")
    else:
        print("Dry run only. Pass --write to update the manifest.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
