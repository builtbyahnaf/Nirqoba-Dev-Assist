'use strict';

const ScopeKind = Object.freeze({
  MODULE: 'module',
  FUNCTION: 'function',
  CLASS: 'class',
  STRUCT: 'struct',
  INTERFACE: 'interface',
  IMPL: 'impl',
  BLOCK: 'block'
});

/**
 * Hierarchical lexical scope table for Nirqoba 0.996-prerelease.
 */
class ScopeTree {
  constructor() {
    this.scopes = new Map();
    this.nextId = 1;
  }

  /**
   * Creates and registers a new scope.
   *
   * @param {string} kind
   * @param {string | null} name
   * @param {number | null} parentId
   * @param {object} range
   * @returns {object}
   */
  createScope(kind, name, parentId, range) {
    const id = this.nextId++;
    const scope = {
      id,
      kind,
      name: name || null,
      parentId: parentId || null,
      range,
      children: [],
      symbols: new Map()
    };
    this.scopes.set(id, scope);
    if (parentId && this.scopes.has(parentId)) {
      this.scopes.get(parentId).children.push(id);
    }
    return scope;
  }

  getScope(scopeId) {
    return this.scopes.get(scopeId) || null;
  }

  /**
   * Registers a symbol in `scopeId`. Returns `{ ok: false, existing }` if
   * a symbol with the same name already exists in this exact scope.
   *
   * @param {number} scopeId
   * @param {object} symbol
   * @returns {{ ok: boolean, existing?: object }}
   */
  define(scopeId, symbol) {
    const scope = this.scopes.get(scopeId);
    if (!scope) {
      throw new Error(`Scope ${scopeId} does not exist`);
    }
    if (scope.symbols.has(symbol.name)) {
      return { ok: false, existing: scope.symbols.get(symbol.name) };
    }
    scope.symbols.set(symbol.name, symbol);
    return { ok: true };
  }

  /**
   * Looks up a symbol by name in `scopeId` and its ancestor chain (lexical scoping).
   *
   * @param {number} scopeId
   * @param {string} name
   * @returns {object | null}
   */
  lookup(scopeId, name) {
    let currId = scopeId;
    while (currId !== null && currId !== undefined) {
      const scope = this.scopes.get(currId);
      if (!scope) break;
      if (scope.symbols.has(name)) {
        return scope.symbols.get(name);
      }
      currId = scope.parentId;
    }
    return null;
  }

  /**
   * Looks up a symbol only in the exact `scopeId` (non-recursive).
   */
  lookupLocal(scopeId, name) {
    const scope = this.scopes.get(scopeId);
    return scope ? (scope.symbols.get(name) || null) : null;
  }

  /**
   * Returns a read-only snapshot array of all scopes for serialization.
   */
  toArray() {
    const out = [];
    for (const scope of this.scopes.values()) {
      out.push({
        id: scope.id,
        kind: scope.kind,
        name: scope.name,
        parentId: scope.parentId,
        range: scope.range,
        children: [...scope.children],
        symbolIds: Array.from(scope.symbols.values(), (s) => s.id)
      });
    }
    return out;
  }
}

module.exports = {
  ScopeKind,
  ScopeTree
};
