# Nirqoba Dev Assist (NDA)

Offline developer assistant for the **Nirqoba** programming language (`.nrqba`) in Visual Studio Code.

> I wish Nirqoba becomes so successful that this extension becomes deprecated.

## Overview

Nirqoba Dev Assist (NDA) is a lightweight, fully offline VS Code extension designed to grow into a modular language-analysis assistant (syntax diagnostics, convention checks, HMMM/CDMM-aware analysis, performance recommendations, quick fixes, and hover explanations) while sharing a reusable analysis core with the future Nirqoba Code Assistant (NCA) CLI.

Currently at **Milestone 7 (FFI & ABI Intelligence)**:

- Registers the `nirqoba` language ID and `.nrqba` file extension.
- Activates cleanly when opening a `.nrqba` file or invoking `Nirqoba Dev Assist: Check Extension Status`.
- Provides a zero-dependency Nirqoba `0.996-prerelease` tokenizer, structural parser, semantic analyzer (`src/semantic/`), HMMM/CDMM memory analyzer (`src/memory/`), FFI/ABI analyzer (`src/ffi/`), and pure-JS diagnostics, fix, and hover engine (`src/language/`, `src/diagnostics/`).
- Validates `extern` calling conventions, variadic `__stdcall`/`__fastcall`/`__vectorcall` restrictions, `@repr(C)` struct compatibility, by-value `extern` struct usage, and opaque `ptr void` handle aliases without guessing target platforms.
- Checks nullability (`@Nullable` on `nullptr` pointer initializers), straight-line borrow reuse hints, manual `memory.allocate`/`memory.deallocate` pairing, and `gc.collect()` hints.
- Offers safe, deterministic Quick Fixes (`CodeActionKind.QuickFix` and `SourceFixAll`) and Markdown hover explanations backed by the authoritative rule registry.
- Deactivates cleanly with proper VS Code disposable management.

## Fully Offline

NDA operates **100% offline** by design:

- Zero runtime npm dependencies.
- No Language Server Protocol (LSP) process or external server.
- No network requests, telemetry, or AI API calls.
- No external compiler or CLI execution required for extension operation.

## Project Structure

```text
nirqoba-dev-assist/
├── src/
│   ├── extension.js          # VS Code extension entry point & lifecycle
│   └── core/
│       └── extensionInfo.js  # Pure-JS extension metadata & status helpers (no vscode import)
├── tests/
│   ├── examples/             # Valid Nirqoba (.nrqba) sample files
│   └── *.test.js             # Unit & offline-boundary tests
├── regr_tests/
│   └── *.test.js             # Regression tests
├── docs/
│   └── ARCHITECTURE.md       # Stack evaluation & architectural boundaries
├── .vscode/
│   └── launch.json           # Extension Development Host debug configuration
├── AGENTS.md                 # Development & agent rules for this repository
├── CONTEXT.md                # Project foundation context & milestone requirements
├── LICENSE                   # MIT License
└── package.json              # Extension manifest & scripts
```

## Development

### Prerequisites

- Node.js `>= 20.0.0`
- VS Code `^1.85.0`

### Commands

```sh
# Install devDependencies (only @vscode/vsce for packaging)
npm install

# Run all unit and regression tests
npm test

# Run only unit tests
npm run test:unit

# Run only regression tests
npm run test:regr

# Package VSIX (runs tests first via vscode:prepublish)
npm run package
```

### Debugging in VS Code

1. Open this folder in VS Code.
2. Press `F5` (uses `.vscode/launch.json`) to launch the **Extension Development Host**.
3. Open any `.nrqba` file (for example, `tests/examples/hello.nrqba`).
4. Run **Nirqoba Dev Assist: Check Extension Status** from the Command Palette (`Ctrl+Shift+P`).

## Relationship to `nirqoba-syntax-highlighter`

`nirqoba-syntax-highlighter` handles TextMate syntax highlighting, snippets, outline, and basic completion/hover. NDA is a separate, dedicated extension focused on deeper analysis, diagnostics, conventions, and future NCA core sharing, using its own `nirqobaDevAssist` command namespace so both extensions can coexist cleanly.

## License

MIT. See the `LICENSE` file in this package.
