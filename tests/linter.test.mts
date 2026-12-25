import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  lintDirectory,
  lintSource,
  STEALIFY_RULES,
} from "../src/index.mts";
import { capabilityManifest, createStealifyLintCapability } from "../src/capability.mts";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const cliPath = join(repoRoot, "src", "cli.mts");

function withTempDir(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "cap-stealify-lint-"));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("STEALIFY_RULES", () => {
  it("contains all 6 verbatim rule IDs from .stealify-rules", () => {
    assert.equal(STEALIFY_RULES.length, 6);
    assert.deepEqual(
      STEALIFY_RULES.map((r) => r.id),
      [
        "SEC001_NO_EVAL",
        "SEC002_NO_MATH_RANDOM",
        "SEC003_NO_RAW_HTTP",
        "MEM001_NO_RAW_LOCALSTORAGE",
        "MEM002_NO_BLOCKING_FS",
        "LANG001_RAW_PROMISE_LEAK",
      ],
    );

    const byId = new Map(STEALIFY_RULES.map((r) => [r.id, r]));
    assert.equal(byId.get("SEC001_NO_EVAL")?.severity, "error");
    assert.equal(byId.get("SEC001_NO_EVAL")?.pattern, "eval(");
    assert.equal(byId.get("SEC002_NO_MATH_RANDOM")?.severity, "warn");
    assert.equal(byId.get("SEC002_NO_MATH_RANDOM")?.pattern, "Math.random()");
    assert.equal(byId.get("SEC003_NO_RAW_HTTP")?.severity, "warn");
    assert.equal(
      byId.get("SEC003_NO_RAW_HTTP")?.pattern,
      "/http:\\/\\/(?!localhost|127\\.0\\.0\\.1)/g",
    );
    assert.equal(byId.get("MEM001_NO_RAW_LOCALSTORAGE")?.severity, "error");
    assert.equal(byId.get("MEM001_NO_RAW_LOCALSTORAGE")?.pattern, "localStorage.");
    assert.equal(byId.get("MEM002_NO_BLOCKING_FS")?.severity, "warn");
    assert.equal(byId.get("MEM002_NO_BLOCKING_FS")?.pattern, "fs.readFileSync(");
    assert.equal(byId.get("LANG001_RAW_PROMISE_LEAK")?.severity, "warn");
    assert.equal(
      byId.get("LANG001_RAW_PROMISE_LEAK")?.pattern,
      "/new\\s+Promise\\s*\\(\\s*\\(\\s*resolve\\s*,\\s*reject\\s*\\)\\s*=>/g",
    );
  });
});

