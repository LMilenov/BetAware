"""Compare the fixture generator with the actual API and a disposable loopback PostgreSQL cluster."""
import json
import math
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
PG = Path(os.environ["BETAWARE_LOCAL_PG_BIN"])
CATEGORIES = ["SportsBetting", "Casino", "Slots", "Poker", "Other"]
OPENER = build_opener(ProxyHandler({}))


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def sql(variables, commands):
    return subprocess.check_output(
        [PG / "psql", "-XAtq", "-v", "ON_ERROR_STOP=1"], input=commands, text=True, env=variables
    ).strip()


def request(base, path, body=None, token=None, method=None):
    headers = {"Content-Type": "application/json"}
    if token is not None:
        headers["Authorization"] = "Bearer " + token
    data = json.dumps(body).encode() if body is not None else None
    with OPENER.open(Request(base + path, data=data, headers=headers, method=method), timeout=10) as response:
        payload = response.read()
        return json.loads(payload) if payload else None


def catalog_sql():
    approved = []
    for name in ("stage-4-catalog", "v1.3-alternatives-catalog"):
        approved.extend(json.loads((ROOT / "docs" / (name + ".json")).read_text()))
    return """INSERT INTO "Alternatives" ("Name","Category","Price","Currency","Description","ImageUrl","IsActive")
        SELECT name, category, price, currency, description, "imageUrl", "isActive"
        FROM json_to_recordset($fixture$""" + json.dumps(approved) + """$fixture$)
        AS a(name text, category text, price numeric, currency text, description text, "imageUrl" text, "isActive" bool);"""


def records_sql(records, account_id):
    values = [
        f"""({row['amountCents']}::numeric/100,{int(row['type'] == 'Loss')},
            {CATEGORIES.index(row['category'])},'{row['day']}T12:00:00Z','{row['createdAt']}','{account_id}')"""
        for row in records
    ]
    command = 'TRUNCATE "GamblingTransactions";'
    if values:
        command += ('INSERT INTO "GamblingTransactions"'
                    ' ("Amount","Type","Category","TransactionDate","CreatedAt","UserId") VALUES ' + ",".join(values))
    return command


def compare(actual, expected, path):
    if isinstance(expected, dict) and isinstance(actual, dict):
        if actual.keys() != expected.keys():
            raise AssertionError(f"{path}: fields {actual.keys() ^ expected.keys()}")
        return sum(compare(actual[key], val, path + "." + key) for key, val in expected.items())
    if isinstance(expected, list) and isinstance(actual, list) and len(actual) == len(expected):
        key = path.rsplit(".", 1)[-1]
        if key in {"items", "investmentPotential", "categoryStatistics"}:
            field = {"items": "id", "investmentPotential": "investmentScenarioId",
                     "categoryStatistics": "category"}[key]
            actual, expected = (sorted(items, key=lambda row: row[field]) for items in (actual, expected))
        return sum(compare(a, e, f"{path}[{i}]") for i, (a, e) in enumerate(zip(actual, expected)))
    if actual != expected or (type(actual) is bool) != (type(expected) is bool):
        # The Dashboard API serializes a CLR decimal quotient. Its parsed IEEE representation
        # can differ by one ULP from JS division. Monetary presentation strings never use this allowance.
        if (path.endswith((".averageWin", ".averageLoss", ".estimatedProfit", ".estimatedValue"))
                and isinstance(actual, (int, float)) and isinstance(expected, (int, float))
                and abs(actual - expected) <= math.ulp(float(actual))):
            return 1
        raise AssertionError(f"{path}: Backend {actual!r}, demo {expected!r}")
    return 1


