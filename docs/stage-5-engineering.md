# Stage 5 local engineering report

Stage 5 is isolated on stage-5-testing-performance. The independently deployable Stage 4 revision on main is e3ad062. Production verification of Stage 4 remains pending.

## Checklist

- [x] Recheck the Stage 4 test baseline.
- [x] Add calendar business-rule coverage and real PostgreSQL Identity role authorization.
- [x] Replace the Angular starter assertion with shell and routing coverage. Reproduce and correct delayed 401 navigation.
- [x] Benchmark representative requests before changes.
- [x] Reduce Dashboard materialization while preserving the database predicates and existing .NET decimal/date aggregation.
- [x] Verify legacy transaction array behavior and evaluate pagination. Public paging and UI await decisions below.
- [x] Reproduce the Dashboard range cost locally. The maximum awaits approval.
- [x] Evaluate a composite index using a disposable cluster. Tracked database changes await approval.
- [x] Review Angular rendering and request lifetimes. Confirm the Alternatives request and Dashboard cancellation behavior.
- [x] Specify an additive precise monetary presentation proposal awaiting approval.
- [x] Compare timings and run final local builds, tests, model check and browser smoke.

## Scope and correctness

Calendar unit cases cover leap rules, invariant formatting, sentinel days and UTC storage round trips. Existing HTTP suites retain ownership, CRUD, exact amount and EUR validation, legacy undated records, mixed totals and investment rounding coverage. Reporting tests add empty accounts with inclusive zero buckets across years, and the legacy JSON array containing all rows that share a timestamp. The new administrator test uses the real EF Identity store, role assignment and JWT login, and observes 401, 403 and success at the catalog write endpoint. Alternatives numerical and authorization coverage remains in place.

The Angular shell test verifies notifications and activated router content. An HTTP 401 from an older request previously redirected the live protected layout before its storage event arrived. A regression test failed before the change. Session invalidation now adopts a valid, different token already in local storage before clearing the current session. Existing routing tests still exercise actual expiration and concurrent 401 responses. Dashboard already unsubscribes stale loads and destroys its active subscription. Alternatives uses a scoped subscription and stable IDs. Transactions already uses stable DOM tracking and computed sorting, but rendering and sorting still scale with full list size. Investments has a one-shot HTTP subscription that can finish after page destruction. No measured rendering bottleneck justified additional Angular changes this session.

Dashboard previously read tracked transaction entities, including IDs, notes, audit timestamps and owner IDs. The three reporting queries now project the four required fields before materialization. Query count stays at two on combined Dashboard (transactions and scenarios) and one on each standalone breakdown. Matching rows still materialize in memory. Keeping .NET decimal operations, currency and timestamp rules avoids changing PostgreSQL-versus-.NET numeric overflow semantics. Alternatives still uses one loss aggregate and one catalog query. Price/currency pushdown and further aggregation require precision and plan parity evidence. The legacy transaction list already projects its public DTO and takes one query.

## Benchmark protocol

Run on a disposable local PostgreSQL 17 cluster with fresh schema, Kestrel Debug and real JWT login. Use two ordinary users with N rows each (0, 100, 1,000, 10,000 and 50,000). Insert amounts 1–99 EUR as (i % 99) + 1, alternate Win and Loss with i % 2, use one category, empty notes and timestamps from 2026-01-01 plus i % 330 days. Start with an empty Alternatives catalog. Run ANALYZE at each size. For each endpoint send three warm-up requests, then twenty serial loopback GETs including JSON decoding. Record nearest-rank p95 and byte length. Compare the same fixture in fresh clusters and repeat before making capacity claims. Development-build timings are machine-specific and include HTTP and decoding. Allocation and separate per-query database execution timings were not collected for the HTTP sweeps.

## Before and after

