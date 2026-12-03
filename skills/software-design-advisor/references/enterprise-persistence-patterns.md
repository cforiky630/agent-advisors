# Engineering Reference: Enterprise Persistence & Application Patterns

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.

## Purpose

Synthesizes *Patterns of Enterprise Application Architecture* (Fowler) for placing business logic, structuring service boundaries, and decoupling in-memory objects from persistence and wire formats. For SQL indexing, `EXPLAIN` plans, MVCC isolation, and pool sizing, defer to `data-storage-advisor`.

---

## 1. Business Logic Placement & Service Boundaries

| Pattern | Best Fit | Guardrail |
| :--- | :--- | :--- |
| **Transaction Script** | Simple use cases with a clear rule owner or thin CRUD flows | Use the existing transaction boundary and enforce consistency where the data is written. |
| **Table Module** | Set-oriented calculations centered on tabular datasets | Do not fabricate per-row entities when operations are inherently set-based. |
| **Domain Model** | Shared business rules or lifecycle transitions enforced across use cases | Give the rule one domain owner and use persistence guarantees to protect it under concurrent writes. |

- **Service Layer**: Coordinates application workflows, explicit transaction scopes, and authorization orchestration without absorbing core domain branching or leaking UI/HTTP concepts.
- **Data Transfer Object (DTO) & Remote Facade**: Use DTOs strictly as transport boundaries between processes or layers (no domain logic inside DTOs). Use coarse-grained Remote Facades only across real remote boundaries to avoid chatty round-trips.

---

## 2. Persistence Mapping & Unit of Work

- **Active Record vs. Data Mapper**: Active Record suits simple schemas where table shape equals domain logic; choose **Data Mapper** (or mapper behind a **Repository** / **Gateway**) when object-relational impedance mismatch or persistence independence matters.
- **Repository & Gateway Discipline**: Repository interfaces reflect domain queries rather than generic `save/findAll` table mirrors; Gateways encapsulate external APIs or raw data sources behind testable interfaces.
- **Unit of Work & Identity Map**: Track changes explicitly and commit once per logical workflow; avoid ad-hoc saves inside loops. Beware invisible **Lazy Load** triggering N+1 queries during serialization or iteration.
- **Explicit Transaction Ownership**: Keep transaction start/commit explicit at the application Service Layer—never buried inside deep helpers or spanning slow remote network calls.

---

## When This Default Fails (Counter-Indications)

- **Thin pass-through Repositories over a clean ORM**: When a simple CRUD endpoint uses an existing project ORM (e.g., Prisma, ActiveRecord) cleanly inside a service, wrapping every table in a pass-through Repository + Data Mapper duplicates the ORM without decoupling anything.
- **Tabular reporting or analytical exports**: Avoid hydrating rich Domain Models through a Unit of Work for read-only lists or aggregates; return dedicated query DTOs directly.
- **Internal in-process module calls**: Do not add Remote Facade coarse wrappers or extra serialization DTOs inside the same process when direct domain interfaces suffice.