describe("lintSource rule coverage", () => {
  it("SEC001_NO_EVAL catches eval( and passes clean code", () => {
    const bad = "const x = 1;\n  const y = eval('2 + 2');\n";
    const diags = lintSource(bad, "bad.stealify");
    assert.equal(diags.length, 1);
    assert.equal(diags[0].ruleId, "SEC001_NO_EVAL");
    assert.equal(diags[0].severity, "error");
    assert.equal(diags[0].line, 2);
    assert.equal(diags[0].column, 13);
    assert.equal(diags[0].snippet, "const y = eval('2 + 2');");
    assert.equal(diags[0].filePath, "bad.stealify");

    const clean = "const x = evaluateExpression('2 + 2');\n";
    assert.deepEqual(lintSource(clean, "clean.stealify"), []);
  });

  it("SEC002_NO_MATH_RANDOM catches Math.random() and passes clean code", () => {
    const bad = "const nonce = Math.random();\n";
    const diags = lintSource(bad, "rng.stealify");
    assert.equal(diags.length, 1);
    assert.equal(diags[0].ruleId, "SEC002_NO_MATH_RANDOM");
    assert.equal(diags[0].severity, "warn");
    assert.equal(diags[0].line, 1);
    assert.equal(diags[0].column, 15);
    assert.equal(diags[0].snippet, "const nonce = Math.random();");

    const clean =
      "const nonce = crypto.getRandomValues(new Uint32Array(1))[0] / 0xFFFFFFFF;\n";
    assert.deepEqual(lintSource(clean, "rng-clean.stealify"), []);
  });

  it("SEC003_NO_RAW_HTTP catches plaintext http:// but allows localhost, 127.0.0.1, and https://", () => {
    const bad = [
      "const a = 'http://example.com/api';",
      "const b = 'http://10.0.0.5:8080/health';",
    ].join("\n");
    const diags = lintSource(bad, "net.stealify");
    assert.equal(diags.length, 2);
    assert.equal(diags[0].ruleId, "SEC003_NO_RAW_HTTP");
    assert.equal(diags[0].severity, "warn");
    assert.equal(diags[0].line, 1);
    assert.equal(diags[1].ruleId, "SEC003_NO_RAW_HTTP");
    assert.equal(diags[1].line, 2);

    const clean = [
      "const local = 'http://localhost:3000';",
      "const loopback = 'http://127.0.0.1:8080';",
      "const tls = 'https://example.com/api';",
      "const mesh = 'b8g-mesh://peer-1/stream';",
    ].join("\n");
    assert.deepEqual(lintSource(clean, "net-clean.stealify"), []);
  });

  it("MEM001_NO_RAW_LOCALSTORAGE catches localStorage. and passes arenaStore", () => {
    const bad = "localStorage.setItem('k', 'v');\n";
    const diags = lintSource(bad, "mem.stealify");
    assert.equal(diags.length, 1);
    assert.equal(diags[0].ruleId, "MEM001_NO_RAW_LOCALSTORAGE");
    assert.equal(diags[0].severity, "error");
    assert.equal(diags[0].line, 1);
    assert.equal(diags[0].column, 1);

    const clean = "arenaStore.setItem('k', 'v');\n";
    assert.deepEqual(lintSource(clean, "mem-clean.stealify"), []);
  });

  it("MEM002_NO_BLOCKING_FS catches fs.readFileSync( and passes async vfs", () => {
    const bad = "const raw = fs.readFileSync('pack.b8p');\n";
    const diags = lintSource(bad, "vfs.stealify");
    assert.equal(diags.length, 1);
    assert.equal(diags[0].ruleId, "MEM002_NO_BLOCKING_FS");
    assert.equal(diags[0].severity, "warn");
    assert.equal(diags[0].line, 1);
    assert.equal(diags[0].column, 13);

    const clean = "const raw = await asyncVfs.readFile('pack.b8p');\n";
    assert.deepEqual(lintSource(clean, "vfs-clean.stealify"), []);
  });

  it("LANG001_RAW_PROMISE_LEAK catches raw Promise constructor and passes clean async", () => {
    const bad = "export const p = new Promise((resolve, reject) => { resolve(1); });\n";
    const diags = lintSource(bad, "life.stealify");
    assert.equal(diags.length, 1);
    assert.equal(diags[0].ruleId, "LANG001_RAW_PROMISE_LEAK");
    assert.equal(diags[0].severity, "warn");
    assert.equal(diags[0].line, 1);
    assert.equal(diags[0].column, 18);

    const clean = "export const p = Promise.resolve(1);\n";
    assert.deepEqual(lintSource(clean, "life-clean.stealify"), []);
  });

  it("reports multiple diagnostics sorted by line and column", () => {
    const mixed = [
      "const r = Math.random();",
      "const a = eval('1'); localStorage.getItem('x');",
    ].join("\n");
    const diags = lintSource(mixed, "mixed.stealify");
    assert.equal(diags.length, 3);
    assert.deepEqual(
      diags.map((d) => [d.ruleId, d.line, d.column]),
      [
        ["SEC002_NO_MATH_RANDOM", 1, 11],
        ["SEC001_NO_EVAL", 2, 11],
        ["MEM001_NO_RAW_LOCALSTORAGE", 2, 22],
      ],
    );
  });
});