| Rows per user | Endpoint | Median before → after, ms | p95 before → after, ms | Bytes before → after | Queries | Median change |
|---:|---|---:|---:|---:|---:|---:|
| 0 | `alternatives/catalog` | 1.46 → 1.48 | 2.00 → 1.88 | 43 → 43 | 2 → 2 | +1% |
| 0 | `dashboard?years=1` | 1.52 → 1.48 | 1.75 → 1.81 | 2,639 → 2,639 | 2 → 2 | -3% |
| 0 | `transactions` | 1.19 → 1.15 | 2.17 → 1.65 | 2 → 2 | 1 → 1 | -3% |
| 0 | `dashboard?startDate=2026-10-01&endDate=2026-12-01` | 1.58 → 1.58 | 2.25 → 2.15 | 2,887 → 2,887 | 2 → 2 | +0% |
| 100 | `alternatives/catalog` | 1.50 → 1.52 | 2.01 → 1.99 | 46 → 46 | 2 → 2 | +1% |
| 100 | `dashboard?years=1` | 2.27 → 1.72 | 3.20 → 2.34 | 3,250 → 3,250 | 2 → 2 | -24% |
| 100 | `transactions` | 1.76 → 1.67 | 2.45 → 2.10 | 22,186 → 22,186 | 1 → 1 | -5% |
| 100 | `dashboard?startDate=2026-10-01&endDate=2026-12-01` | 1.52 → 1.53 | 2.07 → 1.69 | 2,887 → 2,887 | 2 → 2 | +1% |
| 1,000 | `alternatives/catalog` | 1.62 → 1.57 | 2.16 → 1.87 | 47 → 47 | 2 → 2 | -3% |
| 1,000 | `dashboard?years=1` | 7.88 → 3.53 | 12.70 → 8.22 | 4,020 → 4,020 | 2 → 2 | -55% |
| 1,000 | `transactions` | 5.60 → 5.78 | 5.81 → 6.10 | 223,003 → 223,003 | 1 → 1 | +3% |
| 1,000 | `dashboard?startDate=2026-10-01&endDate=2026-12-01` | 3.43 → 1.93 | 5.42 → 2.46 | 3,220 → 3,220 | 2 → 2 | -44% |
| 10,000 | `alternatives/catalog` | 3.33 → 3.24 | 3.98 → 3.68 | 48 → 48 | 2 → 2 | -3% |
| 10,000 | `dashboard?years=1` | 85.65 → 18.36 | 93.69 → 19.97 | 4,107 → 4,107 | 2 → 2 | -79% |
| 10,000 | `transactions` | 54.42 → 46.14 | 56.28 → 47.46 | 2,240,191 → 2,240,191 | 1 → 1 | -15% |
| 10,000 | `dashboard?startDate=2026-10-01&endDate=2026-12-01` | 16.35 → 5.32 | 17.15 → 5.63 | 3,272 → 3,272 | 2 → 2 | -67% |
| 50,000 | `alternatives/catalog` | 8.20 → 8.40 | 8.40 → 8.66 | 49 → 49 | 2 → 2 | +2% |
| 50,000 | `dashboard?years=1` | 86.78 → 85.69 | 112.78 → 98.95 | 4,189 → 4,189 | 2 → 2 | -1% |
| 50,000 | `transactions` | 112.07 → 121.84 | 130.73 → 181.24 | 11,231,551 → 11,231,551 | 1 → 1 | +9% |
| 50,000 | `dashboard?startDate=2026-10-01&endDate=2026-12-01` | 12.04 → 10.05 | 19.95 → 10.67 | 3,313 → 3,313 | 2 → 2 | -17% |

Dashboard returned the same payload sizes and materializes the same matching row counts with four columns and no tracked transaction entities. Bounded and 10,000-row runs improved. The 50,000-row all-time median was nearly flat; its p95 improved in this run. Untouched Alternatives and transaction routes showed timing variation with identical payloads. Treat those changes as environmental observations, not optimization effects. Query counts reflect inspection of the request paths.

## Verification

Backend 89/89 against 79/79, including both existing migration tests and zero skips. Angular 92/92 against 91/92. Alternatives 11/11. .NET build was clean. Angular production build succeeded with 287.00 kB raw initial assets and 9.45 kB raw Alternatives lazy chunk. EF reported no pending model changes. Local Chrome with Kestrel and disposable PostgreSQL verified JWT login, Admin write and ordinary-user denial, legacy/new Alternatives responses, transaction loss, reload and deletion, one catalog GET and no Dashboard call on that page. Database clusters and browser processes were disposed after their runs.

