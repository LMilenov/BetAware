# Stage 4 release and recovery

Stage 4 deployment completed on 2026-12-02 within the verified scope below. PROJECT_CONTEXT.md tracks release status. The rollout checklist and recovery procedure are retained for reference.

1. Complete local review and identify the exact tested Git head.
2. Approve all six objects in stage-4-catalog.json. Categories are proposals. Each object is a separate POST body. Original icons and units remain in project history and have no database columns.
3. Identify the Neon project and production branch in the console. Run the read-only checks below and retain the results. Compare every existing candidate including inactive and incompatible records. A historical empty catalog is insufficient.
4. Record both current Render revisions, current GitHub main and deployment settings. Expected previous application revision is 6bc7414. Resolve discrepancies before proceeding.
5. Disable Auto-Deploy on both services and verify the setting.
6. Verify current recovery window and record a fresh recovery point. The December 1 recovery point is time-limited.
7. With explicit release approval, push the reviewed fast-forward only.
8. Deploy the API revision manually first.
9. Verify startup logs, authenticated legacy array and detail reads, catalog object, anonymous 401 and ordinary user 403 on a controlled admin operation. Check cache headers and a user with known totals.
10. Use one designated writer and the existing Admin login. Keep the bearer token in a private API client. For each approved object send POST /api/alternatives with Content-Type application/json and Authorization: Bearer <ADMIN_TOKEN>. Immediately before each POST check the full table for its normalized name. Skip an exact existing match, record its ID as pre-existing, and stop on conflicting or duplicate matches. The database has no uniqueness guarantee. Coordinate all admin writers during this operation.
11. Expect HTTP 200. Journal the returned ID, approved body and timestamp for each newly created row. If a response is lost, inspect the table before any retry. An ambiguous row requires manual reconciliation. Resume only missing records. Confirm all six IDs and persisted fields.
12. With an ordinary authenticated test identity verify the personalized catalog and legacy list, quantities and EUR totals. Zero losses should still return eligible cards; two users with different losses must see their own totals.
13. Deploy Angular at the same revision.
14. Smoke-test login, direct navigation, loading, heading, descriptions, units, responsive layout, EUR prices, empty/zero states where available, disclaimer, reload and navigation away. Inspect network for one catalog GET, no Dashboard call on this page and no external images. Check Dashboard, Transactions and Investments.
15. Restore both services' approved Auto-Deploy settings after successful smoke tests.
16. Record exact revisions, checks, created/pre-existing IDs and deployment outcome in project documentation.

## Production release record

The user confirmed both Render services Live at `a86a605afbc0ff865753def2dffcf2a2cb7a5f0c`. The rollout proceeded API → catalog population → Angular. Auto-Deploy returned to On Commit on both services. All six preflight checks passed, with 18 transactions at preflight and zero integrity counters. The release required no migration or schema modification. The production database name has a leading tab and UTF-8 hex `096265746177617265`.

The earlier anonymous probes observed HTTP 401 with Bearer on both catalog routes and HTTP 404 on the nonexistent control route. The user confirmed HTTP 200 for existing administrator login, the Admin claim and HTTP 200 with Cache-Control no-store for both authenticated Alternatives endpoints. The catalog currency was EUR. No administrator account, password or role changes were needed.

| Created ID | Name | Price | Admin POST |
|---:|---|---:|---:|
| 1 | Gym membership | 35 EUR | 200 |
| 2 | Books and learning | 20 EUR | 200 |
| 3 | Dinner with friends | 50 EUR | 200 |
| 4 | Quality headphones | 120 EUR | 200 |
| 5 | Weekend getaway | 250 EUR | 200 |
| 6 | Technology fund | 800 EUR | 200 |

Both authenticated endpoints returned six verified records. The user confirmed final Neon inventory and aggregate checks passed. The six names are unique, all rows are active in EUR and retain their approved descriptions and null ImageUrl. The private local rollback journal is `~/.betaware-stage4-catalog-journal.jsonl`. Keep it outside Git. The recovery reference is `2026-12-02 08:02:44.255226 UTC` or `10:02:44.255226 Europe/Sofia` on the same day, subject to the six-hour Neon history window.

