'use strict';

/**
 * Symbol kinds supported by Nirqoba 0.996-prerelease semantic analysis.
 */
const SymbolKind = Object.freeze({
  MODULE: 'module',
  IMPORT: 'import',
  VARIABLE: 'variable',
  CONSTANT: 'constant',
  PARAMETER: 'parameter',
  FUNCTION: 'function',
  EXTERN_FUNCTION: 'extern_function',
  METHOD: 'method',
  FIELD: 'field',
  STRUCT: 'struct',
  CLASS: 'class',
  ENUM: 'enum',
  ENUM_VARIANT: 'enum_variant',
  INTERFACE: 'interface',
  TYPE_ALIAS: 'type_alias',
  TYPE_PARAMETER: 'type_parameter'
});

/**
 * Generates a deterministic, source-based symbol ID.
 *
 * @param {string} kind
 * @param {string} name
 * @param {number} scopeId
 * @param {number} offset
 * @returns {string}
 */
function makeSymbolId(kind, name, scopeId, offset) {
  return `${kind}:${scopeId}:${name}@${offset}`;
}

/**
 * Creates a normalized semantic symbol record.
 *
 * @param {object} params
 * @returns {object}
 */
function createSymbol({
  kind,
  name,
  scopeId,
  declarationRange,
  visibility = null,
  declaredType = null,
  resolvedType = null,
  mutability = null,
  metadata = null
}) {
  const offset = declarationRange && declarationRange.start
    ? declarationRange.start.offset
    : 0;

  return {
    id: makeSymbolId(kind, name, scopeId, offset),
    name,
    kind,
    scopeId,
    declarationRange,
    visibility,
    declaredType,
    resolvedType,
    mutability,
    metadata: metadata || {},
    references: []
  };
}

module.exports = {
  SymbolKind,
  makeSymbolId,
  createSymbol
};
