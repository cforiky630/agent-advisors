# Engineering Reference: Query Optimization & B-Tree Indexing

> Apply only relevant guidance. The parent `SKILL.md` sets scope and procedure; project contracts and permissions still apply.

## Purpose

This reference provides production-tested engineering heuristics for relational database indexing, execution plan analysis, and query optimization based on *High Performance MySQL* and PostgreSQL internal tuning standards.

---

## 1. Execution Plan (EXPLAIN) Interpretation

**Directives**: Inspect an existing plan or an engine-specific, non-executing `EXPLAIN` before choosing an optimization. Missing production execution permission is a reason to use an available plan or state the measurement limit, not to run the workload anyway.

### Execution Safety
- `EXPLAIN ANALYZE` executes the underlying statement, including writes, functions and triggers. Use it only when that execution is authorized and its data effects, locks, resource use and time budget are understood. Prefer an isolated representative environment for experiments.
- For PostgreSQL transactional DML, an authorized `BEGIN; EXPLAIN (ANALYZE, BUFFERS) ...; ROLLBACK;` can avoid committing ordinary row changes. It can still lock rows, consume resources, advance sequences or invoke non-transactional/external effects; rollback is not a universal safety guarantee.
- A read-only production DELETE review uses a captured plan or plain `EXPLAIN`, not ANALYZE. An authorized bounded SELECT benchmark in an isolated environment may use ANALYZE with the appropriate statement timeout and engine syntax. MySQL and PostgreSQL do not accept identical EXPLAIN options.

### Access Types Hierarchy (Fastest to Slowest)
1. `const` / `system`: Single row lookup via primary key or unique index.
2. `eq_ref`: 1-to-1 join lookup via unique/primary key.
3. `ref`: Non-unique index lookup returning multiple matching rows.
4. `range`: Index range scan (`BETWEEN`, `<`, `>`, `IN`).
5. `index`: Full index scan (scans entire index tree without table access).
6. `ALL`: Full table scan (critical performance red flag on large tables).

### Crucial Diagnostics
- **Rows Examined vs. Rows Returned**: A high ratio (>100:1) indicates missing index selectivity or poor filter order.
- **`Using filesort`**: Indicates sorting could not be satisfied by index order; requires sorting in memory or disk buffers.
- **`Using temporary`**: Database creates an internal temporary table to evaluate queries (common in un-indexed `GROUP BY` or `DISTINCT`).
- **`Using index` (Covering Index)**: All requested columns exist within the secondary index; zero clustered index/heap lookups needed.

---

## 2. The B-Tree Composite Index Left-Prefix Rule

A composite index on `(col_a, col_b, col_c)` creates a single sorted B-Tree ordered hierarchically.

### Heuristics
- **Strict Leftmost Matching**: Leading-column constraints usually bound the scan most efficiently. Missing `col_a` does not categorically rule out index use: PostgreSQL 18 can use B-Tree skip scans when leading-column cardinality makes repeated seeks economical. Engine/version, selectivity, and costs decide; inspect the actual plan.
- **The Range Condition Barrier (ESR Rule: Equality, Sort, Range)**: The SQL query optimizer automatically reorders `AND`-ed predicates in the `WHERE` clause, so lexical condition order in `WHERE` does not matter—**index column definition order** does. A B-Tree seek can traverse equality columns up to the first range condition (`<`, `>`, `BETWEEN`, `LIKE 'prefix%'`), later columns may still filter within the index, and engines with skip scans may also reduce scanned ranges:
  - Given query: `WHERE tenant_id = 1 AND created_at >= '2026-01-01' AND status = 'ACTIVE'`
  - Suboptimal index `(tenant_id, created_at, status)` -> **Usually bounds the scan by `tenant_id` and `created_at`**; `status` may filter index entries without a table fetch. Skip-scan behavior depends on engine/version and data distribution.
  - Candidate index `(tenant_id, status, created_at)` -> **All 3 columns use index seek** (equality on `tenant_id` and `status`, followed by range scan on `created_at`).
- **Index Order Rule**: Treat Equality-Sort-Range (ESR) as a starting heuristic. A highly selective range may justify placing it before sort columns and accepting a sort; verify with representative plans and timings.

---

## 3. Index Invalidation Anti-Patterns

### Anti-Pattern 1: Function Wrapping on Columns
- **Vulnerable**: `WHERE DATE(created_at) = '2026-10-25'` or `WHERE SUBSTRING(name, 1, 3) = 'ABC'`.
- **Defensive**: Apply functions to the constant literal, not the column:
  `WHERE created_at >= '2026-10-25 00:00:00' AND created_at < '2026-10-26 00:00:00'`.

