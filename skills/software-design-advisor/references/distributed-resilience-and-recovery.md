# Engineering Reference: Distributed Resilience & Recovery

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.

## Purpose

Synthesizes *Release It!* (Nygard) and application-level distributed reliability from *DDIA* (Kleppmann) so remote integrations survive slowness, partial outages, duplicate deliveries, and contract evolution. (For SQL isolation levels, MVCC locks, and connection pooling, defer to `data-storage-advisor`.)

---

## 1. Deadlines, Retries & Timeout Ambiguity

- **Explicit Deadlines Everywhere**: Never leave library-default infinite timeouts on outbound calls; size deadlines intentionally per dependency and fail fast when budgets expire.
- **Retry Discipline**:
  1. Classify faults first: only transient transport/5xx errors retry; validation (4xx) or auth denials fail immediately.
  2. Prove the operation is naturally idempotent or attach a **stable operation idempotency key** with verified provider retention/scope.
  3. Retry at **one chosen layer**: count SDK/proxy retries inside the caller's end-to-end deadline (exponential backoff + jitter where contention warrants it) to prevent multiplicative retry storms.
- **Timeout Ambiguity Is Not Failure**: A remote timeout or crash may occur *after* the provider executed the side effect. Never mint a fresh idempotency key on retry; preserve durable operation state (`pending` / `unknown`) and reconcile via provider lookup or idempotent callback.

| Failure Boundary | Required Behavior |
| :--- | :--- |
| Crash after local reservation, before remote call | Resume from durable pending state or expire only with evidence call never ran. |
| Provider succeeds, response times out / lost | Query provider by stable operation reference or retry with the *same* key. |
| Provider succeeds, local finalization commit fails | Reconcile from provider reference and finalize conditionally once. |
| Duplicate callbacks or concurrent retries | Unique operation ID + conditional state update apply the effect at most once. |

---

## 2. Isolation, Backpressure & Contract Evolution

- **Bulkheads & Load Shedding**: Separate worker/connection pools for slow or non-critical integrations so one degraded dependency cannot exhaust shared capacity. Bound queues explicitly and shed optional work early under overload.
- **Circuit Breakers**: Add fast-fail breakers only where measured latency/failure behavior warrants them, paired with an explicit degraded fallback and tested half-open recovery path.
- **Source of Truth & Schema Evolution**: Name one authoritative owner for each dataset and distinguish rebuildable caches/projections from truth. Version async events and wire schemas cleanly (forward/backward-compatible rollouts; never use language-native serialization like `pickle` across boundaries).
- **Observability**: Emit structured logs/metrics with correlation IDs, dependency latency, timeout counts, retry counts, and saturation signals—never log secrets or spam loops during retries.

---

## When This Default Fails (Counter-Indications)

- **Invariant wholly inside one database**: Use one local ACID transaction; do not introduce reservations, outboxes, or saga state machines when no external side effect exists.
- **Non-idempotent provider lacking deduplication or result lookup**: Never attach an automatic retry wrapper to an ambiguous non-idempotent action (e.g., unkeyed email/charge); record `unknown` state and route to manual or out-of-band reconciliation.
- **Low-traffic calls or sufficient SDK defaults**: Do not stack custom circuit breakers or retry frameworks on top of an SDK retry policy that already satisfies the deadline, idempotency, and failure budget.
