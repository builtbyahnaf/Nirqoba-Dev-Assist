'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { analyzeFile, parseNirqobaToml } = require('../src');

test('regression: import string; and built-in text.* namespace produce zero diagnostics', () => {
  const source = [
    'import string;',
    'import list;',
    'int function main() {',
    '    let int n = text.code_point_count("abc");',
    '    return n - 3;',
    '}'
  ].join('\n');

  const res = analyzeFile(source);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics));
  assert.equal(res.syntax.imports.length, 2);
  assert.equal(res.syntax.imports[0].target, 'string');
});

test('regression: memory.allocate transferred into returned struct literal produces zero unpaired warning', () => {
  const source = [
    'class Canvas {',
    '    private owned ptr uint32 pixels;',
    '    public static function create() -> Canvas {',
    '        var ptr uint32 block = memory.allocate<uint32>(sizeof(uint32) * 4);',
    '        return Canvas { pixels: block };',
    '    }',
    '}'
  ].join('\n');

  const res = analyzeFile(source);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics));
});

test('regression: unclosed TOML array emits integer line number in diagnostic range', () => {
  const parsed = parseNirqobaToml('[build]\nlink_libs = ["user32"\n');
  assert.equal(parsed.valid, false);
  assert.equal(typeof parsed.diagnostics[0].range.end.line, 'number');
});

test('stress: handles lone CR line endings and deep nesting deterministically', () => {
  const crSource = 'int function main() {\r    let int x = 1;\r    return x;\r}\r';
  const res = analyzeFile(crSource);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics));

  const deepBlocks = `${'if (true) { '.repeat(25)}let int leaf = 1; print(leaf); ${'} '.repeat(25)}`;
  const deepSource = `int function main() { ${deepBlocks} return 0; }`;
  const deepRes = analyzeFile(deepSource);
  assert.equal(deepRes.diagnostics.length, 0, JSON.stringify(deepRes.diagnostics));
});
