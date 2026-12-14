'use strict';

const { analyzeSource } = require('../language');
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

  const rawAndEnriched = enrichLanguageDiagnostics(analysis.diagnostics, source, ruleConfig);
  const aliasDiags = evaluateDeprecatedAliases({ tokens: analysis.tokens, source, ruleConfig });
  const registerDiags = evaluateRegisterMisuse({ tokens: analysis.tokens, source, ruleConfig });
  const emptyDiags = evaluateEmptyFile({ ast: analysis.ast, source, ruleConfig });

  const diagnostics = deduplicateAndSortDiagnostics([
    ...rawAndEnriched,
    ...aliasDiags,
    ...registerDiags,
    ...emptyDiags
  ]);

  return {
    diagnostics,
    ast: analysis.ast,
    stats: {
      tokenCount: analysis.stats.tokenCount,
      nodeCount: analysis.stats.nodeCount,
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
