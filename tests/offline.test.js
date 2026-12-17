'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const srcDir = path.join(root, 'src');

function collectJsFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectJsFiles(fullPath));
    } else if (entry.name.endsWith('.js')) {
      results.push(fullPath);
    }
  }
  return results;
}

test('runtime files contain no network, process, AI, or LSP dependencies', () => {
  const forbiddenPatterns = [
    [/\bchild_process\b/, 'child_process'],
    [/\b(?:spawn|execFile|execSync|spawnSync)\s*\(/, 'process execution'],
    [/\brequire\(\s*['"](?:cluster|dgram|dns|http|https|net|tls|worker_threads)['"]\s*\)/, 'network module'],
    [/\bfetch\s*\(/, 'fetch'],
    [/XMLHttpRequest|WebSocket/, 'browser network API'],
    [/vscode-language(?:server|client)|LanguageClient/i, 'LSP dependency']
  ];

  const files = collectJsFiles(srcDir);
  assert.ok(files.length >= 2);

  for (const filePath of files) {
    const source = fs.readFileSync(filePath, 'utf8');
    const rel = path.relative(root, filePath);
    for (const [pattern, label] of forbiddenPatterns) {
      assert.ok(!pattern.test(source), `${rel} must not contain ${label}`);
    }
  }
});

test('src/core, src/language, src/diagnostics, src/semantic, src/memory, src/ffi, and src/workspace modules do not import vscode', () => {
  const sharedDirs = ['core', 'language', 'diagnostics', 'semantic', 'memory', 'ffi', 'workspace'];
  for (const dirName of sharedDirs) {
    const dirFiles = collectJsFiles(path.join(srcDir, dirName));
    assert.ok(dirFiles.length >= 1, `Expected JS files in src/${dirName}`);

    for (const filePath of dirFiles) {
      const source = fs.readFileSync(filePath, 'utf8');
      const rel = path.relative(root, filePath);
      assert.ok(!/require\(\s*['"]vscode['"]\s*\)/.test(source), `${rel} must not import vscode`);
    }
  }
});
