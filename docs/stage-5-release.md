# Stage 5 release and recovery

## Integration prerequisites

1. Deploy and production-verify Stage 4 independently from main. Record the deployed revision, catalog operation and smoke results in the Stage 4 documents and PROJECT_CONTEXT.md.
2. With explicit integration approval, reconcile the Stage 5 commits with the finalized Stage 4 main. Review both histories. Preserve the Stage 4 production facts in PROJECT_CONTEXT.md and retain the Stage 5 local record, benchmark evidence and this release plan. Resolve any overlap as a coordinated integration change.
3. Rerun the backend, frontend and isolated migration suites, both builds, the EF model check and the browser flow against the integration commit. Review the final outgoing diff.
4. Decide whether to deploy the tested application with the current schema or approve a separate migration for the composite index. The endpoint works with the existing schema. Any candidate schema deployment needs its own review, staging verification and rollback. Record current service revisions and recovery availability before release.
5. Obtain approval for the final commit, push and rollout. Coordinate both Render services so the API deploys and passes checks before the new client becomes available.

## Deploy and verify

- Deploy the API. Check authentication, anonymous 401, owner isolation and Admin authorization. With an approved test identity, verify the existing Transactions array and the new page object, 20/50/100 sizes, unsupported-size and malformed-cursor errors, forward and reverse traversal, and a same-timestamp group. Use disposable records for a test mutation and clean up those exact records.
- Verify Dashboard all-time, one-sided and 3/6/12 month requests, a 24-month response and rejection at 25. Check monthly and category totals and the linked investment budget. Verify investment thresholds, increments and EUR projections.
- Verify Alternatives catalog heading and item presentation, quantities, optional descriptions, no-store and legacy array compatibility. With test data where approved, verify a sub-cent price and a large exact amount. Retain the prior client until required API checks pass.
- Deploy Angular. Verify login/logout and session expiry, protected routes, date and EUR presentation, transaction CRUD and refresh, size/category changes, Previous and Next, empty and failed pages, and the dashboard filters. Verify browser traffic uses the page endpoint and that Alternatives still makes one catalog GET.
- Check behavior with a previous cached Angular bundle. It can still call the legacy transaction API and read numeric Alternatives fields. A new bundle depends on the new paging route, so the rollback order matters. Record both Render revisions and smoke results, then restore the approved deployment settings.

## Rollback

Restore the Stage 4 client before reverting the API. Confirm the previous bundle is actually served and test an already-open new tab after a reload. Stage 4 clients retain access to the legacy transaction array. If the problem is client-specific, the Stage 5 API can remain during diagnosis. Roll back Dashboard range or exact presentation by restoring the verified application version. No schema change is included here. If an index is approved and deployed separately, evaluate leaving it in place during an application rollback. For an index-specific rollback, use an independently reviewed concurrent drop and check existing index health. Preserve user data and journal any disposable records used for verification.
