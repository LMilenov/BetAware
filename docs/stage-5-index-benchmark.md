# Stage 5 pagination and index measurements

## Method and SQL

Kestrel Debug and PostgreSQL 17 ran locally in a disposable loopback cluster. Two test data owners each had 1,000, 10,000 or 50,000 rows. Amounts cycled through 1–99 EUR, categories through five values, and wins and losses alternated. Dates repeated across 330 days starting on 2026-01-01. ANALYZE ran at each size. Each HTTP row represents three warmups and 16 serial GETs with body transfer and JSON decoding. p95 uses nearest rank. Cursor anchors correspond to actual rows at 50% and 90% of the owner's descending sequence. Benchmarks used the existing user index and then an additional temporary composite index. Writes from concurrent workloads were tagged and removed between index conditions.

The tested page action makes one SQL query, projects the public DTO and fetches one extra row. It does not execute COUNT. The observed EF SQL used an inner parameterized ("TransactionDate", "Id") < (@date, @id) predicate, outer "UserId" = @userId, ORDER BY on both descending keys and LIMIT @pageSizePlusOne. Previous uses the opposite comparison and ascending sort, then reverses the bounded result. PostgreSQL can flatten the subquery. Filters are applied to the same SQL statement.

## HTTP pagination

Existing means the current tracked schema. Candidate adds the tested temporary index. Time is in milliseconds. Byte counts include cursors.

| Rows per user | Page | Existing median / p95 | Candidate median / p95 | Bytes existing / candidate | Median change |
|---:|---|---:|---:|---:|---:|
| 1000 | first20 | 5.65 / 9.35 | 3.29 / 4.15 | 4567 / 4567 | -42% |
| 1000 | first50 | 7.46 / 28.87 | 2.49 / 3.05 | 11046 / 11046 | -67% |
| 1000 | first100 | 4.44 / 7.0 | 2.81 / 3.39 | 21828 / 21828 | -37% |
| 1000 | middle50 | 3.86 / 5.62 | 2.51 / 3.24 | 11224 / 11224 | -35% |
| 1000 | deep50 | 4.64 / 7.31 | 2.46 / 2.83 | 11203 / 11203 | -47% |
| 1000 | previous50 | 4.04 / 7.86 | 2.71 / 3.44 | 11218 / 11218 | -33% |
| 1000 | filtered20 | 3.36 / 4.1 | 2.48 / 12.14 | 4557 / 4557 | -26% |
| 10000 | first20 | 4.29 / 5.06 | 3.0 / 6.6 | 4593 / 4593 | -30% |
| 10000 | first50 | 4.95 / 5.58 | 2.41 / 3.0 | 11071 / 11071 | -51% |
| 10000 | first100 | 5.79 / 7.77 | 2.83 / 3.85 | 21892 / 21892 | -51% |
| 10000 | middle50 | 4.7 / 7.42 | 2.96 / 3.37 | 11263 / 11263 | -37% |
| 10000 | deep50 | 4.19 / 82.03 | 2.83 / 3.36 | 11382 / 11382 | -32% |
| 10000 | previous50 | 5.21 / 6.6 | 3.01 / 3.97 | 11254 / 11254 | -42% |
| 10000 | filtered20 | 3.62 / 3.96 | 2.7 / 3.58 | 4593 / 4593 | -25% |
| 50000 | first20 | 12.57 / 74.17 | 1.74 / 3.97 | 4598 / 4598 | -86% |
| 50000 | first50 | 12.16 / 16.03 | 3.03 / 5.73 | 11090 / 11090 | -75% |
| 50000 | first100 | 12.91 / 20.05 | 3.09 / 7.59 | 21891 / 21891 | -76% |
| 50000 | middle50 | 11.08 / 19.28 | 2.59 / 12.02 | 11204 / 11204 | -77% |
| 50000 | deep50 | 8.28 / 8.57 | 2.31 / 3.05 | 11222 / 11222 | -72% |
| 50000 | previous50 | 13.48 / 14.73 | 2.31 / 3.06 | 11244 / 11244 | -83% |
| 50000 | filtered20 | 7.65 / 13.6 | 1.8 / 2.21 | 4598 / 4598 | -76% |

