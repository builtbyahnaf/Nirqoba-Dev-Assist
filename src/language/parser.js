'use strict';

const { TokenType } = require('./tokens');

const VISIBILITY_MODIFIERS = new Set(['public', 'private', 'protected']);
const CALLING_CONVENTIONS = new Set([
  '__stdcall', '__cdecl', '__system',
  '__fastcall', '__win64', '__sysv64', '__vectorcall'
]);
const OWNERSHIP_QUALIFIERS = new Set(['owned', 'shared', 'managed', 'manual', 'file']);
const PARAM_QUALIFIERS = new Set(['borrow', 'mut', 'owned', 'shared', 'managed', 'manual']);

const PRIMITIVE_TYPES = new Set([
  'int', 'int8', 'int16', 'int32', 'int64',
  'uint', 'uint8', 'uint16', 'uint32', 'uint64',
  'isize', 'usize', 'byte',
  'int4', 'uint4', 'int12', 'uint12', 'int24', 'uint24', 't1',
  'float', 'double', 'float16',
  'float4', 'float8', 'float12', 'float24',
  'ufloat4', 'ufloat8', 'ufloat12', 'ufloat16', 'ufloat24',
  'i8', 'i16', 'i32', 'i64', 'u8', 'u16', 'u32', 'u64', 'f32', 'f64',
  'bool', 'char', 'string', 'string_owned', 'void'
]);

const TOP_LEVEL_STARTERS = new Set([
  'module', 'import', 'public', 'private', 'protected',
  'extern', 'async', 'struct', 'class', 'enum', 'interface',
  'impl', 'type', 'const', 'trait', 'let', 'var', 'register'
]);

const STMT_STARTERS = new Set([
  'let', 'var', 'const', 'register', 'return',
  'if', 'else', 'while', 'do', 'for', 'switch',
  'break', 'continue', 'defer', 'goto',
  'task_scope', 'with_timeout', 'await'
]);

function tokStart(tok) {
  return { line: tok.line, column: tok.column, offset: tok.start };
}

function tokEnd(tok) {
  return { line: tok.endLine, column: tok.endColumn, offset: tok.end };
}

function makeRange(startTok, endTok) {
  return {
    start: tokStart(startTok),
    end: tokEnd(endTok || startTok)
  };
}

/**
 * Structural parser for Nirqoba 0.996-prerelease.
 * Consumes non-comment tokens from `tokenize()` and produces a structural AST,
 * scope tree, unsupported-construct list, and recovery-aware diagnostics.
 *
 * @param {Array<object>} tokens
 * @param {Array<object>} [lexDiagnostics]
 * @returns {object}
 */
