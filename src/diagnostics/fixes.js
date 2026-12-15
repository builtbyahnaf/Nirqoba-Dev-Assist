'use strict';

const { DEPRECATED_ALIAS_MAP } = require('./rules');

/**
 * Validates an array of source edits against source bounds and checks for overlaps.
 *
 * @param {Array<{ range: { start: { offset: number }, end: { offset: number } }, newText: string }>} edits
 * @param {number} sourceLength
 * @returns {{ valid: boolean, reason?: string, sortedEdits: Array<object> }}
 */
function validateEdits(edits, sourceLength) {
  if (!Array.isArray(edits) || edits.length === 0) {
    return { valid: false, reason: 'No edits provided.', sortedEdits: [] };
  }
  if (typeof sourceLength !== 'number' || sourceLength < 0) {
    return { valid: false, reason: 'Invalid source length.', sortedEdits: [] };
  }

  for (const edit of edits) {
    if (!edit || !edit.range || !edit.range.start || !edit.range.end || typeof edit.newText !== 'string') {
      return { valid: false, reason: 'Malformed edit object.', sortedEdits: [] };
    }
    const startOff = edit.range.start.offset;
    const endOff = edit.range.end.offset;
    if (
      !Number.isInteger(startOff) ||
      !Number.isInteger(endOff) ||
      startOff < 0 ||
      endOff < startOff ||
      endOff > sourceLength
    ) {
      return { valid: false, reason: `Out-of-bounds edit range [${startOff}, ${endOff}].`, sortedEdits: [] };
    }
  }

  const sorted = [...edits].sort((a, b) => {
    if (a.range.start.offset !== b.range.start.offset) {
      return a.range.start.offset - b.range.start.offset;
    }
    return a.range.end.offset - b.range.end.offset;
  });

  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const prevEnd = prev.range.end.offset;
    const currStart = curr.range.start.offset;
    const bothEmptySameSpot =
      prev.range.start.offset === prevEnd &&
      currStart === curr.range.end.offset &&
      prevEnd === currStart;

    if (currStart < prevEnd || bothEmptySameSpot) {
      return {
        valid: false,
        reason: `Overlapping edits at offset ${currStart}.`,
        sortedEdits: []
      };
    }
  }

  return { valid: true, sortedEdits: sorted };
}

/**
 * Applies validated non-overlapping edits to `source` without mutating unaffected text.
 *
 * @param {string} source
 * @param {Array<object>} edits
 * @returns {{ applied: boolean, text: string, reason?: string }}
 */
function applyEdits(source, edits) {
  if (typeof source !== 'string') {
    return { applied: false, text: '', reason: 'Source must be a string.' };
  }

  const validation = validateEdits(edits, source.length);
  if (!validation.valid) {
    return { applied: false, text: source, reason: validation.reason };
  }

  let result = source;
  // Apply from end to start so earlier offsets remain valid.
  for (let i = validation.sortedEdits.length - 1; i >= 0; i -= 1) {
    const edit = validation.sortedEdits[i];
    result =
      result.slice(0, edit.range.start.offset) +
      edit.newText +
      result.slice(edit.range.end.offset);
  }

  return { applied: true, text: result };
}

/**
 * Generates deterministic, safe quick fixes for a single NDA diagnostic.
 * Returns an empty array when no safe automatic correction exists.
 *
 * @param {object} diagnostic
 * @param {string} source
 * @returns {Array<object>}
 */
function getFixesForDiagnostic(diagnostic, source) {
  if (!diagnostic || typeof source !== 'string' || !diagnostic.range || !diagnostic.range.start || !diagnostic.range.end) {
    return [];
  }

  const startOff = diagnostic.range.start.offset;
  const endOff = diagnostic.range.end.offset;
  if (!Number.isInteger(startOff) || !Number.isInteger(endOff) || startOff < 0 || endOff < startOff || endOff > source.length) {
    return [];
  }

  const slice = source.slice(startOff, endOff);

  if (diagnostic.code === 'NDA_CONV_DEPRECATED_TYPE_ALIAS') {
    const replacement = DEPRECATED_ALIAS_MAP[slice];
    if (!replacement) {
      return [];
    }
    return [
      {
        title: `Replace '${slice}' with '${replacement}'`,
        kind: 'quickfix',
        diagnosticCode: diagnostic.code,
        isPreferred: true,
        safe: true,
        edits: [{ range: diagnostic.range, newText: replacement }]
      }
    ];
  }

  if (diagnostic.code === 'NDA_CONV_REGISTER_ORDER') {
    const match = /^(let|var)(\s+)register$/.exec(slice);
    if (!match) {
      return [];
    }
    const mutability = match[1];
    const whitespace = match[2];
    const replacement = `register${whitespace}${mutability}`;
    return [
      {
        title: `Move 'register' before '${mutability}'`,
        kind: 'quickfix',
        diagnosticCode: diagnostic.code,
        isPreferred: true,
        safe: true,
        edits: [{ range: diagnostic.range, newText: replacement }]
      }
    ];
  }

  if (diagnostic.code === 'NDA_MEM_NULLPTR_WITHOUT_NULLABLE') {
    if (!/^(?:register\s+)?(?:let|var)\b/.test(slice)) {
      return [];
    }
    const insertPos = diagnostic.range.start;
    return [
      {
        title: "Add '@Nullable' attribute",
        kind: 'quickfix',
        diagnosticCode: diagnostic.code,
        isPreferred: true,
        safe: true,
        edits: [{ range: { start: insertPos, end: insertPos }, newText: '@Nullable ' }]
      }
    ];
  }

  return [];
}

/**
 * Builds a single coordinated Fix-All action when 2 or more safe fixes exist.
 *
 * @param {Array<object>} diagnostics
 * @param {string} source
 * @returns {object | null}
 */
function getFixAllAction(diagnostics, source) {
  if (!Array.isArray(diagnostics) || typeof source !== 'string') {
    return null;
  }

  const allEdits = [];
  let fixCount = 0;

  for (const diag of diagnostics) {
    const fixes = getFixesForDiagnostic(diag, source);
    if (fixes.length > 0 && fixes[0].safe) {
      allEdits.push(...fixes[0].edits);
      fixCount += 1;
    }
  }

  if (fixCount < 2) {
    return null;
  }

  const validation = validateEdits(allEdits, source.length);
  if (!validation.valid) {
    return null;
  }

  return {
    title: `Fix all safe Nirqoba issues (${fixCount})`,
    kind: 'source.fixAll',
    diagnosticCode: null,
    isPreferred: false,
    safe: true,
    edits: validation.sortedEdits
  };
}

module.exports = {
  validateEdits,
  applyEdits,
  getFixesForDiagnostic,
  getFixAllAction
};
