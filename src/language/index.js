'use strict';

const { TokenType } = require('./tokens');
const { tokenize } = require('./tokenizer');
const { parse } = require('./parser');

/**
 * Runs deterministic tokenization and structural parsing on a Nirqoba source string.
 * Independent of VS Code so it can be shared by NDA and the future NCA CLI.
 *
 * @param {string} source
 * @param {{ includeComments?: boolean }} [options]
 * @returns {{
 *   tokens: Array<object>,
 *   comments: Array<object>,
 *   ast: object,
 *   diagnostics: Array<object>,
 *   stats: { tokenCount: number, nodeCount: number, diagnosticCount: number }
 * }}
 */
function analyzeSource(source, options = {}) {
  const lexResult = tokenize(source, options);
  const parseInputTokens = options.includeComments
    ? lexResult.tokens.filter((t) => t.type !== TokenType.COMMENT)
    : lexResult.tokens;
  const ast = parse(parseInputTokens, lexResult.diagnostics);

  return {
    tokens: lexResult.tokens,
    comments: lexResult.comments,
    ast,
    diagnostics: ast.diagnostics,
    stats: ast.stats
  };
}

module.exports = {
  TokenType,
  tokenize,
  parse,
  analyzeSource
};
