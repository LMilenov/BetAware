# Stage 4 engineering review and preliminary audits

## Review checklist

- [x] A–C. Reviewed the four outgoing commits, DTOs, entity, create/update validation, both read paths, currency policy, numerical conversion and auth middleware.
- [x] D–E. Exercised the public API with an independent integer-cent oracle and verified the Angular lifecycle and error fixes with failing-before/passing-after tests.
- [x] F. Exercised Kestrel, real Identity login, PostgreSQL and headless Chrome with disposable data.
- [x] G–H. Prepared payloads, inventory SQL, partial-success reconciliation, release and rollback instructions in the companion release guide.
- [x] I–J. Stage 5 and Stage 6 preliminary audits only.
- [x] K. Builds, full suites, model check and outgoing diff review. Production verification remains pending.

## Stage 4 findings

| Severity/status | Evidence and condition | Effect, disposition and verification |
|---|---|---|
| Medium, deferred | client/src/app/services/alternatives.ts (numeric DTO), client/src/app/utils/eur-amount.pipe.ts:10. JSON number 9007199254740993.01 becomes 9007199254740994.00 in JavaScript. Sub-cent catalog prices can also present as 0.00 EUR. | Extreme or historical prices can misstate the displayed comparison. Quantity is an Int32 and is exactly representable. Approval needed for additive exact presentation strings or display rules. Test both examples before accepting a new contract. Preflight the six proposed ordinary whole-euro prices. |
| Low, fixed | client/src/app/pages/alternatives/alternatives.ts:22. Destroying a page with a pending GET previously left it subscribed. | Wasted request and late callback. Bound the subscription to the component lifetime. Regression observes HTTP cancellation at destroy. |
| Low, fixed | Same file, line 27. HTTP 422 previously advised retrying an unrepresentable loss total. | Misleading instruction. Dedicated safe copy, no server detail or full HTTP error logged. Test supplies a 422 and checks rendered text. |
| Informational, deferred | API/Services/AlternativesService.cs:41 and :194. An invalid or oversized comparison is excluded. Empty results cannot distinguish a physically empty table from all records being ineligible. | Current UI promises only availability. Contract change for omission counts requires approval. Existing isolated cases verify valid items survive. |
| Informational, operational | API/Migrations/20260909151022_AddAlternatives.cs:28. No uniqueness constraint; consumer reads exclude inactive and incompatible rows. | Repeating a POST or using the consumer list as the inventory could duplicate a record. Use full read-only inventory, single writer and per-ID journal. Reconcile after interruption. |

No Critical or High finding in the reviewed Stage 4 changes. Both list actions derive identity from the authenticated NameIdentifier and return no-store. Inputs stay in LINQ expressions; filters narrow the active and compatible catalog. No per-item database lookup. Stage 2 validates JWT signature, issuer, audience and lifetime; Admin checks are server-side. Names/descriptions use Angular text interpolation. imageUrl is returned as catalog metadata only; review catalog content for publication. The 422 response contains a fixed title. The legacy array and detail/Admin responses preserve old fields and status semantics for valid data.

Positive losses are summed per user. PostgreSQL numeric values must round-trip exactly to decimal. Remainder is computed before division, unrepresentable costs and quantities are omitted, and the same budget feeds every card and heading. The boundary suite covers fractional remainders, zero, extreme prices, individual isolation, Int32.MaxValue, cumulative overflow, non-finite numerics and legacy negative values. The added deterministic test compares 100 items against integer division/modulo and independently rounded percentages. This is sampled evidence rather than exhaustive enumeration.

## Stage 5 proposal, subject to approval

