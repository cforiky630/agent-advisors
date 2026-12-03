# Sources & Provenance: Software Design Advisor

This document provides formal bibliographic attribution, copyright provenance, and source mapping for `software-design-advisor`.

> **Audience**: Humans, open-source auditors, and maintainers.  
> **Runtime Note**: This file is intentionally omitted from `SKILL.md` routing so that AI agents do not consume context tokens loading it during routine task execution.

---

## Legal Notice & Attribution Policy

1. **Independent Distillations**: The engineering summaries located in `references/*.md` are independently written, structural distillations of general software engineering principles. They are **not** verbatim reproductions, scans, or derivative adaptations of the original literary texts.
2. **Trademarks & Copyrights**: All book titles, catalog names, methodologies, and author names belong entirely to their respective copyright holders and publishers.
3. **No Affiliation**: This open-source project is not affiliated with, sponsored by, or endorsed by any of the authors, publishers, or organizations referenced below.

---

## Canonical Sources & Reference Mapping

| Reference File | Primary Source Title | Author(s) | Publisher / Origin | ISBN / Identifier |
| :--- | :--- | :--- | :--- | :--- |
| `references/module-depth-and-interfaces.md` | *A Philosophy of Software Design* (2nd Edition) | John Ousterhout | Yaknyam Press (2021) | ISBN 978-1732102217 |
| `references/clean-architecture-and-layering.md` | *Clean Architecture: A Craftsman's Guide to Software Structure and Design* | Robert C. Martin | Prentice Hall (2017) | ISBN 978-0134494166 |
| `references/clean-architecture-and-layering.md` | *Clean Code: A Handbook of Agile Software Craftsmanship* | Robert C. Martin | Prentice Hall (2008) | ISBN 978-0132350884 |
| `references/construction-and-pragmatism.md` | *Code Complete: A Practical Handbook of Software Construction* (2nd Edition) | Steve McConnell | Microsoft Press (2004) | ISBN 978-0735619678 |
| `references/construction-and-pragmatism.md` | *The Pragmatic Programmer: your journey to mastery* (20th Ann. Edition) | David Thomas, Andrew Hunt | Addison-Wesley (2019) | ISBN 978-0135957059 |
| `references/distributed-resilience-and-recovery.md` | *Designing Data-Intensive Applications* | Martin Kleppmann | O'Reilly Media (2017) | ISBN 978-1449373320 |
| `references/distributed-resilience-and-recovery.md` | *Release It!: Design and Deploy Production-Ready Software* (2nd Edition) | Michael T. Nygard | Pragmatic Bookshelf (2018) | ISBN 978-1680502398 |
| `references/domain-driven-design.md` | *Domain-Driven Design: Tackling Complexity in the Heart of Software* | Eric Evans | Addison-Wesley (2003) | ISBN 978-0321125217 |
| `references/domain-driven-design.md` | *Domain-Driven Design Distilled* | Vaughn Vernon | Addison-Wesley (2016) | ISBN 978-0134434421 |
| `references/domain-driven-design.md` | *Implementing Domain-Driven Design* | Vaughn Vernon | Addison-Wesley (2013) | ISBN 978-0321834577 |
| `references/enterprise-persistence-patterns.md` | *Patterns of Enterprise Application Architecture* | Martin Fowler | Addison-Wesley (2002) | ISBN 978-0321127426 |
| `references/refactoring-and-code-smells.md` | *Refactoring: Improving the Design of Existing Code* (2nd Edition) | Martin Fowler | Addison-Wesley (2018) | ISBN 978-0134757599 |
| `references/refactoring-and-code-smells.md` | *Refactoring and Design Patterns Catalog* | Alexander Shvets | Refactoring.Guru (2014–present) | https://refactoring.guru |
| `references/legacy-seams-and-testing.md` | *Working Effectively with Legacy Code* | Michael Feathers | Prentice Hall (2004) | ISBN 978-0131177055 |

---

## Maintenance Rules

- For substantive reference changes, keep the source attribution accurate. Check an edition when its differences affect the recommendation or an explicit conformance claim; preserve the applicable project-pinned version. Editorial edits and stable principles do not require a search for the newest publication.
- Reference notes must remain concise, high-density decision heuristics rather than narrative summaries.

## Retry and Recovery Verification (2026-11-05)

[Amazon Builders' Library: Making retries safe with idempotent APIs](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/) describes request identity and side-effect safety. [AWS Saga orchestration guidance](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/saga-orchestration.html) covers participant idempotency, compensation and crash handling. The advisor's conditional-finalization and reconciliation checklist is an engineering synthesis, not a claim that every workflow needs Saga orchestration or achieves cross-system ACID.

## Comparison with Agent Skills (2026-12-03)

Addy Osmani's [API and Interface Design](https://github.com/addyosmani/agent-skills/blob/e997ac5b9a74eab332d5e9793bb38a38c8cfdd74/skills/api-and-interface-design/SKILL.md) informed the checks for observable contracts, idempotency claim and intent, and key retention. [Code Simplification](https://github.com/addyosmani/agent-skills/blob/e997ac5b9a74eab332d5e9793bb38a38c8cfdd74/skills/code-simplification/SKILL.md) informed the checks for behavior preservation and the original purpose of code before removing it. The advisor applies these checks at the relevant decision point using the project's existing conventions and verification.
