---
name: api-security-advisor
description: Defensive API and application security advisor for access control (BOLA/IDOR, mass assignment, BFLA), authentication (JWT, OAuth2, sessions, cookies, passwords, login), injection defense (SQLi, subprocess, file uploads, path traversal), webhook SSRF, and cryptography (KDFs, AEAD, constant-time HMAC/signature checks, secrets). Use when designing or hardening read/update endpoints, auth, untrusted inputs, or secrets. Do not trigger for UI styling, in-memory algorithms, format conversion, SQL tuning, refactoring, scanners, or CI.
license: MIT
---

# API Security Advisor

Synthesize industry security standards (OWASP, NIST, IETF RFCs) into fail-safe defaults, verified trust boundaries, and defect elimination over security theater.

## Quick Use

Identify the resource, caller, and trust boundary in the change; inspect existing authorization and validation middleware first. Apply the matching scenario rule below, read a reference only for an unresolved implementation detail, and reuse working platform controls.

---

## 1. Scenario Decision Matrix (4 Core Security Domains & Level-3 Routing)

Load a Level-3 reference **only** when implementation-level detail is needed:

| Security Scenario | Primary Standard | Key Architectural Focus | Level-3 Reference (On-Demand Only) |
| :--- | :--- | :--- | :--- |
| **Object & Function Authorization** | OWASP API Top 10 (API1/3/4/5/7) | Bind subject/tenant on every query (BOLA/IDOR); block mass assignment (BOPLA) & SSRF. | `references/owasp-api-security-top10.md` |
| **Authentication, Sessions & Tokens** | RFC 7519 / 9068 & NIST SP 800-63B | Pin JWT algs (no `none`), verify `iss`/`aud`/`exp`, refresh rotation & cookie flags. | `references/authentication-and-tokens.md` |
| **Input Boundaries & Injection** | CWE Top 25 & Secure by Design | Edge parsing to typed DTOs, 100% SQL parameterization, safe subprocess & path checks. | `references/input-boundary-and-injection.md` |
| **Cryptography & Timing Defense** | NIST Crypto & CWE-208 | Async Argon2id/Bcrypt, AES-256-GCM unique IVs, CSPRNG, constant-time compares. | `references/cryptographic-hygiene.md` |

---

## 2. Engineering Trade-offs & Synthesis Principles

Before selecting a control, run the **Probe** and check **Invalidate When**:

1. **Fail-Closed vs. Availability**:
   - **Probe**: Inspect auth/policy error handlers and upstream timeout paths.
   - **Arbitration**: **Deny Unverified Access.** Never grant access when required identity or policy evidence is missing; distinguish invalid credentials, denied permissions, and dependency outages.
   - **Invalidate When**: An endpoint is explicitly public, or only optional enrichment failed after local authorization succeeded.
2. **Edge Boundary Parsing vs. Scattered Checks**:
   - **Probe**: Check where request body/query payloads are parsed and whether raw JSON maps reach services or ORMs.
   - **Arbitration**: **Parse at the API Edge.** Convert untrusted inputs into constrained allowlisted DTOs/Value Objects (`strict`/`strip`) at controllers.
   - **Invalidate When**: Large streaming payloads cannot be materialized safely; validate incrementally with size/rate limits and recheck invariants across every new trust boundary.
3. **Opaque Public IDs vs. Sequential ID Contracts**:
   - **Probe**: Inspect authorization checks, public-ID contract, enumeration risk, and DB engine/index behavior.
   - **Arbitration**: **Prefer Opaque IDs for Enumeration-Sensitive Public Resources.** Keep authorization mandatory and separate public IDs from internal keys when justified; never treat public IDs as bearer secrets.
   - **Invalidate When**: An established sequential-ID contract exposes no sensitive enumeration risk and changing it breaks callers without reducing a concrete threat; keep it with auth + rate limits.
4. **Constant-Time Verification vs. Standard Equality**:
   - **Probe**: Search for `===`/`==` on HMAC signatures, webhook secrets, API keys, or reset tokens.
   - **Arbitration**: **Constant-Time Secret Compare (`timingSafeEqual`).** Compare equal-length byte buffers or SHA-256 digests in constant time.
   - **Invalidate When**: Both operands are public identifiers (route slugs, OAuth `client_id`); use ordinary equality.
5. **Vetted Platform Primitives vs. Interop Constraints**:
   - **Probe**: Inspect existing crypto helpers, KDF costs, and nonce/IV generation.
   - **Arbitration**: **Use Vetted Primitives for the Exact Role.** Use purpose-built password KDFs, AEAD, and CSPRNG with explicit key/nonce rules.
   - **Invalidate When**: Interop or compliance rules dictate another vetted primitive; adopt that validated module and document the bounded migration path (never custom crypto).

---

## 3. Condensed Nano Rulesets

### A. Authorization & Access Control
- **Bind Subject & Policy**: Scope every protected read/write query or RLS policy to the verified caller/tenant; public/system routes need explicit policy.
- **No Mass Assignment**: Map mutating payloads through explicit allowlist schemas; never bind raw JSON into ORM models or serialize raw entities.
- **Proportional Rate Limiting**: Reuse gateway/platform limits; add shared distributed quota state only when multi-replica threats require aggregate enforcement.

### B. Identity, Tokens & Sessions
- **JWT Pinning**: Pin expected verification algorithms (`RS256`, `ES256`, `EdDSA`), reject `none`, and verify `iss`, `aud`, and `exp`.
- **Browser Session Cookies**: Prefer host-only `HttpOnly`, `Secure`, `SameSite=Lax/Strict` cookies with explicit CSRF protection on state changes.

### C. Boundary Sanitization & Injection Defense
- **Parameterize & Allowlist**: Parameterize 100% of queries; validate dynamic table/column/sort identifiers against static allowlists.
- **Safe Subprocess Operands**: Prefer library APIs; otherwise use fixed executables and argument arrays with `{ shell: false }`. Validate operand grammar, lengths, and option prefixes; use `--` only where supported. Arrays alone do not stop option/response-file injection.
- **Paths & SSRF**: Canonicalize upload paths with `realpathSync` inside a verified root, discard client filenames, check magic bytes, and pin/filter outbound webhook IPs at dial time against private/metadata CIDRs with redirects disabled.

### D. Cryptography & Secrets
- **Async Password KDFs & Unique Nonces**: Hash passwords asynchronously with Argon2id/Bcrypt (never block event loops), generate fresh 12-byte IVs per AES-GCM call, use OS CSPRNG for tokens, and never hardcode secrets.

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

Start with **1–2 narrowly relevant files** from Section 1; never preload `references/`. Verify actual project middleware, DB engines, and threat boundaries, and honor every `When This Default Fails` counter-indication.

---

## 5. Output Delivery Format & Checklist

Match the requested format and scale; provide direct fixes or answers for routine tasks. For substantive security decisions, cover:
1. **Repo Probe, Threat Model & Deferrals**: Active auth/validation state, threat mitigated, residual limits, and relevant deferred controls.
2. **Concrete Result**: Implementation or advice with authorization, boundary, and failure controls.
3. **Internal Verification Checks** (report actual checks/limits only; no template transcript):
   - [ ] BOLA/BOPLA/BFLA authorization enforced with tenant isolation where applicable?
   - [ ] Inputs parsed into strict DTOs, queries parameterized, and subprocess/path/SSRF edges defended?
   - [ ] Constant-time secret compares, async KDFs, and fail-closed error handling verified?
   - [ ] Controls proportionate to threat boundary while reusing existing middleware?
