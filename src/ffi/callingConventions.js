'use strict';

const VALID_ABI_STRINGS = new Set([
  'C', 'cdecl', 'stdcall', 'system',
  'fastcall', 'win64', 'sysv64', 'vectorcall'
]);

const CALLEE_CLEANUP_CONVENTIONS = new Set([
  '__stdcall', 'stdcall',
  '__fastcall', 'fastcall',
  '__vectorcall', 'vectorcall'
]);

const WINDOWS_CONVENTIONS = new Set([
  '__stdcall', 'stdcall',
  '__win64', 'win64',
  '__fastcall', 'fastcall',
  '__vectorcall', 'vectorcall'
]);

const SYSV_CONVENTIONS = new Set(['__sysv64', 'sysv64']);

function normalizeConventionName(conv) {
  return typeof conv === 'string' ? conv.replace(/^__/, '') : null;
}

/**
 * Validates `extern` declaration ABI strings, calling conventions, variadic rules,
 * and optional target-platform applicability.
 *
 * @param {object} ast
 * @param {{ target?: string | null }} [options]
 * @returns {{ ffiDeclarations: Array<object>, findings: Array<object> }}
 */
function analyzeCallingConventions(ast, options = {}) {
  const ffiDeclarations = [];
  const findings = [];
  const target = typeof options.target === 'string' && options.target.trim()
    ? options.target.trim().toLowerCase()
    : null;

  for (const decl of ast.declarations || []) {
    if (decl.kind !== 'ExternDecl') continue;

    const callConvs = Array.isArray(decl.callConvs)
      ? decl.callConvs
      : (decl.callConv ? [decl.callConv] : []);
    const isVariadic = Array.isArray(decl.params) && decl.params.some((p) => p && p.kind === 'VariadicParam');

    ffiDeclarations.push({
      name: decl.name,
      abi: decl.abi,
      callConvs,
      isVariadic,
      range: decl.range
    });

    if (decl.abi && !VALID_ABI_STRINGS.has(decl.abi)) {
      findings.push({
        code: 'NDA_FFI_UNKNOWN_ABI',
        severity: 'warning',
        message: `Unrecognized extern ABI string '"${decl.abi}"' on '${decl.name || 'extern'}'.`,
        range: decl.range
      });
    }

    // Check duplicate or conflicting calling conventions
    const abiSpecific = decl.abi && decl.abi !== 'C' && decl.abi !== 'system' ? decl.abi : null;
    if (callConvs.length > 1) {
      findings.push({
        code: 'NDA_FFI_CONFLICTING_CALLCONV',
        severity: 'error',
        message: `Duplicate or conflicting calling conventions (${callConvs.join(', ')}) on extern '${decl.name || ''}' (NRQ3015).`,
        range: decl.range
      });
    } else if (abiSpecific && callConvs.length === 1 && normalizeConventionName(callConvs[0]) !== abiSpecific) {
      findings.push({
        code: 'NDA_FFI_CONFLICTING_CALLCONV',
        severity: 'error',
        message: `Conflicting ABI '"${decl.abi}"' and calling convention '${callConvs[0]}' on extern '${decl.name || ''}' (NRQ3015).`,
        range: decl.range
      });
    }

    // Variadic restriction: callee-cleanup conventions cannot be variadic (NRQ3015)
    if (isVariadic) {
      const effectiveConv = callConvs[0] || abiSpecific;
      if (effectiveConv && CALLEE_CLEANUP_CONVENTIONS.has(effectiveConv)) {
        findings.push({
          code: 'NDA_FFI_VARIADIC_CALLCONV',
          severity: 'error',
          message: `Variadic extern '${decl.name || ''}' cannot use callee-cleanup calling convention '${effectiveConv}'; use '__cdecl' (NRQ3015).`,
          range: decl.range
        });
      }
    }

    // Platform-specific check ONLY when target is explicitly provided
    if (target) {
      const effectiveConv = callConvs[0] || abiSpecific;
      const isWinTarget = target.includes('win') || target.includes('msvc') || target.includes('mingw');
      const isUnixTarget = target.includes('linux') || target.includes('darwin') || target.includes('macos') || target.includes('sysv');

      if (effectiveConv && isUnixTarget && WINDOWS_CONVENTIONS.has(effectiveConv)) {
        findings.push({
          code: 'NDA_FFI_PLATFORM_CALLCONV',
          severity: 'warning',
          message: `Calling convention '${effectiveConv}' on '${decl.name || ''}' is Windows-specific and may not apply to target '${options.target}'.`,
          range: decl.range
        });
      } else if (effectiveConv && isWinTarget && SYSV_CONVENTIONS.has(effectiveConv)) {
        findings.push({
          code: 'NDA_FFI_PLATFORM_CALLCONV',
          severity: 'warning',
          message: `Calling convention '${effectiveConv}' on '${decl.name || ''}' is SysV x86_64-specific and may not apply to target '${options.target}'.`,
          range: decl.range
        });
      }
    }
  }

  return { ffiDeclarations, findings };
}

module.exports = {
  VALID_ABI_STRINGS,
  CALLEE_CLEANUP_CONVENTIONS,
  analyzeCallingConventions
};
