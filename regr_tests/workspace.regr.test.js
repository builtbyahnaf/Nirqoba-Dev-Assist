'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { analyzeFile, findProjectRoot, createWorkspaceAnalyzer } = require('../src');

test('regression: standalone .nrqba file outside Nirqoba.toml project analyzes cleanly', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nda-standalone-'));
  try {
    const filePath = path.join(tempDir, 'solo.nrqba');
    const source = 'import result;\nint function main() { return 0; }\n';
    fs.writeFileSync(filePath, source, 'utf8');

    const rootInfo = findProjectRoot(filePath);
    assert.equal(rootInfo.projectRoot, null);

    const res = analyzeFile(source, { filePath });
    assert.equal(res.diagnostics.length, 0);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('regression: multiple simultaneous WorkspaceAnalyzers remain isolated', () => {
  const dirA = fs.mkdtempSync(path.join(os.tmpdir(), 'nda-iso-a-'));
  const dirB = fs.mkdtempSync(path.join(os.tmpdir(), 'nda-iso-b-'));
  try {
    fs.writeFileSync(path.join(dirA, 'mod.nrqba'), 'module shared_name;\npublic int function a() { return 1; }\n');
    fs.writeFileSync(path.join(dirB, 'mod.nrqba'), 'module shared_name;\npublic int function b() { return 2; }\n');

    const wsA = createWorkspaceAnalyzer({ projectRoot: dirA });
    const wsB = createWorkspaceAnalyzer({ projectRoot: dirB });
    wsA.indexWorkspace(dirA);
    wsB.indexWorkspace(dirB);

    assert.equal(wsA.getSummary().fileCount, 1);
    assert.equal(wsB.getSummary().fileCount, 1);
    assert.equal(wsA.getFileDiagnostics(path.join(dirA, 'mod.nrqba')).length, 0);
    assert.equal(wsB.getFileDiagnostics(path.join(dirB, 'mod.nrqba')).length, 0);

    wsA.dispose();
    wsB.dispose();
  } finally {
    fs.rmSync(dirA, { recursive: true, force: true });
    fs.rmSync(dirB, { recursive: true, force: true });
  }
});
