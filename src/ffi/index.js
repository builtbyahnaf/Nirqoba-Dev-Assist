'use strict';

const { analyzeSource } = require('../language');
const { analyzeSemantics } = require('../semantic');
const { runFfiAnalysis } = require('./analyzer');

/**
 * Stable public entry point for Nirqoba 0.996-prerelease FFI & ABI analysis.
 * Accepts pre-computed `{ ast, tokens, semantic }` or runs them on demand.
 *
 * @param {string} source
 * @param {{ ast?: object, tokens?: Array<object>, semantic?: object }} [precomputed]
 * @param {{ target?: string | null }} [options]
 * @returns {object}
 */
function analyzeFfi(source, precomputed = {}, options = {}) {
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

  return runFfiAnalysis(source, { ast, semantic }, options);
}

module.exports = {
  analyzeFfi
};