## Pagination and plans

Preserve the legacy GET array and current Angular behavior. A candidate additive paginated action would request an explicit page size and return items plus a next cursor using (TransactionDate, Id) descending. Apply owner and date filters before the cursor, seek strictly before the anchor, and fetch one extra row. A new row before the cursor does not shift later pages; deleted records simply disappear. For timestamp edits document that the cursor does not provide a database snapshot. Offset is easier for jumping to a page but both shifts under writes and reads discarded rows at large offsets. Avoid a COUNT round trip unless numbered pages or exact totals are approved. Decisions pending: public endpoint and cursor encoding, permitted/default page sizes, optional totals, visible navigation design and whether the client should preserve a cursor on refresh. Then add HTTP tests for ties, invalid cursors, boundary sizes and owner isolation plus Angular navigation/accessibility tests.

The isolated plan compared a user-scoped date filter from October 2026 and a 50-row date/ID sort against 100,000 rows split equally across two users. The existing UserId index produced a bitmap heap scan plus top-N sort, filtering 41,393 of 50,000 owned rows. Execution was 6.328 ms. A temporary index on (UserId, TransactionDate DESC, Id DESC) gave an index-only plan with 50 heap fetches, no explicit sort and 0.114 ms execution. The index occupied 7,774,208 bytes. This measured the narrow first-page SQL, not the larger public DTO or a pagination endpoint. The actual plan has a separate owner lookup to make the fixture reproducible. Write amplification and concurrent traffic were not measured. Keep the existing FK index until overlapping index usage and migration cost are evaluated. Under separate approval test a matching EF composite index and choose online PostgreSQL rollout after staging measurements. Type/category indexes need separate selective workloads and have no recommendation yet.

In the full list, adding the ID tie-breaker increased alternating same-database SQL median from 13.776 to 16.964 ms at 50,000 owned rows. The experimental change was removed. Use the tie-breaker for the paginated path once its contract is approved.

## Product and contract decisions

- **Dashboard range.** The bounded request 1900-01-01 through 2026-12-01 generated 1,524 buckets and a 128,551-byte response in the temporary dataset. The theoretical calendar-wide request approaches 120,000 buckets. Prefer a validated inclusive month-bucket budget on requests with both endpoints. A 12-bucket cap covers current Angular presets, while 24 could preserve longer external reports. Calendar days are less directly related to generated rows. Keep all-time and one-sided existing semantics. After approval, reject oversized two-sided ranges before querying with HTTP 400 ValidationProblemDetails. Test exactly at and over the cap, 3/6/12 month presets, crossing years and leap days, near-sentinel dates and all-time behavior.
- **Alternatives exact EUR.** Follow the existing investment presentation pattern. Add a string presentation for the catalog loss heading and for each item's price, total cost and remaining amount, leaving numeric fields and integer quantity in place. Generate strings from .NET decimal under an explicit cents rounding rule. Before approving that rule, decide whether small positive legacy prices should display finer precision or a threshold label. Specify how displayed cost and remainder reconcile at a cent boundary. Use the strings in Angular's existing EUR pipe. Test exact JSON numbers above the JS safe integer range, long fractional values and sub-cent positives, zero, rounding ties, display additivity and legacy DTO compatibility. Existing Alternatives quantity math remains server-side.
- **Release.** Continue Stage 4 review and deployment from main, separately from any Stage 5 publishing or merge. Stage 6 remains outside this implementation.

## Completion session

The user approved cursor pagination in sizes 20, 50 and 100 (default 20), a 24-inclusive-month Dashboard limit on two-sided ranges, additive two-decimal Alternatives presentation with midpoint rounding away from zero, and disposable-only continuation of index experiments. The earlier proposals above describe the previous checkpoint.

