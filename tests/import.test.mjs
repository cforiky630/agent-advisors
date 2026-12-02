import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  classifyFile,
  compareWithInventory,
  detectLicense,
  discoverCandidates,
  importRepo,
  loadInventory,
  repoSlug,
  validateSource,
} from "../scripts/import_repo.mjs";
import { readSkill } from "../scripts/lib/skill.mjs";
import { materializeSnapshot, safeSnapshotPath } from "../scripts/lib/git-snapshot.mjs";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";

const SKILL = "---\nname: demo-advisor\ndescription: Review legacy modules and refactoring seams.\nlicense: MIT\n---\n\n# Demo\n";

function fixtureRepo() {
  const root = mkdtempSync(join(tmpdir(), "aa-import-regression-"));
  const repo = join(root, "repo");
  mkdirSync(join(repo, "custom", "demo-advisor", "references"), { recursive: true });
  writeFileSync(join(repo, "custom", "demo-advisor", "SKILL.md"), SKILL + "Read `references/rule.md`.\n");
  writeFileSync(join(repo, "custom", "demo-advisor", "references", "rule.md"), "# Rule\n");
  const git = (args) => execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd: repo, encoding: "utf8", stdio: "pipe" });
  git(["init", "-q"]);
  const commit = () => { git(["add", "."]); git(["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "fixture"]); };
  return { root, repo, git, commit };
}

test("raw imports and local fallback do not invoke smudge or process filters", (t) => {
  const { root, repo, commit } = fixtureRepo();
  const marker = join(root, "executed.txt");
  writeFileSync(join(repo, ".gitattributes"), "payload.txt filter=review\n");
  writeFileSync(join(repo, "payload.txt"), "original blob\n");
  const binary = Buffer.from([0, 10, 13, 255, 1, 10]);
  writeFileSync(join(repo, "asset.bin"), binary);
  writeFileSync(join(repo, "empty.txt"), "");
  writeFileSync(join(repo, "filter.mjs"), "import {writeFileSync} from 'node:fs';writeFileSync(process.env.AA_FILTER_MARKER,'executed');\n");
  commit();
  const keys = ["GIT_CONFIG_COUNT", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0", "AA_FILTER_MARKER"];
  const old = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const original = childProcess.execFileSync;
  try {
    for (const fallback of [false, true]) {
      if (fallback) {
        t.mock.method(childProcess, "execFileSync", (cmd, args, options) => {
          if (cmd === "git" && args.includes("clone")) throw new Error("simulated clone failure");
          return original(cmd, args, options);
        });
        syncBuiltinESMExports();
      }
      for (const filter of ["smudge", "process"]) {
        Object.assign(process.env, { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `filter.review.${filter}`,
          GIT_CONFIG_VALUE_0: "node filter.mjs", AA_FILTER_MARKER: marker });
        const result = importRepo({ source: repo, allowLocal: true, keepClone: true, out: join(root, `${fallback}-${filter}`) });
        try {
          assert.equal(existsSync(marker), false, "repository filter must never run");
          assert.equal(readFileSync(join(result.quarantine, "repo", "payload.txt"), "utf8"), "original blob\n");
          assert.deepEqual(readFileSync(join(result.quarantine, "repo", "asset.bin")), binary);
          assert.equal(readFileSync(join(result.quarantine, "repo", "empty.txt")).length, 0);
          assert.ok(result.candidates.some((item) => item.rel.endsWith("references/rule.md")));
        } finally { rmSync(result.quarantine, { recursive: true, force: true }); }
      }
    }
  } finally {
    t.mock.restoreAll(); syncBuiltinESMExports();
    for (const key of keys) if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key];
    rmSync(root, { recursive: true, force: true });
  }
});

test("references survive whole-repo, renamed collection and individual-skill imports", () => {
  const { root, repo, commit } = fixtureRepo();
  commit();
  try {
    for (const [index, subdir] of [null, "custom", "custom/demo-advisor"].entries()) {
      const result = importRepo({ source: repo, allowLocal: true, subdir, out: join(root, `out-${index}`) });
      const candidate = result.candidates.find((item) => item.kind === "skill");
      const installed = join(result.outDir, "candidates", candidate.rel, "..");
      assert.deepEqual(readSkill(installed).missingReferences, []);
      assert.ok(result.candidates.some((item) => item.rel.endsWith("references/rule.md")));
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("license restrictions survive name collisions and missing repository licenses", () => {
  const { root, repo, git, commit } = fixtureRepo();
  const inventory = join(root, "inventory.json");
  writeFileSync(inventory, JSON.stringify({ skills: [{ name: "demo-advisor", contentHashVersion: 2, contentHash: "other" }] }));
  try {
    for (const [i, license] of [null, "unrecognized license", "GNU GENERAL PUBLIC LICENSE\nVersion 3", "Permission is hereby granted, free of charge"].entries()) {
      if (license) writeFileSync(join(repo, "LICENSE"), license);
      if (i === 0) commit(); else { git(["add", "LICENSE"]); git(["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "license"]); }
      for (const collision of [false, true]) {
        const result = importRepo({ source: repo, allowLocal: true, inventory: collision ? inventory : join(root, "absent"), out: join(root, `out-${i}-${collision}`) });
        const candidate = result.manifest.candidates.find((item) => item.kind === "skill");
        assert.equal(candidate.duplicateName, collision);
        if (i < 3) assert.match(candidate.action, /^reference only/);
        else assert.match(candidate.action, collision ? /^merge or replace/ : /^review for adoption/);
      }
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("scan limits are explicit and large scripts remain in the executable inventory", () => {
  const { root, repo, commit } = fixtureRepo();
  try {
    writeFileSync(join(repo, "large.ps1"), "#".repeat(524289));
    writeFileSync(join(repo, "large.md"), "#".repeat(524289));
    const deep = join(repo, ...Array(10).fill("deep"));
    mkdirSync(deep, { recursive: true });
    writeFileSync(join(deep, "hidden.md"), "# hidden");
    commit();
    const scan = discoverCandidates(repo);
    assert.ok(scan.executable.includes("large.ps1"));
    assert.equal(scan.complete, false);
    assert.ok(scan.skipped.some((item) => item.path === "large.md"));
    assert.ok(scan.skipped.some((item) => /depth/.test(item.reason)));
    assert.ok(discoverCandidates(repo, { maxFiles: 1 }).skipped.some((item) => /file limit/.test(item.reason)));
    const imported = importRepo({ source: repo, allowLocal: true, out: join(root, "out") });
    assert.equal(imported.manifest.scanComplete, false);
    assert.ok(imported.manifest.executableFiles.includes("large.ps1"));
    assert.match(readFileSync(join(imported.outDir, "proposal.md"), "utf8"), /Scan completeness: incomplete/);
    const snapshot = materializeSnapshot(join(repo, ".git"), "HEAD", join(root, "snapshot"), { maxFileBytes: 100 });
    assert.ok(snapshot.skipped.some((item) => /byte limit/.test(item.reason)));
    for (const path of ["../escape", "/outside", ".git/config", "dir\\escape", "file:stream", "CON.txt", "dir/../bad"])
      assert.equal(safeSnapshotPath(root, path), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("import duplicate checks compare complete skill trees using versioned hashes", () => {
  const root = mkdtempSync(join(tmpdir(), "aa-import-hash-"));
  try {
    const dir = join(root, "skills", "demo");
    mkdirSync(join(dir, "references"), { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), SKILL);
    const rule = join(dir, "references", "rule.md");
    writeFileSync(rule, "Always retry.");
    const installed = readSkill(dir);
    const inventoryPath = join(root, "inventory.json");
    writeFileSync(inventoryPath, JSON.stringify({ version: 2, skills: [installed] }));
    const inventory = loadInventory(inventoryPath);
    const candidate = () => discoverCandidates(root).candidates.find((item) => item.kind === "skill");
    assert.equal(compareWithInventory(candidate(), inventory).duplicateContent, true);
    writeFileSync(rule, "Never retry.");
    assert.equal(compareWithInventory(candidate(), inventory).duplicateContent, false);
    writeFileSync(inventoryPath, JSON.stringify({ version: 1, skills: [{ name: installed.name, contentHash: candidate().contentHash }] }));
    assert.equal(compareWithInventory(candidate(), loadInventory(inventoryPath)).duplicateContent, false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("classifies skill-shaped markdown", () => {
  assert.equal(classifyFile("skills/demo/SKILL.md", SKILL), "skill");
  assert.equal(classifyFile("AGENTS.md", "# Rules"), "rules");
  assert.equal(classifyFile(".cursor/rules/style.mdc", "# Rule"), "rule");
  assert.equal(classifyFile("skills/demo/notes.md", "# Notes"), "reference");
  assert.equal(classifyFile("docs/guide.md", "# Guide"), null);
});

test("detects an MIT license", () => {
  const dir = mkdtempSync(join(tmpdir(), "aa-license-"));
  try {
    writeFileSync(
      join(dir, "LICENSE"),
      "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy",
      "utf8",
    );
    assert.equal(detectLicense(dir).id, "MIT");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("refuses local sources unless explicitly allowed", () => {
  assert.throws(() => validateSource("C:/somewhere/repo"), /Refusing non-network source/);
  assert.equal(validateSource("https://github.com/acme/skills"), "https://github.com/acme/skills");
});

test("derives a repository slug", () => {
  assert.equal(repoSlug("https://github.com/acme/my-skills.git"), "my-skills");
});

test("discovers candidates and quarantines executable files", () => {
  const repo = mkdtempSync(join(tmpdir(), "aa-import-fixture-"));
  try {
    mkdirSync(join(repo, "skills", "demo"), { recursive: true });
    mkdirSync(join(repo, "scripts"), { recursive: true });
    writeFileSync(join(repo, "skills", "demo", "SKILL.md"), SKILL, "utf8");
    writeFileSync(join(repo, "AGENTS.md"), "# Team rules\n", "utf8");
    writeFileSync(join(repo, "scripts", "run.sh"), "echo hi\n", "utf8");
    writeFileSync(join(repo, "README.md"), "# Repository\n", "utf8");

    const result = discoverCandidates(repo);
    assert.equal(result.candidates.length, 2);
    assert.ok(result.executable.includes("scripts/run.sh"));
    assert.deepEqual(result.candidates.map((candidate) => candidate.kind).sort(), ["rules", "skill"]);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test("imports a local repository into quarantine and writes a proposal", () => {
  const repo = mkdtempSync(join(tmpdir(), "aa-import-repo-"));
  const out = mkdtempSync(join(tmpdir(), "aa-import-out-"));
  try {
    mkdirSync(join(repo, "skills", "demo"), { recursive: true });
    writeFileSync(
      join(repo, "LICENSE"),
      "MIT License\n\nPermission is hereby granted, free of charge",
      "utf8",
    );
    writeFileSync(join(repo, "skills", "demo", "SKILL.md"), SKILL, "utf8");
    writeFileSync(join(repo, "AGENTS.md"), "# Team rules\n", "utf8");

    execFileSync("git", ["init", "-q"], { cwd: repo });
    execFileSync("git", ["add", "."], { cwd: repo });
    execFileSync(
      "git",
      ["-c", "user.email=test@example.com", "-c", "user.name=Test", "commit", "-qm", "init"],
      { cwd: repo },
    );

    const result = importRepo({
      source: repo,
      allowLocal: true,
      out,
      inventory: join(out, "missing-inventory.json"),
    });

    assert.equal(result.candidates.length, 2);
    assert.equal(result.commit.length, 40);
    assert.equal(result.license.id, "MIT");
    assert.ok(existsSync(join(out, "proposal.md")));
    assert.ok(existsSync(join(out, "manifest.json")));
    assert.ok(existsSync(join(out, "candidates", "skills", "demo", "SKILL.md")));

    const proposal = readFileSync(join(out, "proposal.md"), "utf8");
    assert.match(proposal, /did not install anything/i);
    assert.match(proposal, /Commit/);
    const manifest = readFileSync(join(out, "manifest.json"), "utf8");
    assert.throws(() => importRepo({ source: repo, allowLocal: true, out }), /choose a fresh --out/);
    assert.equal(readFileSync(join(out, "manifest.json"), "utf8"), manifest);
  } finally {
    rmSync(repo, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  }
});

test("rejects --subdir traversal outside the cloned repository", () => {
  const repo = mkdtempSync(join(tmpdir(), "aa-import-traversal-"));
  const outside = mkdtempSync(join(tmpdir(), "aa-import-outside-"));
  const out = mkdtempSync(join(tmpdir(), "aa-import-out-"));
  try {
    mkdirSync(join(repo, "skills", "demo"), { recursive: true });
    writeFileSync(join(repo, "skills", "demo", "SKILL.md"), SKILL, "utf8");
    writeFileSync(join(outside, "SKILL.md"), SKILL, "utf8");

    let hasSymlink = false;
    try {
      symlinkSync(outside, join(repo, "escape-link"), "dir");
      hasSymlink = true;
    } catch {
      // Ignore if symlink creation is disallowed by OS policy.
    }

    execFileSync("git", ["init", "-q"], { cwd: repo });
    execFileSync("git", ["-c", "core.symlinks=true", "add", "."], { cwd: repo });
    if (!hasSymlink) {
      const linkBlob = execFileSync("git", ["hash-object", "-w", "--stdin"], {
        cwd: repo,
        input: outside,
        encoding: "utf8",
      }).trim();
      execFileSync(
        "git",
        ["update-index", "--add", "--cacheinfo", `120000,${linkBlob},escape-link`],
        { cwd: repo },
      );
      hasSymlink = true;
    }
    execFileSync(
      "git",
      ["-c", "user.email=test@example.com", "-c", "user.name=Test", "commit", "-qm", "init"],
      { cwd: repo },
    );

    assert.throws(
      () =>
        importRepo({
          source: repo,
          allowLocal: true,
          subdir: "../outside",
          out,
        }),
      /--subdir points outside the cloned repository/,
    );

    if (hasSymlink) {
      assert.throws(
        () =>
          importRepo({
            source: repo,
            allowLocal: true,
            subdir: "escape-link",
            out,
          }),
        /--subdir (?:points outside the cloned repository|does not exist)/,
      );
    }
  } finally {
    rmSync(repo, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  }
});
