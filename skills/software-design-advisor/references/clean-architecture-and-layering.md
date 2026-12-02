# Engineering Reference: Clean Architecture & System Layering

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.

## Purpose

Synthesizes *Clean Architecture* and *Clean Code* (Robert C. Martin) to preserve independent business policies, inward-pointing source dependencies, and testable system seams without mandatory 4-layer ceremony.

---

## 1. The Dependency Rule & Boundary Inversion

- **Inward Dependency Rule**: Source dependencies point inward toward business policies (`Controllers / Gateways -> Application Use Cases -> Domain Core`). Inner policies never import web frameworks, HTTP request/response objects, ORM annotations, DB drivers, or message SDKs.
- **Dependency Inversion (Ports & Adapters)**: When an inner use case needs persistence, clocks, or external services, the inner layer defines the narrow interface (port) and an outer adapter implements it, wired at the **composition root** (app startup).
- **Keep Frameworks & Transport at the Edge**: Controllers parse wire inputs into plain request models and map outputs back to HTTP/RPC responses; use cases know nothing about status codes, headers, or cookies.

---

## 2. Feature Organization & Scoped Layers

- **Organize by Use Case / Feature First**: Group modules around business capabilities (`orders/`, `billing/`) so structure screams intent rather than scattering one feature across generic `controllers/`, `services/`, and `utils/` buckets.
- **Earn Every Layer**: Add an explicit use-case class, port, or presenter only when it hides real volatility, isolates external I/O for testing, or protects a business invariant. Keep controllers thin and avoid fake pass-through layers that merely forward calls to a single repository.
- **Testable Business Core**: Core policy decisions and state transitions should execute in fast unit tests without booting a web server or database.

---

## 3. Compromises Under Real Constraints

When existing project structure or framework coupling forces a boundary compromise:
- Keep the compromise at the outermost practical layer rather than normalizing framework types into core policies.
- Preserve a clear seam or adapter boundary so future extraction stays localized.
- Report concrete coupling risks in reviews with the smallest scoped remedy rather than prescribing a full-repo Clean Architecture rewrite.

---

## When This Default Fails (Counter-Indications)

- **Simple CRUD or framework-native modules**: Adding separate request models, use cases, output boundaries, ports, and adapters to a trivial CRUD endpoint creates boilerplate indirection with zero testability or decoupling gain; keep a flat handler/service aligned with existing repo conventions.
- **Prototype or short-lived glue scripts**: Direct framework/SDK calls in one clear module are preferable to multi-layer abstractions when requirements are unvalidated or lifecycle is short.
- **Framework-coupled performance or query paths**: Read-only queries, streaming handlers, or framework pipelines with no independent business policy may invoke query/storage builders directly rather than tunneling through pure domain ports.
