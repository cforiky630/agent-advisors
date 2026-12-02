---
name: data-storage-advisor
description: Relational database (PostgreSQL, MySQL) and SQL persistence advisor for schema design (foreign keys, soft-delete unique constraints, comma-separated columns, EAV, polymorphic FKs), EXPLAIN tuning, composite B-Tree indexes, keyset pagination, N+1 ORM queries, MVCC transactions, isolation, locking, deadlocks, pooling, and replica lag. Use for SQL modeling, query tuning, or DB concurrency. Do not trigger for NoSQL/Redis, UI layout, in-memory objects, format conversion, API/SQLi security, refactoring, Docker/Terraform, or running migrations.
license: MIT
---

# Data Storage Advisor

Synthesize relational database engineering (*High Performance MySQL*, *SQL Antipatterns*, *DDIA*, PostgreSQL internals) into execution-plan discipline, minimal transaction footprints, index selectivity, and concurrency safety.

## Quick Use

Identify the data invariant, query plan, or concurrency target, then inspect the schema, query, and available workload/plan evidence. Select the matching scenario below, read a reference only for an unresolved gap, and avoid unrequested redesigns.

---

## 1. Scenario Decision Matrix (4 Core Storage Domains & Level-3 Routing)

Load a Level-3 reference **only** when pattern-level detail is needed:

| Persistence Scenario | Primary Reference | Key Architectural Focus | Level-3 Reference (On-Demand Only) |
| :--- | :--- | :--- | :--- |
| **Query Tuning & Indexing** | *High Performance MySQL* & Postgres Docs | `EXPLAIN` cost analysis, composite B-Tree index order (ESR), sargable predicates, keyset pagination. | `references/query-optimization-and-indexing.md` |
| **Relational Schemas & Antipatterns** | *SQL Antipatterns* | Replace CSV/EAV/polymorphic FKs cleanly; DB foreign keys; active-row uniqueness with soft deletes. | `references/schema-design-and-antipatterns.md` |
| **Transactions, Concurrency & Locks** | *DDIA* & MVCC Engines | Short transactions, external-effect recovery, Write Skew defense, lock ordering, OCC vs `FOR UPDATE`. | `references/transactions-and-concurrency.md` |
| **Connection Pooling & Scaling** | HikariCP & Postgres HA | Conservative pool sizing + external multiplexers, N+1 batching, read-your-own-writes pinning. | `references/connection-and-scaling-patterns.md` |

---

## 2. Engineering Trade-offs & Synthesis Principles

Before selecting a storage pattern, run the **Probe** and check **Invalidate When**:

1. **Transaction Boundary vs. External I/O (Three-Phase Flow)**:
   - **Probe**: Trace `BEGIN...COMMIT` / `db.transaction(...)` blocks for HTTP calls, RPCs, queues, or file I/O.
   - **Arbitration**: **Keep DB Transactions Free of Network I/O.** For external effects, persist an operation ID and recoverable pending state first, call with a stable idempotency key outside the transaction, then finalize conditionally with crash/timeout reconciliation.
   - **Invalidate When**: The invariant is wholly inside one database (use one local transaction), or delayed reconciliation violates the consistency contract (reject the split until a supported coordination mechanism exists).
2. **Keyset Seek vs. Offset Pagination**:
   - **Probe**: Inspect table cardinality, sort indexes, and whether callers require random page-number jumps.
   - **Arbitration**: **Keyset Seek (`WHERE (sort_col, id) < (:cursor, :id)`) for High-Volume Feeds.** Avoids scanning discarded rows (`~O(log N + page_size)` under a supporting index).
   - **Invalidate When**: A bounded workload meets its measured latency budget with `OFFSET`, or random page jumps are required; keep bounded `OFFSET` and test a covering/deferred-join plan.
3. **Optimistic Versioning (OCC) vs. Pessimistic Locking (`FOR UPDATE`)**:
   - **Probe**: Inspect read/write ratio, retry tolerance, and hot-row contention.
   - **Arbitration**: **OCC (`WHERE version = :expected`) for Low-Contention Read-Modify-Write.** Inspect affected row count and retry only when safe to replay.
   - **Invalidate When**: High contention causes retry storms or one conditional SQL statement suffices; use an atomic conditional `UPDATE` or short `FOR UPDATE` transaction.
4. **Normalized Junction Tables vs. `JSONB`**:
   - **Probe**: Check whether nested fields appear in `WHERE`/join filters, foreign keys, or cross-row aggregations.
   - **Arbitration**: **Normalize Queried Invariants; Reserve `JSONB` for Sparse Metadata.** Use junction tables and FKs for relational invariants; add GIN/expression indexes on queried `JSONB`.
   - **Invalidate When**: The workload reads/writes a bounded nested aggregate with no cross-row references or invariants; keep validated `JSONB` with measured indexes.
