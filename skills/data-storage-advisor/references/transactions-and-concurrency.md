# Engineering Reference: Transactions, Isolation Levels & Concurrency Control

> Apply only relevant guidance. The parent `SKILL.md` sets scope and procedure; project contracts and permissions still apply.

## Purpose

This reference establishes heuristics for transaction boundaries, concurrency anomalies, and deadlock prevention based on *Designing Data-Intensive Applications* (DDIA) and modern MVCC relational engines.

---

## 1. Short Transactions and Recoverable External Effects

Keep ordinary business transactions free of slow external calls; one database transaction cannot roll back a remote charge or email. First decide whether an external effect exists. For a DB-only invariant, use one local transaction.

### External-Effect Workflow
1. **Reserve durably**: In a short transaction, validate the invariant and persist an operation ID, request fingerprint, pending state and any reservation. Commit before calling the provider. Use a unique constraint to deduplicate concurrent submissions.
2. **Call outside the transaction**: Keep the local operation ID. When the provider supports idempotency, use one key and verify retention, scope and payload matching. Retry only within the total deadline and when replay safety is established; account for SDK retries. A local ID alone does not deduplicate a provider call.
3. **Finalize conditionally**: Record the provider result/reference and transition pending to succeeded/failed with a conditional update or version check. Duplicate callbacks must not apply the effect twice.
4. **Recover ambiguity**: A timeout or crash may occur after the provider succeeds. Preserve an unknown/pending state, query the provider by operation reference or await a verified callback, and reconcile before retrying or releasing a reservation. Never create a new operation key merely because the previous response was lost.
5. **Bound pending work**: Define ownership/leases, retry limits, reservation expiry and a reconciliation job. A lease expiry alone does not prove that an external action failed. Compensation is a separate business operation that can fail and needs its own idempotency and observability.

### Failure Cases to Verify

| Boundary | Required behavior |
| :--- | :--- |
| Crash after reservation, before call | Resume from durable pending state or safely expire a confirmed unexecuted reservation. |
| Provider succeeds, response lost | Query/reconcile or retry with the same supported idempotency key; do not charge again with a new key. |
| Provider succeeds, final DB commit fails | Recover from provider reference and operation state; finalize once. |
| Concurrent retries/callbacks | Unique operation identity and conditional state transitions apply the result once. |

---

## 2. Transaction Isolation Levels & Concurrency Anomalies

| Isolation Level | Dirty Read | Non-Repeatable Read | Phantom Read | Write Skew / Serialization Anomaly |
| :--- | :---: | :---: | :---: | :---: |
| **Read Uncommitted** | Possible | Possible | Possible | Possible |
| **Read Committed** | **Prevented** | Possible | Possible | Possible |
| **Repeatable Read** (snapshot reads; engine-specific) | **Prevented** | **Prevented** | **Prevented** (MVCC) | Possible (Write Skew) |
| **Serializable** (implementation varies) | **Prevented** | **Prevented** | **Prevented** | **Prevented** |

Isolation names alone do not define every engine behavior. PostgreSQL maps Read Uncommitted to Read Committed and prevents phantoms at Repeatable Read; MySQL snapshot reads and locking/current reads differ. Verify the deployed engine and read mode before applying this summary.

### Write Skew (The Doctors on Call Problem)
- Occurs when two concurrent transactions read overlapping data, make a decision based on that data, and write to disjoint rows that together violate an invariant (e.g., at least one doctor must remain on call; two doctors simultaneously query `count > 1` and both successfully check out).
- **Remedy**:
  - Elevate isolation level to `SERIALIZABLE` (Postgres SSI), or
  - Explicitly lock the shared scope using `SELECT ... FOR UPDATE` or an explicit lock table.

---

## 3. Concurrency Control: Optimistic vs. Pessimistic

### Optimistic Concurrency Control (OCC - Version Column)
- **Best For**: High read-to-write ratios, low contention, long user think times.
- **Implementation**: Add an integer `version` or timestamp column:
  ```sql
  UPDATE inventory
  SET stock = stock - :quantity, version = version + 1
  WHERE id = :id AND version = :expected_version AND stock >= :quantity;
  ```
  - Inspect the affected rows count. If `0`, another transaction modified the row; abort or retry.

### Pessimistic Locking (`SELECT ... FOR UPDATE`)
- **Best For**: High write contention, critical financial balances, zero tolerance for retry loops.
- **Implementation**: Lock the target row within a short transaction:
  ```sql
  BEGIN;
  SELECT balance FROM accounts WHERE id = :account_id FOR UPDATE;
  -- Immediate balance check and update:
  UPDATE accounts SET balance = balance - :amount WHERE id = :account_id;
  COMMIT;
  ```
- See `When This Default Fails` below for OCC retry storms on hot rows.

---

## 4. Deadlock Elimination via Consistent Lock Ordering

**Root Cause**: Transaction A locks Row 1 then requests Row 2; Transaction B locks Row 2 then requests Row 1. The database detects a deadlock cycle and aborts one transaction.

### Acquire locks in one order across all writers
Reuse the project's established order across resource types and keys; define one if it is missing. This example assumes numeric account IDs and ascending order across every writer. Sorting a parameter list does not control the engine's lock order for a bulk query; verify it or explicitly lock rows in order when necessary:

```typescript
// Numeric account IDs; no locale-dependent comparison.
const sortedAccountIds = [...new Set([senderId, receiverId])]
  .sort((a, b) => a < b ? -1 : a > b ? 1 : 0);

for (const id of sortedAccountIds) {
  await db.query('SELECT * FROM accounts WHERE id = ? FOR UPDATE', [id]);
}
```
Consistent ordering reduces row-lock cycles; it does not eliminate deadlocks involving other tables, secondary indexes, gap locks or implicit constraint locks. Handle detected deadlocks with bounded retries of the entire transaction.

---

## When This Default Fails (Counter-Indications)

- **No external side effect**: Use one local ACID transaction rather than introducing a multi-phase reservation state machine.
- **No safe deduplication or result lookup**: Do not automatically retry an ambiguous non-idempotent external call; preserve unknown state and route through a defined reconciliation/operator path.
- **Strong cross-system atomicity required**: A split workflow provides no global ACID guarantee; verify a supported coordination mechanism or adjust the business contract rather than claiming a Saga is automatically equivalent.
- **Reliable event publication needed**: A same-database transactional outbox atomically stores state and publication intent while keeping transactions short; ensure the relay/consumer still handles duplicates and recovery.
- **OCC retry storms on hot rows**: Replace `WHERE version = :expected` retry loops on hot inventory/counters with a single atomic conditional `UPDATE ... WHERE stock >= :qty` or short pessimistic `SELECT ... FOR UPDATE` locks.
