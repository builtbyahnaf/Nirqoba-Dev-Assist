'use strict';

const { analyzeSource } = require('../language');
const { analyzeSemantics } = require('../semantic');
const { runMemoryAnalysis } = require('./analyzer');

/**
 * Stable public entry point for HMMM/CDMM-aware static analysis.
 * Accepts either pre-computed `{ ast, tokens, semantic }` or runs them on demand.
 *
 * @param {string} source
 * @param {{ ast?: object, tokens?: Array<object>, semantic?: object }} [precomputed]
 * @returns {object}
 */
function analyzeMemory(source, precomputed = {}) {
  let ast = precomputed.ast;
  let tokens = precomputed.tokens;
  let semantic = precomputed.semantic;

  if (!ast || !tokens) {
    const lang = analyzeSource(source);
    ast = lang.ast;
    tokens = lang.tokens;
  }

  if (!semantic) {
    semantic = analyzeSemantics({ ast, tokens });
  }

  return runMemoryAnalysis(source, { ast, tokens, semantic });
}

module.exports = {
  analyzeMemory
};
