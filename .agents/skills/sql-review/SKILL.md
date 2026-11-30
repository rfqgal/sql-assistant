---
name: sql-review
description: Review checklist for SQL in this Postgres 18 project — injection safety, plan verification with EXPLAIN, NULL semantics, transaction correctness, and Postgres-specific quirks. Use when writing, reviewing, or debugging any SQL statement, query builder output, or database access code.
---

# SQL Review (Postgres)

Review SQL produced or evaluated in this project against this checklist. The dialect is
PostgreSQL 18 (`postgres://` DATABASE_URL, postgres:18-alpine) — reject anything that
silently relies on another dialect's behavior (MySQL backticks, `AUTO_INCREMENT`,
`ON DUPLICATE KEY`, etc.).

## Before judging a query

- Read the real schema under `db/init/` first — column names, constraints, and indexes
  live there, not in the service code.

## Injection safety (blocker)

- User-controlled values go in as parameters/placeholders (`$1, $2, ...`), never
  interpolated into the SQL string.
- Identifiers (table/column names, ORDER BY keys) cannot be parameterized — validate them
  against a hardcoded allowlist, and quote them with `"double quotes"` (not backticks)
  when building dynamically.
- An LLM- or user-generated SQL string executed as-is is always a blocker, even in
  "read-only" endpoints: require `SELECT`-only role, statement timeouts, or a parse-and-
  validate step before execution.

## Correctness

- Explicit column lists in app code — no `SELECT *`.
- Multi-statement writes are wrapped in a transaction; retries must be idempotent
  (or guarded with `ON CONFLICT` / unique constraints).
- `NULL` is three-valued: `col != 'x'` silently drops NULL rows. Use
  `col IS DISTINCT FROM`, `COALESCE`, or handle NULL explicitly.
- Aggregations handle empty sets as intended (`COUNT` → 0, `SUM`/`MAX` → NULL).

## Performance

- Confirm the plan with `EXPLAIN (ANALYZE, BUFFERS)` — do not guess.
- Sequential scan on a large table, a filter that defeats an index (leading wildcard
  `LIKE '%x'`, function-wrapped column), or an N+1 loop from application code are flags.
- Exploratory/interactive queries carry a `LIMIT`.
- Sorts and joins on large sets happen in the database, not in Node.

## Postgres niceties worth using

- `RETURNING` to get inserted/updated rows in one round trip.
- `INSERT ... ON CONFLICT DO NOTHING/UPDATE` for upserts instead of read-then-write.
- `DISTINCT ON` for per-group first-row queries.
- CTEs for readability; note they are optimization fences for data-modifying statements.
- `::type` casts for explicit conversions.
