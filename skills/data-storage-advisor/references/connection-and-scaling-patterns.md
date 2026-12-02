# Engineering Reference: Connection Pools & Scaling Patterns

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.


## Purpose

This reference provides production engineering heuristics for connection pool sizing, N+1 query elimination, and read-replica replication lag mitigation based on PostgreSQL/MySQL operational best practices and HikariCP benchmarks.

---

## 1. Connection Pool Sizing & Resource Management

**Misconception**: "If we have 1,000 concurrent web requests, we need 1,000 database connections."
**Reality**: Relational databases (PostgreSQL processes, MySQL threads) are bound by CPU cores and disk I/O spindles. Excess active connections can increase scheduling, memory and I/O contention; there is no universal 100-connection failure threshold.

### Pool Sizing Starting Point (HikariCP Heuristic)
```
connections = (CPU_cores * 2) + effective_spindle_count
```
- This is a benchmark starting point, not a standard or an optimal SSD formula. The original HikariCP source explicitly leaves SSD applicability unanalysed; effective spindle count can be zero for a fully cached working set.
- Start conservatively and load-test representative throughput, tail latency, wait time and memory. Budget total backend connections across replicas and retain operational headroom.
- Use an external connection pooler (e.g., **PgBouncer** in transaction pooling mode or **ProxySQL**) to multiplex thousands of microservice clients onto a small, optimal pool of backend database connections.

---

## 2. The N+1 Query Problem in ORMs

**Root Cause**: Fetching a collection of parent entities, and subsequently executing an individual database query for each child inside an iteration loop.

```typescript
// VULNERABLE (1 query for orders + N queries for users = N+1 total queries):
const orders = await orderRepo.find({ limit: 100 });
for (const order of orders) {
  order.user = await userRepo.findById(order.userId); // 100 round-trips!
}
```

### Production Remedies
1. **SQL Eager Loading (`JOIN`)**:
   `SELECT orders.*, users.* FROM orders JOIN users ON orders.user_id = users.id;`
2. **Two-Step Batch Fetching (`IN` Clause)**:
   Extract all unique user IDs and fetch in a single batched query:
   `SELECT * FROM users WHERE id IN (:user_ids);`
3. **The DataLoader Pattern (GraphQL / Microservices)**:
   Queue and de-duplicate entity lookups across the current event-loop tick, consolidating individual requests into a single batched fetch.

---

## 3. Read-Write Splitting & Replica Lag Mitigation

**Architecture**: Primary node handles all writes (`INSERT`, `UPDATE`, `DELETE`); read replicas handle `SELECT` queries asynchronously replicated from the primary.

### The "Read-Your-Own-Writes" Hazard
- Asynchronous replication carries latency (typically 5ms–2000ms).
- When a user updates their profile or posts a comment and immediately refreshes the page, routing the read to a replica that has not caught up displays stale data (making the user think their write was lost).

### Production Mitigation Patterns
1. **Time-Windowed Primary Pinning**:
   - When a user performs a write mutation, set a session cookie or local cache entry with a timestamp (e.g., `last_write_at`).
   - For the next 2–5 seconds, route all read requests for that specific user directly to the **Primary** database node.
   - A fixed window is best-effort: lag can exceed it. Measure lag and use replication-position verification or writer routing when read-your-writes is required.
2. **Replication Position Verification (GTID / LSN)**:
   - Record the Global Transaction ID (GTID) or Log Sequence Number (LSN) upon committing the write on the primary.
   - Wait or assert that the selected read replica has caught up to that LSN before executing read queries.
3. **Explicit Writer Routing for Invariant Checks**:
   - Critical authorization, quota checks, or idempotency queries must always be routed to the Primary, never to read replicas.

---

## When This Default Fails (Counter-Indications)

- **External transaction multiplexers (PgBouncer / RDS Proxy / Supavisor)**: The HikariCP heuristic applies to **active physical database backend connections**, not logical client pools sitting ahead of a transaction-mode pooler; size client queues separately while keeping backend connections bounded.
- **High-wait FDW or remote I/O workloads**: When backend sessions spend wall-clock time blocked on remote Foreign Data Wrappers rather than local CPU/storage, size active concurrency with Little's Law ($L = \lambda W$) and isolate slow workloads into a dedicated pool.
- **Lag exceeding fixed primary-pinning windows**: A 2–5 second pinning window is best-effort; if replica lag exceeds the window or strict read-your-writes is an invariant, require LSN/GTID verification or writer routing.
- **Small bounded parent collections**: Do not replace simple, already-fast 1-to-1 queries with a complex DataLoader abstraction when a single SQL `JOIN` or `IN (...)` batch suffices.
