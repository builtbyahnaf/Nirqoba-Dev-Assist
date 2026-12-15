'use strict';

const { TokenType } = require('../language/tokens');

const CONTROL_FLOW_BOUNDARIES = new Set([
  'if', 'else', 'while', 'for', 'do', 'switch', 'match', 'attempt', 'return'
]);

/**
 * Conservative straight-line borrow reuse analysis:
 * Identifies repeated `&owner` expressions for the same identifier within a single
 * straight-line block without intervening control-flow boundaries or reassignments.
 *
 * @param {Array<object>} tokens
 * @returns {Array<object>}
 */
function analyzeBorrowing(tokens) {
  const findings = [];
  const borrowCounts = new Map();
  let braceDepth = 0;

  function resetTracking() {
    borrowCounts.clear();
  }

  for (let i = 0; i < tokens.length - 1; i += 1) {
    const tok = tokens[i];
    const next = tokens[i + 1];

    if (tok.value === '{') {
      braceDepth += 1;
      resetTracking();
      continue;
    }
    if (tok.value === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      resetTracking();
      continue;
    }

    if (braceDepth === 0) continue;

    if (CONTROL_FLOW_BOUNDARIES.has(tok.value)) {
      resetTracking();
      continue;
    }

    // Reassignment `name = ...` invalidates prior borrow reuse assumption
    if (tok.type === TokenType.IDENTIFIER && next.value === '=') {
      borrowCounts.delete(tok.value);
      continue;
    }

    // `&ident` where previous token is not an identifier/number/closing paren (unary address-of, not bitwise AND)
    const prev = i > 0 ? tokens[i - 1] : null;
    const isUnaryAddr =
      tok.value === '&' &&
      next.type === TokenType.IDENTIFIER &&
      (!prev || (prev.type !== TokenType.IDENTIFIER && prev.type !== TokenType.NUMBER && prev.value !== ')' && prev.value !== ']'));

    if (isUnaryAddr) {
      const targetName = next.value;
      const count = (borrowCounts.get(targetName) || 0) + 1;
      borrowCounts.set(targetName, count);

      if (count >= 2) {
        findings.push({
          code: 'NDA_MEM_REPEATED_BORROW',
          severity: 'information',
          message: `Repeated borrow '&${targetName}' in the same block; consider reusing a local 'borrow ptr' binding if ownership does not change.`,
          range: {
            start: { line: tok.line, column: tok.column, offset: tok.start },
            end: { line: next.endLine, column: next.endColumn, offset: next.end }
          }
        });
      }
    }
  }

  return findings;
}

module.exports = {
  analyzeBorrowing
};
