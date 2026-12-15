'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  Severity,
  diagnoseSource,
  formatHoverForDiagnostic
} = require('../src/diagnostics');
const { analyzeFfi } = require('../src/ffi');

test('valid extern "C", @repr(C) structs, and opaque ptr void handles produce zero diagnostics', () => {
  const source = `
public type HWND = ptr void;
public type VkInstance = ptr void;

@repr(C)
public struct PointC {
    public int32 x;
    public int32 y;
}

@repr(C)
struct WndClassC {
    public uint32 style;
    public ptr fn(HWND, uint32) -> int64 lpfnWndProc;
    public HWND parent;
}

extern "C" __stdcall void function Sleep(uint32 ms);
extern "C" __cdecl int32 function printf(ptr byte fmt, ...);
extern "C" void function draw_point(PointC p);
`;

  const res = diagnoseSource(source);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics));
  assert.equal(res.ffi.stats.externCount, 3);
  assert.equal(res.ffi.stats.reprCStructCount, 2);
  assert.equal(res.ffi.stats.opaqueHandleCount, 2);
});

test('calling convention validation catches variadic callee-cleanup and conflicting conventions', () => {
  const source = `
extern "C" __stdcall int32 function bad_varargs(ptr byte fmt, ...);
extern "C" __stdcall __cdecl void function bad_conflict();
extern "stdcall" __cdecl void function bad_abi_conflict();
`;

  const res = diagnoseSource(source);
  const codes = res.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('NDA_FFI_VARIADIC_CALLCONV'));
  assert.equal(codes.filter((c) => c === 'NDA_FFI_CONFLICTING_CALLCONV').length, 2);

  const varDiag = res.diagnostics.find((d) => d.code === 'NDA_FFI_VARIADIC_CALLCONV');
  assert.equal(varDiag.severity, Severity.ERROR);
  const hover = formatHoverForDiagnostic(varDiag);
  assert.ok(hover && hover.markdown.includes('NDA_FFI_VARIADIC_CALLCONV'));
});

test('platform calling convention warnings apply only when target is explicitly configured', () => {
  const source = `
extern "C" __stdcall void function Sleep(uint32 ms);
extern "C" __sysv64 void function linux_fn();
`;

  // Without target: no platform-specific assumptions
  const noTarget = analyzeFfi(source);
  assert.equal(noTarget.findings.length, 0);

  // With linux target: __stdcall triggers warning
  const linuxRes = diagnoseSource(source, { target: 'linux-x64' });
  assert.equal(linuxRes.diagnostics.filter((d) => d.code === 'NDA_FFI_PLATFORM_CALLCONV').length, 1);

  // With win32 target: __sysv64 triggers warning
  const winRes = diagnoseSource(source, { target: 'win32-x64' });
  assert.equal(winRes.diagnostics.filter((d) => d.code === 'NDA_FFI_PLATFORM_CALLCONV').length, 1);
});

test('@repr(C) validation catches generics, managed fields, nested non-C structs, and extern by-value structs', () => {
  const source = `
struct PlainInner {
    public int32 v;
}

@repr(C)
struct GenericC<T> {
    public int32 id;
}

@repr(C)
struct BadFields {
    public string_owned name;
    public PlainInner inner;
}

@repr(C)
class NotAStruct {
    private int32 x;
}

extern "C" void function take_plain(PlainInner p);
`;

  const res = diagnoseSource(source);
  const codes = res.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('NDA_FFI_REPR_C_GENERIC'));
  assert.ok(codes.includes('NDA_FFI_REPR_C_MANAGED_FIELD'));
  assert.ok(codes.includes('NDA_FFI_REPR_C_NESTED_NON_C'));
  assert.ok(codes.includes('NDA_FFI_REPR_C_NON_STRUCT'));
  assert.ok(codes.includes('NDA_FFI_NON_REPR_C_IN_EXTERN'));
});