function parse(tokens, lexDiagnostics = []) {
  if (!Array.isArray(tokens) || tokens.length === 0) {
    throw new TypeError('parse(tokens): tokens must be a non-empty token array ending with EOF');
  }

  let cursor = 0;
  let nextScopeId = 1;
  let nodeCount = 1; // Program root
  const diagnostics = [...lexDiagnostics];
  const scopes = [];
  const unsupported = [];

  function current() {
    return tokens[cursor] || tokens[tokens.length - 1];
  }

  function peek(offset = 1) {
    const idx = cursor + offset;
    if (idx < 0) return tokens[0];
    if (idx >= tokens.length) return tokens[tokens.length - 1];
    return tokens[idx];
  }

  function isEOF() {
    return current().type === TokenType.EOF;
  }

  function isVal(val, offset = 0) {
    return peek(offset).value === val;
  }

  function isIdent(offset = 0) {
    return peek(offset).type === TokenType.IDENTIFIER;
  }

  function advance() {
    const tok = current();
    if (!isEOF()) {
      cursor += 1;
    }
    return tok;
  }

  function prevToken() {
    return cursor > 0 ? tokens[cursor - 1] : tokens[0];
  }

  function addDiagnostic(code, message, startTok, endTok = startTok, severity = 'error') {
    diagnostics.push({
      code,
      severity,
      message,
      range: makeRange(startTok, endTok)
    });
  }

  function createNode(kind, props, startTok, endTok) {
    nodeCount += 1;
    return {
      kind,
      ...props,
      range: makeRange(startTok, endTok || prevToken())
    };
  }

  function pushScope(kind, name, startTok, parentId) {
    const scope = {
      id: nextScopeId++,
      kind,
      name: name || null,
      parentId,
      range: makeRange(startTok, startTok),
      children: []
    };
    scopes.push(scope);
    return scope;
  }

  function expect(val, code, message) {
    if (current().value === val) {
      return advance();
    }
    const tok = current();
    addDiagnostic(code, message || `Expected '${val}', found '${tok.value || 'EOF'}'.`, tok);
    return null;
  }

  function expectIdentifier(contextLabel) {
    if (current().type === TokenType.IDENTIFIER) {
      return advance();
    }
    const tok = current();
    addDiagnostic(
      'NDA_PARSE_EXPECTED_IDENTIFIER',
      `Expected identifier for ${contextLabel}, found '${tok.value || 'EOF'}'.`,
      tok
    );
    return null;
  }

  function synchronizeTopLevel() {
    while (!isEOF()) {
      const val = current().value;
      if (val === ';') {
        advance();
        return;
      }
      if (val === '}') {
        return;
      }
      if (TOP_LEVEL_STARTERS.has(val) || PRIMITIVE_TYPES.has(val) || val === '@') {
        return;
      }
      advance();
    }
  }

  function synchronizeStatement() {
    while (!isEOF()) {
      const val = current().value;
      if (val === ';') {
        advance();
        return;
      }
      if (val === '}') {
        return;
      }
      if (STMT_STARTERS.has(val)) {
        return;
      }
      advance();
    }
  }

  function skipBalanced(openChar, closeChar, errorCode) {
    const openTok = advance();
    let depth = 1;
    while (!isEOF() && depth > 0) {
      if (current().value === openChar) {
        depth += 1;
      } else if (current().value === closeChar) {
        depth -= 1;
      }
      advance();
    }
    if (depth > 0) {
      addDiagnostic(
        errorCode || 'NDA_PARSE_UNCLOSED_DELIMITER',
        `Unclosed '${openChar}' delimiter.`,
        openTok
      );
      return false;
    }
    return true;
  }

  function parseAttributes() {
    const attrs = [];
    while (current().value === '@') {
      const startTok = advance(); // '@'
      const nameTok = expectIdentifier('attribute name');
      const parts = ['@', nameTok ? nameTok.value : ''];
      if (current().value === '(') {
        const parenStart = cursor;
        skipBalanced('(', ')', 'NDA_PARSE_UNCLOSED_DELIMITER');
        parts.push(tokens.slice(parenStart, cursor).map((t) => t.value).join(''));
      }
      attrs.push(createNode('Attribute', { name: nameTok ? nameTok.value : null, raw: parts.join('') }, startTok, prevToken()));
    }
    return attrs;
  }

  function parseGenericAngleBracketList() {
    if (current().value !== '<') return null;
    const startTok = advance(); // '<'
    const parts = ['<'];
    let depth = 1;
    while (!isEOF() && depth > 0) {
      const val = current().value;
      if (val === '<') {
        depth += 1;
        parts.push(advance().value);
      } else if (val === '>') {
        depth -= 1;
        parts.push(advance().value);
      } else if (val === '>>') {
        depth -= 2;
        parts.push(advance().value);
      } else if (val === ';') {
        addDiagnostic('NDA_PARSE_UNCLOSED_DELIMITER', "Unclosed '<' generic argument list.", startTok);
        break;
      } else {
        parts.push(advance().value);
      }
    }
    return parts.join(' ');
  }

  function isTypeStart() {
    const tok = current();
    if (PRIMITIVE_TYPES.has(tok.value)) return true;
    if (tok.value === 'ptr' || tok.value === 'borrow' || tok.value === 'owned' || tok.value === 'fn') {
      return true;
    }
    if (tok.type === TokenType.IDENTIFIER) return true;
    if (tok.value === '(') return true;
    return false;
  }

  function parseType() {
    const startTok = current();
    if (!isTypeStart()) {
      return null;
    }

    const parts = [];

    if (current().value === 'ptr') {
      parts.push(advance().value);
      const inner = parseType();
      if (!inner) {
        addDiagnostic('NDA_PARSE_EXPECTED_TYPE', "Expected pointee type after 'ptr'.", current());
      } else {
        parts.push(inner.text);
      }
    } else if (current().value === 'borrow') {
      parts.push(advance().value);
      if (current().value === 'mut') {
        parts.push(advance().value);
      }
      if (current().value === 'ptr') {
        const inner = parseType();
        if (inner) parts.push(inner.text);
      } else {
        if (isIdent() && peek().value === 'array_view') {
          parts.push(advance().value);
        }
        if (current().value === 'array_view') {
          parts.push(advance().value);
          const gen = parseGenericAngleBracketList();
          if (gen) parts.push(gen);
        } else {
          const inner = parseType();
          if (inner) parts.push(inner.text);
        }
      }
    } else if (current().value === 'owned') {
      parts.push(advance().value);
      if (isIdent() && peek().value === 'ptr') {
        parts.push(advance().value);
      }
      const inner = parseType();
      if (inner) parts.push(inner.text);
    } else if (current().value === 'fn' && peek().value === '(') {
      parts.push(advance().value); // fn
      skipBalanced('(', ')', 'NDA_PARSE_UNCLOSED_DELIMITER');
      parts.push('(...)');
      if (current().value === '->') {
        parts.push(advance().value);
        const ret = parseType();
        if (ret) parts.push(ret.text);
      }
    } else if (current().value === '(') {
      skipBalanced('(', ')', 'NDA_PARSE_UNCLOSED_DELIMITER');
      parts.push('(...)');
    } else if (PRIMITIVE_TYPES.has(current().value)) {
      parts.push(advance().value);
    } else if (current().type === TokenType.IDENTIFIER) {
      parts.push(advance().value);
      while (current().value === '.' || current().value === '::') {
        parts.push(advance().value);
        if (current().type === TokenType.IDENTIFIER) {
          parts.push(advance().value);
        } else {
          break;
        }
      }
      if (current().value === '<') {
        const gen = parseGenericAngleBracketList();
        if (gen) parts.push(gen);
      }
    }

    // Optional fixed array suffix: Type[ConstExpr]
    while (current().value === '[') {
      const bracketStart = cursor;
      skipBalanced('[', ']', 'NDA_PARSE_UNCLOSED_DELIMITER');
      parts.push(tokens.slice(bracketStart, cursor).map((t) => t.value).join(''));
    }

    return {
      text: parts.join(' '),
      range: makeRange(startTok, prevToken())
    };
  }

  function parseParamList() {
    const params = [];
    if (!expect('(', 'NDA_PARSE_EXPECTED_PAREN', "Expected '(' to start parameter list.")) {
      return params;
    }

    while (!isEOF() && current().value !== ')') {
      if (current().value === '...') {
        const dotsTok = advance();
        params.push(createNode('VariadicParam', { name: '...' }, dotsTok, dotsTok));
        if (current().value === ',') {
          advance();
        }
        continue;
      }

      const paramStart = current();
      const qualifiers = [];
      while (PARAM_QUALIFIERS.has(current().value) && current().value !== 'ptr') {
        // 'borrow' and 'owned' are part of Type when followed by ptr/array_view,
        // otherwise parameter qualifiers.
        if ((current().value === 'borrow' || current().value === 'owned') &&
            (peek().value === 'ptr' || peek().value === 'mut' || peek().value === 'array_view')) {
          break;
        }
        qualifiers.push(advance().value);
      }

      const paramType = parseType();
      if (!paramType) {
        addDiagnostic('NDA_PARSE_EXPECTED_TYPE', 'Expected parameter type.', current());
        while (!isEOF() && current().value !== ',' && current().value !== ')') {
          advance();
        }
        if (current().value === ',') advance();
        continue;
      }

      const nameTok = expectIdentifier('parameter name');
      params.push(
        createNode(
          'Param',
          {
            qualifiers,
            type: paramType.text,
            name: nameTok ? nameTok.value : null
          },
          paramStart,
          prevToken()
        )
      );

      if (current().value === ',') {
        advance();
      } else if (current().value !== ')') {
        addDiagnostic('NDA_PARSE_EXPECTED_COMMA', "Expected ',' or ')' in parameter list.", current());
        break;
      }
    }

    expect(')', 'NDA_PARSE_UNCLOSED_DELIMITER', "Expected ')' to close parameter list.");
    return params;
  }

  function parseOptionalWhereClause() {
    if (current().value !== 'where') return null;
    const startTok = advance();
    const parts = [];
    while (!isEOF() && current().value !== '{' && current().value !== ';') {
      parts.push(advance().value);
    }
    return createNode('WhereClause', { text: parts.join(' ') }, startTok, prevToken());
  }

  function parseExprUntil(stopValues) {
    const startTok = current();
    let parenDepth = 0;
    let bracketDepth = 0;
    let braceDepth = 0;
    let count = 0;

    while (!isEOF()) {
      const val = current().value;
      if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0 && stopValues.has(val)) {
        break;
      }
      if (parenDepth === 0 && bracketDepth === 0 && braceDepth === 0 && val === '}') {
        break;
      }
      if (val === '(') parenDepth += 1;
      else if (val === ')') {
        if (parenDepth === 0) break;
        parenDepth -= 1;
      } else if (val === '[') bracketDepth += 1;
      else if (val === ']') {
        if (bracketDepth === 0) break;
        bracketDepth -= 1;
      } else if (val === '{') braceDepth += 1;
      else if (val === '}') {
        if (braceDepth === 0) break;
        braceDepth -= 1;
      }
      advance();
      count += 1;
    }

    if (count === 0) {
      return null;
    }
    return createNode('Expression', { tokenCount: count }, startTok, prevToken());
  }

  function parseBlock(parentScopeId, scopeKind = 'block', scopeName = null) {
    if (current().value !== '{') {
      addDiagnostic('NDA_PARSE_EXPECTED_BRACE', `Expected '{', found '${current().value || 'EOF'}'.`, current());
      return null;
    }
    const openTok = advance();
    const scope = pushScope(scopeKind, scopeName, openTok, parentScopeId);
    const statements = [];

    while (!isEOF() && current().value !== '}') {
      const stmt = parseStatement(scope.id);
      if (stmt) {
        statements.push(stmt);
      }
    }

    const closeTok = expect('}', 'NDA_PARSE_UNCLOSED_DELIMITER', "Unclosed '{' block.");
    scope.range = makeRange(openTok, closeTok || prevToken());
    return createNode('Block', { scopeId: scope.id, statements }, openTok, closeTok || prevToken());
  }

  function parseVarDecl(attrs = []) {
    const startTok = current();
    const isRegister = current().value === 'register';
    if (isRegister) advance();

    const mutability = advance().value; // 'let' or 'var'

    // Detect Rust/TS anti-pattern: `let x: int = 5;`
    if (isIdent() && peek().value === ':') {
      const nameTok = advance();
      advance(); // ':'
      addDiagnostic(
        'NDA_PARSE_INVALID_VAR_SYNTAX',
        `Invalid variable syntax '${mutability} ${nameTok.value}: ...'. Nirqoba places the type before the name: '${mutability} <Type> ${nameTok.value} = ...'.`,
        startTok,
        prevToken()
      );
      synchronizeStatement();
      return createNode('MalformedVarDecl', { name: nameTok.value }, startTok, prevToken());
    }

    let varType = null;
    let nameTok = null;

    // Disambiguate `let x = 1;` (inferred) vs `let int x = 1;` (typed)
    if (isIdent() && (peek().value === '=' || peek().value === ';')) {
      nameTok = advance();
    } else {
      varType = parseType();
      nameTok = expectIdentifier('variable name');
    }

    let initializer = null;
    if (current().value === '=') {
      advance();
      initializer = parseExprUntil(new Set([';']));
      if (!initializer) {
        addDiagnostic('NDA_PARSE_EXPECTED_EXPR', "Expected initializer expression after '='.", current());
      }
    }

    expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after variable declaration.");
    return createNode(
      'VarDecl',
      {
        attributes: attrs,
        isRegister,
        mutability,
        type: varType ? varType.text : null,
        name: nameTok ? nameTok.value : null,
        hasInitializer: Boolean(initializer)
      },
      startTok,
      prevToken()
    );
  }

  function parseConstDecl(visibility = null) {
    const startTok = current();
    advance(); // 'const'
    const constType = parseType();
    if (!constType) {
      addDiagnostic('NDA_PARSE_EXPECTED_TYPE', "Expected type in 'const' declaration.", current());
      synchronizeStatement();
      return createNode('MalformedConstDecl', { visibility }, startTok, prevToken());
    }
    const nameTok = expectIdentifier('constant name');
    expect('=', 'NDA_PARSE_EXPECTED_EQUALS', "Expected '=' in 'const' declaration.");
    const initializer = parseExprUntil(new Set([';']));
    expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after 'const' declaration.");
    return createNode(
      'ConstDecl',
      {
        visibility,
        type: constType.text,
        name: nameTok ? nameTok.value : null,
        hasInitializer: Boolean(initializer)
      },
      startTok,
      prevToken()
    );
  }

  function parseConditionParens(keywordLabel) {
    if (current().value !== '(') {
      addDiagnostic(
        'NDA_PARSE_MISSING_PARENS',
        `Parentheses are mandatory in '${keywordLabel} (...)' statements.`,
        current()
      );
      return parseExprUntil(new Set(['{', ';']));
    }
    advance(); // '('
    const cond = parseExprUntil(new Set([')', '{', ';']));
    expect(')', 'NDA_PARSE_UNCLOSED_DELIMITER', `Expected ')' after '${keywordLabel}' condition.`);
    return cond;
  }

  function parseStatement(parentScopeId) {
    const attrs = parseAttributes();
    const tok = current();

    if (tok.type === TokenType.INVALID) {
      advance();
      return null;
    }

    if (tok.value === '{') {
      return parseBlock(parentScopeId, 'block', null);
    }

    if (tok.value === 'register' || tok.value === 'let' || tok.value === 'var') {
      return parseVarDecl(attrs);
    }

    if (tok.value === 'const') {
      return parseConstDecl(null);
    }

    if (tok.value === 'return') {
      const startTok = advance();
      let expr = null;
      if (current().value !== ';') {
        expr = parseExprUntil(new Set([';']));
      }
      expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after 'return' statement.");
      return createNode('ReturnStmt', { hasValue: Boolean(expr) }, startTok, prevToken());
    }

    if (tok.value === 'if') {
      const startTok = advance();
      const cond = parseConditionParens('if');
      const thenBranch = parseBlock(parentScopeId, 'if', null);
      let elseBranch = null;
      if (current().value === 'else') {
        advance();
        if (current().value === 'if') {
          elseBranch = parseStatement(parentScopeId);
        } else {
          elseBranch = parseBlock(parentScopeId, 'else', null);
        }
      }
      return createNode('IfStmt', { hasCondition: Boolean(cond), thenBranch, elseBranch }, startTok, prevToken());
    }

    if (tok.value === 'while') {
      const startTok = advance();
      const cond = parseConditionParens('while');
      const body = parseBlock(parentScopeId, 'while', null);
      return createNode('WhileStmt', { hasCondition: Boolean(cond), body }, startTok, prevToken());
    }

    if (tok.value === 'do') {
      const startTok = advance();
      const body = parseBlock(parentScopeId, 'do_while', null);
      expect('while', 'NDA_PARSE_EXPECTED_WHILE', "Expected 'while' after 'do' block.");
      const cond = parseConditionParens('do-while');
      expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after 'do { ... } while (...);'.");
      return createNode('DoWhileStmt', { hasCondition: Boolean(cond), body }, startTok, prevToken());
    }

    if (tok.value === 'for') {
      const startTok = advance();
      if (current().value === '(') {
        skipBalanced('(', ')', 'NDA_PARSE_UNCLOSED_DELIMITER');
      } else {
        addDiagnostic('NDA_PARSE_MISSING_PARENS', "Parentheses are mandatory in 'for (...)' statements.", current());
      }
      const body = parseBlock(parentScopeId, 'for', null);
      return createNode('ForStmt', { body }, startTok, prevToken());
    }

    if (tok.value === 'switch') {
      const startTok = advance();
      const discriminant = parseConditionParens('switch');
      const body = parseBlock(parentScopeId, 'switch', null);
      return createNode('SwitchStmt', { hasDiscriminant: Boolean(discriminant), body }, startTok, prevToken());
    }

    if (tok.value === 'break' || tok.value === 'continue') {
      const startTok = advance();
      expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', `Expected ';' after '${startTok.value}'.`);
      return createNode(startTok.value === 'break' ? 'BreakStmt' : 'ContinueStmt', {}, startTok, prevToken());
    }

    if (tok.value === 'goto') {
      const startTok = advance();
      const labelTok = expectIdentifier('goto label');
      expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after 'goto' statement.");
      return createNode('GotoStmt', { label: labelTok ? labelTok.value : null }, startTok, prevToken());
    }

    if (tok.value === 'defer') {
      const startTok = advance();
      const target = parseStatement(parentScopeId);
      return createNode('DeferStmt', { target }, startTok, prevToken());
    }

    if (tok.value === 'task_scope') {
      const startTok = advance();
      const body = parseBlock(parentScopeId, 'task_scope', null);
      return createNode('TaskScopeStmt', { body }, startTok, prevToken());
    }

    if (tok.value === 'with_timeout') {
      const startTok = advance();
      const deadline = parseConditionParens('with_timeout');
      const body = parseBlock(parentScopeId, 'with_timeout', null);
      return createNode('WithTimeoutStmt', { hasDeadline: Boolean(deadline), body }, startTok, prevToken());
    }

    if (tok.value === 'await' && peek().value === 'for') {
      const startTok = advance();
      advance(); // 'for'
      if (current().value === '(') {
        skipBalanced('(', ')', 'NDA_PARSE_UNCLOSED_DELIMITER');
      } else {
        addDiagnostic('NDA_PARSE_MISSING_PARENS', "Parentheses are mandatory in 'await for (...)'.", current());
      }
      const body = parseBlock(parentScopeId, 'await_for', null);
      return createNode('AwaitForStmt', { body }, startTok, prevToken());
    }

    // Unsupported try/catch construct
    if (tok.value === 'try') {
      const startTok = advance();
      addDiagnostic(
        'NDA_PARSE_UNSUPPORTED_CONSTRUCT',
        "Nirqoba does not support 'try'/'catch' exceptions. Use Result<T, E>, '?', or 'attempt ... fetch_error'.",
        startTok
      );
      if (current().value === '{') {
        skipBalanced('{', '}', 'NDA_PARSE_UNCLOSED_DELIMITER');
      }
      if (current().value === 'catch') {
        advance();
        if (current().value === '(') skipBalanced('(', ')', 'NDA_PARSE_UNCLOSED_DELIMITER');
        if (current().value === '{') skipBalanced('{', '}', 'NDA_PARSE_UNCLOSED_DELIMITER');
      }
      const node = createNode('UnsupportedConstruct', { keyword: 'try' }, startTok, prevToken());
      unsupported.push(node);
      return node;
    }

    // Switch case/default labels or goto labels inside blocks
    if ((tok.value === 'case' || tok.value === 'default') && current().value !== ';') {
      const startTok = advance();
      while (!isEOF() && current().value !== ':' && current().value !== '}') {
        advance();
      }
      if (current().value === ':') advance();
      return createNode('CaseLabel', { label: startTok.value }, startTok, prevToken());
    }

    if (isIdent() && peek().value === ':') {
      const startTok = advance();
      advance(); // ':'
      return createNode('LabelStmt', { name: startTok.value }, startTok, prevToken());
    }

    // Fallback: expression statement
    const startTok = current();
    const expr = parseExprUntil(new Set([';']));
    if (current().value === ';') {
      advance();
    } else if (expr) {
      addDiagnostic('NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after statement.", prevToken());
    } else {
      addDiagnostic('NDA_PARSE_UNEXPECTED_TOKEN', `Unexpected token '${tok.value}'.`, tok);
      advance();
      return null;
    }

    return createNode('ExprStmt', { expr }, startTok, prevToken());
  }

  function parseModuleDecl() {
    const startTok = advance(); // 'module'
    const nameTok = expectIdentifier('module name');
    expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after module declaration.");
    return createNode('ModuleDecl', { name: nameTok ? nameTok.value : null }, startTok, prevToken());
  }

  function parseImportDecl() {
    const startTok = advance(); // 'import'
    let target = null;
    let isPath = false;

    if (current().type === TokenType.STRING) {
      target = advance().value.slice(1, -1);
      isPath = true;
    } else if (current().type === TokenType.IDENTIFIER || current().type === TokenType.KEYWORD) {
      target = advance().value;
    } else {
      addDiagnostic('NDA_PARSE_EXPECTED_IMPORT', "Expected module name or quoted path after 'import'.", current());
      synchronizeTopLevel();
      return createNode('MalformedImportDecl', {}, startTok, prevToken());
    }

    let alias = null;
    if (current().value === 'as') {
      advance();
      const aliasTok = expectIdentifier('import alias');
      alias = aliasTok ? aliasTok.value : null;
    }

    expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after import declaration.");
    return createNode('ImportDecl', { target, isPath, alias }, startTok, prevToken());
  }

  function parseExternDecl(visibility) {
    const startTok = advance(); // 'extern'
    let abi = null;
    if (current().type === TokenType.STRING) {
      abi = advance().value.slice(1, -1);
    }
    const callConvs = [];
    while (CALLING_CONVENTIONS.has(current().value)) {
      callConvs.push(advance().value);
    }
    const returnType = parseType();
    while (CALLING_CONVENTIONS.has(current().value)) {
      callConvs.push(advance().value);
    }
    expect('function', 'NDA_PARSE_EXPECTED_FUNCTION', "Expected 'function' in extern declaration.");
    while (CALLING_CONVENTIONS.has(current().value)) {
      callConvs.push(advance().value);
    }
    const nameTok = expectIdentifier('extern function name');
    const params = current().value === '(' ? parseParamList() : [];
    expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after extern declaration.");
    return createNode(
      'ExternDecl',
      {
        visibility,
        abi,
        callConv: callConvs[0] || null,
        callConvs,
        returnType: returnType ? returnType.text : null,
        name: nameTok ? nameTok.value : null,
        params
      },
      startTok,
      prevToken()
    );
  }

  function parseFunctionDecl(attrs, visibility, parentScopeId, allowClassReturnArrow = false, isStatic = false) {
    const startTok = current();
    const isAsync = current().value === 'async';
    if (isAsync) advance();

    let returnType = null;
    if (allowClassReturnArrow && current().value === 'function') {
      // Class method form: `public function next() -> int { ... }`
      advance();
    } else {
      returnType = parseType();
      expect('function', 'NDA_PARSE_EXPECTED_FUNCTION', "Expected 'function' keyword in declaration.");
    }

    const nameTok = expectIdentifier('function name');
    const generics = current().value === '<' ? parseGenericAngleBracketList() : null;
    const params = current().value === '(' ? parseParamList() : [];

    if (allowClassReturnArrow && !returnType && current().value === '->') {
      advance();
      returnType = parseType();
    }

    const whereClause = parseOptionalWhereClause();
    const scope = pushScope(allowClassReturnArrow ? 'method' : 'function', nameTok ? nameTok.value : null, startTok, parentScopeId);
    const body = current().value === '{' ? parseBlock(scope.id, 'function_body', nameTok ? nameTok.value : null) : null;
    if (!body) {
      addDiagnostic('NDA_PARSE_EXPECTED_BODY', "Expected '{' function body.", current());
    }
    scope.range = makeRange(startTok, prevToken());

    return createNode(
      allowClassReturnArrow ? 'MethodDecl' : 'FuncDecl',
      {
        attributes: attrs,
        visibility,
        isStatic,
        isAsync,
        returnType: returnType ? returnType.text : null,
        name: nameTok ? nameTok.value : null,
        generics,
        params,
        whereClause,
        body,
        scopeId: scope.id
      },
      startTok,
      prevToken()
    );
  }

  function parseFieldDecl(visibility) {
    const startTok = current();
    const qualifiers = [];
    while (OWNERSHIP_QUALIFIERS.has(current().value)) {
      if (current().value === 'owned' && (peek().value === 'ptr' || peek().value === 'file')) {
        break;
      }
      qualifiers.push(advance().value);
    }
    const fieldType = parseType();
    if (!fieldType) {
      addDiagnostic('NDA_PARSE_EXPECTED_TYPE', 'Expected field type.', current());
      synchronizeStatement();
      return createNode('MalformedFieldDecl', { visibility }, startTok, prevToken());
    }
    const nameTok = expectIdentifier('field name');
    expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after field declaration.");
    return createNode(
      'FieldDecl',
      {
        visibility,
        qualifiers,
        type: fieldType.text,
        name: nameTok ? nameTok.value : null
      },
      startTok,
      prevToken()
    );
  }

  function parseStructDecl(attrs, visibility) {
    const startTok = advance(); // 'struct'
    const nameTok = expectIdentifier('struct name');
    const generics = current().value === '<' ? parseGenericAngleBracketList() : null;
    const fields = [];

    if (expect('{', 'NDA_PARSE_EXPECTED_BRACE', "Expected '{' to open struct body.")) {
      while (!isEOF() && current().value !== '}') {
        const fieldVis = VISIBILITY_MODIFIERS.has(current().value) ? advance().value : null;
        fields.push(parseFieldDecl(fieldVis));
      }
      expect('}', 'NDA_PARSE_UNCLOSED_DELIMITER', "Expected '}' to close struct body.");
    }

    return createNode(
      'StructDecl',
      {
        attributes: attrs,
        visibility,
        name: nameTok ? nameTok.value : null,
        generics,
        fields
      },
      startTok,
      prevToken()
    );
  }

  function parseClassDecl(attrs, visibility, parentScopeId) {
    const startTok = advance(); // 'class'
    const nameTok = expectIdentifier('class name');
    const generics = current().value === '<' ? parseGenericAngleBracketList() : null;
    const scope = pushScope('class', nameTok ? nameTok.value : null, startTok, parentScopeId);
    const members = [];

    if (expect('{', 'NDA_PARSE_EXPECTED_BRACE', "Expected '{' to open class body.")) {
      while (!isEOF() && current().value !== '}') {
        const memberAttrs = parseAttributes();
        const memberVis = VISIBILITY_MODIFIERS.has(current().value) ? advance().value : null;
        const isStatic = current().value === 'static';
        if (isStatic) advance();

        // Distinguish method vs field by scanning ahead for 'function' before ';' or '{'
        let looksLikeMethod = current().value === 'async' || current().value === 'function' || isStatic;
        if (!looksLikeMethod) {
          for (let k = 1; k <= 8; k += 1) {
            const ahead = peek(k).value;
            if (ahead === 'function') {
              looksLikeMethod = true;
              break;
            }
            if (ahead === ';' || ahead === '{' || ahead === '}' || ahead === '') {
              break;
            }
          }
        }

        if (looksLikeMethod) {
          members.push(parseFunctionDecl(memberAttrs, memberVis, scope.id, true, isStatic));
        } else {
          members.push(parseFieldDecl(memberVis));
        }
      }
      expect('}', 'NDA_PARSE_UNCLOSED_DELIMITER', "Expected '}' to close class body.");
    }

    scope.range = makeRange(startTok, prevToken());
    return createNode(
      'ClassDecl',
      {
        attributes: attrs,
        visibility,
        name: nameTok ? nameTok.value : null,
        generics,
        members,
        scopeId: scope.id
      },
      startTok,
      prevToken()
    );
  }

  function parseEnumDecl(attrs, visibility) {
    const startTok = advance(); // 'enum'
    const nameTok = expectIdentifier('enum name');
    const generics = current().value === '<' ? parseGenericAngleBracketList() : null;
    const variants = [];

    if (expect('{', 'NDA_PARSE_EXPECTED_BRACE', "Expected '{' to open enum body.")) {
      while (!isEOF() && current().value !== '}') {
        const varTok = expectIdentifier('enum variant');
        if (!varTok) {
          while (!isEOF() && current().value !== ',' && current().value !== '}') advance();
          if (current().value === ',') advance();
          continue;
        }
        let payload = null;
        if (current().value === '(') {
          const pStart = cursor;
          skipBalanced('(', ')', 'NDA_PARSE_UNCLOSED_DELIMITER');
          payload = tokens.slice(pStart, cursor).map((t) => t.value).join('');
        } else if (current().value === '=') {
          advance();
          const expr = parseExprUntil(new Set([',', '}']));
          payload = expr ? '= <expr>' : null;
        }
        variants.push(createNode('EnumVariant', { name: varTok.value, payload }, varTok, prevToken()));
        if (current().value === ',') {
          advance();
        } else if (current().value !== '}') {
          addDiagnostic('NDA_PARSE_EXPECTED_COMMA', "Expected ',' or '}' in enum body.", current());
          break;
        }
      }
      expect('}', 'NDA_PARSE_UNCLOSED_DELIMITER', "Expected '}' to close enum body.");
    }

    return createNode(
      'EnumDecl',
      {
        attributes: attrs,
        visibility,
        name: nameTok ? nameTok.value : null,
        generics,
        variants
      },
      startTok,
      prevToken()
    );
  }

  function parseInterfaceDecl(attrs, visibility) {
    const startTok = advance(); // 'interface'
    const nameTok = expectIdentifier('interface name');
    const generics = current().value === '<' ? parseGenericAngleBracketList() : null;
    const methods = [];

    if (expect('{', 'NDA_PARSE_EXPECTED_BRACE', "Expected '{' to open interface body.")) {
      while (!isEOF() && current().value !== '}') {
        const mStart = current();
        const retType = parseType();
        expect('function', 'NDA_PARSE_EXPECTED_FUNCTION', "Expected 'function' in interface method signature.");
        const mName = expectIdentifier('method name');
        const mGen = current().value === '<' ? parseGenericAngleBracketList() : null;
        const params = current().value === '(' ? parseParamList() : [];
        expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after interface method signature.");
        methods.push(
          createNode(
            'MethodSig',
            {
              returnType: retType ? retType.text : null,
              name: mName ? mName.value : null,
              generics: mGen,
              params
            },
            mStart,
            prevToken()
          )
        );
      }
      expect('}', 'NDA_PARSE_UNCLOSED_DELIMITER', "Expected '}' to close interface body.");
    }

    return createNode(
      'InterfaceDecl',
      {
        attributes: attrs,
        visibility,
        name: nameTok ? nameTok.value : null,
        generics,
        methods
      },
      startTok,
      prevToken()
    );
  }

  function parseImplDecl(parentScopeId) {
    const startTok = advance(); // 'impl'
    const generics = current().value === '<' ? parseGenericAngleBracketList() : null;
    const firstType = parseType();
    let interfaceType = null;
    let targetType = firstType;

    if (current().value === 'for') {
      advance();
      interfaceType = firstType;
      targetType = parseType();
    }

    const whereClause = parseOptionalWhereClause();
    const implName = interfaceType && targetType
      ? `${interfaceType.text} for ${targetType.text}`
      : (targetType ? targetType.text : null);
    const scope = pushScope('impl', implName, startTok, parentScopeId);
    const methods = [];

    if (expect('{', 'NDA_PARSE_EXPECTED_BRACE', "Expected '{' to open impl block.")) {
      while (!isEOF() && current().value !== '}') {
        const mAttrs = parseAttributes();
        const mVis = VISIBILITY_MODIFIERS.has(current().value) ? advance().value : null;
        const isStatic = current().value === 'static';
        if (isStatic) advance();
        methods.push(parseFunctionDecl(mAttrs, mVis, scope.id, true, isStatic));
      }
      expect('}', 'NDA_PARSE_UNCLOSED_DELIMITER', "Expected '}' to close impl block.");
    }

    scope.range = makeRange(startTok, prevToken());
    return createNode(
      'ImplDecl',
      {
        generics,
        interfaceType: interfaceType ? interfaceType.text : null,
        targetType: targetType ? targetType.text : null,
        whereClause,
        methods,
        scopeId: scope.id
      },
      startTok,
      prevToken()
    );
  }

  function parseTypeAliasDecl(visibility) {
    const startTok = advance(); // 'type'
    const nameTok = expectIdentifier('type alias name');
    expect('=', 'NDA_PARSE_EXPECTED_EQUALS', "Expected '=' in type alias declaration.");
    const target = parseType();
    if (!target) {
      addDiagnostic('NDA_PARSE_EXPECTED_TYPE', 'Expected target type in type alias.', current());
    }
    expect(';', 'NDA_PARSE_EXPECTED_SEMICOLON', "Expected ';' after type alias declaration.");
    return createNode(
      'TypeAliasDecl',
      {
        visibility,
        name: nameTok ? nameTok.value : null,
        targetType: target ? target.text : null
      },
      startTok,
      prevToken()
    );
  }

  function parseTopLevel(programScopeId) {
    const attrs = parseAttributes();
    const tok = current();

    if (tok.type === TokenType.INVALID) {
      advance();
      return null;
    }

    if (tok.value === 'module') {
      return parseModuleDecl();
    }

    if (tok.value === 'import') {
      return parseImportDecl();
    }

    const visibility = VISIBILITY_MODIFIERS.has(tok.value) ? advance().value : null;
    const afterVis = current();

    // Attributes may appear before or after visibility on structs.
    if (afterVis.value === '@') {
      attrs.push(...parseAttributes());
    }

    const head = current();

    if (head.value === 'extern') {
      return parseExternDecl(visibility);
    }
    if (head.value === 'struct') {
      return parseStructDecl(attrs, visibility);
    }
    if (head.value === 'class') {
      return parseClassDecl(attrs, visibility, programScopeId);
    }
    if (head.value === 'enum') {
      return parseEnumDecl(attrs, visibility);
    }
    if (head.value === 'interface') {
      return parseInterfaceDecl(attrs, visibility);
    }
    if (head.value === 'impl') {
      return parseImplDecl(programScopeId);
    }
    if (head.value === 'type') {
      return parseTypeAliasDecl(visibility);
    }
    if (head.value === 'const') {
      return parseConstDecl(visibility);
    }
    if (head.value === 'register' || head.value === 'let' || head.value === 'var') {
      return parseVarDecl(attrs);
    }

    // Reserved post-1.0 keyword: `trait`
    if (head.value === 'trait') {
      const startTok = advance();
      addDiagnostic(
        'NDA_PARSE_RESERVED_TRAIT',
        "'trait' is reserved post-1.0 in Nirqoba. Use 'interface' + 'impl' instead.",
        startTok
      );
      while (!isEOF() && current().value !== '{' && current().value !== ';') advance();
      if (current().value === '{') {
        skipBalanced('{', '}', 'NDA_PARSE_UNCLOSED_DELIMITER');
      } else if (current().value === ';') {
        advance();
      }
      const node = createNode('UnsupportedConstruct', { keyword: 'trait' }, startTok, prevToken());
      unsupported.push(node);
      return node;
    }

    // Detect Rust-style `fn name(...)` at top level
    if (head.value === 'fn' && isIdent(1)) {
      const startTok = advance();
      addDiagnostic(
        'NDA_PARSE_INVALID_FUNCTION_SYNTAX',
        "Top-level functions must place return type before 'function' (e.g. 'int function add(...)'), not 'fn'.",
        startTok
      );
      while (!isEOF() && current().value !== '{' && current().value !== ';') advance();
      if (current().value === '{') {
        skipBalanced('{', '}', 'NDA_PARSE_UNCLOSED_DELIMITER');
      } else if (current().value === ';') {
        advance();
      }
      return createNode('MalformedFuncDecl', {}, startTok, prevToken());
    }

    // Standard top-level function: `async? <ReturnType> function <name>(...)`
    if (head.value === 'async' || isTypeStart()) {
      let hasFunctionKw = head.value === 'async';
      if (!hasFunctionKw) {
        for (let k = 1; k <= 12; k += 1) {
          const ahead = peek(k).value;
          if (ahead === 'function') {
            hasFunctionKw = true;
            break;
          }
          if (ahead === ';' || ahead === '{' || ahead === '}' || ahead === '') {
            break;
          }
        }
      }
      if (hasFunctionKw) {
        return parseFunctionDecl(attrs, visibility, programScopeId, false, false);
      }
    }

    addDiagnostic(
      'NDA_PARSE_UNEXPECTED_TOKEN',
      `Unexpected top-level token '${head.value || 'EOF'}'.`,
      head
    );
    advance();
    synchronizeTopLevel();
    return null;
  }

  const firstTok = tokens[0];
  const eofTok = tokens[tokens.length - 1];
  const programScope = pushScope('program', null, firstTok, null);

  let moduleDecl = null;
  const imports = [];
  const declarations = [];

  while (!isEOF()) {
    const node = parseTopLevel(programScope.id);
    if (!node) continue;
    if (node.kind === 'ModuleDecl' && !moduleDecl) {
      moduleDecl = node;
    } else if (node.kind === 'ImportDecl') {
      imports.push(node);
    } else {
      declarations.push(node);
    }
  }

  programScope.range = makeRange(firstTok, eofTok);

  return {
    kind: 'Program',
    isEmpty: tokens.length === 1 && tokens[0].type === TokenType.EOF,
    range: makeRange(firstTok, eofTok),
    moduleDecl,
    imports,
    declarations,
    scopes,
    unsupported,
    diagnostics,
    stats: {
      tokenCount: Math.max(0, tokens.length - 1), // exclude synthetic EOF
      nodeCount,
      diagnosticCount: diagnostics.length
    }
  };
}

module.exports = {
  parse
};
