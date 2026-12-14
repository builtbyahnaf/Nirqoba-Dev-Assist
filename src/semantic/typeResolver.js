'use strict';

const { SymbolKind } = require('./symbol');
const { parseTypeRef } = require('./typeInfo');

const BUILTIN_GENERIC_TYPES = new Set([
  'List', 'HashMap', 'Set', 'Result', 'Option',
  'Task', 'Channel', 'Mutex', 'PixelBuffer', 'NativeWindow',
  'Timer', 'File', 'Metadata', 'Rng', 'Terminal', 'KeyEvent',
  'Vec2', 'Vec3', 'Vec4', 'Mat4', 'array_view'
]);

/**
 * Resolves a parsed TypeInfo against the current lexical scope and imports.
 * Distinguishes primitive, user-defined, aliased, potentially-external, and unresolved types.
 *
 * @param {object | null} typeInfo
 * @param {number} scopeId
 * @param {{ scopeTree: object, importsByName: Map<string, object> }} context
 * @param {Set<string>} [visitedAliases]
 * @returns {object | null}
 */
function resolveTypeRef(typeInfo, scopeId, context, visitedAliases = new Set()) {
  if (!typeInfo) return null;

  if (typeInfo.kind === 'primitive') {
    return {
      status: 'resolved',
      kind: 'primitive',
      name: typeInfo.baseName,
      ownership: typeInfo.ownership
    };
  }

  if (typeInfo.kind === 'pointer' || typeInfo.kind === 'borrow' || typeInfo.kind === 'owned') {
    return {
      status: 'resolved',
      kind: typeInfo.kind,
      ownership: typeInfo.ownership,
      inner: resolveTypeRef(typeInfo.inner, scopeId, context, visitedAliases)
    };
  }

  if (typeInfo.kind === 'array_view' || typeInfo.kind === 'fixed_array') {
    return {
      status: 'resolved',
      kind: typeInfo.kind,
      ownership: typeInfo.ownership,
      elementType: resolveTypeRef(typeInfo.elementType, scopeId, context, visitedAliases)
    };
  }

  if (typeInfo.kind === 'function') {
    return {
      status: 'resolved',
      kind: 'function',
      returnType: resolveTypeRef(typeInfo.returnType, scopeId, context, visitedAliases)
    };
  }

  if (typeInfo.kind === 'tuple') {
    return { status: 'resolved', kind: 'tuple' };
  }

  // Qualified module type: `mod.Type` or `mod::Type`
  if (typeInfo.modulePrefix) {
    const resolvedGenerics = Array.isArray(typeInfo.generics)
      ? typeInfo.generics.map((g) => resolveTypeRef(g, scopeId, context, visitedAliases))
      : [];

    if (context.importsByName.has(typeInfo.modulePrefix)) {
      return {
        status: 'potentially_external',
        kind: typeInfo.kind,
        module: typeInfo.modulePrefix,
        name: typeInfo.symbolName,
        generics: resolvedGenerics
      };
    }

    // Could be an enum/class static type or unknown module
    const prefixSym = context.scopeTree.lookup(scopeId, typeInfo.modulePrefix);
    if (prefixSym) {
      return {
        status: 'resolved',
        kind: typeInfo.kind,
        symbolId: prefixSym.id,
        name: typeInfo.baseName,
        generics: resolvedGenerics
      };
    }

    return {
      status: 'unresolved',
      kind: typeInfo.kind,
      name: typeInfo.baseName,
      generics: resolvedGenerics
    };
  }

  // Unqualified named or generic type
  const name = typeInfo.symbolName || typeInfo.baseName;
  const resolvedGenerics = Array.isArray(typeInfo.generics)
    ? typeInfo.generics.map((g) => resolveTypeRef(g, scopeId, context, visitedAliases))
    : [];

  const sym = context.scopeTree.lookup(scopeId, name);
  if (sym) {
    if (sym.kind === SymbolKind.TYPE_ALIAS && sym.metadata && sym.metadata.targetTypeText) {
      if (visitedAliases.has(sym.name)) {
        return { status: 'unresolved', kind: 'cyclic_alias', name };
      }
      const nextVisited = new Set(visitedAliases);
      nextVisited.add(sym.name);
      const targetParsed = parseTypeRef(sym.metadata.targetTypeText);
      const targetResolved = resolveTypeRef(targetParsed, sym.scopeId, context, nextVisited);
      return {
        status: targetResolved ? targetResolved.status : 'resolved',
        kind: 'type_alias',
        symbolId: sym.id,
        name,
        target: targetResolved
      };
    }

    return {
      status: 'resolved',
      kind: sym.kind,
      symbolId: sym.id,
      name,
      generics: resolvedGenerics
    };
  }

  if (BUILTIN_GENERIC_TYPES.has(name)) {
    return {
      status: 'built_in',
      kind: typeInfo.kind,
      name,
      generics: resolvedGenerics
    };
  }

  return {
    status: 'unresolved',
    kind: typeInfo.kind,
    name,
    generics: resolvedGenerics
  };
}

/**
 * Collects any definitely unresolved type leaf names from a resolved TypeInfo tree.
 */
function collectUnresolvedTypeNames(resolvedType, out = []) {
  if (!resolvedType) return out;
  if (resolvedType.status === 'unresolved') {
    out.push(resolvedType.name);
  }
  if (resolvedType.inner) collectUnresolvedTypeNames(resolvedType.inner, out);
  if (resolvedType.elementType) collectUnresolvedTypeNames(resolvedType.elementType, out);
  if (resolvedType.returnType) collectUnresolvedTypeNames(resolvedType.returnType, out);
  if (Array.isArray(resolvedType.generics)) {
    for (const g of resolvedType.generics) {
      collectUnresolvedTypeNames(g, out);
    }
  }
  return out;
}

module.exports = {
  BUILTIN_GENERIC_TYPES,
  resolveTypeRef,
  collectUnresolvedTypeNames
};
