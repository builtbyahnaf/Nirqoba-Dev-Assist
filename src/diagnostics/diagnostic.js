'use strict';

const { Severity, VALID_SEVERITIES } = require('./severity');

/**
 * Resolves effective severity for a rule given optional user configuration.
 * Returns null if the rule is explicitly disabled (`false` or `'off'`).
 *
 * @param {string} code
 * @param {string} defaultSeverity
 * @param {Record<string, unknown>} [ruleConfig]
 * @returns {string | null}
 */
function resolveRuleSeverity(code, defaultSeverity, ruleConfig = {}) {
  if (!ruleConfig || !Object.prototype.hasOwnProperty.call(ruleConfig, code)) {
    return defaultSeverity;
  }
  const override = ruleConfig[code];
  if (override === false || override === 'off' || override === 'none') {
    return null;
  }
  if (typeof override === 'string' && VALID_SEVERITIES.has(override)) {
    return override;
  }
  return defaultSeverity;
}

/**
 * Extracts a single-line snippet around the diagnostic start line.
 *
 * @param {string} source
 * @param {number} line
 * @returns {string | null}
 */
function extractSourceContext(source, line) {
  if (typeof source !== 'string' || typeof line !== 'number' || line < 0) {
    return null;
  }
  const lines = source.split(/\r?\n/);
  if (line >= lines.length) {
    return null;
  }
  return lines[line];
}

/**
 * Builds a normalized, immutable-shape diagnostic object.
 *
 * @param {object} params
 * @returns {object}
 */
function createDiagnostic({
  code,
  severity = Severity.ERROR,
  message,
  explanation = null,
  suggestion = null,
  range,
  sourceContext = null
}) {
  return {
    code,
    severity,
    message,
    explanation,
    suggestion,
    range,
    sourceContext
  };
}

/**
 * Deduplicates diagnostics sharing the same code, span, and message,
 * then sorts deterministically by source offset.
 *
 * @param {Array<object>} diagnostics
 * @returns {Array<object>}
 */
function deduplicateAndSortDiagnostics(diagnostics) {
  const seen = new Set();
  const unique = [];

  for (const diag of diagnostics) {
    const startOff = diag.range && diag.range.start ? diag.range.start.offset : 0;
    const endOff = diag.range && diag.range.end ? diag.range.end.offset : 0;
    const key = `${diag.code}:${startOff}:${endOff}:${diag.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(diag);
    }
  }

  unique.sort((a, b) => {
    const aStart = a.range && a.range.start ? a.range.start.offset : 0;
    const bStart = b.range && b.range.start ? b.range.start.offset : 0;
    if (aStart !== bStart) return aStart - bStart;

    const aEnd = a.range && a.range.end ? a.range.end.offset : 0;
    const bEnd = b.range && b.range.end ? b.range.end.offset : 0;
    if (aEnd !== bEnd) return aEnd - bEnd;

    return a.code.localeCompare(b.code);
  });

  return unique;
}

module.exports = {
  resolveRuleSeverity,
  extractSourceContext,
  createDiagnostic,
  deduplicateAndSortDiagnostics
};
