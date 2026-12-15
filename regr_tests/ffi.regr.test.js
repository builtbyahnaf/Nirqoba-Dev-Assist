'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { diagnoseSource } = require('../src/diagnostics');
const { analyzeFfi } = require('../src/ffi');

test('regression: imported external field types inside @repr(C) do not trigger false errors', () => {
  const source = `
import types;

@repr(C)
public struct WindowState {
    public types.RECT bounds;
    public types.HWND hwnd;
}
`;
  const res = diagnoseSource(source);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics));
});

test('regression: non-struct ptr void alias is tracked without assuming platform semantics', () => {
  const source = `
public type OpaqueCtx = ptr void;

int function main() {
    @Nullable var OpaqueCtx ctx = nullptr;
    return 0;
}
`;
  const res = diagnoseSource(source);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics));
  assert.equal(res.ffi.opaqueHandles.length, 1);
  assert.equal(res.ffi.opaqueHandles[0].name, 'OpaqueCtx');
});

test('regression: malformed extern declaration does not crash analyzeFfi', () => {
  const malformed = 'extern "C" __stdcall void function (\n';
  assert.doesNotThrow(() => {
    const res = analyzeFfi(malformed);
    assert.ok(Array.isArray(res.findings));
  });
});
