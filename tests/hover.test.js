'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  diagnoseSource,
  formatHoverForDiagnostic,
  getHoversAtPosition
} = require('../src/diagnostics');

test('formatHoverForDiagnostic includes rule ID, description, rationale, example, suggestion, and version', () => {
  const source = 'int function main() { let i32 x = 1; return 0; }\n';
  const res = diagnoseSource(source);
  assert.equal(res.diagnostics.length, 1);

  const hover = formatHoverForDiagnostic(res.diagnostics[0]);
  assert.ok(hover);
  assert.match(hover.markdown, /NDA_CONV_DEPRECATED_TYPE_ALIAS/);
  assert.match(hover.markdown, /\*\*Why:\*\*/);
  assert.match(hover.markdown, /\*\*Example:\*\*/);
  assert.match(hover.markdown, /\*\*Suggested fix:\*\*/);
  assert.match(hover.markdown, /0\.996-prerelease/);
});

test('getHoversAtPosition returns matching hover and handles unknown codes gracefully', () => {
  const source = 'int function main() {\n    let i32 x = 1;\n    return 0;\n}\n';
  const res = diagnoseSource(source);

  const hit = getHoversAtPosition(res.diagnostics, { line: 1, column: 9 });
  assert.equal(hit.length, 1);
  assert.equal(hit[0].code, 'NDA_CONV_DEPRECATED_TYPE_ALIAS');

  const miss = getHoversAtPosition(res.diagnostics, { line: 0, column: 0 });
  assert.equal(miss.length, 0);

  const unknown = formatHoverForDiagnostic({ code: 'NDA_UNKNOWN_999', range: res.diagnostics[0].range });
  assert.equal(unknown, null);
});
