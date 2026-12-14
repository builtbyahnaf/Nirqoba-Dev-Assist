'use strict';

const { getRuleMetadata } = require('./ruleRegistry');

function positionInRange(position, range) {
  if (!position || !range || !range.start || !range.end) {
    return false;
  }
  const { line, column } = position;
  const s = range.start;
  const e = range.end;

  if (line < s.line || line > e.line) {
    return false;
  }
  if (line === s.line && column < s.column) {
    return false;
  }
  if (line === e.line && column > e.column) {
    return false;
  }
  return true;
}

/**
 * Formats a structured Markdown hover explanation for an NDA diagnostic
 * using `ruleRegistry.js` as the single authoritative source.
 *
 * @param {object} diagnostic
 * @returns {{ markdown: string, code: string, range: object } | null}
 */
function formatHoverForDiagnostic(diagnostic) {
  if (!diagnostic || typeof diagnostic.code !== 'string') {
    return null;
  }

  const meta = getRuleMetadata(diagnostic.code);
  if (!meta) {
    return null;
  }

  const lines = [
    `**${meta.code}** (${meta.defaultSeverity}) — *${meta.title}*`,
    '',
    meta.description,
    '',
    `**Why:** ${meta.rationale}`
  ];

  if (meta.example) {
    lines.push('', '**Example:**', '```nirqoba', meta.example, '```');
  }

  const suggestion = diagnostic.suggestion || meta.suggestion;
  if (suggestion) {
    lines.push('', `**Suggested fix:** ${suggestion}`);
  }

  lines.push('', `*Nirqoba ${meta.nirqobaVersion}*`);

  return {
    code: meta.code,
    range: diagnostic.range,
    markdown: lines.join('\n')
  };
}

/**
 * Looks up hover explanations for diagnostics covering `position` ({ line, column }).
 * Does not re-parse source text.
 *
 * @param {Array<object>} diagnostics
 * @param {{ line: number, column: number }} position
 * @returns {Array<{ markdown: string, code: string, range: object }>}
 */
function getHoversAtPosition(diagnostics, position) {
  if (!Array.isArray(diagnostics) || !position) {
    return [];
  }

  const hovers = [];
  const seenCodes = new Set();

  for (const diag of diagnostics) {
    if (!positionInRange(position, diag.range)) {
      continue;
    }
    if (seenCodes.has(diag.code)) {
      continue;
    }
    const formatted = formatHoverForDiagnostic(diag);
    if (formatted) {
      seenCodes.add(diag.code);
      hovers.push(formatted);
    }
  }

  return hovers;
}

module.exports = {
  positionInRange,
  formatHoverForDiagnostic,
  getHoversAtPosition
};
