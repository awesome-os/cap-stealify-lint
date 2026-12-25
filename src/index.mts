/**
 * @file src/index.mts
 * @description Public library exports for `@awesome-os/cap-stealify-lint`.
 */
export { STEALIFY_RULES, type StealifyRule, type StealifyRuleSeverity } from "./rules.mts";
export {
  DEFAULT_EXTENSIONS,
  DEFAULT_IGNORE_DIRS,
  lintDirectory,
  lintSource,
  type LintDiagnostic,
  type LintDirectoryOptions,
  type LintDirectoryResult,
} from "./linter.mts";
export { runCli, type CliResult } from "./cli.mts";
