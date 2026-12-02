# Stage 5 release and recovery

## Integration and rollout

1. Stage 4 was deployed and production-verified at `a86a605`. Its production completion documentation is preserved in `39f37c9`.
2. Stage 5 was merged on main at `eaf8ebb` without conflicts. The original branch remains at `24d99f7`.
3. Integrated checks passed. Backend 92/92 including both isolated migration tests, Angular 98/98 and 29/29 in each of UTC, Europe/Sofia, America/New_York and Asia/Tokyo. The .NET build and Release publish, Angular production build, local browser rehearsal and EF pending-model check passed.
4. The optional composite index is deferred. The preflight recorded 18 production transactions and the endpoint runs on the existing schema. The measured candidate added 7,774,208 bytes per 100,000 rows in the local fixture and increased the observed cost of batch inserts and indexed-date updates. Retain the [benchmark evidence](stage-5-index-benchmark.md) for a future workload-based review. This release adds no schema change or migration.
5. The user approved pushing main with both Render services on Auto-Deploy On Commit and accepted the temporary API/client mismatch. Wait for both services to be Live at the final pushed SHA before running end-to-end production smoke. If Angular updates first, the Transactions page may temporarily fail to load because the prior API has no paging endpoint. Older Angular clients can still use the legacy array on the new API. Production deployment and smoke results remain pending verification.

## Deploy and verify

- After Auto-Deploy, confirm the API is Live at the target revision. Check authentication, anonymous 401, owner isolation and Admin authorization. With an approved test identity, verify the existing Transactions array and the new page object, 20/50/100 sizes, unsupported-size and malformed-cursor errors, forward and reverse traversal, and a same-timestamp group. Use disposable records for a test mutation and clean up those exact records.
- Verify Dashboard all-time, one-sided and 3/6/12 month requests, a 24-month response and rejection at 25. Check monthly and category totals and the linked investment budget. Verify investment thresholds, increments and EUR projections.
- Verify Alternatives catalog heading and item presentation, quantities, optional descriptions, no-store and legacy array compatibility. With test data where approved, verify a sub-cent price and a large exact amount. Check against the new API after it is Live.
- Confirm Angular is Live at the same target revision, then verify login/logout and session expiry, protected routes, date and EUR presentation, transaction CRUD and refresh, size/category changes, Previous and Next, empty and failed pages, and the dashboard filters. Verify browser traffic uses the page endpoint and that Alternatives still makes one catalog GET.
- Check behavior with a previous cached Angular bundle. It can still call the legacy transaction API and read numeric Alternatives fields. A new bundle depends on the new paging route, so the rollback order matters. Record both Render revisions and smoke results.

## Rollback

If rollback is approved, coordinate or pause Auto-Deploy before changing either service so it cannot reapply the failed release. Restore the Stage 4 client at a86a605 before reverting the API. Confirm the previous bundle is actually served and test an already-open new tab after a reload. Stage 4 clients retain access to the legacy transaction array. If the problem is client-specific, the Stage 5 API can remain during diagnosis. Roll back Dashboard range or exact presentation by restoring the verified application version. No schema change is included here. Preserve user data and journal any disposable records used for verification.