### Anti-Pattern 2: Type Mismatches & Column Casts (Full Scans or Runtime Errors)
- **Vulnerable**: Querying a `VARCHAR` column with an integer literal or casting the indexed column:
  `SELECT * FROM users WHERE phone_number = 13800001111;`
  - **MySQL**: Silently coerces every row's string column to a floating-point number (`CAST(phone_number AS DOUBLE)`), causing both precision loss and a full table/index scan.
  - **PostgreSQL**: Strictly rejects `varchar = bigint` with `ERROR: operator does not exist: character varying = bigint`. However, fixing it by casting the column (`WHERE phone_number::bigint = 13800001111` or `WHERE LOWER(email) = 'a@b.com'`) disables the standard B-Tree index unless a matching expression/functional index exists.
- **Defensive**: Match parameter and literal types strictly (`WHERE phone_number = '13800001111'`), or create an explicit expression index (`CREATE INDEX ON users (LOWER(email))`).

### Anti-Pattern 3: Leading Wildcards in `LIKE`
- **Vulnerable**: `WHERE title LIKE '%keyword%'` (B-Tree cannot navigate middle or suffix matches).
- **Defensive**: Prefix matching only (`WHERE title LIKE 'keyword%'`), or implement a dedicated Full-Text Search index (GIN/GiST or search engine).

---

## 4. Keyset Seek Pagination (Eliminating Deep `OFFSET`)

Preserve the existing visibility predicates, sort direction, NULL placement, and
cursor contract before changing the access path. Examples below use tenant-scoped
`articles` and `id` unique within each tenant; `:tenant_id` comes from the verified
caller, not the cursor. Keep all additional visibility filters on every page,
and reject a cursor from a different filter/sort scope.

### Keyset with a non-null sort key

The first page uses the same filter and order without the seek condition. For the
next page, use both sort values from the final row returned. This query assumes
`created_at NOT NULL`:

```sql
-- pagination-example: keyset-nonnull
SELECT id, title, created_at
FROM articles
WHERE tenant_id = :tenant_id
  AND (created_at < :cursor_created_at
       OR (created_at = :cursor_created_at AND id < :cursor_id))
ORDER BY created_at DESC, id DESC
LIMIT :page_size;
```

Consider an index on `(tenant_id, created_at DESC, id DESC)` and check the plan.
A B-Tree seek plus a page fetch is roughly O(log N + page_size) under favorable
plans, not guaranteed O(1). A cursor avoids offset scanning, not changes from
concurrent inserts, deletes, or edits to sort keys. If callers need a stable
snapshot across page requests, design that guarantee explicitly.

### Nullable sort key: preserve the existing NULL order

If the contract is descending timestamps with NULLs last, use an explicit NULL
rank (or the engine's equivalent) and seek through the NULL group by ID.
Use the same order on the first page. A cursor with a NULL timestamp is not a
missing cursor. Match the index to the chosen expression and engine; do not
assume the simple non-null index handles this order without a sort.

```sql
-- pagination-example: keyset-null-last
SELECT id, title, created_at
FROM articles
WHERE tenant_id = :tenant_id
  AND (
    (:cursor_created_at IS NOT NULL AND
      (created_at IS NULL OR created_at < :cursor_created_at OR
        (created_at = :cursor_created_at AND id < :cursor_id)))
    OR (:cursor_created_at IS NULL AND created_at IS NULL AND id < :cursor_id)
  )
ORDER BY CASE WHEN created_at IS NULL THEN 1 ELSE 0 END,
         created_at DESC, id DESC
LIMIT :page_size;
```

### Offset fallback with deferred row fetch

If numbered jumps are required or bounded offset meets the measured target,
keep offset. If row fetch cost matters, try deferring it: apply all visibility
filters **before** LIMIT, order by the same unique tuple inside and outside the
page selection, and join back on the full key. This example preserves NULLs last:

```sql
-- pagination-example: deferred-offset-null-last
SELECT a.id, a.title, a.created_at
FROM (
  SELECT tenant_id, id, created_at
  FROM articles
  WHERE tenant_id = :tenant_id
  ORDER BY CASE WHEN created_at IS NULL THEN 1 ELSE 0 END,
           created_at DESC, id DESC
  LIMIT :page_size OFFSET :offset
) AS page
JOIN articles AS a ON a.tenant_id = page.tenant_id AND a.id = page.id
ORDER BY CASE WHEN page.created_at IS NULL THEN 1 ELSE 0 END,
         page.created_at DESC, page.id DESC;
```

Compare the engine plan and verify ordered result equivalence on matching tenants,
duplicate timestamps and NULLs before claiming the optimization works.

## When This Default Fails (Counter-Indications)
- **Bounded workload or required random page jumps**: Keep offset pagination if it satisfies the contract and measured target. Only add a deferred join if it helps; verify ordered results against the original.
- **Random `UUIDv4` Clustered Keys**: In InnoDB or clustered B-Tree tables, using random `UUIDv4` as the tie-breaker primary key causes random page splits on `INSERT`; prefer time-ordered `UUIDv7` / `KSUID` or `BIGINT` identity keys.