def main():
    fixtures = json.load(sys.stdin)
    with tempfile.TemporaryDirectory(prefix="betaware-demo-parity-") as temporary:
        temp = Path(temporary)
        postgres, api = port(), port()
        while api == postgres:
            api = port()
        pg_env = {"PATH": "/usr/bin:/bin", "LC_ALL": "C", "PGHOST": "127.0.0.1", "PGPORT": str(postgres),
                  "PGUSER": "demo_parity", "PGDATABASE": "demo_parity"}
        # Fresh data directory and dedicated loopback listener. No inherited libpq settings or credentials.
        subprocess.run([PG / "initdb", "-D", temp / "db", "-A", "trust", "-U", "demo_parity",
                        "--no-locale", "-E", "UTF8"], env=pg_env, check=True, stdout=subprocess.DEVNULL)
        subprocess.run([PG / "pg_ctl", "-D", temp / "db", "-l", temp / "pg.log", "-w", "start",
                        "-o", f"-h 127.0.0.1 -p {postgres} -k {temp}"], env=pg_env, check=True,
                       stdout=subprocess.DEVNULL)
        app = None
        try:
            subprocess.run([PG / "createdb", "demo_parity"], env=pg_env, check=True)
            assert sql(pg_env, "SELECT inet_server_addr()::text || '|' || current_database()") == "127.0.0.1/32|demo_parity"
            env = {"HOME": str(temp), "DOTNET_CLI_HOME": str(temp), "PATH": os.environ["PATH"],
                   "DOTNET_ENVIRONMENT": "Development", "ASPNETCORE_URLS": f"http://127.0.0.1:{api}",
                   "ConnectionStrings__DefaultConnection":
                       f"Host=127.0.0.1;Port={postgres};Database=demo_parity;Username=demo_parity",
                   "Jwt__Issuer": "demo-parity", "Jwt__Audience": "demo-parity", "Jwt__Key": secrets.token_hex(48),
                   "Admin__BootstrapEnabled": "false", "AccountEmail__Mode": "Disabled",
                   "InvestmentCatalog__SeedExpansion": "true", "Logging__LogLevel__Default": "Warning",
                   "DOTNET_CLI_TELEMETRY_OPTOUT": "1", "DOTNET_NOLOGO": "1"}
            if "DOTNET_ROOT" in os.environ:
                env["DOTNET_ROOT"] = os.environ["DOTNET_ROOT"]
            subprocess.run(["dotnet", "ef", "database", "update", "--project", "API", "--no-build"],
                           check=True, cwd=ROOT, env=env, stdout=subprocess.DEVNULL)
            sql(pg_env, catalog_sql())
            with (temp / "api.log").open("w") as log:
                app = subprocess.Popen(["dotnet", str(ROOT / "API/bin/Debug/net10.0/API.dll")],
                                       cwd=ROOT / "API", env=env, stdout=log, stderr=log)
                base = f"http://127.0.0.1:{api}"
                for _ in range(100):
                    if app.poll() is not None:
                        raise RuntimeError("The isolated API stopped during startup.")
                    try:
                        request(base, "/health/live")
                    except (URLError, json.JSONDecodeError):
                        time.sleep(.1)
                        # The endpoint responds with plain text.
                        try:
                            with OPENER.open(base + "/health/live", timeout=1) as result:
                                if result.status == 200:
                                    break
                        except URLError:
                            continue
                    else:
                        break
                else:
                    raise RuntimeError("The isolated API did not become healthy.")
                email = "parity@example.test"
                password = "Synthetic!" + secrets.token_hex(15)
                request(base, "/api/account/register", {"email": email, "password": password, "displayName": "Demo parity"})
                token = request(base, "/api/account/login", {"email": email, "password": password})["token"]
                user_id = sql(pg_env, """SELECT "Id" FROM "AspNetUsers" """)
                if not user_id or any(c not in "0123456789abcdef-" for c in user_id):
                    raise RuntimeError("Unexpected isolated user identifier.")
                count = fields = 0
                for fixture in fixtures:
                    name = fixture["name"]
                    body = {"amount": 60.41, "type": "Loss", "category": "Other", "timeZone": "UTC",
                            "transactionDate": "2026-12-10", "note": None}
                    if name == "after-create":
                        sql(pg_env, records_sql(fixtures[0]["records"], user_id))
                        request(base, "/api/transactions", body, token)
                        mutation_id = int(sql(pg_env, 'SELECT MAX("Id") FROM "GamblingTransactions"'))
                    elif name == "after-update":
                        request(base, f"/api/transactions/{mutation_id}", {**body, "amount": 32, "type": "Win"}, token, "PUT")
                    elif name == "after-delete":
                        request(base, f"/api/transactions/{mutation_id}", token=token, method="DELETE")
                    else:
                        sql(pg_env, records_sql(fixture["records"], user_id))
                    for item in fixture["requests"]:
                        path = item["path"]
                        fields += compare(request(base, path, token=token), item["result"], name + ":" + path)
                        count += 1
                    if name in {"control", "max"}:
                        page = request(base, "/api/transactions/page?pageSize=20", token=token)
                        expected = sorted(fixture["records"], key=lambda row: (row["day"], row["id"]), reverse=True)[:20]
                        actual = [(row["transactionDay"], round(row["amount"] * 100), row["type"], row["category"])
                                  for row in page["items"]]
                        assert actual == [(row["day"], row["amountCents"], row["type"], row["category"])
                                          for row in expected], "Transaction page ordering"
                        assert page["pageSize"] == 20 and page["previousCursor"] is None and page["nextCursor"]
                        count += 1
                        fields += 83
                print(f"{len(fixtures)} snapshots; {count} API responses; {fields} scalar comparisons passed.")
        finally:
            if app is not None:
                app.terminate()
                app.wait(timeout=10)
            subprocess.run([PG / "pg_ctl", "-D", temp / "db", "-w", "stop", "-m", "fast"],
                           env=pg_env, check=True, stdout=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
