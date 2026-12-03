# Engineering Reference: Distributed Resilience & Recovery

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.

## Purpose

Synthesizes *Release It!* (Nygard) and application-level distributed reliability from *DDIA* (Kleppmann) so remote integrations survive slowness, partial outages, duplicate deliveries, and contract evolution. (For SQL isolation levels, MVCC locks, and connection pooling, defer to `data-storage-advisor`.)

---

## 1. Deadlines, Retries & Timeout Ambiguity

- **End-to-end deadline**: Bound the total time consumed by attempts and waits. Reuse the SDK policy when its time and failure budget fit the operation.
- **Retry Discipline**:
  1. Classify the fault using the dependency's documented retry policy. Surface validation failures and authorization denials immediately.
  2. Establish that replay is safe. Use natural idempotency or the same operation key with a provider guarantee that covers this operation, scope, and arrival time. Verify the provider's retention window and account for delayed redelivery.
  3. Use one retry layer and include SDK and proxy attempts in the caller's deadline. Use backoff and jitter where contention warrants them.
- **Unknown outcomes**: A timeout or crash can follow a successful side effect. Retain the original operation reference and durable outcome state. Reconcile via provider lookup or idempotent callback when replay safety is uncertain. A missing lookup result permits a new attempt only when the provider guarantees it rules out both a completed and an in-flight effect.

| Failure Boundary | Required Behavior |
| :--- | :--- |
| Process crashes with a durable pending record | Resume when evidence shows the request was never sent or replay is proven safe. Hold the reservation while the outcome is unresolved. |
| Provider response is lost after a request may have reached it | Query by stable reference or replay within the deadline and the verified idempotency guarantee. If either guarantee ends, retain the unknown outcome and reconcile it. |
| Provider succeeds, local finalization commit fails | Reconcile from provider reference and finalize conditionally once. |
| Duplicate callbacks or concurrent finalization | Use the operation ID and a conditional state update to apply local finalization once. |

### When your interface accepts idempotency keys

- Claim the key atomically within the authorized caller and operation scope before running the side effect. Bind the claim to the request intent and retain it for the supported redelivery window.
- For a matching duplicate, return the recorded result or a bounded in-progress response. Reject reuse for a different intent. An unresolved attempt goes through the recovery path before another worker can execute it.
- A local claim coordinates local workers. For an external effect that may have happened before a crash, recovery still depends on the external provider's replay or lookup guarantee.

---

## 2. Isolation, Backpressure & Contract Evolution

- **Bulkheads & Load Shedding**: Separate worker/connection pools for slow or non-critical integrations so one degraded dependency cannot exhaust shared capacity. Bound queues explicitly and shed optional work early under overload.
- **Circuit Breakers**: Add fast-fail breakers only where measured latency/failure behavior warrants them, paired with an explicit degraded fallback and tested half-open recovery path.
- **Source of Truth & Schema Evolution**: Name one authoritative owner for each dataset and distinguish rebuildable caches/projections from truth. Version async events and wire schemas cleanly (forward/backward-compatible rollouts; never use language-native serialization like `pickle` across boundaries).
- **Observability**: Emit structured logs/metrics with correlation IDs, dependency latency, timeout counts, retry counts, and saturation signals—never log secrets or spam loops during retries.

---

## When This Default Fails (Counter-Indications)

- **Invariant wholly inside one database**: Use a local transaction with the appropriate consistency guarantees when all effects fit inside it. An outbox or saga needs a delivery or cross-boundary recovery requirement.
- **Replay guarantee unavailable or expired**: Keep an ambiguous side effect in `unknown` state. Use authoritative lookup, callback, or a defined manual or out-of-band resolution path.
- **Low-traffic calls or sufficient SDK defaults**: Do not stack custom circuit breakers or retry frameworks on top of an SDK retry policy that already satisfies the deadline, idempotency, and failure budget.
