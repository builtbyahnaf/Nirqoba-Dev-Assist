# Architecture & Technology Stack

## 1. Selected Technology Stack

| Layer | Selection | Justification |
| --- | --- | --- |
| **Language** | JavaScript (CommonJS, `'use strict'`), Node.js `>= 20` | Zero transpilation/build latency, minimal memory overhead, direct execution in VS Code Extension Host and future Node-based NCA CLI. |
| **Editor Integration** | VS Code Extension API (`vscode` `^1.85.0`) | Direct in-process registration of commands, document listeners, and future language providers without IPC overhead. |
| **Language Server (LSP)** | Not used | Avoids separate server process, IPC serialization cost, and `vscode-languageclient` dependencies. In-process JS modules keep parse latency in the low milliseconds. |
| **Parser / Tokenizer** | Custom zero-dependency JS (future milestone) | Full control over Nirqoba `0.996-prerelease` grammar, HMMM/CDMM constructs, and error recovery with zero external runtime dependencies. |
| **Testing** | Node.js built-in `node:test` + `node:assert/strict` | Zero test-framework dependencies, fast offline execution, supports separate `tests/` and `regr_tests/` suites. |
| **Packaging** | `@vscode/vsce` (devDependency only) | Standard `.vsix` packaging with `--no-dependencies`; no runtime bundler required for pure CommonJS. |
| **Offline Boundary** | Zero runtime `dependencies` | Enforced by automated tests checking `package.json` and `src/` for network, process, or LSP imports. |

## 2. Standalone Extension Decision

Investigation of the workspace ecosystem revealed an existing sibling extension, `nirqoba-syntax-highlighter` (`v0.3.0`), which provides TextMate highlighting, snippets, document outline, and basic completion/hover.

**NDA (`nirqoba-dev-assist`) is initialized as a standalone extension** rather than merging into `nirqoba-syntax-highlighter` because:

1. NDA targets deeper static analysis (syntax diagnostics, convention rules, HMMM/CDMM-aware analysis, performance recommendations, quick fixes) and a shared core with the future NCA CLI.
2. Keeping NDA separate avoids coupling lightweight editor highlighting with heavier analysis milestones.
3. NDA registers the `.nrqba` extension and `nirqoba` language ID so it works standalone, while using the `nirqobaDevAssist.*` command namespace to coexist cleanly if `nirqoba-syntax-highlighter` is also installed.

## 3. Module Boundaries

```text
src/
├── extension.js            # VS Code lifecycle (activate / deactivate) and command wiring
└── core/
    └── extensionInfo.js    # Pure-JS metadata & status formatting (zero vscode imports)
```

### Core Rule: Editor vs. Analysis Separation

- `src/extension.js` (and future VS Code provider adapters) owns all `vscode` API calls.
- `src/core/` (and future `src/language/`, `src/diagnostics/`, `src/utils/`) must **never** import `vscode`. This guarantees that the future NCA CLI can `require()` the exact same analysis core directly.

## 4. Extension Lifecycle (Milestone 1)

1. VS Code activates NDA on `onLanguage:nirqoba` (opening a `.nrqba` file) or `onCommand:nirqobaDevAssist.status`.
2. `activate(context)` records activation state, creates a `Nirqoba Dev Assist` output channel, registers `nirqobaDevAssist.status`, and logs activation confirmation (showing an unobtrusive status bar message or info message on command invocation).
3. `deactivate()` cleans up disposables and resets internal state.
