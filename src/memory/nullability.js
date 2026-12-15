'use strict';

function isPointerType(resolvedType, declaredType) {
  if (declaredType) {
    if (declaredType.kind === 'pointer' || declaredType.kind === 'owned' || declaredType.kind === 'borrow') {
      return true;
    }
  }
  if (!resolvedType) return false;
  if (resolvedType.kind === 'pointer' || resolvedType.kind === 'owned' || resolvedType.kind === 'borrow') {
    return true;
  }
  if (resolvedType.kind === 'type_alias' && resolvedType.target) {
    return isPointerType(resolvedType.target, null);
  }
  return false;
}

function isDefinitelyNonPointer(resolvedType) {
  if (!resolvedType) return false;
  if (resolvedType.kind === 'primitive') return true;
  if (resolvedType.kind === 'type_alias' && resolvedType.target) {
    return isDefinitelyNonPointer(resolvedType.target);
  }
  return false;
}

function hasNullableAttr(attrs) {
  return Array.isArray(attrs) && attrs.some((a) => a && a.name === 'Nullable');
}

function findStmtTokens(tokens, stmt) {
  if (!stmt || !stmt.range || !stmt.range.start || !stmt.range.end) return [];
  const startOff = stmt.range.start.offset;
  const endOff = stmt.range.end.offset;
  // Binary search first token >= startOff
  let lo = 0;
  let hi = tokens.length - 1;
  let first = tokens.length;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tokens[mid].start >= startOff) {
      first = mid;
      hi = mid - 1;
    } else {
      lo = mid + 1;
    }
  }
  const slice = [];
  for (let i = first; i < tokens.length && tokens[i].end <= endOff; i += 1) {
    slice.push(tokens[i]);
  }
  return slice;
}

/**
 * Analyzes local pointer nullability rules grounded in CODING_AGENTS.md Rule 8:
 * - Null-initialized local pointers require `@Nullable`.
 * - `@Nullable` on provably non-pointer primitive types is flagged.
 *
 * @param {object} ast
 * @param {Array<object>} tokens
 * @param {object} semanticResult
 * @returns {Array<object>}
 */
function analyzeNullability(ast, tokens, semanticResult) {
  const findings = [];
  const symbolsByOffset = new Map();
  for (const sym of semanticResult.symbols || []) {
    if (sym.declarationRange && sym.declarationRange.start) {
      symbolsByOffset.set(sym.declarationRange.start.offset, sym);
    }
  }

  function visitStatements(stmts) {
    if (!Array.isArray(stmts)) return;
    for (const stmt of stmts) {
      if (!stmt) continue;

      if (stmt.kind === 'VarDecl') {
        const hasNullable = hasNullableAttr(stmt.attributes);
        const sym = stmt.range && stmt.range.start ? symbolsByOffset.get(stmt.range.start.offset) : null;
        const stmtTokens = findStmtTokens(tokens, stmt);

        const eqIdx = stmtTokens.findIndex((t) => t.value === '=');
        const initIsNullptr =
          eqIdx !== -1 &&
          eqIdx + 1 < stmtTokens.length &&
          stmtTokens[eqIdx + 1].value === 'nullptr' &&
          (eqIdx + 2 >= stmtTokens.length || stmtTokens[eqIdx + 2].value === ';');

        const ptrType = sym ? isPointerType(sym.resolvedType, sym.declaredType) : (typeof stmt.type === 'string' && stmt.type.includes('ptr'));

        if (initIsNullptr && ptrType && !hasNullable) {
          findings.push({
            code: 'NDA_MEM_NULLPTR_WITHOUT_NULLABLE',
            severity: 'error',
            message: `Null-initialized pointer '${stmt.name}' requires '@Nullable' attribute.`,
            range: stmt.range
          });
        } else if (hasNullable && sym && isDefinitelyNonPointer(sym.resolvedType)) {
          findings.push({
            code: 'NDA_MEM_NULLABLE_ON_NON_POINTER',
            severity: 'warning',
            message: `'@Nullable' applied to non-pointer type '${stmt.type || 'primitive'}' on '${stmt.name}'.`,
            range: stmt.range
          });
        }
      } else if (stmt.kind === 'Block') {
        visitStatements(stmt.statements);
      } else if (stmt.kind === 'IfStmt') {
        if (stmt.thenBranch) visitStatements(stmt.thenBranch.statements);
        if (stmt.elseBranch) {
          if (stmt.elseBranch.kind === 'Block') visitStatements(stmt.elseBranch.statements);
          else visitStatements([stmt.elseBranch]);
        }
      } else if (stmt.body && stmt.body.statements) {
        visitStatements(stmt.body.statements);
      }
    }
  }

  for (const decl of ast.declarations || []) {
    if (decl.kind === 'FuncDecl' && decl.body) {
      visitStatements(decl.body.statements);
    } else if (decl.kind === 'ClassDecl') {
      for (const m of decl.members || []) {
        if (m.kind === 'MethodDecl' && m.body) {
          visitStatements(m.body.statements);
        }
      }
    } else if (decl.kind === 'ImplDecl') {
      for (const m of decl.methods || []) {
        if (m.body) visitStatements(m.body.statements);
      }
    }
  }

  return findings;
}

module.exports = {
  analyzeNullability
};