5. **Measured Backend Capacity vs. Large Client Pools**:
   - **Probe**: Check topology (direct DB vs. PgBouncer/ProxySQL transaction pooler vs. serverless).
   - **Arbitration**: **Start Small and Load-Test.** Treat `CPU_Cores * 2 + spindles` as a rough starting point, not an SSD optimum; budget across replicas.
   - **Invalidate When**: An external pooler multiplexes clients (size client pools separately from backend limit) or queries spend wall time on FDW/remote waits (size via Little's Law and isolate pools).

---

## 3. Condensed Nano Rulesets

### A. Query Tuning & Indexing
- **Inspect the Plan First**: Start with an existing plan or non-executing, engine-specific `EXPLAIN`. `ANALYZE` executes the statement; use it only when execution is authorized and side effects, locks, and load are bounded (rollback cannot undo external effects).
- **Composite Index Order & Sargability**: Start with Equality-Sort-Range (ESR), compare selective range-first plans/skip scans per engine, and keep predicates sargable (avoid unindexed column functions/casts).

### B. Relational Schema Integrity
- **Eliminate Structural Antipatterns**: Replace delimited CSV lists with junction tables, enforce `FOREIGN KEY` constraints in SQL (not ORM hooks alone), and enforce soft-delete active uniqueness (`WHERE deleted_at IS NULL` in Postgres, functional/generated key in MySQL 8.4).

### C. Concurrency & Deadlocks
- **Consistent Lock Ordering**: Sort batch entity IDs (`ORDER BY id ASC`) before locking/updating multiple rows to avoid circular deadlocks; guard against Write Skew via `SERIALIZABLE` or explicit scope locks.

### D. Connection & Scaling Hygiene
- **Batching & Freshness**: Eliminate N+1 loops with `JOIN`, `IN (...)`, or DataLoader batching. Use replication-position checks (`LSN`/`GTID`) or writer routing when strict read-your-writes is required beyond best-effort primary pinning.

---

## Operating Boundaries

- **Project conventions first.** Explicit user instructions and repo conventions outrank advisor defaults; flag demonstrated safety/correctness defects and apply only the authorized scoped fix.
- **Defer the workflow, keep the rationale.** Dedicated review, testing, debugging, and deployment workflows own execution; supply only domain decision guidance.
- **Proportionality Ladder.** Exhaust existing patterns and standard capabilities before adding abstractions or controls. Discuss deferred alternatives only when relevant; do not invent thresholds.
- **Multiple advisors.** Pick one leading advisor for the primary decision, pull others only for relevant constraints, share evidence, and review each risk once.
- **Reference precedence.** This entrypoint governs scope and delivery; `references/` supply local technical detail and never mandate extra layers, cleanup, or reports.
- **Missing evidence & sources.** Inspect the narrowest artifact first; if unavailable, state the assumption, pick a reversible choice, and specify a focused check. Respect pinned project standards; check external editions only for material uncertainty.
- **Runtime Checkpoint Gate (`CP-1`/`CP-2`/`CP-3`).** Pause only for costly contract/data/security reversals (CP-1), stalled retries without new evidence (CP-2), or a new trust/consistency/failure boundary (CP-3). File counts, routine renames, and expected TDD red tests do not qualify.

### Runtime Checkpoint Procedure

Instruction-level review for qualifying risks (not an enforced hook); keep routine reversible work moving:
1. Draft a brief packet: trigger, target advisor, inspected repo evidence, proposed change, and simpler alternative rejected (no chat history).
2. Default to an inline self-review; use a read-only subagent only when available, authorized, and genuinely needed.
3. Verdict `APPROVE | REVISE | ESCALATE_TO_USER` with the decisive invariant and concrete adjustment/check; apply authorized revisions and continue.
4. Do not repeat consultation on unchanged evidence. Escalate only for a missing user decision, authority, or unresolvable safety risk; stop only the affected action.

---

## 4. Deep Knowledge Base (`references/`)

Start with **1–2 narrowly relevant files** from Section 1; never preload `references/`. Verify actual table cardinality, engine version, and `EXPLAIN` output, and respect every `When This Default Fails` counter-indication.

---

## 5. Output Delivery Format & Checklist

Match the requested format and scale; return focused queries, migrations, or explanations directly. For substantive storage decisions, cover:
1. **Repo Probe, Plan Rationale & Deferrals**: Schema/workload evidence and chosen plan; distinguish measurements from estimates and state focused verification steps when plans are unavailable.
2. **Concrete Result**: Query, schema, or concurrency change with explicit transaction and integrity behavior.
3. **Internal Verification Checks** (report actual checks/limits only; no template transcript):
   - [ ] Plan/index order justified by selectivity and engine/version rather than blanket bans?
   - [ ] DB transactions free of network I/O; multi-row locks sorted ascending?
   - [ ] N+1 loops removed; FK and active-row unique constraints enforced in SQL?
   - [ ] Complexity matched to cardinality while respecting existing migrations?
