# Engineering Reference: Domain-Driven Design (Strategic & Tactical)

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.

## Purpose

Synthesizes *Domain-Driven Design* (Evans), *Implementing DDD*, and *DDD Distilled* (Vernon) to align code with complex business domains proportional to real strategic value.

---

## 1. Subdomain Fit & Strategic Boundaries

Invest modeling rigor where domain complexity and business differentiation live:
- **Core Domain**: Primary competitive differentiator and complex invariants -> isolate from plumbing and apply rich tactical modeling.
- **Supporting Subdomain**: Custom internal capability with moderate rules -> keep clear and pragmatic without heavy ceremony.
- **Generic Subdomain**: Commodity plumbing (auth, notifications, billing utilities) -> use off-the-shelf packages or simple flat scripts.

### Bounded Contexts & Context Mapping
- Keep every model consistent strictly inside its **Bounded Context** and **Ubiquitous Language** (one concept = one term; eliminate vague placeholders like `Data`/`Manager`). Never share one enterprise entity across Sales, Billing, and Fulfillment when meanings differ.
- **Context Mapping**: Use **Anticorruption Layer (ACL)** to translate muddy upstream/vendor models; **Open Host Service (OHS) + Published Language (PL)** for versioned external contracts; **Customer-Supplier** or minimal test-backed **Shared Kernel** for close teams; **Conformist** when upstream is clean; **Separate Ways** when integration cost exceeds value.

---

## 2. Tactical Building Blocks & Small-Aggregate Rule

- **Value Object**: Immutable, equality by value, validates invariants on construction, side-effect-free operations (eliminates Primitive Obsession).
- **Entity**: Continuous identity and controlled lifecycle transitions via domain methods (never arbitrary public setters).
- **Aggregate Root**: Transactional consistency boundary. Keep aggregates small (prefer single-entity roots + value objects), mutate only through the root, never expose mutable child collections, reference other aggregates **by ID only**, and modify one aggregate per transaction by default (coordinate across aggregates asynchronously via past-tense **Domain Events**).
- **Domain Service & Specification**: Stateless domain policies spanning multiple objects; keep business branching out of procedural `*Service` dumping grounds.
- **Repository**: Collection-like domain interface per **Aggregate Root** (not per DB table); keep persistence mappers and ORM entities outside the domain core.

```typescript
// DEFENSIVE (Aggregate Root guarding invariants & emitting Domain Event):
export class Order {
  private readonly items: OrderLine[] = [];
  private status: OrderStatus = OrderStatus.Draft;

  addItem(productId: ProductId, qty: Quantity, price: Money): void {
    this.assertDraft();
    this.items.push(new OrderLine(productId, qty, price));
  }

  confirm(creditPolicy: CreditPolicy): OrderConfirmed {
    this.assertDraft();
    if (this.items.length === 0) throw new EmptyOrderError(this.id);
    if (!creditPolicy.isSatisfiedBy(this.total())) throw new CreditLimitError(this.id);
    this.status = OrderStatus.Confirmed;
    return new OrderConfirmed(this.id, this.total());
  }
}
```

---

## When This Default Fails (Counter-Indications)

- **Simple CRUD, configuration tables, or generic subdomains**: Introducing aggregate roots, value-object wrappers, specifications, and domain events on flat CRUD adds ceremony with zero invariant benefit; use a flat Transaction Script or Active Record.
- **Read-heavy reporting, search, or tabular analytics**: Bypass rich write aggregates for read queries; use direct SQL projections or read models rather than hydrating object graphs.
- **Cross-entity invariants needing single-DB atomicity**: When two concepts genuinely must commit together in one local ACID transaction without eventual consistency tolerance, merge them into one consistency boundary or use one local transaction rather than splitting into premature domain events.
