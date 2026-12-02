# Stage 5 release and recovery

## Integration and rollout

1. Stage 4 was deployed and production-verified at `a86a605`. Its production completion documentation is preserved in `39f37c9`.
2. Stage 5 was merged on main at `eaf8ebb` without conflicts. The original branch remains at `24d99f7`.
3. Integrated checks passed. Backend 92/92 including both isolated migration tests, Angular 98/98 and 29/29 in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo. The .NET build and Release publish, Angular production build, local browser rehearsal and EF pending-model check passed.
4. The optional composite index is deferred. The preflight recorded 18 production transactions and the endpoint runs on the existing schema. The measured candidate added 7,774,208 bytes per 100,000 rows in the local fixture and increased the observed cost of batch inserts and indexed-date updates. Retain the [benchmark evidence](stage-5-index-benchmark.md) for a future workload-based review. This release adds no schema change or migration.
5. The user approved pushing main with both Render services on Auto-Deploy On Commit and accepted the temporary API/client mismatch. Wait for both services to be Live at the final pushed SHA before running end-to-end production smoke. If Angular updates first, the Transactions page may temporarily fail to load because the prior API has no paging endpoint. Older Angular clients can still use the legacy array on the new API. The final production results are recorded below.

## Deploy and verify

- After Auto-Deploy, confirm the API is Live at the target revision. Check authentication, anonymous 401, owner isolation and Admin authorization. With an approved test identity, verify the existing Transactions array and the new page object, 20/50/100 sizes, unsupported-size and malformed-cursor errors, forward and reverse traversal, and a same-timestamp group. Use disposable records for a test mutation and clean up those exact records.
- Verify Dashboard all-time, one-sided and 3/6/12 month requests, a 24-month response and rejection at 25. Check monthly and category totals and the linked investment budget. Verify investment thresholds, increments and EUR projections.
- Verify Alternatives catalog heading and item presentation, quantities, optional descriptions, no-store and legacy array compatibility. With test data where approved, verify a sub-cent price and a large exact amount. Check against the new API after it is Live.
- Confirm Angular is Live at the same target revision, then verify login/logout and session expiry, protected routes, date and EUR presentation, transaction CRUD and refresh, size/category changes, Previous and Next, empty and failed pages, and the dashboard filters. Verify browser traffic uses the page endpoint and that Alternatives still makes one catalog GET.
- Check behavior with a previous cached Angular bundle. It can still call the legacy transaction API and read numeric Alternatives fields. A new bundle depends on the new paging route, so the rollback order matters. Record both Render revisions and smoke results.

## Rollback

If rollback is approved, coordinate or pause Auto-Deploy before changing either service so it cannot reapply the failed release. Restore the Stage 4 client at a86a605 before reverting the API. Confirm the previous bundle is actually served and test an already-open new tab after a reload. Stage 4 clients retain access to the legacy transaction array. If the problem is client-specific, the Stage 5 API can remain during diagnosis. Roll back Dashboard range or exact presentation by restoring the verified application version. No schema change is included here. Preserve user data and journal any disposable records used for verification.

## Stage 5 UI follow-up

The user confirmed production revision 1c4660c on both services with Auto-Deploy On Commit. Baseline smoke status is 22/26 passed, zero reported failures and four unverified. The two-record account could only cover the single-page state. At this checkpoint, production smoke testing of the updated UI was still pending. No migration or permanent index is part of this follow-up.

1. After Auto-Deploy, verify both services show the final pushed revision. Open a freshly loaded tab and check login, protected navigation and normal error states.
2. On desktop and mobile, apply Transactions start only, end only and both dates. Verify both boundaries are included, category combines with dates and reversed dates show validation before a request. Clear should reset dates and category while retaining page size. Inspect loading, empty and error states.
3. With an approved fixture containing more than 20 records, verify Previous/Next under date and category filters. Change category and size and verify cursor reset. Create, edit and delete appropriate test records and verify filters remain applied. Where only two production records are available, record multi-page navigation as unverified. Do not populate production with synthetic transactions for this follow-up.
4. Verify Dashboard's 3/6/12/24 presets and default, Custom field visibility, selected-period text and Reset. Apply a valid partial range spanning 24 calendar months and reject a 25-month range before a UI request. The API should still return 400 for 25. Check that overview, monthly points and categories use the same result and that UI PREVIEW is absent.
5. Spot-check Investments all-time behavior and Alternatives items, quantities, exact EUR and one catalog GET. Record the revision and the outcome of each check.

If rollback is approved, coordinate Auto-Deploy and restore Angular at 1c4660c first. Verify Transactions, Dashboard and Alternatives after a fresh load. Roll back API only if troubleshooting identifies an API release problem. No schema rollback is needed. The earlier Stage 5 rollback section covers a separate rollback of the complete Stage 5 release to Stage 4.

## Alternatives icon follow-up

After Auto-Deploy, open Alternatives on desktop and mobile. Verify the six examples show dumbbell, open book, utensils, headphones, airplane and laptop, with the expected alignment and green accent. Confirm one catalog GET per page load and verify that quantities and prices match the catalog response. Local checks passed with 113/113 Angular tests, a production build and visual review in Chrome at 1440 × 1000 and 390 × 844. The final production icon checks are recorded below.

## Final production release record

The user confirmed API and Angular Live at `68fcc416cc4b39b85494eba2a92c26eeda94d59d`, with Auto-Deploy On Commit. Stage 5 is complete and production-verified within the scope below. No new migration, schema change or production catalog change was required. The optional permanent index remains deferred given current production volume and the measured write and storage costs. Benchmark results are local.

| Production checkpoint | User-confirmed outcome |
|---|---|
| Initial Stage 5 smoke | 22/26 passed, zero reported failures, four unverified |
| UI smoke | Transactions 9/9, Dashboard 8/8, Regression and Design 6/6, total 23/23 |
| Final checks | 5/5 passed at the final deployed revision |

The five final checks confirmed both Render services at 68fcc41, all six Alternatives icons, catalog prices/descriptions/quantities, Login and Logout, and protected routes. The subsequent UI smoke covered the new date and range controls. The screenshot evidence supplied by the user shows the frontend validation message when a custom range spans 25 inclusive calendar months. The user separately confirmed correct 24-month behavior. The screenshot does not record an HTTP 400 from production.

Local verification confirmed multipage Previous/Next with more than 20 records and the Backend HTTP 400 for an excessive range. The production account had insufficient records for full traversal. Native date-picker behavior on a physical mobile device remains unverified. These are verification limits, with no associated failures reported. No independent manual production run was performed for this closeout. The [engineering record](stage-5-engineering.md) records the automated results by revision, including 92/92 backend and 43/43 per timezone at 7bb1fb0, and 113/113 Angular plus the icon browser checks at 68fcc41.

Stage 6 implementation awaits explicit approval.
