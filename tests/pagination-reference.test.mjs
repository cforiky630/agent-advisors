import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const sqlite = await import("node:sqlite").catch((error) => {
  if (error.code === "ERR_UNKNOWN_BUILTIN_MODULE") return null;
  throw error;
});

const reference = readFileSync(new URL(
  "../skills/data-storage-advisor/references/query-optimization-and-indexing.md",
  import.meta.url,
), "utf8").replaceAll("\r\n", "\n");

function example(name) {
  const marker = `-- pagination-example: ${name}\n`;
  const matches = Array.from(reference.matchAll(/^```sql\n([\s\S]*?)^```$/gm))
    .map((match) => match[1]).filter((block) => block.startsWith(marker));
  assert.equal(matches.length, 1, `Expected one runnable SQL block: ${name}`);
  return matches[0].slice(marker.length);
}

const testOptions = { skip: sqlite ? false : "node:sqlite unavailable; run with Node 24" };
function fixture(t) {
  const db = new sqlite.DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE articles (
      tenant_id INTEGER NOT NULL,
      id INTEGER NOT NULL,
      title TEXT NOT NULL,
      created_at TEXT,
      PRIMARY KEY (tenant_id, id)
    );
    INSERT INTO articles VALUES
      (1, 8, 'A8', '2026-12-02'),
      (1, 9, 'A9', '2026-12-02'),
      (1, 7, 'A7', '2026-12-01'),
      (1, 6, 'A6', NULL),
      (1, 5, 'A5', NULL),
      (2, 8, 'B8', '2026-12-03'),
      (2, 7, 'B7', '2026-12-02'),
      (2, 6, 'B6', NULL),
      (2, 10, 'B10', '2026-12-01');
  `);
  return db;
}

test("non-null keyset preserves the tenant and seeks through tied timestamps", testOptions, (t) => {
  const db = fixture(t);
  db.exec("DELETE FROM articles WHERE created_at IS NULL");
  const next = db.prepare(example("keyset-nonnull"));
  const page = next.all({ tenant_id: 1, cursor_created_at: "2026-12-02", cursor_id: 9, page_size: 2 });
  assert.deepEqual(page.map((r) => r.title), ["A8", "A7"]);
});

test("nullable keyset can enter and advance within the NULL group without leaking tenants", testOptions, (t) => {
  const db = fixture(t);
  const next = db.prepare(example("keyset-null-last"));
  const pageSize = 1;
  // First row for tenant 1 under the documented order; subsequent pages execute the actual snippet.
  let cursor = { id: 9, created_at: "2026-12-02" };
  const subsequent = [];
  for (let i = 0; i < 5; i++) {
    const page = next.all({
      tenant_id: 1, cursor_created_at: cursor.created_at, cursor_id: cursor.id, page_size: pageSize,
    });
    if (page.length === 0) break;
    cursor = page[0];
    subsequent.push(cursor.title);
  }
  assert.deepEqual(subsequent, ["A8", "A7", "A6", "A5"]);
  assert.equal(next.all({ tenant_id: 1, cursor_created_at: null, cursor_id: 5, page_size: 1 }).length, 0);
});

test("deferred offset returns the same ordered tenant pages with reused IDs and NULLs", testOptions, (t) => {
  const db = fixture(t);
  const pageQuery = db.prepare(example("deferred-offset-null-last"));
  const expected = ["A9", "A8", "A7", "A6", "A5"];
  for (const offset of [0, 1, 2, 3, 4, 5, 9]) {
    const rows = pageQuery.all({ tenant_id: 1, page_size: 2, offset });
    assert.deepEqual(rows.map((r) => r.title), expected.slice(offset, offset + 2));
  }
});

test("documented paging agrees with an independent fixed-snapshot oracle", testOptions, (t) => {
  const db = fixture(t);
  db.exec("DELETE FROM articles");
  const keyset = db.prepare(example("keyset-null-last"));
  const offset = db.prepare(example("deferred-offset-null-last"));
  const insert = db.prepare("INSERT INTO articles VALUES (?, ?, ?, ?)");
  const rows = [];
  // Reuse IDs across tenants, scramble insertion order, and include all-NULL,
  // all-non-NULL, mixed, single-row and empty tenant snapshots.
  const datesByTenant = [
    [null, "2026-11-30", null, "2026-12-01", "2026-12-01", "2026-11-30"],
    [null, null, null],
    ["2026-12-02", "2026-12-01", "2026-12-02", "2026-12-01"],
    [null],
    [],
  ];
  for (const [i, dates] of datesByTenant.entries()) {
    const tenant = i + 1;
    dates.forEach((date, j) => rows.push({ tenant, id: j + 1, date, title: `${tenant}:${j + 1}` }));
  }
  for (const row of [...rows].reverse()) insert.run(row.tenant, row.id, row.title, row.date);

  for (let tenant = 1; tenant <= datesByTenant.length; tenant++) {
    const expected = rows.filter((r) => r.tenant === tenant).sort((a, b) => {
      if (a.date === b.date) return b.id - a.id;
      if (a.date === null) return 1;
      if (b.date === null) return -1;
      return a.date > b.date ? -1 : 1;
    });
    for (const size of [1, 2, 3, 5, 20]) {
      for (let skip = 0; skip <= expected.length; skip++) {
        const context = `tenant=${tenant} size=${size} offset=${skip}`;
        const expectedTitles = expected.slice(skip, skip + size).map((r) => r.title);
        const actual = offset.all({ tenant_id: tenant, page_size: size, offset: skip });
        assert.deepEqual(actual.map((r) => r.title), expectedTitles, `offset: ${context}`);
        if (skip === 0) continue; // The documented keyset snippet requires an existing cursor.
        const cursor = expected[skip - 1];
        const next = keyset.all({
          tenant_id: tenant, cursor_created_at: cursor.date, cursor_id: cursor.id, page_size: size,
        });
        assert.deepEqual(next.map((r) => r.title), expectedTitles, `keyset: ${context}`);
      }
    }
  }
});
