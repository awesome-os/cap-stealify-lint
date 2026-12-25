/**
 * @file src/cli.mts
 * @description CLI entrypoint: `node src/cli.mts <file-or-dir> [--json]`
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { lintDirectory, lintSource, type LintDiagnostic } from "./linter.mts";

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export function runCli(argv: readonly string[]): CliResult {
  let jsonOutput = false;
  let targetArg: string | undefined;

  for (const arg of argv) {
    if (arg === "--json") {
      jsonOutput = true;
    } else if (arg === "--help" || arg === "-h") {
      return {
        exitCode: 0,
        stdout: "Usage: node src/cli.mts <file-or-dir> [--json]\n",
        stderr: "",
      };
    } else if (arg.startsWith("-")) {
      return {
        exitCode: 2,
        stdout: "",
        stderr: `Unknown option: ${arg}\nUsage: node src/cli.mts <file-or-dir> [--json]\n`,
      };
    } else if (targetArg === undefined) {
      targetArg = arg;
    } else {
      return {
        exitCode: 2,
        stdout: "",
        stderr: `Unexpected extra argument: ${arg}\nUsage: node src/cli.mts <file-or-dir> [--json]\n`,
      };
    }
  }

  if (targetArg === undefined) {
    return {
      exitCode: 2,
      stdout: "",
      stderr: "Usage: node src/cli.mts <file-or-dir> [--json]\n",
    };
  }

  const resolvedTarget = resolve(targetArg);
  if (!existsSync(resolvedTarget)) {
    return {
      exitCode: 2,
      stdout: "",
      stderr: `Target not found: ${resolvedTarget}\n`,
    };
  }

  const stat = statSync(resolvedTarget);
  let diagnostics: LintDiagnostic[];
  let filesScanned: number;
  let errorCount: number;
  let warningCount: number;

  if (stat.isDirectory()) {
    const result = lintDirectory(resolvedTarget);
    diagnostics = result.diagnostics;
    filesScanned = result.filesScanned;
    errorCount = result.errorCount;
    warningCount = result.warningCount;
  } else {
    const content = readFileSync(resolvedTarget, "utf8");
    diagnostics = lintSource(content, resolvedTarget);
    filesScanned = 1;
    errorCount = diagnostics.filter((d) => d.severity === "error").length;
    warningCount = diagnostics.length - errorCount;
  }

  const exitCode = errorCount > 0 ? 1 : 0;

  if (jsonOutput) {
    const payload = {
      target: resolvedTarget,
      filesScanned,
      errorCount,
      warningCount,
      diagnostics,
    };
    return {
      exitCode,
      stdout: `${JSON.stringify(payload, null, 2)}\n`,
      stderr: "",
    };
  }

  const lines: string[] = [];
  for (const diag of diagnostics) {
    const location = `${diag.filePath ?? targetArg}:${diag.line}:${diag.column}`;
    lines.push(`${location} [${diag.severity}] ${diag.ruleId}: ${diag.message}`);
    if (diag.snippet.length > 0) {
      lines.push(`  ${diag.snippet}`);
    }
  }
  lines.push(
    `Scanned ${filesScanned} file(s): ${errorCount} error(s), ${warningCount} warning(s).`,
  );

  return {
    exitCode,
    stdout: `${lines.join("\n")}\n`,
    stderr: "",
  };
}

const isDirectExecution =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  const result = runCli(process.argv.slice(2));
  if (result.stdout.length > 0) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr.length > 0) {
    process.stderr.write(result.stderr);
  }
  process.exitCode = result.exitCode;
}
