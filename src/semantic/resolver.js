'use strict';

const { TokenType } = require('../language/tokens');
const { SymbolKind, createSymbol } = require('./symbol');
const { ScopeKind, ScopeTree } = require('./scope');
const { parseTypeRef } = require('./typeInfo');
const { resolveTypeRef, collectUnresolvedTypeNames } = require('./typeResolver');

const UnresolvedCategory = Object.freeze({
  DEFINITELY_UNRESOLVED: 'definitely_unresolved',
  POTENTIALLY_EXTERNAL: 'potentially_external',
  BUILT_IN: 'built_in',
  UNSUPPORTED_OR_AMBIGUOUS: 'unsupported_or_ambiguous'
});

const BUILTIN_IDENTIFIERS = new Set([
  'print', 'input', 'sizeof', 'nullptr', 'true', 'false', 'self',
  'math', 'time', 'system', 'file', 'memory', 'drop', 'gc', 'text',
  'channel', 'task', 'env', 'list', 'hashmap', 'set', 'string', 'fs',
  'math3d', 'random', 'terminal', 'option', 'result',
  'user32', 'kernel32', 'gdi32', 'audio', 'graphics', 'win32',
  'Result', 'Option', 'Task', 'Channel', 'Mutex', 'Ok', 'Err', 'Some', 'None',
  'launch', 'launch_io', 'task_scope', 'with_timeout',
  'attempt', 'fetch_error', 'error_type', 'OR', 'fallback', 'resolve',
  'in', 'impl', 'borrow', 'mut', 'owned', 'shared', 'managed', 'manual', 'ptr', 'array_view'
]);

function extractGenericNames(genericsText) {
  if (typeof genericsText !== 'string') return [];
  const inner = genericsText.replace(/^</, '').replace(/>$/, '').trim();
  if (!inner) return [];
  return inner.split(',').map((s) => s.trim()).filter((s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s));
}

function tokenRange(tok) {
  return {
    start: { line: tok.line, column: tok.column, offset: tok.start },
    end: { line: tok.endLine, column: tok.endColumn, offset: tok.end }
  };
}

/**
 * Resolves declarations, scopes, types, and identifier references for a parsed Nirqoba AST.
 *
 * @param {object} ast
 * @param {Array<object>} tokens
 * @returns {object}
 */
