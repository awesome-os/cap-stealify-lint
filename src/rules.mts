/**
 * @file src/rules.mts
 * @description Verbatim Stealify lint rules derived from `.stealify-rules/*.json`.
 */

export type StealifyRuleSeverity = "error" | "warn";

export interface StealifyRule {
  readonly id: string;
  readonly severity: StealifyRuleSeverity;
  /** Literal substring or `/pattern/flags` regular expression literal string. */
  readonly pattern: string;
  readonly message: string;
  readonly files: readonly string[];
  readonly fix?: string;
  readonly fixTitle?: string;
  /** Source rule pack filename in `.stealify-rules/`. */
  readonly sourcePack: string;
}

export const STEALIFY_RULES: readonly StealifyRule[] = Object.freeze([
  // 01-post-neumann-security.json
  Object.freeze({
    id: "SEC001_NO_EVAL",
    severity: "error",
    pattern: "eval(",
    message:
      "Arbitrary code execution via eval() violates post-Neumann capabilities security and is prohibited.",
    files: Object.freeze(["*.stealify"]),
    fix: "/* BANNED: eval() */",
    fixTitle: "Annotate banned eval",
    sourcePack: "01-post-neumann-security.json",
  }),
  Object.freeze({
    id: "SEC002_NO_MATH_RANDOM",
    severity: "warn",
    pattern: "Math.random()",
    message:
      "Math.random() is cryptographically predictable. Use crypto.getRandomValues() or Web Crypto.",
    files: Object.freeze(["*.stealify"]),
    fix: "crypto.getRandomValues(new Uint32Array(1))[0] / 0xFFFFFFFF",
    fixTitle: "Replace with crypto.getRandomValues",
    sourcePack: "01-post-neumann-security.json",
  }),
  Object.freeze({
    id: "SEC003_NO_RAW_HTTP",
    severity: "warn",
    pattern: "/http:\\/\\/(?!localhost|127\\.0\\.0\\.1)/g",
    message:
      "Plaintext http:// transport detected. Enforce https:// or b8g-mesh:// peer wire encryption.",
    files: Object.freeze(["*.stealify"]),
    sourcePack: "01-post-neumann-security.json",
  }),

  // 02-memory-kernel.json
  Object.freeze({
    id: "MEM001_NO_RAW_LOCALSTORAGE",
    severity: "error",
    pattern: "localStorage.",
    message:
      "Direct localStorage access is prohibited in Stealify microkernels. Allocate from B8gMemoryArena or SabStore.",
    files: Object.freeze(["*.stealify"]),
    fix: "arenaStore.",
    fixTitle: "Use arenaStore",
    sourcePack: "02-memory-kernel.json",
  }),
  Object.freeze({
    id: "MEM002_NO_BLOCKING_FS",
    severity: "warn",
    pattern: "fs.readFileSync(",
    message:
      "fs.readFileSync blocks the microkernel main loop. Use B8gAsyncVfs or pre-indexed .b8p CAS packs.",
    files: Object.freeze(["*.stealify"]),
    sourcePack: "02-memory-kernel.json",
  }),

  // 03-lifecycle-primitives.json
  Object.freeze({
    id: "LANG001_RAW_PROMISE_LEAK",
    severity: "warn",
    pattern: "/new\\s+Promise\\s*\\(\\s*\\(\\s*resolve\\s*,\\s*reject\\s*\\)\\s*=>/g",
    message:
      "Raw deferred Promise leak. Prefer Stealify @isolate worker dispatch or B8gTask with cancellation token.",
    files: Object.freeze(["*.stealify"]),
    sourcePack: "03-lifecycle-primitives.json",
  }),
]);