| Proposed local commit / risk | Evidence, dependency and acceptance |
|---|---|
| Backend unit tests / low | Cover pure validation, calendar parsing and exact calculation invariants where useful. Retain the public API oracle. Compare with existing TransactionValidation, InvestmentAllocation and CurrencyConsistency suites before adding cases. |
| Integration tests / low | Existing TestServer suites cover JWT, lockout, rate limits, bootstrap, ownership, filters and migrations. Isolated PostgreSQL tests can skip without the port variable. Require expected test count and zero skipped in full verification. Add real-role login to Admin route coverage alongside the existing signed-claim tests; include cross-user denial. |
| Angular tests / low | app.spec.ts:21 expects a starter h1 while app.html:1 renders the toast container and router outlet. Replace that assertion with actual shell behavior and a routed-view assertion. Keep component, service, guard/session, interceptor, form, EUR and four-timezone coverage. Add routing regression for the pending cross-tab 401/storage-event ordering. Target zero unrelated failures. |
| Query optimization / medium | DashboardService.cs:33 materializes transactions and aggregates in memory. AlternativesService.cs:41 filters price and currency after materialization. Verified work, latency impact depends on volume. Measure before proposing SQL aggregates, projections or predicate pushdown; verify EUR normalization, rounding, date and empty-group parity. Investment complexity is bounded by scenario count times 1–50 years. No measured need to change that calculation. |
| Dashboard range within performance work / medium | DashboardService.cs:157 emits every month in a bounded interval. An API caller can exceed the Angular 3/6/12 month presets. Compare a product-aligned cap with a longer reporting horizon; user selects a maximum. Validate before querying, test at/over boundary, across years and with existing presets. |
| Pagination / medium | TransactionsController.cs:68 orders by date and materializes an unbounded result. Agree on legacy-client compatibility, limits and cursor representation first. Date plus stable ID should provide deterministic ordering; test ties, inserts between pages, ownership and traversal. |
| Index evaluation / medium | AppDbContextModelSnapshot.cs:169 shows the user-ID index. Collect plans for user/date and user/type queries at realistic selectivities. Compare reads, write cost and index size before a separately approved schema change. |

Benchmark protocol: disposable local PostgreSQL only. Fix row counts, date distribution, user skew, catalog size, seed and application build. Warm up, sample repeated requests, record median/p95, response bytes, SQL count and EXPLAIN (ANALYZE, BUFFERS). Repeat for 1k/10k/100k rows and short, long and empty periods. Keep client JSON decoding separate when comparing server timings. Compare identical fixtures before/after. Angular production build initial bundle 286.88 kB raw, 76.87 kB estimated transfer. Alternatives lazy chunk 9.45 kB raw; observed one catalog GET in Chrome, with a separate CORS preflight. No performance gain claimed.

Measured on this workstation with 10,001 loss transactions for one user and an empty eligible catalog after the delete check. Ten warmed loopback GETs per endpoint included serialization and Python JSON decoding. Median/maximum elapsed milliseconds were 3.31/3.87 for catalog, 65.33/90.60 for all-time Dashboard, and 45.31/47.63 for transaction listing. These are development-build observations, not production capacity estimates.

## Stage 6 proposal, subject to approval

1. **Health checks.** Program.cs:114–137 has no health endpoint. Separate liveness from bounded database readiness. Verify startup and unavailable-database behavior locally, then configure Render probes under approval.
2. **Logging.** Review exception handling and structured events for failed startup and catalog/aggregate failures. Redact payloads, tokens, database URLs and account identifiers. Verify sanitized failures locally. Confirm production retention, access and alerts separately.
3. **Data Protection.** Inventory Identity features using protected tokens. Verify restart and multi-instance requirements before choosing durable key storage. JWT signing and expiry are separate. Verify trusted proxy hop count, ingress ranges, handling of supplied headers and independent client quotas in a controlled deployment. Preserve validated configuration and zero clock skew.
4. **Docker security.** Dockerfile:1 uses floating .NET 10 tags; final image has no explicit USER directive. Confirm runtime UID, then test a non-root identity, writable paths and port. Tighten .dockerignore for environment-file variants before broad COPY. Review patch pinning/refresh policy and npm lockfile reproducibility.
5. **Seeder reliability and database recovery.** Program.cs:19 awaits both startup seeders. Verify reachability, startup failure visibility and bounded retry decisions. Test concurrent scenario inserts before proposing database constraints. Keep Admin bootstrap disabled after verifying real membership. Check persisted lockout for existing accounts, production recovery window and restore rehearsal separately.
6. **CI/CD.** Propose isolated PostgreSQL, explicit migration-test count, .NET build, Angular production build and tests, pending-model check and secret scanning. Resolve the Stage 5 shell test before enforcing a green gate. Review GitHub permissions, protected publishing and Render trigger ordering before activating anything.
7. **Repository cleanup.** Inventory tracked macOS files, build context and ignored local settings. Remove artifacts in a dedicated approved change. Confirm no secrets in published image layers. Retain the release journal and rehearse narrowly scoped rollbacks.

Production ingress, account state, hosting UID, recovery capability and service configuration require controlled verification. These audit proposals do not change Stage 5 or Stage 6 scope.
