'use strict';

const { SymbolKind } = require('../semantic/symbol');

function resolvesToOpaqueVoidPointer(resolvedType) {
  if (!resolvedType) return false;
  if (resolvedType.kind === 'type_alias' && resolvedType.target) {
    return resolvesToOpaqueVoidPointer(resolvedType.target);
  }
  return (
    resolvedType.kind === 'pointer' &&
    resolvedType.inner &&
    resolvedType.inner.kind === 'primitive' &&
    resolvedType.inner.name === 'void'
  );
}

/**
 * Identifies `type Handle = ptr void;` opaque FFI handle aliases from `semanticResult`
 * without hardcoding platform-specific Win32/Vulkan handle tables.
 *
 * @param {object} semanticResult
 * @returns {{ opaqueHandles: Array<object>, findings: Array<object> }}
 */
function analyzeHandles(semanticResult) {
  const opaqueHandles = [];
  const findings = [];

  for (const sym of semanticResult.symbols || []) {
    if (sym.kind === SymbolKind.TYPE_ALIAS && resolvesToOpaqueVoidPointer(sym.resolvedType)) {
      opaqueHandles.push({
        symbolId: sym.id,
        name: sym.name,
        declarationRange: sym.declarationRange
      });
    }
  }

  return { opaqueHandles, findings };
}

module.exports = {
  resolvesToOpaqueVoidPointer,
  analyzeHandles
};