- GET /api/transactions/page returns items, pageSize, previousCursor and nextCursor. Optional inputs are startDate, endDate, category and cursor. Standard transaction DTOs and currency fields are used. Missing navigation is represented by null. The legacy array and write endpoints remain available. Cursors are versioned Base64URL JSON carrying a UTC timestamp (including legacy infinity sentinels), integer ID, direction and a SHA-256 scope for authenticated user, effective filters and page size. The scope detects accidental reuse across users and filters. It is not a signature or authorization mechanism. Every query enforces the JWT owner's ID separately. The cursor is opaque to clients and has no wall-clock expiration.
- Ordering is stored timestamp descending then ID descending, including ties. Reverse navigation uses the inverse seek and ordering then returns the same display order. A page may be empty or navigation stale after concurrent edits or deletions. The client resets to page one after writes, filter/size changes, empty cursor results or a cursor-specific HTTP 400. Each request observes current data. Inserts ahead of an anchor stay ahead, deleted anchors remain usable, and date edits can move a record across a page boundary.
- The Transactions toolbar uses Previous, Next and row size. The fixed database order replaces the previous local sort selector. Summary cards are explicitly labeled as page summaries because only one page is loaded. Category filters act on the full owner dataset, and obsolete requests cancel on new requests or destruction. Loads after outstanding writes observe component lifetime.
- Combined Dashboard and category breakdown reject an explicit range spanning more than 24 inclusive calendar months before starting the reporting query. The standalone year-based route has an existing twelve-month shape. All-time and one-sided semantics remain available. Representative error: {"status":400,"errors":{"EndDate":["The date range can include at most 24 calendar months."]}}.
- Alternatives catalog adds totalLostDisplay. Items add presentation with price, totalCost, remainingAmount and priceBelowOneCent. Numeric DTO fields stay available for both read routes and admin/detail responses. Presentation amounts are independently rounded from decimals and may differ by a cent when added after rounding. Angular displays precise strings as provided and labels positive sub-cent prices “Less than 0.01 EUR”. It falls back to numbers on an older API and then inherits JavaScript precision limits. Currency, quantities, invalid-record exclusion and 422 handling retain their existing semantics.

### Final review and evidence

- **Medium, addressed.** DashboardController.cs:98. A January 1900 to December 2026 request previously produced 1,524 monthly buckets. It now produces a validation response. Tests cover 3/6/12 months, partial months, 24/25 boundaries, legacy date handling and extreme calendar years.
- **Medium, addressed.** AlternativeDto.cs:26 and alternatives.html:64. The browser could round 9007199254740993.01 to a different amount and show a small positive price as free. Decimal JSON strings and the sub-cent flag now drive the page. Backend and Angular regression tests assert the exact text.
- **Medium, addressed on the Transactions page.** TransactionsController.cs:74 and transactions.ts:150. The legacy full list can exceed 10 MB at 50,000 rows. The new page action bounds results and uses parameterized SQL with a stable tuple order. Integration tests exercise owner scope, malformed cursors, cutoff ties, incrementing/decrementing page direction and changes to records. The legacy array still has its original scaling characteristics for old clients.
- **Informational, deployment dependency.** A cached Stage 4 client continues using the legacy route and numeric fields. A new Transactions page needs the new API route. The release plan specifies API-first rollout and client-first rollback. No Critical or High issue was found in the reviewed Stage 5 changes.

Final tests: backend 92/92 with zero skips, including two isolated migration cases; full Angular 98/98; Alternatives 12/12 within the full suite. Transactions, Dashboard and calendar tests also passed 29/29 separately in UTC, Europe/Sofia, America/New_York and Asia/Tokyo. Both builds succeeded, .NET reported zero warnings and errors, and EF reported no pending model changes. The complete Stage 5 diff was reviewed against e3ad062.

Local Kestrel/PostgreSQL and headless Chrome covered real login and permissions, same-date rows, 20 → 5 → 20 navigation and switching to 50 at a 390 px emulated viewport. Network observation confirmed only paginated transaction GETs and one catalog GET. HTTP checks covered Dashboard 3/6/12/24 months, rejection of 25, all-time totals, catalog CRUD, and exact catalog totals. Angular/HTTP suites cover editing, deletion, stale requests, expiry and cross-tab recovery, investments and sub-cent rendering. No manual visual inspection was performed. Temporary services and databases were disposed.

See [index and benchmark evidence](stage-5-index-benchmark.md) and the [release checklist](stage-5-release.md). Final integration with main and publishing remain subject to separate approval after Stage 4 production verification. The permanent index still requires explicit schema approval.

