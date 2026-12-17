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
├── index.js                # Public CommonJS entry point (Shared Nirqoba Analysis Core)
├── extension.js            # VS Code lifecycle (activate / deactivate) and provider wiring
├── diagnosticProvider.js   # VS Code DiagnosticCollection & debounced document listeners
├── codeActionProvider.js   # VS Code CodeActionProvider (QuickFix & SourceFixAll)
├── hoverProvider.js        # VS Code HoverProvider for NDA diagnostic explanations
├── core/
│   ├── extensionInfo.js    # Pure-JS metadata & status formatting (zero vscode imports)
│   └── analysisCore.js     # Unified versioned analysis API (analyzeFile, schemaVersion=1)
├── language/
│   ├── index.js            # Public language API (tokenize, parse, analyzeSource)
│   ├── tokens.js           # Nirqoba 0.996-prerelease token & keyword tables
│   ├── tokenizer.js        # Deterministic single-pass lexer with exact offsets & diagnostics
│   └── parser.js           # Structural parser with scope tracking & error recovery
├── semantic/
│   ├── index.js            # Public semantic API (analyzeSemantics)
│   ├── symbol.js           # Deterministic source-based SymbolKind & symbol records
│   ├── scope.js            # Hierarchical ScopeTree (module, class/struct/impl, function, block)
│   ├── typeInfo.js         # Structured TypeInfo parser preserving HMMM/CDMM ownership
│   ├── typeResolver.js     # Type alias, generic, and user-defined type resolution
│   └── resolver.js         # Hoisted declaration & O(T+S) sweep-line reference resolution
├── memory/
│   ├── index.js            # Public HMMM/CDMM analysis entry point (analyzeMemory)
│   ├── analyzer.js         # Orchestrates ownership, nullability, borrowing, allocation
│   ├── ownership.js        # Ownership-bearing symbol summary from TypeInfo
│   ├── nullability.js      # @Nullable / nullptr verification rules
│   ├── borrowing.js        # Conservative straight-line borrow reuse hints
│   └── allocation.js       # memory.allocate/deallocate pairing & gc.collect hints
├── ffi/
│   ├── index.js            # Public FFI & ABI entry point (analyzeFfi)
│   ├── analyzer.js         # Orchestrates calling conventions, repr(C), and handles
│   ├── callingConventions.js # extern ABI strings, variadic restrictions, target checks
│   ├── reprC.js            # @repr(C) struct compatibility & extern by-value checks
│   └── handles.js          # Opaque `ptr void` handle alias identification
├── workspace/
│   ├── index.js            # Public workspace API (createWorkspaceAnalyzer, analyzeWorkspace)
│   ├── configuration.js    # Dependency-free Nirqoba.toml manifest parser
│   ├── discovery.js        # Project root & .nrqba file discovery
│   ├── moduleResolver.js   # Module identity, import search order, & cycle detection
│   ├── crossFileResolver.js # Cross-file export & private visibility (NRQ3030) checks
│   └── workspaceAnalyzer.js # Incremental multi-file analyzer & reverse-dependent cache
└── diagnostics/
    ├── index.js            # Pure-JS diagnostics, fix, and hover pipeline
    ├── severity.js         # Internal severity levels (error, warning, information, hint)
    ├── ruleRegistry.js     # Authoritative rule metadata, rationale, examples, suggestions
    ├── diagnostic.js       # Diagnostic builder, rule-config resolution, deduplication
    ├── rules.js            # Verified convention & Nirqoba-specific rule evaluators
    ├── fixes.js            # Pure-JS deterministic quick-fix & edit-validation engine
    └── hover.js            # Pure-JS Markdown hover formatter using ruleRegistry
```

### Core Rule: Editor vs. Analysis Separation

- `src/extension.js` (and future VS Code provider adapters) owns all `vscode` API calls.
- `src/core/` and `src/language/` (and future `src/diagnostics/`, `src/utils/`) must **never** import `vscode`. This guarantees that the future NCA CLI can `require()` the exact same analysis core directly.

## 4. Language Processing (`src/language/`)

### Tokenizer (`src/language/tokenizer.js`)
- Single-pass deterministic scanner preserving 0-based `line`, `column`, and UTF-16 `offset` (`start`/`end`) for every token.
- Handles `//` and non-nesting `/* ... */` comments, LF/CRLF line endings, decimal/hex/binary/scientific-float literals with `_` separators, strings/chars with `\n`, `\r`, `\t`, `\\`, `\"`, `\'`, `\0`, `\e`, `\xNN` escapes, and maximal-munch punctuators (`...`, `<<=`, `>>=`, `=>`, `->`, `::`, etc.).
- Reports lexical diagnostics (`NDA_LEX_UNTERMINATED_STRING`, `NDA_LEX_UNTERMINATED_CHAR`, `NDA_LEX_INVALID_CHAR`, `NDA_LEX_INVALID_ESCAPE`, `NDA_LEX_INVALID_NUMBER`, `NDA_LEX_UNTERMINATED_COMMENT`, `NDA_LEX_UNEXPECTED_CHAR`).

### Structural Parser (`src/language/parser.js`)
- **Supported top-level constructs:** `module`, `import` (identifier or quoted path with optional `as` alias), `@repr(C)` / attributes, `extern` (`"C"`, `__stdcall`, `__cdecl`, `__system`, variadic `...`), `struct`, `class` (fields, `static`/`async`/instance methods, both `ReturnType function name(...)` and `function name(...) -> ReturnType`), `enum`, `interface`, `impl ... for ...`, `type` aliases, `const`, and top-level `let`/`var`/`register` bindings.
- **Supported statements & scopes:** nested `{ ... }` blocks with parent-child `scopes`, `let`/`var`/`register`, `const`, `return`, `if`/`else`, `while`, `do ... while`, `for`, `switch`/`case`/`default`, `break`/`continue`/`goto`/labels, `defer`, `task_scope`, `with_timeout`, `await for`, and expression statements.
- **Explicitly flagged unsupported/invalid constructs:** reserved `trait` (`NDA_PARSE_RESERVED_TRAIT`), unsupported `try`/`catch` (`NDA_PARSE_UNSUPPORTED_CONSTRUCT`), Rust-style top-level `fn name(...)` (`NDA_PARSE_INVALID_FUNCTION_SYNTAX`), colon-typed `let x: int` (`NDA_PARSE_INVALID_VAR_SYNTAX`), and missing `(...)` in control flow (`NDA_PARSE_MISSING_PARENS`).
- **Known limitations:** Expressions are scanned structurally (balanced delimiters up to statement terminators) rather than building a full operator-precedence expression AST; type checking, name resolution, and semantic `NRQxxxx` rules are deferred to `src/semantic/`, `src/memory/`, `src/ffi/`, and `src/workspace/`, with full CFG definite-assignment (`NRQ3020`), borrow-lifetime (`NRQ3033`), and target ABI layout (`--emit=layout`) intentionally deferred to compiler execution.

## 5. Extension Lifecycle (Milestone 1+)

1. VS Code activates NDA on `onLanguage:nirqoba` (opening a `.nrqba` file) or `onCommand:nirqobaDevAssist.status`.
2. `activate(context)` records activation state, creates a `Nirqoba Dev Assist` output channel, registers `nirqobaDevAssist.status`, and logs activation confirmation (showing an unobtrusive status bar message or info message on command invocation).
3. `deactivate()` cleans up disposables and resets internal state.
