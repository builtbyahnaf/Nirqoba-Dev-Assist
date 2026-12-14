'use strict';

/**
 * Token definitions and keyword tables for Nirqoba 0.996-prerelease.
 * Authoritative source: SYNTAX_GUIDELINES.md (Part 1, §1.4 - §1.6).
 */

const TokenType = Object.freeze({
  KEYWORD: 'keyword',
  IDENTIFIER: 'identifier',
  NUMBER: 'number',
  STRING: 'string',
  CHAR: 'char',
  COMMENT: 'comment',
  PUNCTUATION: 'punctuation',
  INVALID: 'invalid',
  EOF: 'eof'
});

/**
 * Hard keywords from SYNTAX_GUIDELINES.md §1.4.
 */
const HARD_KEYWORDS = new Set([
  'function', 'let', 'var', 'const', 'register', 'return', 'print',
  'int', 'int8', 'int16', 'int32', 'int64',
  'uint', 'uint8', 'uint16', 'uint32', 'uint64',
  'isize', 'usize', 'byte',
  'int4', 'uint4', 'int12', 'uint12', 'int24', 'uint24', 't1',
  'float', 'double', 'float16',
  'float4', 'float8', 'float12', 'float24',
  'ufloat4', 'ufloat8', 'ufloat12', 'ufloat16', 'ufloat24',
  'bool', 'char', 'string', 'string_owned', 'void',
  'true', 'false', 'as',
  'if', 'else', 'while', 'for', 'do', 'break', 'continue',
  'switch', 'case', 'default', 'match', 'goto', 'defer',
  'struct', 'class', 'enum', 'interface', 'type', 'where',
  'module', 'import', 'extern',
  'static', 'public', 'private', 'protected',
  'async', 'await', 'fn'
]);

/**
 * Deprecated numeric type aliases (still tokenized as keywords, flagged in future diagnostics).
 */
const ALIAS_KEYWORDS = new Set([
  'i8', 'i16', 'i32', 'i64',
  'u8', 'u16', 'u32', 'u64',
  'f32', 'f64'
]);

/**
 * Reserved keywords (parsed/flagged as unsupported post-1.0 constructs).
 */
const RESERVED_KEYWORDS = new Set([
  'trait'
]);

/**
 * Contextual keywords from SYNTAX_GUIDELINES.md §1.5.
 * Tokenized as IDENTIFIER with meta.contextual=true so they remain valid as names
 * outside their special syntactic positions.
 */
const CONTEXTUAL_KEYWORDS = new Set([
  'self', 'impl', 'borrow', 'mut', 'owned', 'shared', 'managed', 'manual',
  'ptr', 'array_view', 'attempt', 'fetch_error', 'error_type', 'OR',
  'fallback', 'resolve', 'task_scope', 'launch', 'launch_io',
  'with_timeout', 'sizeof', 'drop', 'nullptr', 'file', 'in'
]);

/**
 * Multi-character punctuators ordered by length for maximal munch (§1.6).
 */
const THREE_CHAR_PUNCTUATORS = new Set([
  '...', '<<=', '>>='
]);

const TWO_CHAR_PUNCTUATORS = new Set([
  '::', '->', '=>', '**', '++', '--',
  '+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=',
  '==', '!=', '<=', '>=', '&&', '||', '<<', '>>'
]);

const ONE_CHAR_PUNCTUATORS = new Set([
  '(', ')', '{', '}', '[', ']', ',', ';', ':', '.', '?', '@',
  '+', '-', '*', '/', '%', '=', '<', '>', '!', '&', '|', '^', '~'
]);

module.exports = {
  TokenType,
  HARD_KEYWORDS,
  ALIAS_KEYWORDS,
  RESERVED_KEYWORDS,
  CONTEXTUAL_KEYWORDS,
  THREE_CHAR_PUNCTUATORS,
  TWO_CHAR_PUNCTUATORS,
  ONE_CHAR_PUNCTUATORS
};
