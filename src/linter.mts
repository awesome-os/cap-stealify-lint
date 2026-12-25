/**
 * @file src/linter.mts
 * @description Zero-dependency source and directory linter for Stealify rules.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { STEALIFY_RULES, type StealifyRule, type StealifyRuleSeverity } from "./rules.mts";

export interface LintDiagnostic {
  ruleId: string;
  severity: StealifyRuleSeverity;
  line: number;
  column: number;
  message: string;
  snippet: string;
  filePath?: string;
  fix?: string;
  fixTitle?: string;
}

export interface LintDirectoryOptions {
  rules?: readonly StealifyRule[];
  /** File extensions to scan (with leading dot). Defaults to Stealify + JS/TS sources. */
  extensions?: readonly string[];
  /** Directory names skipped during traversal. */
  ignoreDirs?: readonly string[];
  /** When true, scans every file regardless of extension. */
  includeAllFiles?: boolean;
}

export interface LintDirectoryResult {
  diagnostics: LintDiagnostic[];
  filesScanned: number;
  errorCount: number;
  warningCount: number;
}

export const DEFAULT_EXTENSIONS: readonly string[] = Object.freeze([
  ".stealify",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".mts",
  ".cts",
  ".jsx",
  ".tsx",
]);

export const DEFAULT_IGNORE_DIRS: readonly string[] = Object.freeze([
  ".git",
  ".awesome-oci",
  "node_modules",
  "dist",
]);

const REGEX_LITERAL_RE = /^\/(.+)\/([dgimsuvy]*)$/;

function compilePattern(pattern: string): { kind: "regex"; re: RegExp } | { kind: "literal"; text: string } {
  const match = REGEX_LITERAL_RE.exec(pattern);
  if (match) {
    const body = match[1];
    const rawFlags = match[2];
    const flags = rawFlags.includes("g") ? rawFlags : `${rawFlags}g`;
    return { kind: "regex", re: new RegExp(body, flags) };
  }
  return { kind: "literal", text: pattern };
}

function buildLineStarts(source: string): number[] {
  const starts: number[] = [0];
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) === 10 /* \n */) {
      starts.push(i + 1);
    }
  }
  return starts;
}

function offsetToLineColumn(
  lineStarts: readonly number[],
  offset: number,
): { line: number; column: number; lineStart: number } {
  let low = 0;
  let high = lineStarts.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (lineStarts[mid] <= offset) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const lineIndex = Math.max(0, high);
  const lineStart = lineStarts[lineIndex];
  return {
    line: lineIndex + 1,
    column: offset - lineStart + 1,
    lineStart,
  };
}

function extractLineSnippet(source: string, lineStart: number): string {
  let lineEnd = source.indexOf("\n", lineStart);
  if (lineEnd === -1) {
    lineEnd = source.length;
  }
  if (lineEnd > lineStart && source.charCodeAt(lineEnd - 1) === 13 /* \r */) {
    lineEnd -= 1;
  }
  return source.slice(lineStart, lineEnd).trim();
}

function makeDiagnostic(
  rule: StealifyRule,
  source: string,
  lineStarts: readonly number[],
  offset: number,
  filePath?: string,
): LintDiagnostic {
  const { line, column, lineStart } = offsetToLineColumn(lineStarts, offset);
  const diagnostic: LintDiagnostic = {
    ruleId: rule.id,
    severity: rule.severity,
    line,
    column,
    message: rule.message,
    snippet: extractLineSnippet(source, lineStart),
  };
  if (filePath !== undefined) {
    diagnostic.filePath = filePath;
  }
  if (rule.fix !== undefined) {
    diagnostic.fix = rule.fix;
  }
  if (rule.fixTitle !== undefined) {
    diagnostic.fixTitle = rule.fixTitle;
  }
  return diagnostic;
}

export function lintSource(
  source: string,
  filePath?: string,
  rules: readonly StealifyRule[] = STEALIFY_RULES,
): LintDiagnostic[] {
  const diagnostics: LintDiagnostic[] = [];
  const lineStarts = buildLineStarts(source);

  for (const rule of rules) {
    const compiled = compilePattern(rule.pattern);

    if (compiled.kind === "literal") {
      if (compiled.text.length === 0) continue;
      let index = source.indexOf(compiled.text, 0);
      while (index !== -1) {
        diagnostics.push(makeDiagnostic(rule, source, lineStarts, index, filePath));
        index = source.indexOf(compiled.text, index + compiled.text.length);
      }
    } else {
      compiled.re.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = compiled.re.exec(source)) !== null) {
        diagnostics.push(makeDiagnostic(rule, source, lineStarts, match.index, filePath));
        if (match[0].length === 0) {
          compiled.re.lastIndex += 1;
        }
      }
    }
  }

  diagnostics.sort((a, b) => {
    if (a.line !== b.line) return a.line - b.line;
    if (a.column !== b.column) return a.column - b.column;
    return a.ruleId.localeCompare(b.ruleId);
  });

  return diagnostics;
}

function collectFiles(
  dirPath: string,
  extSet: ReadonlySet<string>,
  ignoreSet: ReadonlySet<string>,
  includeAllFiles: boolean,
  out: string[],
): void {
  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  for (const entry of entries) {
    const fullPath = join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!ignoreSet.has(entry.name)) {
        collectFiles(fullPath, extSet, ignoreSet, includeAllFiles, out);
      }
    } else if (entry.isFile()) {
      if (includeAllFiles || extSet.has(extname(entry.name).toLowerCase())) {
        out.push(fullPath);
      }
    }
  }
}

export function lintDirectory(
  dirPath: string,
  options: LintDirectoryOptions = {},
): LintDirectoryResult {
  const rules = options.rules ?? STEALIFY_RULES;
  const extensions = options.extensions ?? DEFAULT_EXTENSIONS;
  const ignoreDirs = options.ignoreDirs ?? DEFAULT_IGNORE_DIRS;
  const includeAllFiles = options.includeAllFiles ?? false;

  const stat = statSync(dirPath);
  if (!stat.isDirectory()) {
    throw new Error(`Expected directory path: ${dirPath}`);
  }

  const extSet = new Set(extensions.map((ext) => ext.toLowerCase()));
  const ignoreSet = new Set(ignoreDirs);
  const files: string[] = [];
  collectFiles(dirPath, extSet, ignoreSet, includeAllFiles, files);

  const diagnostics: LintDiagnostic[] = [];
  let errorCount = 0;
  let warningCount = 0;

  for (const file of files) {
    const content = readFileSync(file, "utf8");
    const fileDiagnostics = lintSource(content, file, rules);
    for (const diag of fileDiagnostics) {
      diagnostics.push(diag);
      if (diag.severity === "error") {
        errorCount += 1;
      } else {
        warningCount += 1;
      }
    }
  }

  return {
    diagnostics,
    filesScanned: files.length,
    errorCount,
    warningCount,
  };
}
