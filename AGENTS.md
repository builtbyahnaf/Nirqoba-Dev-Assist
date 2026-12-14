# AGENTS.md — Nirqoba Dev Assist (NDA)

This file defines repository rules and conventions for contributors and coding agents working on **Nirqoba Dev Assist (NDA)**.

## 1. Reference Documentation

Always consult the bundled Nirqoba language references before writing or analyzing `.nrqba` code:

- [CODING_AGENTS.md](CODING_AGENTS.md) — 21 non-negotiable Nirqoba `0.996-prerelease` syntax rules and canonical templates.
- [SYNTAX_GUIDELINES.md](SYNTAX_GUIDELINES.md) — Complete EBNF grammar, stdlib, diagnostics, and examples.
- [CONTEXT.md](CONTEXT.md) — Project scope, milestone constraints, and architectural goals.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Technology stack decisions and module boundaries.

## 2. Architectural & Engineering Rules

1. **Fully offline (non-negotiable):**
   - Never add runtime `dependencies` to `package.json`.
   - Never make network requests (`http`, `https`, `fetch`, `WebSocket`, etc.).
   - Never call AI APIs or external compiler executables during extension runtime.
   - Do not introduce an LSP server unless a future milestone explicitly justifies and approves it.
2. **Separate VS Code from analysis core:**
   - Only `src/extension.js` (and future VS Code provider adapters) may `require('vscode')`.
   - Modules under `src/core/` (and future `src/language/`, `src/diagnostics/`, `src/utils/`) must be pure CommonJS JavaScript (`'use strict'`) so they can be shared with the future NCA CLI.
3. **Modularity & clarity:**
   - Keep modules small, single-purpose, and easy to navigate.
   - Add concise comments explaining non-obvious decisions for reviewers.
   - Do not create empty placeholder directories or speculative abstractions.
4. **Testing discipline:**
   - Unit and integration tests go in `tests/*.test.js` using `node:test` and `node:assert/strict`.
   - Example `.nrqba` files go in `tests/examples/` and must follow `CODING_AGENTS.md`.
   - Regression tests must be placed in the separate `regr_tests/` folder.
   - Never claim a test passed without actually running it.
5. **Git & commits:**
   - Use focused, meaningful conventional commits (e.g., `feat:`, `docs:`, `test:`, `chore:`).
   - Do not add AI co-author trailers.
