'use strict';

const pkg = require('../../package.json');
const { diagnoseSource, Severity, RULE_REGISTRY, getRuleMetadata } = require('../diagnostics');
const {
  getFixesForDiagnostic,
  getFixAllAction,
  applyEdits,
  validateEdits
} = require('../diagnostics/fixes');
const { formatHoverForDiagnostic, getHoversAtPosition } = require('../diagnostics/hover');
const { analyzeSemantics } = require('../semantic');
const { analyzeMemory } = require('../memory');
const { analyzeFfi } = require('../ffi');
const {
  createWorkspaceAnalyzer,
  analyzeWorkspace,
  findProjectRoot,
  parseNirqobaToml
} = require('../workspace');

const SCHEMA_VERSION = 1;
const LANGUAGE_VERSION = '0.996-prerelease';
const PACKAGE_VERSION = pkg.version || '0.1.0';

const DEFAULT_LIMITATIONS = Object.freeze([
  'Single-file analysis does not resolve symbols across external modules without workspace indexing.',
  'Full type-compatibility, definite-assignment (NRQ3020), and CFG borrow-lifetime checking are not implemented.',
  'Target ABI struct byte offsets and padding (--emit=layout) are not computed.'
]);

function countLines(source) {
  if (source.length === 0) return 0;
  let lines = 1;
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) lines += 1;
  }
  return lines;
}

/**
 * Primary single-file analysis entry point shared by NDA and future NCA CLI.
 * Produces a deterministic, circular-reference-free, versioned analysis result.
 *
 * @param {string} source
 * @param {{
 *   filePath?: string | null,
 *   target?: string | null,
 *   rules?: Record<string, unknown>,
 *   includeTokens?: boolean,
 *   includeInternals?: boolean
 * }} [options]
 * @returns {object}
 */
function analyzeFile(source, options = {}) {
  if (typeof source !== 'string') {
    throw new TypeError('analyzeFile(source, options): source must be a string');
  }
  if (options !== null && typeof options !== 'object') {
    throw new TypeError('analyzeFile(source, options): options must be an object');
  }

  const opts = options || {};
  const diagResult = diagnoseSource(source, {
    rules: opts.rules,
    target: opts.target
  });

  const ast = diagResult.ast;
  const semantic = diagResult.semantic;
  const memory = diagResult.memory;
  const ffi = diagResult.ffi;

  const result = {
    schemaVersion: SCHEMA_VERSION,
    languageVersion: LANGUAGE_VERSION,
    packageVersion: PACKAGE_VERSION,
    source: {
      path: typeof opts.filePath === 'string' ? opts.filePath : null,
      lineCount: countLines(source),
      byteLength: Buffer.byteLength(source, 'utf8')
    },
    syntax: {
      isEmpty: Boolean(ast && ast.isEmpty),
      moduleName: ast && ast.moduleDecl ? ast.moduleDecl.name : null,
      imports: (ast && ast.imports ? ast.imports : []).map((imp) => ({
        target: imp.target,
        isPath: Boolean(imp.isPath),
        alias: imp.alias || null,
        range: imp.range
      })),
      declarationCount: ast && ast.declarations ? ast.declarations.length : 0,
      nodeCount: diagResult.stats.nodeCount,
      unsupportedCount: ast && ast.unsupported ? ast.unsupported.length : 0
    },
    semantics: {
      symbolCount: semantic ? semantic.stats.symbolCount : 0,
      scopeCount: semantic ? semantic.stats.scopeCount : 0,
      referenceCount: semantic ? semantic.stats.referenceCount : 0,
      unresolvedCount: semantic ? semantic.stats.unresolvedCount : 0,
      declarations: semantic
        ? semantic.declarations.map((d) => ({
            id: d.id,
            name: d.name,
            kind: d.kind,
            visibility: d.visibility,
            range: d.declarationRange
          }))
        : []
    },
    memory: {
      ownershipSymbolCount: memory ? memory.stats.ownershipSymbolCount : 0,
      findingCount: memory ? memory.stats.findingCount : 0
    },
    ffi: {
      externCount: ffi ? ffi.stats.externCount : 0,
      reprCStructCount: ffi ? ffi.stats.reprCStructCount : 0,
      opaqueHandleCount: ffi ? ffi.stats.opaqueHandleCount : 0,
      findingCount: ffi ? ffi.stats.findingCount : 0
    },
    diagnostics: diagResult.diagnostics,
    limitations: [...DEFAULT_LIMITATIONS],
    statistics: {
      tokenCount: diagResult.stats.tokenCount,
      nodeCount: diagResult.stats.nodeCount,
      symbolCount: diagResult.stats.symbolCount,
      scopeCount: diagResult.stats.scopeCount,
      memoryFindingCount: diagResult.stats.memoryFindingCount,
      ffiFindingCount: diagResult.stats.ffiFindingCount,
      diagnosticCount: diagResult.stats.diagnosticCount
    }
  };

  if (opts.includeInternals) {
    result._internals = {
      ast,
      semantic,
      memory,
      ffi
    };
  }

  return result;
}

module.exports = {
  SCHEMA_VERSION,
  LANGUAGE_VERSION,
  PACKAGE_VERSION,
  analyzeFile,
  diagnoseSource,
  analyzeSemantics,
  analyzeMemory,
  analyzeFfi,
  Severity,
  RULE_REGISTRY,
  getRuleMetadata,
  getFixesForDiagnostic,
  getFixAllAction,
  applyEdits,
  validateEdits,
  formatHoverForDiagnostic,
  getHoversAtPosition,
  createWorkspaceAnalyzer,
  analyzeWorkspace,
  findProjectRoot,
  parseNirqobaToml
};
