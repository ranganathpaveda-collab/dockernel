import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

const REAL_HOOK_SCRIPT = path.resolve("scripts/pre-commit-docs.mjs");

function createTempRepo() {
  const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "techwrittech-hook-test-"));
  const binDir = path.join(repoDir, ".mock-bin");
  const scriptsDir = path.join(repoDir, "scripts");
  const docsDir = path.join(repoDir, "docs");

  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(scriptsDir, { recursive: true });
  fs.mkdirSync(docsDir, { recursive: true });

  execFileSync("git", ["init"], { cwd: repoDir, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "ci@techwrittech.com"], { cwd: repoDir });
  execFileSync("git", ["config", "user.name", "TechWritTech CI"], { cwd: repoDir });

  // Copy the real pre-commit runner into the temp repo
  fs.copyFileSync(REAL_HOOK_SCRIPT, path.join(scriptsDir, "pre-commit-docs.mjs"));

  // Stub scripts/score-docs.mjs to record arguments, write the JSON report, and enforce --min-score
  const stubScorer = `
import fs from "node:fs";

const args = process.argv.slice(2);
const minScoreIdx = args.indexOf("--min-score");
const jsonIdx = args.indexOf("--json");
const mdIdx = args.indexOf("--markdown");
const minScore = minScoreIdx !== -1 ? Number(args[minScoreIdx + 1]) : 75;
const jsonPath = jsonIdx !== -1 ? args[jsonIdx + 1] : null;
const mdPath = mdIdx !== -1 ? args[mdIdx + 1] : null;
const files = args.filter((_, i) =>
  i !== minScoreIdx && i !== minScoreIdx + 1 &&
  i !== jsonIdx && i !== jsonIdx + 1 &&
  i !== mdIdx && i !== mdIdx + 1
);

fs.writeFileSync(".scorer-invoked.json", JSON.stringify({ minScore, jsonPath, mdPath, files }));

if (jsonPath) {
  fs.writeFileSync(jsonPath, JSON.stringify({ files, minScore }));
}
if (mdPath) {
  fs.writeFileSync(mdPath, "# Stub Summary\\n");
}

const hasLowScore = files.some((f) => fs.readFileSync(f, "utf8").includes("FORCE_LOW_SCORE"));
if (hasLowScore) {
  console.error("Score 60 is below minimum threshold " + minScore);
  process.exit(1);
}
process.exit(0);
`;
  fs.writeFileSync(path.join(scriptsDir, "score-docs.mjs"), stubScorer, "utf8");

  // Create cross-platform mock vale executable so PATH lookup succeeds deterministically
  const mockValeJs = path.join(binDir, "vale.cjs");
  fs.writeFileSync(
    mockValeJs,
    `#!/usr/bin/env node
const fs = require("node:fs");
fs.writeFileSync(".vale-invoked.json", JSON.stringify(process.argv.slice(2)));
process.exit(0);
`,
    { mode: 0o755 }
  );

  if (process.platform === "win32") {
    fs.writeFileSync(
      path.join(binDir, "vale.cmd"),
      `@echo off\r\n"${process.execPath}" "${mockValeJs}" %*\r\n`
    );
  } else {
    fs.writeFileSync(
      path.join(binDir, "vale"),
      `#!/usr/bin/env sh\nexec "${process.execPath}" "${mockValeJs}" "$@"\n`,
      { mode: 0o755 }
    );
  }

  return { repoDir, binDir };
}

function runHook(repoDir, binDir, extraEnv = {}) {
  const pathSep = process.platform === "win32" ? ";" : ":";
  return spawnSync(process.execPath, ["scripts/pre-commit-docs.mjs"], {
    cwd: repoDir,
    encoding: "utf8",
    env: {
      ...process.env,
      ...extraEnv,
      PATH: `${binDir}${pathSep}${process.env.PATH || ""}`,
    },
  });
}

test("skips scorer and Vale when no .md or .mdx files are staged", (t) => {
  const { repoDir, binDir } = createTempRepo();
  t.after(() => fs.rmSync(repoDir, { recursive: true, force: true }));

  fs.writeFileSync(path.join(repoDir, "index.js"), "console.log('ok');\n");
  execFileSync("git", ["add", "index.js"], { cwd: repoDir });

  const res = runHook(repoDir, binDir);
  assert.equal(res.status, 0);
  assert.equal(fs.existsSync(path.join(repoDir, ".scorer-invoked.json")), false);
  assert.equal(fs.existsSync(path.join(repoDir, ".vale-invoked.json")), false);
});

test("filters only staged .md/.mdx files, passes threshold, and removes temp report", (t) => {
  const { repoDir, binDir } = createTempRepo();
  t.after(() => fs.rmSync(repoDir, { recursive: true, force: true }));

  fs.writeFileSync(path.join(repoDir, "app.js"), "export const x = 1;\n");
  fs.writeFileSync(path.join(repoDir, "docs/01-overview.mdx"), "# Architecture Overview\nClean active prose.\n");
  fs.writeFileSync(path.join(repoDir, "docs/unstaged.mdx"), "# Unstaged Guide\nFORCE_LOW_SCORE\n");

  execFileSync("git", ["add", "app.js", "docs/01-overview.mdx"], { cwd: repoDir });

  const res = runHook(repoDir, binDir, { DOCS_MIN_SCORE: "80" });
  assert.equal(res.status, 0, res.stderr);

  const scorerCall = JSON.parse(
    fs.readFileSync(path.join(repoDir, ".scorer-invoked.json"), "utf8")
  );
  assert.deepEqual(scorerCall.files, ["docs/01-overview.mdx"]);
  assert.equal(scorerCall.minScore, 80);

  const valeCall = JSON.parse(
    fs.readFileSync(path.join(repoDir, ".vale-invoked.json"), "utf8")
  );
  assert.deepEqual(valeCall, ["--minAlertLevel=error", "docs/01-overview.mdx"]);

  // Verify the temporary score report created in os.tmpdir() was deleted
  assert.ok(scorerCall.jsonPath, "expected --json temp path to be passed");
  assert.equal(fs.existsSync(scorerCall.jsonPath), false, "temp report file should be cleaned up");
});

test("exits non-zero and still cleans up temp file when a staged guide scores below threshold", (t) => {
  const { repoDir, binDir } = createTempRepo();
  t.after(() => fs.rmSync(repoDir, { recursive: true, force: true }));

  fs.writeFileSync(
    path.join(repoDir, "docs/04-installation-guide.mdx"),
    "# Broken Guide\nFORCE_LOW_SCORE\n"
  );
  execFileSync("git", ["add", "docs/04-installation-guide.mdx"], { cwd: repoDir });

  const res = runHook(repoDir, binDir, { DOCS_MIN_SCORE: "75" });
  assert.equal(res.status, 1);
  assert.match(res.stderr, /below minimum threshold 75/);

  const scorerCall = JSON.parse(
    fs.readFileSync(path.join(repoDir, ".scorer-invoked.json"), "utf8")
  );
  assert.equal(
    fs.existsSync(scorerCall.jsonPath),
    false,
    "temp report file must be removed even when scorer exits non-zero"
  );
});
