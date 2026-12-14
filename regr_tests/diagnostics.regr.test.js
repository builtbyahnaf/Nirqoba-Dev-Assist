'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { diagnoseSource } = require('../src/diagnostics');

test('regression: valid register usage without address-of produces zero diagnostics', () => {
  const source = `
int function sum_loop(int n) {
    register var int total = 0;
    var int i = 0;
    while (i < n) {
        total = total + i;
        i = i + 1;
    }
    return total;
}
`;
  const result = diagnoseSource(source);
  assert.equal(result.diagnostics.length, 0, JSON.stringify(result.diagnostics));
});

test('regression: deprecated alias names inside comments or strings do not trigger warnings', () => {
  const source = `
// Do not use i32 or f64
int function main() {
    let string note = "prefer int32 over i32 and double over f64";
    print(note);
    return 0;
}
`;
  const result = diagnoseSource(source);
  assert.equal(result.diagnostics.length, 0, JSON.stringify(result.diagnostics));
});