## Existing routes in the same fixture

| Rows per user | Endpoint | Median / p95 ms | Bytes | Query count |
|---:|---|---:|---:|---:|
| 10000 | legacy | 44.07 / 55.1 | 2178091 | 1 |
| 10000 | dashboard | 25.94 / 43.29 | 4559 | 2 |
| 10000 | bounded | 10.43 / 16.65 | 3719 | 2 |
| 10000 | catalog | 5.61 / 8.47 | 80 | 2 |
| 50000 | legacy | 106.2 / 124.24 | 10871451 | 1 |
| 50000 | dashboard | 37.49 / 50.72 | 4657 | 2 |
| 50000 | bounded | 10.56 / 11.15 | 3776 | 2 |
| 50000 | catalog | 8.25 / 18.69 | 83 | 2 |

At 50,000 owned rows, the original endpoint returned 10,871,451 bytes in this fixture. The first 20-row page used 4,598 bytes with the current schema, about 99.96% fewer bytes. These endpoints return different amounts of data. The earlier approximately 11.23 MB result used a different fixture. The previously accepted long Dashboard request returned 128,551 bytes in that fixture. On this implementation the excessive range returned 272 bytes and its controller path exits before database access. Differences between runs for valid Dashboard queries are not attributable to range validation.

The six-product Alternatives response measured 2,074 bytes versus 1,413 after removing only the additive fields in compact JSON, an increase of 661 bytes. Total request median/p95 with the fields was 1.58/2.06 ms over 20 measured loopback calls after three warmups. Serialization CPU was not isolated from query and HTTP time.

## Plan and storage

The deep 50-row query was explained with the same projection, owner, tuple predicate and 51-row limit as the API. At 50,000 owned rows the existing index produced a bitmap heap scan plus top-N sort, taking 6.584 ms in the recorded plan. The candidate performed an ordered index scan limited to 51 rows, taking 0.208 ms. It occupied 7,774,208 bytes across 100,000 rows.

Candidate definition for a separately approved schema change:

```sql
CREATE INDEX CONCURRENTLY "IX_GamblingTransactions_UserId_TransactionDate_Id"
ON "GamblingTransactions" ("UserId", "TransactionDate" DESC, "Id" DESC);
```

EF configuration would index those same three properties with IsDescending(false, true, true). Keep the existing UserId index until workload evidence justifies removal. Take staging plans for filtered and unfiltered routes with realistic selectivity. An online migration must run the concurrent operation outside the normal migration transaction, then verify index validity and plans. Review rollout in a representative database. The approved rollback would use a separate concurrent drop and check existing index health.

## Bounded writes and concurrent workloads

Each write line measures PostgreSQL execution time in ten EXPLAIN ANALYZE runs after three warmups. Each statement ran in a transaction rolled back after measurement. Batch inserts, updates and deletes target 250 rows. Concurrent tests use four workers. Readers perform twelve deep-page HTTP requests per worker, writers perform six committed single inserts per worker, and mixed runs use two workers of each type. Concurrent times are wall-clock totals and include local client/process overhead.

| Operation | Existing median / max ms | Candidate median / max ms |
|---|---:|---:|
| insert-single | 0.225 / 0.266 | 0.236 / 0.333 |
| insert-batch | 1.317 / 1.45 | 1.671 / 1.984 |
| update-date | 1.736 / 2.623 | 2.287 / 4.343 |
| update-note | 1.849 / 6.288 | 2.291 / 6.848 |
| delete | 0.946 / 1.525 | 0.434 / 0.515 |

| Concurrent workload | Existing ms | Candidate ms |
|---|---:|---:|
| readers | 230.13 | 25.1 |
| writers | 128.62 | 71.46 |
| mixed | 193.77 | 67.07 |

Reads improved consistently in the tested shapes, while batch inserts and date updates took longer in the measured write series. The note-update and delete results can vary with cache state, heap layout and aborted tuples. Writer-only concurrency was approximately flat in the first run (74.96 versus 76.38 ms) and faster in the second, so it provides no basis for a writer-throughput improvement claim. Recommend the candidate for a read-heavy workload after schema approval and staging verification. The page endpoint works with the existing schema, and the benchmark index was removed with its disposable cluster.
