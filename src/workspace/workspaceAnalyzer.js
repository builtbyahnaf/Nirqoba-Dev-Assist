'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { tokenize } = require('../language/tokenizer');
const { analyzeFile } = require('../core/analysisCore');
const { deduplicateAndSortDiagnostics } = require('../diagnostics/diagnostic');
const { enrichLanguageDiagnostics } = require('../diagnostics/rules');
const { parseNirqobaToml } = require('./configuration');
const { findProjectRoot, discoverNirqobaFiles } = require('./discovery');
const {
  normalizePath,
  computeModuleIdentity,
  resolveImportTarget,
  detectImportCycles
} = require('./moduleResolver');
const { buildModuleExports, resolveCrossFileReferences } = require('./crossFileResolver');

/**
 * Incremental, compiler-compatible multi-file workspace analyzer.
 * Pure JavaScript, zero VS Code imports.
 */
class WorkspaceAnalyzer {
  constructor(options = {}) {
    this.projectRoot = options.projectRoot ? path.resolve(options.projectRoot) : null;
    this.target = options.target || null;
    this.rules = options.rules || {};
    this.manifest = null;
    this.manifestDiagnostics = [];
    this.searchDirs = [];
    this.fileRecords = new Map(); // normPath -> record
    this.filesByModuleName = new Map(); // moduleName -> normPath
    this.dependencyGraph = new Map(); // normPath -> Set<normPath>
    this.dependentsMap = new Map(); // normPath -> Set<normPath>
    this.workspaceDiagnosticsByFile = new Map(); // normPath -> diagnostics[]
  }

  loadManifest() {
    if (!this.projectRoot) {
      this.manifest = null;
      this.manifestDiagnostics = [];
      this.searchDirs = [];
      return;
    }

    const manifestPath = path.join(this.projectRoot, 'Nirqoba.toml');
    if (!fs.existsSync(manifestPath)) {
      this.manifest = null;
      this.manifestDiagnostics = [];
      this.searchDirs = [this.projectRoot, path.join(this.projectRoot, 'src')];
      return;
    }

    const content = fs.readFileSync(manifestPath, 'utf8');
    this.manifest = parseNirqobaToml(content, this.projectRoot);
    this.manifestDiagnostics = enrichLanguageDiagnostics(this.manifest.diagnostics, content, this.rules);
    this.searchDirs = [
      this.projectRoot,
      path.join(this.projectRoot, 'src'),
      ...this.manifest.dependencyPaths.map((d) => d.resolvedPath).filter(Boolean)
    ];
  }

  analyzeSingleRecord(filePath, source, version = null) {
    const norm = normalizePath(filePath);
    const analysis = analyzeFile(source, {
      filePath,
      target: this.target,
      rules: this.rules
    });
    const lex = tokenize(source);
    const moduleName = computeModuleIdentity(filePath, {
      moduleDecl: analysis.syntax.moduleName ? { name: analysis.syntax.moduleName } : null
    });
    const exports = buildModuleExports(analysis.semantics.declarations);

    const record = {
      filePath,
      normPath: norm,
      version,
      source,
      analysis,
      tokens: lex.tokens,
      moduleName,
      exports,
      resolvedImports: []
    };
    this.fileRecords.set(norm, record);
    return record;
  }

  recomputeWorkspaceGraphAndDiagnostics(affectedNormPaths = null) {
    // Rebuild module index
    this.filesByModuleName.clear();
    const duplicateModuleDiagnostics = new Map();

    for (const [norm, rec] of this.fileRecords.entries()) {
      if (this.filesByModuleName.has(rec.moduleName)) {
        if (!duplicateModuleDiagnostics.has(norm)) duplicateModuleDiagnostics.set(norm, []);
        duplicateModuleDiagnostics.get(norm).push({
          code: 'NDA_WS_DUPLICATE_MODULE',
          severity: 'error',
          message: `Duplicate module identity '${rec.moduleName}' in workspace (NRQ3031).`,
          range: { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } }
        });
      } else {
        this.filesByModuleName.set(rec.moduleName, norm);
      }
    }

    // Rebuild dependency graph & reverse dependents
    this.dependencyGraph.clear();
    this.dependentsMap.clear();

    for (const [norm, rec] of this.fileRecords.entries()) {
      const deps = new Set();
      const resolvedImports = [];
      const missingDiags = [];

      for (const imp of rec.analysis.syntax.imports || []) {
        const resolved = resolveImportTarget(
          rec.filePath,
          imp,
          this.fileRecords,
          this.filesByModuleName,
          this.searchDirs
        );
        resolvedImports.push({ ...resolved, range: imp.range, target: imp.target });
        if (resolved.status === 'resolved' && resolved.targetPath) {
          deps.add(resolved.targetPath);
          if (!this.dependentsMap.has(resolved.targetPath)) {
            this.dependentsMap.set(resolved.targetPath, new Set());
          }
          this.dependentsMap.get(resolved.targetPath).add(norm);
        } else if (resolved.status === 'missing') {
          missingDiags.push({
            code: 'NDA_WS_MISSING_MODULE',
            severity: 'error',
            message: `Imported module '${imp.target}' not found in project or stdlib (NRQ3028).`,
            range: imp.range
          });
        }
      }

      rec.resolvedImports = resolvedImports;
      rec.missingImportDiagnostics = missingDiags;
      this.dependencyGraph.set(norm, deps);
    }

