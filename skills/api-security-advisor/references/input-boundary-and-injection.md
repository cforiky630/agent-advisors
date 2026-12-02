# Engineering Reference: Input Boundaries & Injection Defense

> Usage: Apply only the technical guidance relevant to the current decision. The parent `SKILL.md` controls scope, workflow, priorities and delivery; this reference does not require extra cleanup, architecture layers, tool calls or a separate report. Treat design preferences as defaults with counter-indications, while preserving actual safety/correctness invariants.


## Purpose

This reference establishes defensive, production-tested engineering heuristics for input sanitization, data validation, and injection defense across SQL, OS commands, file paths, and serialization boundaries.

---

## 1. Domain Modeling: "Parse, Don't Validate"

**Principle**: Instead of shotgun checking primitives (`string`, `number`) across service layers, parse raw inputs into strongly typed Value Objects at the API boundary.

### Production Directives
- **Constrained Types Over Primitives**:
  - Replace raw `string` with domain types: `EmailAddress`, `TenantId`, `OrderCode`.
  - Construction of the Value Object encapsulates all invariant checks and normalization (e.g., lowercase conversion, trimming, regex validation).
  - Once constructed, inner domain services trust the Value Object's integrity without repeating defensive assertions.
- **Fail Early at the Edge**: Invalidate and reject malformed data at the outermost gateway/controller before it reaches persistence or execution layers.

---

## 2. SQL & NoSQL Injection Defense

### Production Directives
- **100% Parameterized Queries / Prepared Statements**:
  - Never concatenate or interpolate user input directly into SQL/NoSQL query strings.
  - Rely on database driver placeholders (`?`, `$1`, `:param`).
- **Dynamic Identifiers & Whitelisting**:
  - Column names, table names, and sort directions (`ASC`/`DESC`) cannot be parameterized by SQL drivers.
  - Assert dynamic identifiers against an explicit, immutable allowlist before query composition:
    ```typescript
    const ALLOWED_SORT_COLUMNS = new Set(['created_at', 'amount', 'status']);
    if (!ALLOWED_SORT_COLUMNS.has(sortBy)) {
      throw new InvalidRequestError('Invalid sort column');
    }
    ```
- **ORM Escaping Caveats**: Be vigilant with raw clauses (`findRaw`, `whereRaw`, `$where`) in ORMs (Sequelize, Prisma, TypeORM, Mongoose). Parameterize raw queries explicitly.

---

## 3. Command Injection & Subprocess Execution

### Production Directives
- **Avoid Shell Interpreters**: Never pass command strings through a shell interpreter (`exec`, `system`, `sh -c`, `cmd.exe /c`).
- **Use Parameterized Argument Arrays (Without `shell: true`)**:
  - In Node.js / Python / Go, pass argument arrays directly to the executable binary. Never configure `{ shell: true }` in `spawn`/`execFile`:
  ```typescript
  // VULNERABLE:
  exec(`convert ${userFile} output.png`);
  spawn('convert', [userFile, 'output.png'], { shell: true }); // Still vulnerable!

  // Array separation stops shell interpretation, but this is still INCOMPLETE:
  execFile('convert', [userFile, 'output.png']); // userFile may be a tool option or special operand
  ```
- **Validate the Target Program's Operand Grammar**: A character allowlist such as `^[a-zA-Z0-9._-]+$` still accepts `--version` and `..`. Fix the executable and argument count/order; bound lengths, reject option prefixes where operands are required, and check path containment. For commands supporting it, put `--` before operands. Other commands need a documented operand-specific mechanism; do not add `--` blindly.
- **Indirect Inputs & Capabilities**: Check response files (`@file`), URL schemes, globbing, image pseudo-protocols, configuration loading and output destinations. Argument arrays and `--` do not disable these semantics. Prefer a library or server-generated operand paths when this surface cannot be constrained safely.
- **Paired Check**: An allowed ordinary file must be processed as one operand; `--version`, a response-file operand and an escaping path must be rejected or safely treated as literal data under the chosen program's documented grammar. Test both branches, with no shell, on the actual executable/version.

---

## 4. Path Traversal, Symlinks & File Uploads

### Production Directives
- **Normalize, Canonicalize & Resolve Symlinks**:
  - Resolving relative paths (`../`) is insufficient if archives contain symlinks pointing outside the extraction root (Zip Slip).
  - Canonicalize paths using `fs.realpathSync` or assert that neither the file nor its parent directories are symlinks escaping `safeRoot`:
  ```typescript
  const safeRoot = fs.realpathSync('/var/app/uploads');
  const targetPath = path.resolve(safeRoot, userInput);
  if (!targetPath.startsWith(safeRoot + path.sep)) {
    throw new SecurityException('Path traversal attempt detected');
  }
  // Verify physical realpath of target (or its parent dir for new files) resolves inside root:
  const dirToCheck = fs.existsSync(targetPath) ? targetPath : path.dirname(targetPath);
  const realTarget = fs.realpathSync(dirToCheck);
  if (realTarget !== safeRoot && !realTarget.startsWith(safeRoot + path.sep)) {
    throw new SecurityException('Symlink path traversal detected');
  }
  ```
- **Discard User-Supplied File Names**: Store uploaded files using server-generated UUIDs on disk or object stores (S3). Keep original file names only as database metadata.
- **Enforce File Content Type Verification**: Validate uploaded file headers (magic bytes) rather than trusting client-provided `Content-Type` headers or file extensions.

---

## 5. Safe Deserialization & XML/XXE

### Production Directives
- **Prohibit Untrusted Object Deserialization**:
  - Avoid native language serialization formats for client data (e.g., Java `ObjectInputStream`, Python `pickle`, PHP `unserialize`, Ruby `Marshal`).
  - Use standard data-interchange formats (JSON, Protocol Buffers) with strict schema parsing.
- **Disable XML External Entity (XXE) Resolution**:
  - When parsing XML, explicitly disable DTDs (Document Type Definitions) and external entity resolution in parser configuration.

---

## When This Default Fails (Counter-Indications)

- **Large or streaming payloads**: Materializing multi-megabyte uploads or NDJSON streams into a single edge DTO exhausts memory. Validate incrementally with hard byte/rate/depth limits and check domain invariants before persisting side effects.
- **Trusted internal typed RPC hops**: Inside the same trust boundary (e.g., an already-verified internal gRPC/library call), avoid duplicating full regex/schema parsing at every internal function; reserve boundary parsing for trust-boundary crossings.
- **CLI tools that do not honor `--` option termination**: Never append `--` blindly where the target binary rejects it or interprets it as a filename; use a library API instead of a subprocess, or validate operands strictly under that program's documented grammar.
