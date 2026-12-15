'use strict';

const { analyzeSource } = require('../language');
const { analyzeSemantics } = require('../semantic');
const { analyzeMemory } = require('../memory');
const { analyzeFfi } = require('../ffi');
const { Severity } = require('./severity');
const { RULE_REGISTRY, getRuleMetadata } = require('./ruleRegistry');
const { deduplicateAndSortDiagnostics } = require('./diagnostic');
const {
  enrichLanguageDiagnostics,
  evaluateDeprecatedAliases,
  evaluateRegisterMisuse,
  evaluateEmptyFile
} = require('./rules');
const {
  validateEdits,
  applyEdits,
  getFixesForDiagnostic,
  getFixAllAction
} = require('./fixes');
const {
  formatHoverForDiagnostic,
  getHoversAtPosition
} = require('./hover');

/**
 * Pure-JS diagnostics pipeline for Nirqoba 0.996-prerelease.
 * Independent of VS Code so it can be shared with NCA.
 *
 * @param {string} source
 * @param {{ rules?: Record<string, unknown> }} [config]
 * @returns {{
 *   diagnostics: Array<object>,
 *   ast: object,
 *   stats: {
 *     tokenCount: number,
 *     nodeCount: number,
 *     diagnosticCount: number
 *   }
 * }}
 */
function diagnoseSource(source, config = {}) {
  const ruleConfig = (config && config.rules) || {};
  const analysis = analyzeSource(source);
  const semantic = config && config.enableSemantic === false
    ? null
    : analyzeSemantics(analysis);
  const memory = (config && config.enableMemory === false) || !semantic
    ? null
    : analyzeMemory(source, { ast: analysis.ast, tokens: analysis.tokens, semantic });
  const ffi = (config && config.enableFfi === false) || !semantic
    ? null
    : analyzeFfi(source, { ast: analysis.ast, tokens: analysis.tokens, semantic }, { target: config.target });

  const rawAndEnriched = enrichLanguageDiagnostics(analysis.diagnostics, source, ruleConfig);
  const semanticDiags = semantic
    ? enrichLanguageDiagnostics(semantic.diagnostics, source, ruleConfig)
    : [];
  const memoryDiags = memory
    ? enrichLanguageDiagnostics(memory.findings, source, ruleConfig)
    : [];
  const ffiDiags = ffi
    ? enrichLanguageDiagnostics(ffi.findings, source, ruleConfig)
    : [];
  const aliasDiags = evaluateDeprecatedAliases({ tokens: analysis.tokens, source, ruleConfig });
  const registerDiags = evaluateRegisterMisuse({ tokens: analysis.tokens, source, ruleConfig });
  const emptyDiags = evaluateEmptyFile({ ast: analysis.ast, source, ruleConfig });

  const diagnostics = deduplicateAndSortDiagnostics([
    ...rawAndEnriched,
    ...semanticDiags,
    ...memoryDiags,
    ...ffiDiags,
    ...aliasDiags,
    ...registerDiags,
    ...emptyDiags
  ]);

  return {
    diagnostics,
    ast: analysis.ast,
    semantic,
    memory,
    ffi,
    stats: {
      tokenCount: analysis.stats.tokenCount,
      nodeCount: analysis.stats.nodeCount,
      symbolCount: semantic ? semantic.stats.symbolCount : 0,
      scopeCount: semantic ? semantic.stats.scopeCount : 0,
      memoryFindingCount: memory ? memory.stats.findingCount : 0,
      ffiFindingCount: ffi ? ffi.stats.findingCount : 0,
      diagnosticCount: diagnostics.length
    }
  };
}

module.exports = {
  Severity,
  RULE_REGISTRY,
  getRuleMetadata,
  diagnoseSource,
  validateEdits,
  applyEdits,
  getFixesForDiagnostic,
  getFixAllAction,
  formatHoverForDiagnostic,
  getHoversAtPosition
};