function resolveSemantics(ast, tokens) {
  const scopeTree = new ScopeTree();
  const symbols = [];
  const references = [];
  const unresolvedReferences = [];
  const diagnostics = [];
  const unsupportedMarkers = [];
  const importsByName = new Map();
  const enumVariantsByShortName = new Map();
  const declarationNameOffsets = new Set();

  const moduleScope = scopeTree.createScope(
    ScopeKind.MODULE,
    ast.moduleDecl ? ast.moduleDecl.name : null,
    null,
    ast.range
  );

  function addDiagnostic(code, message, range, severity = 'error') {
    diagnostics.push({ code, severity, message, range });
  }

  function registerSymbol(scopeId, symbol) {
    const res = scopeTree.define(scopeId, symbol);
    if (!res.ok) {
      addDiagnostic(
        'NDA_SEM_DUPLICATE_SYMBOL',
        `Duplicate declaration '${symbol.name}' in the same scope.`,
        symbol.declarationRange
      );
      return null;
    }
    symbols.push(symbol);
    if (symbol.declarationRange && symbol.declarationRange.start) {
      declarationNameOffsets.add(symbol.declarationRange.start.offset);
    }
    return symbol;
  }

  // --- Pass 1: Module & Imports ---
  if (ast.moduleDecl && ast.moduleDecl.name) {
    registerSymbol(
      moduleScope.id,
      createSymbol({
        kind: SymbolKind.MODULE,
        name: ast.moduleDecl.name,
        scopeId: moduleScope.id,
        declarationRange: ast.moduleDecl.range
      })
    );
  }

  for (const imp of ast.imports || []) {
    const bindingName = imp.alias || (imp.isPath ? imp.target.split(/[\\/]/).pop() : imp.target);
    if (!bindingName) continue;

    if (importsByName.has(bindingName)) {
      addDiagnostic(
        'NDA_SEM_DUPLICATE_IMPORT',
        `Duplicate import binding '${bindingName}' in module.`,
        imp.range
      );
      continue;
    }

    const sym = createSymbol({
      kind: SymbolKind.IMPORT,
      name: bindingName,
      scopeId: moduleScope.id,
      declarationRange: imp.range,
      metadata: { target: imp.target, isPath: imp.isPath, alias: imp.alias }
    });
    importsByName.set(bindingName, sym);
    registerSymbol(moduleScope.id, sym);
  }

  // --- Pass 2: Hoist Top-Level Declarations (Nirqoba requires no forward declarations) ---
  const deferredBodies = [];

  for (const decl of ast.declarations || []) {
    if (decl.kind === 'UnsupportedConstruct') {
      unsupportedMarkers.push({
        keyword: decl.keyword,
        range: decl.range,
        reason: 'Unsupported construct cannot be semantically analyzed.'
      });
      continue;
    }

    if (decl.kind === 'FuncDecl' && decl.name) {
      const sym = registerSymbol(
        moduleScope.id,
        createSymbol({
          kind: SymbolKind.FUNCTION,
          name: decl.name,
          scopeId: moduleScope.id,
          declarationRange: decl.range,
          visibility: decl.visibility,
          declaredType: parseTypeRef(decl.returnType),
          metadata: { isAsync: decl.isAsync, generics: decl.generics, paramCount: (decl.params || []).length }
        })
      );
      if (decl.name === 'main' && Array.isArray(decl.params) && decl.params.length > 0) {
        addDiagnostic(
          'NDA_SEM_MAIN_PARAMETERS',
          "Entry point 'main' must take zero parameters (NRQ3004). Read CLI arguments via 'env.args()'.",
          decl.range
        );
      }
      if (sym) deferredBodies.push({ node: decl, parentScopeId: moduleScope.id, ownerSymbol: sym });
    } else if (decl.kind === 'ExternDecl' && decl.name) {
      registerSymbol(
        moduleScope.id,
        createSymbol({
          kind: SymbolKind.EXTERN_FUNCTION,
          name: decl.name,
          scopeId: moduleScope.id,
          declarationRange: decl.range,
          visibility: decl.visibility,
          declaredType: parseTypeRef(decl.returnType),
          metadata: { abi: decl.abi, callConv: decl.callConv }
        })
      );
    } else if (decl.kind === 'TypeAliasDecl' && decl.name) {
      registerSymbol(
        moduleScope.id,
        createSymbol({
          kind: SymbolKind.TYPE_ALIAS,
          name: decl.name,
          scopeId: moduleScope.id,
          declarationRange: decl.range,
          visibility: decl.visibility,
          declaredType: parseTypeRef(decl.targetType),
          metadata: { targetTypeText: decl.targetType }
        })
      );
    } else if (decl.kind === 'ConstDecl' && decl.name) {
      registerSymbol(
        moduleScope.id,
        createSymbol({
          kind: SymbolKind.CONSTANT,
          name: decl.name,
          scopeId: moduleScope.id,
          declarationRange: decl.range,
          visibility: decl.visibility,
          declaredType: parseTypeRef(decl.type),
          mutability: 'const'
        })
      );
    } else if (decl.kind === 'VarDecl' && decl.name) {
      registerSymbol(
        moduleScope.id,
        createSymbol({
          kind: SymbolKind.VARIABLE,
          name: decl.name,
          scopeId: moduleScope.id,
          declarationRange: decl.range,
          declaredType: parseTypeRef(decl.type),
          mutability: decl.mutability,
          metadata: { isRegister: decl.isRegister }
        })
      );
    } else if (decl.kind === 'StructDecl' && decl.name) {
      const structSym = registerSymbol(
        moduleScope.id,
        createSymbol({
          kind: SymbolKind.STRUCT,
          name: decl.name,
          scopeId: moduleScope.id,
          declarationRange: decl.range,
          visibility: decl.visibility,
          metadata: { generics: decl.generics }
        })
      );
      const structScope = scopeTree.createScope(ScopeKind.STRUCT, decl.name, moduleScope.id, decl.range);
      for (const gName of extractGenericNames(decl.generics)) {
        registerSymbol(structScope.id, createSymbol({ kind: SymbolKind.TYPE_PARAMETER, name: gName, scopeId: structScope.id, declarationRange: decl.range }));
      }
      for (const field of decl.fields || []) {
        if (field.name) {
          registerSymbol(
            structScope.id,
            createSymbol({
              kind: SymbolKind.FIELD,
              name: field.name,
              scopeId: structScope.id,
              declarationRange: field.range,
              visibility: field.visibility,
              declaredType: parseTypeRef(field.type)
            })
          );
        }
      }
      if (structSym) structSym.metadata.scopeId = structScope.id;
    } else if (decl.kind === 'ClassDecl' && decl.name) {
      const classSym = registerSymbol(
        moduleScope.id,
        createSymbol({
          kind: SymbolKind.CLASS,
          name: decl.name,
          scopeId: moduleScope.id,
          declarationRange: decl.range,
          visibility: decl.visibility,
          metadata: { generics: decl.generics }
        })
      );
      const classScope = scopeTree.createScope(ScopeKind.CLASS, decl.name, moduleScope.id, decl.range);
      for (const gName of extractGenericNames(decl.generics)) {
        registerSymbol(classScope.id, createSymbol({ kind: SymbolKind.TYPE_PARAMETER, name: gName, scopeId: classScope.id, declarationRange: decl.range }));
      }
      for (const member of decl.members || []) {
        if (member.kind === 'FieldDecl' && member.name) {
          registerSymbol(
            classScope.id,
            createSymbol({
              kind: SymbolKind.FIELD,
              name: member.name,
              scopeId: classScope.id,
              declarationRange: member.range,
              visibility: member.visibility,
              declaredType: parseTypeRef(member.type)
            })
          );
        } else if (member.kind === 'MethodDecl' && member.name) {
          const methodSym = registerSymbol(
            classScope.id,
            createSymbol({
              kind: SymbolKind.METHOD,
              name: member.name,
              scopeId: classScope.id,
              declarationRange: member.range,
              visibility: member.visibility,
              declaredType: parseTypeRef(member.returnType),
              metadata: { isStatic: member.isStatic, isAsync: member.isAsync }
            })
          );
          if (methodSym) deferredBodies.push({ node: member, parentScopeId: classScope.id, ownerSymbol: methodSym });
        }
      }
      if (classSym) classSym.metadata.scopeId = classScope.id;
    } else if (decl.kind === 'EnumDecl' && decl.name) {
      const enumSym = registerSymbol(
        moduleScope.id,
        createSymbol({
          kind: SymbolKind.ENUM,
          name: decl.name,
          scopeId: moduleScope.id,
          declarationRange: decl.range,
          visibility: decl.visibility,
          metadata: { generics: decl.generics }
        })
      );
      for (const variant of decl.variants || []) {
        if (variant.name) {
          const varSym = registerSymbol(
            moduleScope.id,
            createSymbol({
              kind: SymbolKind.ENUM_VARIANT,
              name: `${decl.name}.${variant.name}`,
              scopeId: moduleScope.id,
              declarationRange: variant.range,
              metadata: { enumName: decl.name, variantName: variant.name }
            })
          );
          if (varSym) {
            enumVariantsByShortName.set(variant.name, varSym);
          }
        }
      }
      if (enumSym) enumSym.metadata.variantCount = (decl.variants || []).length;
    } else if (decl.kind === 'InterfaceDecl' && decl.name) {
      registerSymbol(
        moduleScope.id,
        createSymbol({
          kind: SymbolKind.INTERFACE,
          name: decl.name,
          scopeId: moduleScope.id,
          declarationRange: decl.range,
          visibility: decl.visibility,
          metadata: { generics: decl.generics }
        })
      );
    } else if (decl.kind === 'ImplDecl') {
      const implScope = scopeTree.createScope(ScopeKind.IMPL, decl.targetType, moduleScope.id, decl.range);
      for (const gName of extractGenericNames(decl.generics)) {
        registerSymbol(implScope.id, createSymbol({ kind: SymbolKind.TYPE_PARAMETER, name: gName, scopeId: implScope.id, declarationRange: decl.range }));
      }
      for (const method of decl.methods || []) {
        if (method.name) {
          const methodSym = registerSymbol(
            implScope.id,
            createSymbol({
              kind: SymbolKind.METHOD,
              name: method.name,
              scopeId: implScope.id,
              declarationRange: method.range,
              visibility: method.visibility,
              declaredType: parseTypeRef(method.returnType),
              metadata: { isStatic: method.isStatic, isAsync: method.isAsync }
            })
          );
          if (methodSym) deferredBodies.push({ node: method, parentScopeId: implScope.id, ownerSymbol: methodSym });
        }
      }
    }
  }

  // --- Pass 3: Function/Method Bodies, Block Scopes, & Local Declarations ---
  const leafScopeSpans = []; // { scopeId, startOffset, endOffset }
  const blockScopesByNode = new Map();

  function walkBlock(blockNode, parentScopeId) {
    if (!blockNode || blockNode.kind !== 'Block') return;
    const blockScope = scopeTree.createScope(ScopeKind.BLOCK, null, parentScopeId, blockNode.range);
    blockScopesByNode.set(blockNode, blockScope.id);

    for (const stmt of blockNode.statements || []) {
      if (stmt.kind === 'VarDecl' && stmt.name) {
        registerSymbol(
          blockScope.id,
          createSymbol({
            kind: SymbolKind.VARIABLE,
            name: stmt.name,
            scopeId: blockScope.id,
            declarationRange: stmt.range,
            declaredType: parseTypeRef(stmt.type),
            mutability: stmt.mutability,
            metadata: { isRegister: stmt.isRegister }
          })
        );
      } else if (stmt.kind === 'ConstDecl' && stmt.name) {
        registerSymbol(
          blockScope.id,
          createSymbol({
            kind: SymbolKind.CONSTANT,
            name: stmt.name,
            scopeId: blockScope.id,
            declarationRange: stmt.range,
            declaredType: parseTypeRef(stmt.type),
            mutability: 'const'
          })
        );
      } else if (stmt.kind === 'Block') {
        walkBlock(stmt, blockScope.id);
      } else if (stmt.kind === 'IfStmt') {
        if (stmt.thenBranch) walkBlock(stmt.thenBranch, blockScope.id);
        if (stmt.elseBranch) {
          if (stmt.elseBranch.kind === 'Block') walkBlock(stmt.elseBranch, blockScope.id);
          else if (stmt.elseBranch.kind === 'IfStmt') {
            // Recurse nested else-if chains
            let curr = stmt.elseBranch;
            while (curr && curr.kind === 'IfStmt') {
              if (curr.thenBranch) walkBlock(curr.thenBranch, blockScope.id);
              if (curr.elseBranch && curr.elseBranch.kind === 'Block') {
                walkBlock(curr.elseBranch, blockScope.id);
                break;
              }
              curr = curr.elseBranch;
            }
          }
        }
      } else if (stmt.kind === 'WhileStmt' || stmt.kind === 'DoWhileStmt' || stmt.kind === 'ForStmt' || stmt.kind === 'SwitchStmt' || stmt.kind === 'TaskScopeStmt' || stmt.kind === 'WithTimeoutStmt' || stmt.kind === 'AwaitForStmt') {
        if (stmt.body) walkBlock(stmt.body, blockScope.id);
      } else if (stmt.kind === 'UnsupportedConstruct') {
        unsupportedMarkers.push({
          keyword: stmt.keyword,
          range: stmt.range,
          reason: 'Unsupported construct inside function body.'
        });
      }
    }

    if (blockNode.range && blockNode.range.start && blockNode.range.end) {
      leafScopeSpans.push({
        scopeId: blockScope.id,
        startOffset: blockNode.range.start.offset,
        endOffset: blockNode.range.end.offset
      });
    }
  }

  for (const item of deferredBodies) {
    const fnNode = item.node;
    const fnScope = scopeTree.createScope(ScopeKind.FUNCTION, fnNode.name, item.parentScopeId, fnNode.range);

    for (const gName of extractGenericNames(fnNode.generics)) {
      registerSymbol(fnScope.id, createSymbol({ kind: SymbolKind.TYPE_PARAMETER, name: gName, scopeId: fnScope.id, declarationRange: fnNode.range }));
    }

    for (const param of fnNode.params || []) {
      if (param.kind === 'Param' && param.name) {
        registerSymbol(
          fnScope.id,
          createSymbol({
            kind: SymbolKind.PARAMETER,
            name: param.name,
            scopeId: fnScope.id,
            declarationRange: param.range,
            declaredType: parseTypeRef(param.type),
            mutability: 'var' // Nirqoba §4.3: parameters are mutable local copies
          })
        );
      }
    }

    if (fnNode.body) {
      walkBlock(fnNode.body, fnScope.id);
    }
  }

  // --- Pass 4: Type Resolution ---
  const typeContext = { scopeTree, importsByName };
  for (const sym of symbols) {
    if (!sym.declaredType) continue;
    sym.resolvedType = resolveTypeRef(sym.declaredType, sym.scopeId, typeContext);

    const unresolvedTypes = collectUnresolvedTypeNames(sym.resolvedType);
    for (const typeName of unresolvedTypes) {
      addDiagnostic(
        'NDA_SEM_UNRESOLVED_TYPE',
        `Unresolved type '${typeName}' in declaration of '${sym.name}'.`,
        sym.declarationRange
      );
    }
  }

  // --- Pass 5: Reference Resolution across function/block scopes ---
  // Sort spans by startOffset ascending, then span length descending (outermost first),
  // enabling an O(T + S) sweep-line active stack during forward token scans.
  leafScopeSpans.sort((a, b) => {
    if (a.startOffset !== b.startOffset) return a.startOffset - b.startOffset;
    return (b.endOffset - b.startOffset) - (a.endOffset - a.startOffset);
  });

  function createScopeCursor() {
    let spanIdx = 0;
    const activeStack = [];
    return function findInnermostScope(offset) {
      while (activeStack.length > 0 && activeStack[activeStack.length - 1].endOffset < offset) {
        activeStack.pop();
      }
      while (spanIdx < leafScopeSpans.length && leafScopeSpans[spanIdx].startOffset <= offset) {
        const span = leafScopeSpans[spanIdx++];
        if (span.endOffset >= offset) {
          activeStack.push(span);
        }
      }
      return activeStack.length > 0 ? activeStack[activeStack.length - 1].scopeId : null;
    };
  }

  function isInsideUnsupported(offset) {
    if (unsupportedMarkers.length === 0) return false;
    for (const u of unsupportedMarkers) {
      if (u.range && u.range.start && u.range.end && offset >= u.range.start.offset && offset <= u.range.end.offset) {
        return true;
      }
    }
    return false;
  }

  // Collect pattern-bound variable names inside `case ...:` or `match` arms so we don't emit false positives.
  const findScopeForPattern = createScopeCursor();
  const patternBoundNamesByScope = new Map();
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const tok = tokens[i];
    if (tok.value === 'case' || tok.value === 'match') {
      const scopeId = findScopeForPattern(tok.start);
      if (!scopeId) continue;
      if (!patternBoundNamesByScope.has(scopeId)) {
        patternBoundNamesByScope.set(scopeId, new Set());
      }
      const set = patternBoundNamesByScope.get(scopeId);
      // Scan ahead within the arm header up to ':' or '=>'
      for (let k = i + 1; k < Math.min(tokens.length, i + 25); k += 1) {
        const ahead = tokens[k];
        if (ahead.value === ':' || ahead.value === '=>') break;
        if (ahead.type === TokenType.IDENTIFIER && tokens[k + 1] && (tokens[k + 1].value === ')' || tokens[k + 1].value === ',')) {
          set.add(ahead.value);
        }
      }
    }
  }

  const findInnermostScope = createScopeCursor();

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.type !== TokenType.IDENTIFIER) continue;

    const scopeId = findInnermostScope(tok.start);
    if (!scopeId) continue; // Outside function/method bodies (top-level handled by declarations)
    if (isInsideUnsupported(tok.start)) continue;

    const prev = i > 0 ? tokens[i - 1] : null;
    const next = i + 1 < tokens.length ? tokens[i + 1] : null;

    // Skip member access RHS (`obj.field`, `mod.fn`, `Type::new`) and attribute names (`@Nullable`, `@repr`)
    if (prev && (prev.value === '.' || prev.value === '::' || prev.value === '@')) continue;

    // Resolve `error_type VariantA OR VariantB:` against known enum variants
    if (prev && (prev.value === 'error_type' || prev.value === 'OR')) {
      const varSym = enumVariantsByShortName.get(tok.value);
      if (varSym) {
        const ref = { symbolId: varSym.id, name: tok.value, scopeId, range: tokenRange(tok), kind: 'enum_variant' };
        varSym.references.push(ref);
        references.push(ref);
      } else {
        unresolvedReferences.push({
          name: tok.value,
          scopeId,
          range: tokenRange(tok),
          category: UnresolvedCategory.UNSUPPORTED_OR_AMBIGUOUS
        });
      }
      continue;
    }

    // Skip struct literal field labels (`Point { x: 1 }`) and goto labels (`done:`)
    if (next && next.value === ':') continue;

    // Skip declaration names (`let Type name`, `var name`, `const Type name`, `for (int i = ...)`)
    if (next && (next.value === '=' || next.value === ';') && prev && (prev.type === TokenType.KEYWORD || prev.type === TokenType.IDENTIFIER || prev.value === '>')) {
      // Heuristic: if preceded by a type or let/var, this is a declaration name
      if (prev.value === 'let' || prev.value === 'var' || prev.value === 'const' || prev.type === TokenType.KEYWORD) {
        continue;
      }
    }

    // Skip type positions in `let CustomType name` or `as CustomType` or `new CustomType`
    if (next && next.type === TokenType.IDENTIFIER) {
      // `CustomType varName` -> `CustomType` is a type annotation, not a value reference
      const typeSym = scopeTree.lookup(scopeId, tok.value);
      if (typeSym && (typeSym.kind === SymbolKind.STRUCT || typeSym.kind === SymbolKind.CLASS || typeSym.kind === SymbolKind.ENUM || typeSym.kind === SymbolKind.INTERFACE || typeSym.kind === TokenType.TYPE_ALIAS || typeSym.kind === SymbolKind.TYPE_ALIAS || typeSym.kind === SymbolKind.TYPE_PARAMETER)) {
        const ref = { symbolId: typeSym.id, name: tok.value, scopeId, range: tokenRange(tok), kind: 'type' };
        typeSym.references.push(ref);
        references.push(ref);
        continue;
      }
    }

    const name = tok.value;
    const resolved = scopeTree.lookup(scopeId, name);
    if (resolved) {
      const ref = { symbolId: resolved.id, name, scopeId, range: tokenRange(tok), kind: 'value' };
      resolved.references.push(ref);
      references.push(ref);
      continue;
    }

    // Check pattern-bound variables in this scope or ancestor scopes
    let isPatternBound = false;
    let currScope = scopeId;
    while (currScope) {
      const pSet = patternBoundNamesByScope.get(currScope);
      if (pSet && pSet.has(name)) {
        isPatternBound = true;
        break;
      }
      const sc = scopeTree.getScope(currScope);
      currScope = sc ? sc.parentId : null;
    }
    if (isPatternBound) {
      unresolvedReferences.push({
        name,
        scopeId,
        range: tokenRange(tok),
        category: UnresolvedCategory.UNSUPPORTED_OR_AMBIGUOUS
      });
      continue;
    }

    if (BUILTIN_IDENTIFIERS.has(name)) {
      unresolvedReferences.push({
        name,
        scopeId,
        range: tokenRange(tok),
        category: UnresolvedCategory.BUILT_IN
      });
      continue;
    }

    if (importsByName.has(name)) {
      unresolvedReferences.push({
        name,
        scopeId,
        range: tokenRange(tok),
        category: UnresolvedCategory.POTENTIALLY_EXTERNAL
      });
      continue;
    }

    // Definitely unresolved local identifier
    unresolvedReferences.push({
      name,
      scopeId,
      range: tokenRange(tok),
      category: UnresolvedCategory.DEFINITELY_UNRESOLVED
    });
    addDiagnostic(
      'NDA_SEM_UNRESOLVED_REFERENCE',
      `Use of undeclared identifier '${name}' (NRQ3011).`,
      tokenRange(tok)
    );
  }

  return {
    scopes: scopeTree.toArray(),
    symbols,
    declarations: symbols.filter((s) => s.scopeId === moduleScope.id),
    references,
    unresolvedReferences,
    diagnostics,
    unsupported: unsupportedMarkers,
    stats: {
      scopeCount: scopeTree.scopes.size,
      symbolCount: symbols.length,
      referenceCount: references.length,
      unresolvedCount: unresolvedReferences.length,
      diagnosticCount: diagnostics.length
    }
  };
}

module.exports = {
  UnresolvedCategory,
  resolveSemantics
};
