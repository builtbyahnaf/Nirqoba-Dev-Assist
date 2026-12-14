'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  SymbolKind,
  ScopeKind,
  UnresolvedCategory,
  parseTypeRef,
  analyzeSemantics
} = require('../src/semantic');

test('semantic analysis builds deterministic symbols, scopes, and forward references', () => {
  const source = `
module math_demo;
import env;

int function main() {
    let int v = helper(10);
    print(v);
    return 0;
}

int function helper(int x) {
    return x + 1;
}
`;

  const res1 = analyzeSemantics(source);
  const res2 = analyzeSemantics(source);

  assert.equal(res1.diagnostics.length, 0, JSON.stringify(res1.diagnostics));
  assert.deepEqual(res1.symbols.map((s) => s.id), res2.symbols.map((s) => s.id));

  const helperSym = res1.symbols.find((s) => s.kind === SymbolKind.FUNCTION && s.name === 'helper');
  assert.ok(helperSym);
  assert.ok(helperSym.references.length >= 1, 'Forward reference to helper() should be tracked');

  const moduleScope = res1.scopes.find((s) => s.kind === ScopeKind.MODULE);
  const fnScopes = res1.scopes.filter((s) => s.kind === ScopeKind.FUNCTION);
  assert.ok(moduleScope);
  assert.equal(fnScopes.length, 2);
  assert.ok(fnScopes.every((s) => s.parentId === moduleScope.id));
});

test('semantic analysis supports inner-block shadowing and detects duplicate declarations', () => {
  const source = `
int function main() {
    let int x = 1;
    let int x = 2;
    if (x > 0) {
        let int x = 3;
        print(x);
    }
    return x;
}
`;

  const res = analyzeSemantics(source);
  const dupDiags = res.diagnostics.filter((d) => d.code === 'NDA_SEM_DUPLICATE_SYMBOL');
  assert.equal(dupDiags.length, 1, 'Same-block redeclaration must emit 1 duplicate error; inner-block shadowing is valid');
});

test('semantic analysis detects duplicate imports, main parameters, and unresolved local references', () => {
  const source = `
import "a/util" as util;
import "b/util" as util;

int function main(int argc) {
    let int known = 5;
    let int bad = unknown_var + known;
    return bad;
}
`;

  const res = analyzeSemantics(source);
  const codes = res.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('NDA_SEM_DUPLICATE_IMPORT'));
  assert.ok(codes.includes('NDA_SEM_MAIN_PARAMETERS'));
  assert.ok(codes.includes('NDA_SEM_UNRESOLVED_REFERENCE'));

  const unresolved = res.unresolvedReferences.filter(
    (r) => r.category === UnresolvedCategory.DEFINITELY_UNRESOLVED
  );
  assert.equal(unresolved.length, 1);
  assert.equal(unresolved[0].name, 'unknown_var');
});

test('parseTypeRef and type resolution preserve ownership, generics, aliases, and detect unknown types', () => {
  const borrowType = parseTypeRef('borrow mut ptr list.List<uint8>');
  assert.equal(borrowType.kind, 'borrow');
  assert.equal(borrowType.ownership, 'borrow_mut');

  const source = `
import list;

public type Handle = ptr void;
public type MyHandle = Handle;

struct Node<T> {
    public owned ptr T data;
}

int function main() {
    var MyHandle h = nullptr;
    var list.List<int> items = list.list_new<int>(4);
    var MissingType bad = 0;
    return 0;
}
`;

  const res = analyzeSemantics(source);
  const typeErrors = res.diagnostics.filter((d) => d.code === 'NDA_SEM_UNRESOLVED_TYPE');
  assert.equal(typeErrors.length, 1);
  assert.match(typeErrors[0].message, /MissingType/);

  const aliasSym = res.symbols.find((s) => s.name === 'MyHandle');
  assert.ok(aliasSym && aliasSym.resolvedType);
  assert.equal(aliasSym.resolvedType.kind, 'type_alias');
  assert.equal(aliasSym.resolvedType.target.kind, 'pointer');
});
