'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  Severity,
  diagnoseSource,
  getFixesForDiagnostic,
  applyEdits,
  formatHoverForDiagnostic
} = require('../src/diagnostics');
const { analyzeMemory } = require('../src/memory');

test('ownership analysis summarizes owned, borrow, and string_owned symbols', () => {
  const source = `
void function process(borrow mut ptr int item, owned ptr int box, string_owned label) {
    print(label);
}
`;
  const mem = analyzeMemory(source);
  assert.ok(mem.ownershipSymbols.length >= 3);
  const names = mem.ownershipSymbols.map((s) => s.name);
  assert.ok(names.includes('item'));
  assert.ok(names.includes('box'));
  assert.ok(names.includes('label'));
});

test('nullability rules distinguish valid @Nullable pointers from missing @Nullable and non-pointer @Nullable', () => {
  const validSource = `
public type HWND = ptr void;

int function main() {
    @Nullable var ptr void raw = nullptr;
    @Nullable var HWND win = nullptr;
    return 0;
}
`;
  const validRes = diagnoseSource(validSource);
  assert.equal(validRes.diagnostics.length, 0, JSON.stringify(validRes.diagnostics));

  const invalidSource = `
int function main() {
    var ptr int p = nullptr;
    @Nullable var int count = 0;
    return count;
}
`;
  const invalidRes = diagnoseSource(invalidSource);
  const nullDiag = invalidRes.diagnostics.find((d) => d.code === 'NDA_MEM_NULLPTR_WITHOUT_NULLABLE');
  const nonPtrDiag = invalidRes.diagnostics.find((d) => d.code === 'NDA_MEM_NULLABLE_ON_NON_POINTER');

  assert.ok(nullDiag && nullDiag.severity === Severity.ERROR);
  assert.ok(nonPtrDiag && nonPtrDiag.severity === Severity.WARNING);

  // Quick fix adds @Nullable and clears the error on re-analysis
  const fixes = getFixesForDiagnostic(nullDiag, invalidSource);
  assert.equal(fixes.length, 1);
  const applied = applyEdits(invalidSource, fixes[0].edits);
  assert.equal(applied.applied, true);
  assert.ok(applied.text.includes('@Nullable var ptr int p = nullptr;'));

  const recheck = diagnoseSource(applied.text);
  assert.equal(recheck.diagnostics.some((d) => d.code === 'NDA_MEM_NULLPTR_WITHOUT_NULLABLE'), false);
});

test('borrow analysis flags repeated straight-line borrows and respects branch/reassignment boundaries', () => {
  const repeatedSource = `
import list;

int function main() {
    var list.List<int> xs = list.list_new<int>(4);
    list.list_push<int>(&xs, 1);
    list.list_push<int>(&xs, 2);
    return 0;
}
`;
  const repRes = diagnoseSource(repeatedSource);
  const borrowHints = repRes.diagnostics.filter((d) => d.code === 'NDA_MEM_REPEATED_BORROW');
  assert.equal(borrowHints.length, 1);
  assert.equal(borrowHints[0].severity, Severity.INFORMATION);

  const hover = formatHoverForDiagnostic(borrowHints[0]);
  assert.ok(hover && hover.markdown.includes('NDA_MEM_REPEATED_BORROW'));

  const branchedSource = `
import list;

int function main() {
    var list.List<int> xs = list.list_new<int>(4);
    if (true) {
        list.list_push<int>(&xs, 1);
    } else {
        list.list_push<int>(&xs, 2);
    }
    return 0;
}
`;
  const branchRes = diagnoseSource(branchedSource);
  assert.equal(branchRes.diagnostics.filter((d) => d.code === 'NDA_MEM_REPEATED_BORROW').length, 0);
});

test('allocation analysis checks memory.allocate pairing and gc.collect hints', () => {
  const pairedSource = `
int function main() {
    var buf = memory.allocate<byte>(64);
    defer memory.deallocate(buf);
    return 0;
}
`;
  const pairedRes = diagnoseSource(pairedSource);
  assert.equal(pairedRes.diagnostics.length, 0, JSON.stringify(pairedRes.diagnostics));

  const unpairedSource = `
int function main() {
    var buf = memory.allocate<byte>(64);
    gc.collect();
    return 0;
}
`;
  const unpairedRes = diagnoseSource(unpairedSource);
  const codes = unpairedRes.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('NDA_MEM_UNPAIRED_ALLOCATION'));
  assert.ok(codes.includes('NDA_MEM_EXPLICIT_GC_HINT'));
});
