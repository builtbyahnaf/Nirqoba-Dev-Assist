'use strict';

const { analyzeOwnership } = require('./ownership');
const { analyzeNullability } = require('./nullability');
const { analyzeBorrowing } = require('./borrowing');
const { analyzeAllocations } = require('./allocation');

/**
 * Pure-JS HMMM/CDMM-aware memory analysis engine.
 * Reuses pre-computed AST, tokens, and semanticResult without re-parsing.
 *
 * @param {string} _source
 * @param {{ ast: object, tokens: Array<object>, semantic: object }} context
 * @returns {object}
 */
function runMemoryAnalysis(_source, context) {
  const { ast, tokens, semantic } = context;

  const ownership = analyzeOwnership(semantic);
  const nullabilityFindings = analyzeNullability(ast, tokens, semantic);
  const borrowFindings = analyzeBorrowing(tokens);
  const allocationFindings = analyzeAllocations(ast, tokens);

  const findings = [
    ...ownership.findings,
    ...nullabilityFindings,
    ...borrowFindings,
    ...allocationFindings
  ];

  return {
    findings,
    ownershipSymbols: ownership.ownershipSymbols,
    nullabilityFindings,
    borrowFindings,
    allocationFindings,
    unsupported: semantic.unsupported || [],
    stats: {
      ownershipSymbolCount: ownership.ownershipSymbols.length,
      findingCount: findings.length
    }
  };
}

module.exports = {
  runMemoryAnalysis
};
