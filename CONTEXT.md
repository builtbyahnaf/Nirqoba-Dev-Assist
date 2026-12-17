# CONTEXT.md — Nirqoba Dev Assist (NDA)

## Mission

**Nirqoba Dev Assist (NDA)** is a dedicated VS Code extension providing offline developer assistance for the **Nirqoba** programming language (`.nrqba`).

## Foundation & Stack Priorities

1. Runtime efficiency.
2. Low memory overhead.
3. Maintainability.
4. Offline-first operation (zero network, zero AI APIs, zero runtime dependencies).
5. Extensibility.
6. Compatibility with future **NCA (Nirqoba Code Assistant)** CLI integration via a shared pure-JS analysis core.
7. Fully offline mode (non-negotiable).

## Architectural Roadmap

The architecture is designed to accommodate future milestones without structural rewrites:

- Nirqoba tokenizer and structural/grammatical parser (`src/language/`).
- Syntax diagnostics (`src/diagnostics/`).
- Convention and style rules.
- HMMM/CDMM-aware analysis and performance recommendations.
- Quick fixes, code actions, and hover explanations in the VS Code adapter layer.
- Shared pure-JS analysis core (`src/core/`) consumable by both NDA and the future NCA CLI.

## Current Scope (Milestone 8)

- **Shared Nirqoba Analysis Core (`src/index.js`):** Versioned (`schemaVersion: 1`), pure-JS CommonJS API (`analyzeFile`, `diagnoseSource`, `analyzeSemantics`, `analyzeMemory`, `analyzeFfi`, `createWorkspaceAnalyzer`, `analyzeWorkspace`) ready for future NCA CLI consumption.
- **Workspace Intelligence (`src/workspace/`):** Dependency-free `Nirqoba.toml` parsing, project-root discovery, module indexing, cycle/missing/duplicate detection, cross-file `private` visibility checks, and incremental dependent invalidation.
- **Standalone & Workspace Support:** VS Code provider seamlessly supports both standalone `.nrqba` files and `Nirqoba.toml` multi-file projects.

## Repository Conventions

- Source code in `src/` (CommonJS JavaScript, `'use strict'`).
- Example `.nrqba` files in `tests/examples/`.
- Unit/offline tests in `tests/`.
- Regression tests in `regr_tests/`.
- Documentation in `docs/`, `README.md`, `AGENTS.md`, `CONTEXT.md`.
