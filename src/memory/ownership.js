'use strict';

const { SymbolKind } = require('../semantic/symbol');

function isOwnershipBearingType(resolvedType) {
  if (!resolvedType) return false;
  if (resolvedType.ownership === 'owned' || resolvedType.ownership === 'borrow' || resolvedType.ownership === 'borrow_mut' || resolvedType.ownership === 'ptr') {
    return true;
  }
  if (resolvedType.kind === 'primitive' && resolvedType.name === 'string_owned') {
    return true;
  }
  if (resolvedType.kind === 'type_alias' && resolvedType.target) {
    return isOwnershipBearingType(resolvedType.target);
  }
  return false;
}

/**
 * Summarizes ownership-bearing symbols from `semanticResult` without duplicating TypeInfo.
 *
 * @param {object} semanticResult
 * @returns {{ ownershipSymbols: Array<object>, findings: Array<object> }}
 */
function analyzeOwnership(semanticResult) {
  const ownershipSymbols = [];
  const findings = [];

  for (const sym of semanticResult.symbols || []) {
    if (
      sym.kind === SymbolKind.VARIABLE ||
      sym.kind === SymbolKind.PARAMETER ||
      sym.kind === SymbolKind.FIELD ||
      sym.kind === SymbolKind.FUNCTION ||
      sym.kind === SymbolKind.METHOD
    ) {
      if (isOwnershipBearingType(sym.resolvedType)) {
        ownershipSymbols.push({
          symbolId: sym.id,
          name: sym.name,
          kind: sym.kind,
          ownership: sym.declaredType ? sym.declaredType.ownership : null
        });
      }
    }
  }

  return { ownershipSymbols, findings };
}

module.exports = {
  isOwnershipBearingType,
  analyzeOwnership
};
