/** Read committed blobs without a checkout, filters, hooks, archive attributes or symlinks. */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const GIT_CONFIG_ARGS = [
  "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false",
  "-c", "submodule.recurse=false",
];

export function runGit(args, options = {}) {
  const env = { ...process.env };
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR",
    "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"]) delete env[key];
  return execFileSync("git", [...GIT_CONFIG_ARGS, ...args], {
    stdio: ["pipe", "pipe", "pipe"], timeout: 60000, maxBuffer: 8 * 1024 * 1024,
    ...options, env: { ...env, GIT_NO_REPLACE_OBJECTS: "1", GIT_TERMINAL_PROMPT: "0" },
  });
}

export function safeSnapshotPath(root, path) {
  const parts = path.split("/");
  if (isAbsolute(path) || parts.some((part) => !part || part === "." || part === ".." ||
    /^\.git$/i.test(part) || /[\\\x00-\x1f<>:"|?*\uFFFD]/.test(part) || /[. ]$/.test(part) ||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) return null;
  const dest = resolve(root, ...parts);
  const within = relative(root, dest);
  return !isAbsolute(within) && within !== ".." && !within.startsWith(`..${sep}`) ? dest : null;
}

export function materializeSnapshot(gitDir, commit, root, {
  maxFiles = 10000, maxFileBytes = 32 * 1024 * 1024,
  maxTotalBytes = 128 * 1024 * 1024, maxDepth = 32,
} = {}) {
  const listing = runGit(["--git-dir", gitDir, "ls-tree", "-r", "-z", "-l", commit], { encoding: "utf8" });
  const selected = [];
  const skipped = [];
  const executablePaths = [];
  let total = 0;
  for (const entry of listing.split("\0").filter(Boolean)) {
    const match = /^(\d+) (\w+) ([a-f0-9]+) +([\d-]+)\t([\s\S]*)$/.exec(entry);
    if (!match) throw new Error("Invalid Git tree listing");
    const [, mode, type, oid, sizeText, path] = match;
    const size = Number(sizeText);
    executablePaths.push({ path, mode, size });
    const dest = safeSnapshotPath(root, path);
    let reason;
    if (!dest) reason = "unsafe or non-portable path";
    else if (type !== "blob" || !/^100(?:644|755)$/.test(mode)) reason = "symlink or submodule not materialized";
    else if (path.split("/").length > maxDepth) reason = "snapshot depth limit";
    else if (selected.length >= maxFiles) reason = "snapshot file limit";
    else if (size > maxFileBytes) reason = "snapshot file byte limit";
    else if (total + size > maxTotalBytes) reason = "snapshot total byte limit";
    if (reason) { skipped.push({ path, reason }); continue; }
    total += size;
    selected.push({ path, dest, oid, size });
  }
  mkdirSync(root, { recursive: true });
  if (selected.length) {
    const blobs = runGit(["--git-dir", gitDir, "cat-file", "--batch"], {
      input: selected.map((file) => file.oid).join("\n") + "\n",
      maxBuffer: total + selected.length * 128 + 1024,
    });
    let offset = 0;
    for (const file of selected) {
      const end = blobs.indexOf(10, offset);
      const header = blobs.subarray(offset, end).toString("ascii");
      if (end < 0 || header !== `${file.oid} blob ${file.size}`) throw new Error("Unexpected Git blob response");
      offset = end + 1;
      if (offset + file.size >= blobs.length || blobs[offset + file.size] !== 10) throw new Error("Truncated Git blob response");
      mkdirSync(dirname(file.dest), { recursive: true });
      writeFileSync(file.dest, blobs.subarray(offset, offset + file.size), { flag: "wx" });
      offset += file.size + 1;
    }
    if (offset !== blobs.length) throw new Error("Unexpected trailing Git blob data");
  }
  return { skipped, entries: executablePaths };
}
