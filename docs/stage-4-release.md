# Stage 4 release and recovery

Prepared locally. Production execution requires separate approval. PROJECT_CONTEXT.md tracks release status.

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
