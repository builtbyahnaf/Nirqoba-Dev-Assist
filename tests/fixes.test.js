'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  diagnoseSource,
  validateEdits,
  applyEdits,
  getFixesForDiagnostic,
  getFixAllAction
} = require('../src/diagnostics');

test('quick fixes replace all deprecated numeric aliases and clear diagnostics on re-analysis', () => {
  const source = [
    '// Keep i32 and f64 in comments untouched',
    'int function main() {',
    '    let string msg = "keep u32 and i64 in strings";',
    '    let i8 a = 1 as i8;',
    '    let i16 b = 2 as i16;',
    '    let i32 c = 3 as i32;',
    '    let i64 d = 4 as i64;',
    '    let u8 e = 5 as u8;',
    '    let u16 f = 6 as u16;',
    '    let u32 g = 7 as u32;',
    '    let u64 h = 8 as u64;',
    '    let f32 x = 1.5 as f32;',
    '    let f64 y = 2.5 as f64;',
    '    return 0;',
    '}'
  ].join('\n');

  const initial = diagnoseSource(source);
  assert.equal(initial.diagnostics.length, 20);

  const fixAll = getFixAllAction(initial.diagnostics, source);
  assert.ok(fixAll);
  assert.equal(fixAll.edits.length, 20);

  const applied = applyEdits(source, fixAll.edits);
  assert.equal(applied.applied, true);
  assert.ok(applied.text.includes('// Keep i32 and f64 in comments untouched'));
  assert.ok(applied.text.includes('"keep u32 and i64 in strings"'));
  assert.ok(applied.text.includes('let int32 c = 3 as int32;'));
  assert.ok(applied.text.includes('let double y = 2.5 as double;'));

  const after = diagnoseSource(applied.text);
  assert.equal(after.diagnostics.length, 0, JSON.stringify(after.diagnostics));
});

test('quick fix corrects register modifier placement and preserves whitespace', () => {
  const source = [
    'int function main() {',
    '    var   register int i = 0;',
    '    let register int k = 1;',
    '    return i + k;',
    '}'
  ].join('\n');

  const initial = diagnoseSource(source);
  const regDiags = initial.diagnostics.filter((d) => d.code === 'NDA_CONV_REGISTER_ORDER');
  assert.equal(regDiags.length, 2);

  const fixAll = getFixAllAction(regDiags, source);
  assert.ok(fixAll);
  const applied = applyEdits(source, fixAll.edits);
  assert.equal(applied.applied, true);
  assert.ok(applied.text.includes('register   var int i = 0;'));
  assert.ok(applied.text.includes('register let int k = 1;'));

  const after = diagnoseSource(applied.text);
  assert.equal(after.diagnostics.length, 0, JSON.stringify(after.diagnostics));
});

test('validateEdits and applyEdits reject overlapping and out-of-bounds ranges', () => {
  const source = 'let i32 x = 1;';

  const overlap = validateEdits(
    [
      { range: { start: { offset: 4 }, end: { offset: 7 } }, newText: 'int32' },
      { range: { start: { offset: 5 }, end: { offset: 8 } }, newText: 'x' }
    ],
    source.length
  );
  assert.equal(overlap.valid, false);

  const outOfBounds = applyEdits(source, [
    { range: { start: { offset: 0 }, end: { offset: 999 } }, newText: 'bad' }
  ]);
  assert.equal(outOfBounds.applied, false);
  assert.equal(outOfBounds.text, source);
});

test('diagnostics without safe automatic fixes return empty fix list', () => {
  const source = 'trait Foo { void function bar(); }\n';
  const res = diagnoseSource(source);
  assert.ok(res.diagnostics.length >= 1);
  const fixes = getFixesForDiagnostic(res.diagnostics[0], source);
  assert.deepEqual(fixes, []);
});
