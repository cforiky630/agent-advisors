# Engineering Reference: Connection Pools & Scaling Patterns

> Apply only relevant guidance. The parent `SKILL.md` sets scope and procedure; project contracts and permissions still apply.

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

Check query counts at a realistic page size. One parent query plus a child lookup per row is N+1.

- Join a one-to-one relation if it preserves the parent page. For one-to-many, page parents first or batch-load children to avoid letting child rows consume the page limit.
- Batch distinct keys with existing ORM support or `IN (...)`, retaining all required visibility predicates. Use a request-scoped DataLoader only when independent resolvers need batching.

---

## 3. Read-Write Splitting & Replica Lag Mitigation

**Architecture**: Primary node handles all writes (`INSERT`, `UPDATE`, `DELETE`); read replicas handle `SELECT` queries asynchronously replicated from the primary.

### The "Read-Your-Own-Writes" Hazard
- Asynchronous replication can lag; measure it under the workload rather than assuming a fixed range.
- When a user updates their profile or posts a comment and immediately refreshes the page, routing the read to a replica that has not caught up displays stale data (making the user think their write was lost).

### Production Mitigation Patterns
1. **Time-Windowed Primary Pinning**:
   - Route affected reads to the writer for a measured interval after mutation. A fixed interval is best-effort: lag can exceed it. Use position verification or writer routing for strict read-your-writes.
2. **Replication Position Verification (GTID / LSN)**:
   - Record the Global Transaction ID (GTID) or Log Sequence Number (LSN) upon committing the write on the primary.
   - Wait or assert that the selected read replica has caught up to that LSN before executing read queries.
3. **Authoritative State for Invariant Checks**:
   - Do not use a potentially stale replica for revocation-sensitive authorization or decisions that must see current state. Default to the writer unless a verified mechanism supplies the required consistency. Read-your-writes alone does not prove visibility of another actor's revocation.
   - Quota consumption and idempotency claims need atomic enforcement at their authoritative write boundary. A preceding primary read does not make a check-then-write sequence atomic.

---

## When This Default Fails (Counter-Indications)

- **External transaction multiplexers (PgBouncer / RDS Proxy / Supavisor)**: The HikariCP heuristic applies to **active physical database backend connections**, not logical client pools sitting ahead of a transaction-mode pooler; size client queues separately while keeping backend connections bounded.
- **High-wait FDW or remote I/O workloads**: When backend sessions spend wall-clock time blocked on remote Foreign Data Wrappers rather than local CPU/storage, size active concurrency with Little's Law ($L = \lambda W$) and isolate slow workloads into a dedicated pool.
- **Strict read-your-writes**: A fixed pinning window does not prove visibility; require LSN/GTID verification or writer routing.
- **Small bounded parent collections**: Do not replace simple, already-fast 1-to-1 queries with a complex DataLoader abstraction when a single SQL `JOIN` or `IN (...)` batch suffices.