### Production smoke evidence

| Group | User-confirmed checks passed | Evidence supplied |
|---|---:|---|
| Authentication | 3 | Protected routes worked. The separate API verification confirmed the existing Admin login and bearer protection. |
| Alternatives | 8 | The page displayed 100 EUR of losses with quantities 2, 5, 2, 0, 0, 0 in approved catalog order. The user confirmed the API includes remainingAmount. Exact numeric values were not supplied or independently verified. |
| Regression | 7 | The user reported all seven checks passed. Individual results were not supplied in the completion report. |
| Technical verification | 3 | The reported Chrome Network evidence showed one GET /api/alternatives/catalog with HTTP 200 and no additional Dashboard Fetch/XHR. Initial contentscript.js warnings appeared extension-related. The user reported no other console errors. |
| Total | 21 | Manual production checks were performed and confirmed by the user. |

Production browser observations are attributed to the user report, including the described Chrome evidence. No independent manual production run or screenshot inspection was performed during documentation. Earlier automated local verification used Kestrel, isolated PostgreSQL and headless Chrome. The recorded Stage 4 results were 79/79 backend, 91/92 Angular and 11/11 Alternatives, with successful builds and local end-to-end verification. The obsolete Angular root test and extreme monetary display precision limitation remain Stage 4 issues addressed separately in Stage 5.

## Preflight SQL

Run as one read-only transaction. Stop if target_is_expected is false. Expect four history rows in order: 20260901185313_InitialCreate, 20260909151022_AddAlternatives, 20260913143350_AddInvestmentScenarios, 20261130215148_SeparateInvestmentIncrement. Expected Alternatives columns: integer identity Id, text Name/Category/Currency, numeric Price, nullable text Description/ImageUrl and boolean IsActive.

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT current_database() = chr(9) || 'betaware' AS target_is_expected,
       encode(convert_to(current_database(), 'UTF8'),'hex') AS database_hex;
SELECT "MigrationId","ProductVersion" FROM public."__EFMigrationsHistory" ORDER BY 1;
SELECT column_name,data_type,is_nullable,is_identity FROM information_schema.columns
WHERE table_schema='public' AND table_name='Alternatives' ORDER BY ordinal_position;
SELECT "Id","Name","Category","Price","Currency","Description","ImageUrl","IsActive"
FROM public."Alternatives" ORDER BY "Id";
SELECT lower(btrim("Name")) AS normalized_name,count(*),array_agg("Id" ORDER BY "Id")
FROM public."Alternatives" GROUP BY 1 HAVING count(*)>1;
SELECT "Currency","IsActive",count(*) FROM public."Alternatives" GROUP BY 1,2;
SELECT "Id" FROM public."Alternatives"
WHERE "Currency" IS DISTINCT FROM 'EUR' OR btrim("Name")='' OR btrim("Category")=''
   OR "Price" <= 0 OR "Price" > 79228162514264337593543950335
   OR "Price"::text IN ('NaN','Infinity','-Infinity') OR "Price" <> round("Price",2);
SELECT count(*) FILTER (WHERE "Amount" <= 0 OR "Amount" > 100000 OR "Amount" <> round("Amount",2))
       AS amounts_outside_current_write_rules
FROM public."GamblingTransactions";
COMMIT;
```

## Rollback

Keep Auto-Deploy paused during diagnosis. For API startup failure retain/redeploy the last verified API and leave the prior client live. For a partially populated catalog stop writes, reconcile journal and table, then complete missing rows or, with approval, DELETE /api/alternatives/{id} only for confirmed newly created rows whose current values still match the journal. Verify HTTP 204 and absence by ID. Preserve pre-existing, ambiguous and subsequently edited rows.

For a client regression redeploy the prior client while keeping the backward-compatible API. For authentication or numerical regression halt rollout, restore the previous client first if the new one is live, then restore the last verified API. Repeat login, isolation, list and Dashboard checks. Stage 4 has no schema rollback. Retain the release record and verify both services before restoring automatic deployment.
