'use strict';

const { analyzeSource } = require('../language');
const { SymbolKind, createSymbol } = require('./symbol');
const { ScopeKind, ScopeTree } = require('./scope');
const { parseTypeRef } = require('./typeInfo');
const { resolveTypeRef } = require('./typeResolver');
const { UnresolvedCategory, resolveSemantics } = require('./resolver');

/**
 * Pure-JS semantic analysis entry point for Nirqoba 0.996-prerelease.
 * Accepts either a raw source string or pre-computed `{ ast, tokens }` from `analyzeSource`
 * so callers avoid duplicate tokenization and parsing.
 *
 * @param {string | { ast: object, tokens: Array<object> }} sourceOrAnalysis
 * @returns {object}
 */
function analyzeSemantics(sourceOrAnalysis) {
  let analysis;
  if (typeof sourceOrAnalysis === 'string') {
    analysis = analyzeSource(sourceOrAnalysis);
  } else if (sourceOrAnalysis && sourceOrAnalysis.ast && Array.isArray(sourceOrAnalysis.tokens)) {
    analysis = sourceOrAnalysis;
  } else {
    throw new TypeError('analyzeSemantics: expected source string or { ast, tokens }');
  }

  return resolveSemantics(analysis.ast, analysis.tokens);
}

module.exports = {
  SymbolKind,
  ScopeKind,
  ScopeTree,
  UnresolvedCategory,
  createSymbol,
  parseTypeRef,
  resolveTypeRef,
  analyzeSemantics
};
