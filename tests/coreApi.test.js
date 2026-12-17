'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const core = require('../src');

test('public core exports all expected APIs and version metadata', () => {
  assert.equal(core.SCHEMA_VERSION, 1);
  assert.equal(core.LANGUAGE_VERSION, '0.996-prerelease');
  assert.equal(typeof core.PACKAGE_VERSION, 'string');

  for (const fnName of [
    'analyzeFile',
    'diagnoseSource',
    'analyzeSemantics',
    'analyzeMemory',
    'analyzeFfi',
    'getRuleMetadata',
    'getFixesForDiagnostic',
    'getFixAllAction',
    'applyEdits',
    'validateEdits',
    'formatHoverForDiagnostic',
    'getHoversAtPosition',
    'createWorkspaceAnalyzer',
    'analyzeWorkspace'
  ]) {
    assert.equal(typeof core[fnName], 'function', `Expected export ${fnName}`);
  }
});

test('analyzeFile returns JSON-serializable versioned schema and matches diagnoseSource', () => {
  const source = 'int function main() {\n    let i32 x = 1 as i32;\n    return 0;\n}\n';
  const fileRes = core.analyzeFile(source, { filePath: 'demo.nrqba' });
  const diagRes = core.diagnoseSource(source);

  assert.equal(fileRes.schemaVersion, 1);
  assert.equal(fileRes.languageVersion, '0.996-prerelease');
  assert.equal(fileRes.source.path, 'demo.nrqba');
  assert.equal(fileRes.source.lineCount, 5);
  assert.deepEqual(fileRes.diagnostics, diagRes.diagnostics);

  // Must serialize cleanly with zero circular references
  const serialized = JSON.stringify(fileRes);
  assert.ok(serialized.length > 0);
});

test('analyzeFile handles invalid arguments, empty source, and malformed syntax predictably', () => {
  assert.throws(() => core.analyzeFile(null), TypeError);
  assert.throws(() => core.analyzeFile(123), TypeError);
  assert.throws(() => core.analyzeFile('int function main() {}', 'bad-opts'), TypeError);

  const emptyRes = core.analyzeFile('');
  assert.equal(emptyRes.syntax.isEmpty, true);
  assert.equal(emptyRes.diagnostics[0].code, 'NDA_DIAG_EMPTY_FILE');

  const malformedRes = core.analyzeFile('int function broken( {');
  assert.ok(malformedRes.diagnostics.length >= 1);
});
