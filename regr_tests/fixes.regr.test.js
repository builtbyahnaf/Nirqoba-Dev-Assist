'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { getFixesForDiagnostic } = require('../src/diagnostics');

test('regression: stale range slice mismatch returns no fix instead of corrupting source', () => {
  const source = 'int function main() { let int32 x = 1; return 0; }';
  const staleDiag = {
    code: 'NDA_CONV_DEPRECATED_TYPE_ALIAS',
    range: {
      start: { line: 0, column: 26, offset: 26 },
      end: { line: 0, column: 29, offset: 29 }
    }
  };
  const fixes = getFixesForDiagnostic(staleDiag, source);
  assert.deepEqual(fixes, []);
});

test('regression: register fix rejects mismatched slice safely', () => {
  const source = 'int function main() { register var int i = 0; return 0; }';
  const badDiag = {
    code: 'NDA_CONV_REGISTER_ORDER',
    range: {
      start: { line: 0, column: 22, offset: 22 },
      end: { line: 0, column: 34, offset: 34 }
    }
  };
  const fixes = getFixesForDiagnostic(badDiag, source);
  assert.deepEqual(fixes, []);
});
