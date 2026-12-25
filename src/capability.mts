/**
 * @file src/capability.mts
 * @description Native Capability entrypoint (`io.github.awesome-os.cap-stealify-lint`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lintDirectory, lintSource, STEALIFY_RULES, type LintDirectoryOptions, type StealifyRule } from "./index.mts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const capabilityManifest = JSON.parse(
  readFileSync(join(root, "manifest.json"), "utf8"),
) as Record<string, unknown>;

export function createStealifyLintCapability() {
  return {
    "lint.getRules": () => STEALIFY_RULES,
    "lint.source": (source: string, filePath?: string, rules?: readonly StealifyRule[]) =>
      lintSource(source, filePath, rules),
    "lint.directory": (dirPath: string, options?: LintDirectoryOptions) =>
      lintDirectory(dirPath, options),
  };
}
