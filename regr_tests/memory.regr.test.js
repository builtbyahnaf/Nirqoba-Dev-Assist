'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { diagnoseSource } = require('../src/diagnostics');

test('regression: bitwise AND operator does not trigger repeated-borrow hint', () => {
  const source = `
int function main() {
    let int a = 15;
    let int mask = 7;
    let int r1 = a & mask;
    let int r2 = a & mask;
    return r1 + r2;
}
`;
  const res = diagnoseSource(source);
  assert.equal(res.diagnostics.filter((d) => d.code === 'NDA_MEM_REPEATED_BORROW').length, 0);
});

test('regression: malformed memory code does not crash analyzeMemory', () => {
  const malformed = `
int function main() {
    var ptr int p = nullptr
    var buf = memory.allocate<byte>(
`;
  assert.doesNotThrow(() => {
    const res = diagnoseSource(malformed);
    assert.ok(Array.isArray(res.diagnostics));
  });
});
