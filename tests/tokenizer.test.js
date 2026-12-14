'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { TokenType, tokenize } = require('../src/language');

test('tokenize recognizes keywords, identifiers, numbers, strings, chars, and operators', () => {
  const source = [
    'let int count = 1_000_000;',
    'let hex = 0xDEAD_BEEF;',
    'let bin = 0b1010_0101;',
    'let double sci = 6.022e23;',
    'let string s = "hi\\n\\e\\x1b";',
    "let char c = '\\'';",
    'if (count >= 10 && hex != 0) { count <<= 1; }'
  ].join('\n');

  const { tokens, diagnostics } = tokenize(source);
  assert.equal(diagnostics.length, 0);
  assert.equal(tokens[tokens.length - 1].type, TokenType.EOF);

  const values = tokens.map((t) => t.value);
  assert.ok(values.includes('1_000_000'));
  assert.ok(values.includes('0xDEAD_BEEF'));
  assert.ok(values.includes('0b1010_0101'));
  assert.ok(values.includes('6.022e23'));
  assert.ok(values.includes('>='));
  assert.ok(values.includes('&&'));
  assert.ok(values.includes('<<='));
});

test('tokenize tracks accurate 0-based line, column, and offset for LF and CRLF', () => {
  const lf = 'int x;\nreturn x;';
  const crlf = 'int x;\r\nreturn x;';

  const lfRes = tokenize(lf);
  const crlfRes = tokenize(crlf);

  const lfRet = lfRes.tokens.find((t) => t.value === 'return');
  const crlfRet = crlfRes.tokens.find((t) => t.value === 'return');

  assert.equal(lfRet.line, 1);
  assert.equal(lfRet.column, 0);
  assert.equal(lfRet.start, 7);

  assert.equal(crlfRet.line, 1);
  assert.equal(crlfRet.column, 0);
  assert.equal(crlfRet.start, 8);
});

test('tokenize detects unterminated strings, chars, comments, bad escapes, and bad numbers', () => {
  const bad = [
    'let string a = "unterminated',
    "let char b = '",
    "let char empty = '';",
    'let string esc = "bad\\z\\x1";',
    'let x = 0x;',
    'let y = 1.0e;',
    'let z = `unexpected;',
    '/* unterminated block comment'
  ].join('\n');

  const { diagnostics } = tokenize(bad);
  const codes = diagnostics.map((d) => d.code);

  assert.ok(codes.includes('NDA_LEX_UNTERMINATED_STRING'));
  assert.ok(codes.includes('NDA_LEX_UNTERMINATED_CHAR'));
  assert.ok(codes.includes('NDA_LEX_INVALID_CHAR'));
  assert.ok(codes.includes('NDA_LEX_INVALID_ESCAPE'));
  assert.ok(codes.includes('NDA_LEX_INVALID_NUMBER'));
  assert.ok(codes.includes('NDA_LEX_UNEXPECTED_CHAR'));
  assert.ok(codes.includes('NDA_LEX_UNTERMINATED_COMMENT'));
});

test('tokenize handles empty, whitespace-only, and comment-only inputs deterministically', () => {
  for (const input of ['', '   \n\t  ', '// only comment\n/* block */']) {
    const res1 = tokenize(input);
    const res2 = tokenize(input);
    assert.deepEqual(res1, res2);
    assert.equal(res1.tokens.length, 1);
    assert.equal(res1.tokens[0].type, TokenType.EOF);
    assert.equal(res1.diagnostics.length, 0);
  }
});
