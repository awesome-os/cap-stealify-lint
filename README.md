# `@awesome-os/cap-stealify-lint`

Zero-dependency CLI and library enforcing the 6 Stealify lint rules defined in `awesome-os/.stealify-rules/` (Gap #6 from `awesome-os#105`).

## Rules Enforced

| Rule ID | Severity | Source Pack | Pattern |
| --- | --- | --- | --- |
| `SEC001_NO_EVAL` | `error` | `01-post-neumann-security.json` | `eval(` |
| `SEC002_NO_MATH_RANDOM` | `warn` | `01-post-neumann-security.json` | `Math.random()` |
| `SEC003_NO_RAW_HTTP` | `warn` | `01-post-neumann-security.json` | `/http:\/\/(?!localhost\|127\.0\.0\.1)/g` |
| `MEM001_NO_RAW_LOCALSTORAGE` | `error` | `02-memory-kernel.json` | `localStorage.` |
| `MEM002_NO_BLOCKING_FS` | `warn` | `02-memory-kernel.json` | `fs.readFileSync(` |
| `LANG001_RAW_PROMISE_LEAK` | `warn` | `03-lifecycle-primitives.json` | `/new\s+Promise\s*\(\s*\(\s*resolve\s*,\s*reject\s*\)\s*=>/g` |

## Usage

### CLI

```bash
node src/cli.mts <file-or-dir>
node src/cli.mts <file-or-dir> --json
```

Exit codes:
- `0` — No `error`-level diagnostics (warnings may still be reported).
- `1` — One or more `error`-level diagnostics found.
- `2` — Invalid arguments or target path not found.

### Library

```ts
import { lintSource, lintDirectory, STEALIFY_RULES } from "@awesome-os/cap-stealify-lint";

const diagnostics = lintSource(code, "example.stealify");
const summary = lintDirectory("./src");
```

### Capability Entrypoint

Exports `capabilityManifest` and `createStealifyLintCapability()` for `io.github.awesome-os.cap-stealify-lint` (`zone: "toolchain"`, `plane: "core"`, `specialize: false`).

## Scope & Limitations

- Pattern matching is literal substring / regular expression matching verbatim from `.stealify-rules/*.json`. It does **not** perform full AST parsing, so matches inside comments or string literals are also reported.
- Default directory scanning covers `.stealify`, `.js`, `.mjs`, `.cjs`, `.ts`, `.mts`, `.cts`, `.jsx`, and `.tsx` files while skipping `.git`, `.awesome-oci`, `node_modules`, and `dist`. Passing a single file to the CLI lints it regardless of extension.
- Rule `fix` suggestions are attached to diagnostics as metadata; automatic in-place rewriting is not implemented yet.
- Runtime requires Node.js >= 24 (native TypeScript type stripping for `.mts` files, zero external dependencies).

## Testing

```bash
npm test
```