## Approved Stage 5 UI follow-up

The user confirmed production revision 1c4660c and 22/26 smoke checks passed, with zero reported failures and four unverified. The approved follow-up adds date filters to Transactions, extends Dashboard periods, and removes the obsolete UI PREVIEW badge.

Transactions tracks draft dates separately from the active range. Apply accepts either date independently or both in canonical calendar form. Changes begin at page one, while navigation, CRUD refresh and page-size changes use the active range. Clear resets dates and category and preserves size. The existing backend handles inclusive bounds and ownership. Obsolete GET requests are cancelled, and repeated Apply or Clear with the same state avoids redundant requests.

Dashboard adds 24 months and Custom date range. Presets start on the first day of the oldest included month and end on the current local day. Custom validation uses calendar-month count, requires both dates and displays the server's validation error. Entering custom cancels the previous request and waits for Apply. Reset selects 12 months. Totals and charts still share one response. The SVG now tracks each point by year and month, a prerequisite for repeated month names in 24-month ranges. The chart keeps all points and thins long-range axis labels. The Financial overview heading and description remain after removing the badge.

Final checks were 92/92 backend (both existing migration tests in disposable PostgreSQL), 112/112 Angular, and 43/43 in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo for Transactions, Dashboard and calendar dates. .NET Debug and Release builds, Release publish, Angular production build and the EF pending-model check passed. The diff introduces no migrations or dependency changes.

Local Kestrel/PostgreSQL and Chrome verified real authentication, more than 20 transactions, both navigation directions under combined category and same-day date filters, preservation after create/update/delete, API acceptance of 24 months and rejection of 25, custom UI rejection before an HTTP request, matched Dashboard totals and charts, and one Alternatives catalog GET. Reviewed desktop (1440 × 1000) and narrow (390 × 844) captures of both screens. Layout checks reported no document horizontal overflow or out-of-viewport date controls at these sizes. Screenshots were stored outside Git. Actual-device date-picker UX and updated production checks remain to be verified.

## Alternatives card icons

The six approved catalog examples now use green 24 px outline icons with a common 1.75 stroke in the existing rounded container. Angular resolves names and categories using trimmed, case-insensitive keys. Known names take priority, recognized categories supply a contextual fallback, and unknown categories use a tag. A renamed item can therefore use a different icon based on its category. Decorative SVGs are hidden from assistive technology and cannot receive focus. Catalog content and calculations still come from the API.

Angular passed 113/113 tests and the production build passed. Local Chrome with a disposable PostgreSQL fixture rendered and visually verified all six outlines at 1440 × 1000 and 390 × 844. Network inspection observed one catalog GET per page load and zero Dashboard requests. The page had no horizontal overflow at the two checked sizes.

## Stage 5 closeout evidence

| Revision | Recorded local verification |
|---|---|
| 1c4660c, integrated Stage 5 | 92/92 backend including both isolated migration cases, 98/98 Angular, 29/29 in each of four timezones, successful builds and local end-to-end verification |
| 7bb1fb0, UI follow-up | 92/92 backend including both isolated migration cases, 112/112 Angular, 43/43 each in UTC, Europe/Sofia, America/New_York and Asia/Tokyo, successful production builds and local Kestrel/PostgreSQL/Chrome checks. Desktop and mobile-width captures were reviewed. |
| 68fcc41, icon-only follow-up | 113/113 Angular, successful Angular production build and desktop/mobile-width Chrome verification of six icons and one catalog GET per load. Backend and expanded timezone suites were last run at the preceding UI follow-up. |

Production was user-confirmed at 68fcc416cc4b39b85494eba2a92c26eeda94d59d. The initial 22/26 result had zero reported failures and four unverified checks. The subsequent UI run passed 23/23 and the five final checks at the icon revision passed. The [release record](stage-5-release.md) separates manual confirmation, screenshot evidence and local tests. Full multipage traversal, the excessive-range API response and native date-picker behavior were not independently verified in production. The first two were verified locally.

The permanent index remains deferred. Current production volume does not justify adding an index migration given the measured write and storage costs. The candidate's measured read benefits and associated costs remain in the [local benchmark](stage-5-index-benchmark.md).
