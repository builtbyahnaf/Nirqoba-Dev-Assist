'use strict';

const { TokenType } = require('../language/tokens');

function findTokenSlice(tokens, startOff, endOff) {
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
  const out = [];
  for (let i = first; i < tokens.length && tokens[i].end <= endOff; i += 1) {
    out.push(tokens[i]);
  }
  return out;
}

/**
 * Analyzes source-visible CDMM & manual allocation patterns:
 * - `memory.allocate<T>(...)` paired with `memory.deallocate(var)` or `return var`
 * - Explicit `gc.collect()` informational notice
 *
 * @param {object} ast
 * @param {Array<object>} tokens
 * @returns {Array<object>}
 */
function analyzeAllocations(ast, tokens) {
  const findings = [];

  function analyzeFunctionBody(fnNode) {
    if (!fnNode || !fnNode.body || !fnNode.body.range) return;
    const fnTokens = findTokenSlice(tokens, fnNode.body.range.start.offset, fnNode.body.range.end.offset);

    const allocatedVars = []; // { name, range }
    const deallocatedOrReturned = new Set();

    for (let i = 0; i < fnTokens.length; i += 1) {
      const tok = fnTokens[i];

      // Detect `gc.collect()`
      if (
        tok.value === 'gc' &&
        i + 3 < fnTokens.length &&
        fnTokens[i + 1].value === '.' &&
        fnTokens[i + 2].value === 'collect' &&
        fnTokens[i + 3].value === '('
      ) {
        findings.push({
          code: 'NDA_MEM_EXPLICIT_GC_HINT',
          severity: 'information',
          message: 'Explicit `gc.collect()` triggers a full generational GC cycle; prefer deterministic `owned` or arena/pool allocations where applicable.',
          range: {
            start: { line: tok.line, column: tok.column, offset: tok.start },
            end: { line: fnTokens[i + 2].endLine, column: fnTokens[i + 2].endColumn, offset: fnTokens[i + 2].end }
          }
        });
      }

      // Detect `(let|var) <Type?> <name> = memory.allocate`
      if ((tok.value === 'let' || tok.value === 'var') && i + 5 < fnTokens.length) {
        for (let k = i + 1; k < Math.min(fnTokens.length, i + 10); k += 1) {
          if (fnTokens[k].value === ';') break;
          if (
            fnTokens[k].value === '=' &&
            k - 1 > i &&
            fnTokens[k - 1].type === TokenType.IDENTIFIER &&
            k + 3 < fnTokens.length &&
            fnTokens[k + 1].value === 'memory' &&
            fnTokens[k + 2].value === '.' &&
            fnTokens[k + 3].value === 'allocate'
          ) {
            const varTok = fnTokens[k - 1];
            allocatedVars.push({
              name: varTok.value,
              range: {
                start: { line: varTok.line, column: varTok.column, offset: varTok.start },
                end: { line: varTok.endLine, column: varTok.endColumn, offset: varTok.end }
              }
            });
            break;
          }
        }
      }

      // Detect `memory.deallocate(name)`
      if (
        tok.value === 'memory' &&
        i + 4 < fnTokens.length &&
        fnTokens[i + 1].value === '.' &&
        fnTokens[i + 2].value === 'deallocate' &&
        fnTokens[i + 3].value === '(' &&
        fnTokens[i + 4].type === TokenType.IDENTIFIER
      ) {
        deallocatedOrReturned.add(fnTokens[i + 4].value);
      }

      // Detect `return ... name ...;` (direct return or struct literal `return Canvas { pixels: block };`)
      if (tok.value === 'return') {
        for (let k = i + 1; k < fnTokens.length; k += 1) {
          if (fnTokens[k].value === ';') break;
          if (fnTokens[k].type === TokenType.IDENTIFIER) {
            deallocatedOrReturned.add(fnTokens[k].value);
          }
        }
      }

      // Detect field/struct ownership transfer: `.field = name` or `field: name`
      if (
        (tok.value === ':' || (tok.value === '=' && i >= 2 && fnTokens[i - 2].value === '.')) &&
        i + 1 < fnTokens.length &&
        fnTokens[i + 1].type === TokenType.IDENTIFIER
      ) {
        deallocatedOrReturned.add(fnTokens[i + 1].value);
      }
    }

    for (const alloc of allocatedVars) {
      if (!deallocatedOrReturned.has(alloc.name)) {
        findings.push({
          code: 'NDA_MEM_UNPAIRED_ALLOCATION',
          severity: 'warning',
          message: `Manual allocation '${alloc.name}' via 'memory.allocate' has no matching 'memory.deallocate(${alloc.name})' or return in this function.`,
          range: alloc.range
        });
      }
    }
  }

  for (const decl of ast.declarations || []) {
    if (decl.kind === 'FuncDecl') {
      analyzeFunctionBody(decl);
    } else if (decl.kind === 'ClassDecl') {
      for (const m of decl.members || []) {
        if (m.kind === 'MethodDecl') analyzeFunctionBody(m);
      }
    } else if (decl.kind === 'ImplDecl') {
      for (const m of decl.methods || []) {
        analyzeFunctionBody(m);
      }
    }
  }

  return findings;
}

module.exports = {
  analyzeAllocations
};
