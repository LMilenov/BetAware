"""Populate the approved v1.3 fixtures in a disposable local API database."""

from __future__ import annotations

import argparse
import getpass
import json
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def load_catalog() -> list[dict]:
    directory = Path(__file__).resolve().parent
    original = json.loads((directory / "stage-4-catalog.json").read_text())
    expansion = json.loads((directory / "v1.3-alternatives-catalog.json").read_text())
    records = original + expansion
    names = {record["name"].strip().casefold() for record in records}
    if (len(original), len(expansion), len(names)) != (6, 18, 24):
        raise SystemExit("Unexpected fixture inventory.")
    return records


def verify_fields(expected: dict, actual: dict) -> None:
    for field in ("name", "category", "price", "currency", "description", "imageUrl"):
        if expected[field] != actual.get(field):
            raise SystemExit(f"Catalog field mismatch: {expected['name']} ({field}).")
    if type(actual.get("id")) is not int or actual["id"] <= 0:
        raise SystemExit(f"Invalid record ID: {expected['name']}.")


def populate(port: int, email: str, password: str) -> None:
    origin = f"http://127.0.0.1:{port}"
    opener = build_opener(ProxyHandler({}), NoRedirect())
    approved = {record["name"]: record for record in load_catalog()}

    def request(method: str, path: str, data: dict | None = None, token: str | None = None) -> dict:
        headers = {"Accept": "application/json", "Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        try:
            body = json.dumps(data).encode() if data is not None else None
            with opener.open(Request(origin + path, data=body, headers=headers, method=method), timeout=12) as result:
                if result.status != 200:
                    raise SystemExit(f"{method} {path}: unexpected HTTP status {result.status}.")
                return json.load(result)
        except HTTPError as error:
            raise SystemExit(f"{method} {path}: HTTP {error.code}.") from None
        except (URLError, TimeoutError, ValueError):
            raise SystemExit(f"{method} {path}: request or decoding failed. Recheck the local database before retrying.") from None

    token = request("POST", "/api/account/login", {"email": email, "password": password}).get("token")
    if not token:
        raise SystemExit("Login did not return a bearer token.")

    def inventory() -> set[str]:
        items = request("GET", "/api/alternatives/catalog", token=token)["items"]
        present = set()
        for item in items:
            name = item["name"]
            if name in present or name not in approved:
                raise SystemExit("Unexpected or duplicate local catalog record.")
            verify_fields(approved[name], item)
            present.add(name)
        return present

    existing = inventory()
    for name, record in approved.items():
        if name in existing:
            continue
        created = request("POST", "/api/alternatives", record, token)
        verify_fields(record, created)
        print(f"Created {created['id']}: {name}")
    if inventory() != approved.keys():
        raise SystemExit("The local catalog is incomplete.")
    print(f"Verified 24 local alternatives, {24 - len(existing)} created and {len(existing)} already present.")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5194)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("port must be between 1 and 65535")
    if input("Type DISPOSABLE to confirm this loopback API uses a disposable local database: ") != "DISPOSABLE":
        raise SystemExit("Cancelled.")
    populate(args.port, getpass.getpass("Local admin email: "), getpass.getpass("Local admin password: "))


if __name__ == "__main__":
    main()
