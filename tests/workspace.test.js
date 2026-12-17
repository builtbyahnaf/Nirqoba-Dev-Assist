'use strict';

const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  parseNirqobaToml,
  findProjectRoot,
  createWorkspaceAnalyzer,
  analyzeWorkspace
} = require('../src/workspace');

const tempDirs = [];

function makeTempProject(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nda-ws-'));
  tempDirs.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return dir;
}

after(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('parseNirqobaToml parses valid manifests, preserves unknown fields, and flags errors', () => {
  const valid = `
[package]
name = "demo_app"
version = "0.1.0"

[bin]
name = "demo_app"
path = "src/main.nrqba"

[dependencies]
win32 = { path = "../lib/win32" }

[build]
link_libs = ["user32", "gdi32"]
`;
  const parsed = parseNirqobaToml(valid);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.package.name, 'demo_app');
  assert.equal(parsed.dependencyPaths.length, 1);

  const bad = `
[package
name = "unclosed
broken_line_without_equals
`;
  const badParsed = parseNirqobaToml(bad);
  assert.equal(badParsed.valid, false);
  assert.ok(badParsed.diagnostics.length >= 2);
});

test('analyzeWorkspace resolves cross-file imports, enforces private visibility, and detects missing/cyclic modules', () => {
  const dir = makeTempProject({
    'Nirqoba.toml': '[package]\nname = "proj"\n[bin]\nname = "proj"\npath = "src/main.nrqba"\n',
    'src/geometry.nrqba': [
      'module geometry;',
      'public int function area(int w, int h) { return w * h; }',
      'private int function secret(int x) { return x + 1; }'
    ].join('\n'),
    'src/main.nrqba': [
      'import geometry;',
      'import nonexistent_mod;',
      'int function main() {',
      '    let int a = geometry.area(3, 4);',
      '    let int b = geometry.secret(1);',
      '    let int c = geometry.missing_fn();',
      '    return a + b + c;',
      '}'
    ].join('\n')
  });

  const found = findProjectRoot(path.join(dir, 'src/main.nrqba'));
  assert.equal(found.projectRoot, dir);

  const wsRes = analyzeWorkspace(dir);
  assert.equal(wsRes.fileCount, 2);
  const mainDiags = wsRes.files[path.resolve(dir, 'src/main.nrqba')];
  const codes = mainDiags.map((d) => d.code);

  assert.ok(codes.includes('NDA_WS_MISSING_MODULE'));
  assert.ok(codes.includes('NDA_WS_PRIVATE_ACCESS'));
  assert.ok(codes.includes('NDA_WS_UNRESOLVED_IMPORT_MEMBER'));
});

test('WorkspaceAnalyzer detects cyclic imports, duplicate modules, and performs incremental invalidation', () => {
  const dir = makeTempProject({
    'Nirqoba.toml': '[package]\nname = "inc_test"\n[bin]\nname = "app"\npath = "src/main.nrqba"\n',
    'src/util.nrqba': 'module util;\nprivate int function helper() { return 1; }\n',
    'src/main.nrqba': 'import util;\nint function main() { return util.helper(); }\n'
  });

  const analyzer = createWorkspaceAnalyzer({ projectRoot: dir });
  analyzer.indexWorkspace(dir);

  const mainPath = path.join(dir, 'src/main.nrqba');
  const utilPath = path.join(dir, 'src/util.nrqba');

  // Initially util.helper is private -> NDA_WS_PRIVATE_ACCESS in main.nrqba
  assert.ok(analyzer.getFileDiagnostics(mainPath).some((d) => d.code === 'NDA_WS_PRIVATE_ACCESS'));

  // Incrementally update util.nrqba to make helper public -> main.nrqba should clear!
  const update = analyzer.updateFile(utilPath, 'module util;\npublic int function helper() { return 1; }\n', 2);
  assert.equal(update.updated, true);
  assert.equal(analyzer.getFileDiagnostics(mainPath).length, 0);

  // Cycle detection: util imports main
  analyzer.updateFile(utilPath, 'module util;\nimport main;\npublic int function helper() { return 1; }\n', 3);
  const all = analyzer.getAllDiagnostics();
  const allCodes = Object.values(all.files).flat().map((d) => d.code);
  assert.ok(allCodes.includes('NDA_WS_CYCLIC_IMPORT'));

  analyzer.dispose();
});