    const cycleDiagsByFile = detectImportCycles(this.dependencyGraph, this.fileRecords);

    const targets = affectedNormPaths || Array.from(this.fileRecords.keys());
    for (const norm of targets) {
      const rec = this.fileRecords.get(norm);
      if (!rec) continue;
      const cross = resolveCrossFileReferences(rec, this.fileRecords);
      const rawWs = [
        ...(duplicateModuleDiagnostics.get(norm) || []),
        ...(rec.missingImportDiagnostics || []),
        ...(cycleDiagsByFile.get(norm) || []),
        ...cross.diagnostics
      ];
      this.workspaceDiagnosticsByFile.set(
        norm,
        enrichLanguageDiagnostics(rawWs, rec.source, this.rules)
      );
    }
  }

  /**
   * Discovers and indexes all `.nrqba` files under `rootDir`.
   */
  indexWorkspace(rootDir = this.projectRoot) {
    if (rootDir) {
      this.projectRoot = path.resolve(rootDir);
    }
    this.fileRecords.clear();
    this.workspaceDiagnosticsByFile.clear();
    this.loadManifest();

    if (this.projectRoot) {
      const files = discoverNirqobaFiles(this.projectRoot);
      for (const filePath of files) {
        const source = fs.readFileSync(filePath, 'utf8');
        this.analyzeSingleRecord(filePath, source, null);
      }
      this.recomputeWorkspaceGraphAndDiagnostics(null);
    }

    return this.getSummary();
  }

  /**
   * Incrementally updates a single file and re-evaluates only affected dependents.
   */
  updateFile(filePath, source, version = null) {
    const norm = normalizePath(filePath);
    const existing = this.fileRecords.get(norm);

    if (existing && version !== null && existing.version === version && existing.source === source) {
      return { updated: false, affectedFiles: [] };
    }

    // Collect dependents before updating exports/imports
    const affected = new Set([norm]);
    const oldDependents = this.dependentsMap.get(norm);
    if (oldDependents) {
      for (const dep of oldDependents) affected.add(dep);
    }

    this.analyzeSingleRecord(filePath, source, version);
    // Recompute affected files (+ any new dependents)
    this.recomputeWorkspaceGraphAndDiagnostics(Array.from(affected));

    return {
      updated: true,
      affectedFiles: Array.from(affected)
    };
  }

  removeFile(filePath) {
    const norm = normalizePath(filePath);
    const affected = new Set();
    const oldDependents = this.dependentsMap.get(norm);
    if (oldDependents) {
      for (const dep of oldDependents) affected.add(dep);
    }

    this.fileRecords.delete(norm);
    this.workspaceDiagnosticsByFile.delete(norm);
    if (affected.size > 0) {
      this.recomputeWorkspaceGraphAndDiagnostics(Array.from(affected));
    }
    return Array.from(affected);
  }

  getFileDiagnostics(filePath) {
    const norm = normalizePath(filePath);
    const rec = this.fileRecords.get(norm);
    if (!rec) return [];
    const wsDiags = this.workspaceDiagnosticsByFile.get(norm) || [];
    return deduplicateAndSortDiagnostics([
      ...rec.analysis.diagnostics,
      ...wsDiags
    ]);
  }

  getAllDiagnostics() {
    const files = {};
    for (const [norm, rec] of this.fileRecords.entries()) {
      files[rec.filePath] = this.getFileDiagnostics(norm);
    }
    return {
      manifestDiagnostics: [...this.manifestDiagnostics],
      files
    };
  }

  getSummary() {
    return {
      projectRoot: this.projectRoot,
      hasManifest: Boolean(this.manifest),
      fileCount: this.fileRecords.size,
      moduleCount: this.filesByModuleName.size,
      manifestDiagnosticCount: this.manifestDiagnostics.length
    };
  }

  dispose() {
    this.fileRecords.clear();
    this.filesByModuleName.clear();
    this.dependencyGraph.clear();
    this.dependentsMap.clear();
    this.workspaceDiagnosticsByFile.clear();
  }
}

function createWorkspaceAnalyzer(options = {}) {
  return new WorkspaceAnalyzer(options);
}

function analyzeWorkspace(rootDir, options = {}) {
  const { projectRoot } = findProjectRoot(rootDir);
  const effectiveRoot = projectRoot || path.resolve(rootDir);
  const analyzer = new WorkspaceAnalyzer({ ...options, projectRoot: effectiveRoot });
  const summary = analyzer.indexWorkspace(effectiveRoot);
  const all = analyzer.getAllDiagnostics();

  return {
    ...summary,
    manifest: analyzer.manifest,
    manifestDiagnostics: all.manifestDiagnostics,
    files: all.files
  };
}

module.exports = {
  WorkspaceAnalyzer,
  createWorkspaceAnalyzer,
  analyzeWorkspace
};