describe("lintDirectory", () => {
  it("recursively scans matching source files and skips ignored directories", () => {
    withTempDir((dir) => {
      mkdirSync(join(dir, "sub"), { recursive: true });
      mkdirSync(join(dir, "node_modules", "pkg"), { recursive: true });
      mkdirSync(join(dir, ".git"), { recursive: true });

      writeFileSync(join(dir, "clean.stealify"), "export const ok = 42;\n");
      writeFileSync(join(dir, "sub", "bad.mts"), "eval('boom');\nMath.random();\n");
      writeFileSync(join(dir, "notes.txt"), "eval('ignored by extension');\n");
      writeFileSync(join(dir, "node_modules", "pkg", "index.js"), "eval('ignored dir');\n");
      writeFileSync(join(dir, ".git", "hook.js"), "localStorage.clear();\n");

      const result = lintDirectory(dir);
      assert.equal(result.filesScanned, 2);
      assert.equal(result.errorCount, 1);
      assert.equal(result.warningCount, 1);
      assert.deepEqual(
        result.diagnostics.map((d) => d.ruleId),
        ["SEC001_NO_EVAL", "SEC002_NO_MATH_RANDOM"],
      );
    });
  });
});

describe("CLI", () => {
  it("exits 0 on clean file and 0 on warn-only file", () => {
    withTempDir((dir) => {
      const cleanFile = join(dir, "clean.stealify");
      const warnFile = join(dir, "warn.stealify");
      writeFileSync(cleanFile, "export const value = 'https://example.com';\n");
      writeFileSync(warnFile, "const r = Math.random();\n");

      const cleanRun = spawnSync(process.execPath, [cliPath, cleanFile], { encoding: "utf8" });
      assert.equal(cleanRun.status, 0);
      assert.match(cleanRun.stdout, /Scanned 1 file\(s\): 0 error\(s\), 0 warning\(s\)\./);

      const warnRun = spawnSync(process.execPath, [cliPath, warnFile, "--json"], {
        encoding: "utf8",
      });
      assert.equal(warnRun.status, 0);
      const parsed = JSON.parse(warnRun.stdout);
      assert.equal(parsed.filesScanned, 1);
      assert.equal(parsed.errorCount, 0);
      assert.equal(parsed.warningCount, 1);
      assert.equal(parsed.diagnostics[0].ruleId, "SEC002_NO_MATH_RANDOM");
    });
  });

  it("exits 1 on error violations for both file and directory targets", () => {
    withTempDir((dir) => {
      const errFile = join(dir, "bad.stealify");
      writeFileSync(errFile, "localStorage.setItem('a', 'b');\n");

      const fileRun = spawnSync(process.execPath, [cliPath, errFile], { encoding: "utf8" });
      assert.equal(fileRun.status, 1);
      assert.match(fileRun.stdout, /MEM001_NO_RAW_LOCALSTORAGE/);

      const dirRun = spawnSync(process.execPath, [cliPath, dir, "--json"], { encoding: "utf8" });
      assert.equal(dirRun.status, 1);
      const parsed = JSON.parse(dirRun.stdout);
      assert.equal(parsed.errorCount, 1);
      assert.equal(parsed.diagnostics[0].ruleId, "MEM001_NO_RAW_LOCALSTORAGE");
    });
  });

  it("exits 2 on missing argument or nonexistent path", () => {
    const noArgRun = spawnSync(process.execPath, [cliPath], { encoding: "utf8" });
    assert.equal(noArgRun.status, 2);

    const missingRun = spawnSync(process.execPath, [cliPath, join(repoRoot, "does-not-exist")], {
      encoding: "utf8",
    });
    assert.equal(missingRun.status, 2);
  });
});

describe("capability entrypoint", () => {
  it("exposes expected manifest metadata and callable providers", () => {
    assert.equal(capabilityManifest.id, "io.github.awesome-os.cap-stealify-lint");
    assert.equal(capabilityManifest.zone, "toolchain");
    assert.equal(capabilityManifest.plane, "core");
    assert.equal(capabilityManifest.specialize, false);

    const cap = createStealifyLintCapability();
    assert.equal(cap["lint.getRules"]().length, 6);
    assert.equal(cap["lint.source"]("eval('x')").length, 1);
  });
});
