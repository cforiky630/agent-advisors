import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { validateRepository } from "../scripts/validate_skills.mjs";
import { brokenMarkdownLinks } from "../scripts/lib/markdown.mjs";
import { compileAgentsMarkdown } from "../scripts/link_skills.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

test("repository validation catches invalid YAML and broken nested reference links independently", () => {
  const fixture = mkdtempSync(join(tmpdir(), "aa-validation-"));
  try {
    for (const dir of ["skills", "docs", "evals"]) cpSync(join(ROOT, dir), join(fixture, dir), { recursive: true });
    for (const file of ["README.md", "README_ZH.md", "CONTRIBUTING.md", "LICENSE", "package.json"])
      cpSync(join(ROOT, file), join(fixture, file));
    // README links to plugin manifests introduced by the installation docs.
    cpSync(join(ROOT, ".claude-plugin"), join(fixture, ".claude-plugin"), { recursive: true });
    const output = [];
    const run = () => { output.length = 0; return validateRepository(fixture, { log: (line) => output.push(line) }); };
    assert.equal(run(), 0, output.join("\n"));
    const entry = join(fixture, "skills/software-design-advisor/SKILL.md");
    const original = readFileSync(entry, "utf8");
    writeFileSync(entry, original.replace("description: ", "description: Review modules: "));
    assert.equal(run(), 1);
    assert.match(output.join("\n"), /Invalid YAML frontmatter/);
    writeFileSync(entry, original);
    const reference = join(fixture, "skills/api-security-advisor/references/cryptographic-hygiene.md");
    writeFileSync(reference, readFileSync(reference, "utf8") + "\nRead [missing](nested/missing.md).\n");
    assert.equal(run(), 1);
    assert.match(output.join("\n"), /cryptographic-hygiene.md: broken relative link: nested\/missing.md/);
    mkdirSync(join(dirname(reference), "nested"));
    writeFileSync(join(dirname(reference), "nested/missing.md"), "# Now present\n");
    assert.equal(run(), 0, output.join("\n"));
  } finally { rmSync(fixture, { recursive: true, force: true }); }
});

test("Markdown link checks handle encoded filenames, reference definitions, fences and anchors", () => {
  const root = mkdtempSync(join(tmpdir(), "aa-md-links-"));
  try {
    const doc = join(root, "guide.md");
    writeFileSync(join(root, "a b.md"), "# Heading\n");
    assert.deepEqual(brokenMarkdownLinks(doc, [
      "[encoded](a%20b.md#heading)", "[angle](<a b.md>)", "[definition][local]", "[local]: a%20b.md",
      "[anchor](#heading)", "[web](https://example.invalid/nope)",
      "```md", "[example](absent.md)", "```", "`[inline example](absent.md)`",
    ].join("\n")), []);
    assert.equal(brokenMarkdownLinks(doc, "[bad](absent.md)\n[ref]: another.md\n<a href='third.md'>third</a>").length, 3);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("fallback preserves execution authorization and subprocess operand boundaries", () => {
  const fallback = compileAgentsMarkdown();
  assert.match(fallback, /non-executing, engine-specific/);
  assert.match(fallback, /ANALYZE.*executes the statement/);
  assert.match(fallback, /only when execution is authorized/);
  assert.match(fallback, /Arrays alone do not stop option\/response-file injection/);
});

test("shared conflict and permission rules agree across skills, creator template and fallback", () => {
  const tokens = /^(?:- \*\*(?:Project conventions first|Multiple advisors)\.\*\*|3\. Verdict)/m;
  const entries = [
    "skills/advisor-creator/SKILL.md",
    "skills/api-security-advisor/SKILL.md",
    "skills/data-storage-advisor/SKILL.md",
    "skills/software-design-advisor/SKILL.md",
    "skills/advisor-creator/references/advisor-template.md",
  ];
  const rules = (body) => body.split(/\r?\n/).filter((line) => tokens.test(line));
  const canonical = rules(readFileSync(join(ROOT, entries[0]), "utf8"));
  assert.equal(canonical.length, 3);
  for (const entry of entries.slice(1)) {
    assert.deepEqual(rules(readFileSync(join(ROOT, entry), "utf8")), canonical, entry);
  }
  assert.match(canonical.join("\n"), /An exclusion is not a veto on a separate in-scope decision/);
  assert.match(canonical.join("\n"), /grants no execution permissions/);
  assert.deepEqual(rules(compileAgentsMarkdown({ includeMeta: true })), canonical);
});
