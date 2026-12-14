'use strict';

const {
  TokenType,
  HARD_KEYWORDS,
  ALIAS_KEYWORDS,
  RESERVED_KEYWORDS,
  CONTEXTUAL_KEYWORDS,
  THREE_CHAR_PUNCTUATORS,
  TWO_CHAR_PUNCTUATORS,
  ONE_CHAR_PUNCTUATORS
} = require('./tokens');

const SIMPLE_ESCAPES = new Set(['n', 'r', 't', '\\', '"', "'", '0', 'e']);

function isIdentStart(ch) {
  const code = ch.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isIdentContinue(ch) {
  const code = ch.charCodeAt(0);
  return isIdentStart(ch) || (code >= 48 && code <= 57);
}

function isDigit(ch) {
  const code = ch.charCodeAt(0);
  return code >= 48 && code <= 57;
}

function isHexDigit(ch) {
  const code = ch.charCodeAt(0);
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 70) || (code >= 97 && code <= 102);
}

function isBinaryDigit(ch) {
  return ch === '0' || ch === '1';
}

/**
 * Deterministic single-pass tokenizer for Nirqoba 0.996-prerelease.
 * Lines and columns are 0-based; offsets are 0-based UTF-16 code unit indices.
 *
 * @param {string} source
 * @param {{ includeComments?: boolean }} [options]
 * @returns {{
 *   tokens: Array<object>,
 *   comments: Array<object>,
 *   diagnostics: Array<object>
 * }}
 */
function tokenize(source, options = {}) {
  if (typeof source !== 'string') {
    throw new TypeError('tokenize(source): source must be a string');
  }

  const includeComments = Boolean(options.includeComments);
  const len = source.length;
  const tokens = [];
  const comments = [];
  const diagnostics = [];

  let i = 0;
  let line = 0;
  let column = 0;

  function pos() {
    return { line, column, offset: i };
  }

  function advance(count = 1) {
    for (let k = 0; k < count && i < len; k += 1) {
      const ch = source[i];
      i += 1;
      if (ch === '\r') {
        if (i < len && source[i] === '\n') {
          i += 1;
        }
        line += 1;
        column = 0;
      } else if (ch === '\n') {
        line += 1;
        column = 0;
      } else {
        column += 1;
      }
    }
  }

  function makeToken(type, value, startPos, endPos, meta) {
    const tok = {
      type,
      value,
      start: startPos.offset,
      end: endPos.offset,
      line: startPos.line,
      column: startPos.column,
      endLine: endPos.line,
      endColumn: endPos.column
    };
    if (meta) {
      tok.meta = meta;
    }
    return tok;
  }

  function addDiagnostic(code, message, startPos, endPos, severity = 'error') {
    diagnostics.push({
      code,
      severity,
      message,
      range: {
        start: startPos,
        end: endPos
      }
    });
  }

  function scanQuotedLiteral(quoteChar, tokenType) {
    const startPos = pos();
    advance(1); // consume opening quote
    let terminated = false;

    while (i < len) {
      const ch = source[i];
      if (ch === '\n' || ch === '\r') {
        break;
      }
      if (ch === quoteChar) {
        advance(1);
        terminated = true;
        break;
      }
      if (ch === '\\') {
        const escStart = pos();
        advance(1); // consume '\'
        if (i >= len || source[i] === '\n' || source[i] === '\r') {
          break;
        }
        const escChar = source[i];
        if (SIMPLE_ESCAPES.has(escChar)) {
          advance(1);
        } else if (escChar === 'x') {
          advance(1);
          if (i + 1 < len && isHexDigit(source[i]) && isHexDigit(source[i + 1])) {
            advance(2);
          } else {
            addDiagnostic(
              'NDA_LEX_INVALID_ESCAPE',
              'Malformed hex escape sequence; expected \\xNN with two hex digits.',
              escStart,
              pos()
            );
          }
        } else {
          advance(1);
          addDiagnostic(
            'NDA_LEX_INVALID_ESCAPE',
            `Unknown escape sequence '\\${escChar}'.`,
            escStart,
            pos()
          );
        }
        continue;
      }
      advance(1);
    }

    const endPos = pos();
    const raw = source.slice(startPos.offset, endPos.offset);

    if (!terminated) {
      const code = tokenType === TokenType.STRING
        ? 'NDA_LEX_UNTERMINATED_STRING'
        : 'NDA_LEX_UNTERMINATED_CHAR';
      const label = tokenType === TokenType.STRING ? 'string' : 'character';
      addDiagnostic(code, `Unterminated ${label} literal.`, startPos, endPos);
      tokens.push(makeToken(TokenType.INVALID, raw, startPos, endPos, { reason: code }));
      return;
    }

    if (tokenType === TokenType.CHAR) {
      // Empty char literal '' is invalid.
      if (raw.length === 2) {
        addDiagnostic('NDA_LEX_INVALID_CHAR', 'Empty character literal.', startPos, endPos);
        tokens.push(makeToken(TokenType.INVALID, raw, startPos, endPos, { reason: 'NDA_LEX_INVALID_CHAR' }));
        return;
      }
    }

    tokens.push(makeToken(tokenType, raw, startPos, endPos));
  }

  function scanNumber() {
    const startPos = pos();
    let numberKind = 'decimal';
    let valid = true;

    if (source[i] === '0' && i + 1 < len && (source[i + 1] === 'x' || source[i + 1] === 'X')) {
      numberKind = 'hex';
      advance(2);
      const digitsStart = i;
      while (i < len && (isHexDigit(source[i]) || source[i] === '_')) {
        advance(1);
      }
      if (i === digitsStart) {
        valid = false;
      }
    } else if (source[i] === '0' && i + 1 < len && (source[i + 1] === 'b' || source[i + 1] === 'B')) {
      numberKind = 'binary';
      advance(2);
      const digitsStart = i;
      while (i < len && (isBinaryDigit(source[i]) || source[i] === '_')) {
        advance(1);
      }
      if (i === digitsStart) {
        valid = false;
      }
    } else {
      while (i < len && (isDigit(source[i]) || source[i] === '_')) {
        advance(1);
      }
      if (i + 1 < len && source[i] === '.' && isDigit(source[i + 1])) {
        numberKind = 'float';
        advance(1); // '.'
        while (i < len && (isDigit(source[i]) || source[i] === '_')) {
          advance(1);
        }
        if (i < len && (source[i] === 'e' || source[i] === 'E')) {
          advance(1);
          if (i < len && (source[i] === '+' || source[i] === '-')) {
            advance(1);
          }
          const expStart = i;
          while (i < len && (isDigit(source[i]) || source[i] === '_')) {
            advance(1);
          }
          if (i === expStart) {
            valid = false;
          }
        }
      }
    }

    const endPos = pos();
    const raw = source.slice(startPos.offset, endPos.offset);

    if (!valid) {
      addDiagnostic('NDA_LEX_INVALID_NUMBER', `Malformed numeric literal '${raw}'.`, startPos, endPos);
      tokens.push(makeToken(TokenType.INVALID, raw, startPos, endPos, { numberKind, reason: 'NDA_LEX_INVALID_NUMBER' }));
      return;
    }

    tokens.push(makeToken(TokenType.NUMBER, raw, startPos, endPos, { numberKind }));
  }

  while (i < len) {
    const ch = source[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      advance(1);
      continue;
    }

    // Line comment
    if (ch === '/' && i + 1 < len && source[i + 1] === '/') {
      const startPos = pos();
      advance(2);
      while (i < len && source[i] !== '\n' && source[i] !== '\r') {
        advance(1);
      }
      const endPos = pos();
      const tok = makeToken(
        TokenType.COMMENT,
        source.slice(startPos.offset, endPos.offset),
        startPos,
        endPos,
        { commentKind: 'line' }
      );
      comments.push(tok);
      if (includeComments) {
        tokens.push(tok);
      }
      continue;
    }

    // Block comment (non-nesting per Nirqoba spec)
    if (ch === '/' && i + 1 < len && source[i + 1] === '*') {
      const startPos = pos();
      advance(2);
      let closed = false;
      while (i < len) {
        if (source[i] === '*' && i + 1 < len && source[i + 1] === '/') {
          advance(2);
          closed = true;
          break;
        }
        advance(1);
      }
      const endPos = pos();
      const raw = source.slice(startPos.offset, endPos.offset);
      if (!closed) {
        addDiagnostic('NDA_LEX_UNTERMINATED_COMMENT', 'Unterminated block comment.', startPos, endPos);
        const invalidTok = makeToken(TokenType.INVALID, raw, startPos, endPos, {
          reason: 'NDA_LEX_UNTERMINATED_COMMENT'
        });
        comments.push(invalidTok);
        if (includeComments) {
          tokens.push(invalidTok);
        }
      } else {
        const tok = makeToken(TokenType.COMMENT, raw, startPos, endPos, { commentKind: 'block' });
        comments.push(tok);
        if (includeComments) {
          tokens.push(tok);
        }
      }
      continue;
    }

    // String & char literals
    if (ch === '"') {
      scanQuotedLiteral('"', TokenType.STRING);
      continue;
    }
    if (ch === "'") {
      scanQuotedLiteral("'", TokenType.CHAR);
      continue;
    }

    // Identifiers and keywords
    if (isIdentStart(ch)) {
      const startPos = pos();
      advance(1);
      while (i < len && isIdentContinue(source[i])) {
        advance(1);
      }
      const endPos = pos();
      const word = source.slice(startPos.offset, endPos.offset);

      if (HARD_KEYWORDS.has(word)) {
        tokens.push(makeToken(TokenType.KEYWORD, word, startPos, endPos, { classification: 'hard' }));
      } else if (ALIAS_KEYWORDS.has(word)) {
        tokens.push(makeToken(TokenType.KEYWORD, word, startPos, endPos, { classification: 'alias' }));
      } else if (RESERVED_KEYWORDS.has(word)) {
        tokens.push(makeToken(TokenType.KEYWORD, word, startPos, endPos, { classification: 'reserved' }));
      } else if (CONTEXTUAL_KEYWORDS.has(word)) {
        tokens.push(makeToken(TokenType.IDENTIFIER, word, startPos, endPos, { contextual: true }));
      } else {
        tokens.push(makeToken(TokenType.IDENTIFIER, word, startPos, endPos));
      }
      continue;
    }

    // Numbers
    if (isDigit(ch)) {
      scanNumber();
      continue;
    }

    // Punctuators (maximal munch: 3 -> 2 -> 1)
    const startPos = pos();
    const three = i + 2 < len ? source.slice(i, i + 3) : '';
    if (three && THREE_CHAR_PUNCTUATORS.has(three)) {
      advance(3);
      tokens.push(makeToken(TokenType.PUNCTUATION, three, startPos, pos()));
      continue;
    }

    const two = i + 1 < len ? source.slice(i, i + 2) : '';
    if (two && TWO_CHAR_PUNCTUATORS.has(two)) {
      advance(2);
      tokens.push(makeToken(TokenType.PUNCTUATION, two, startPos, pos()));
      continue;
    }

    if (ONE_CHAR_PUNCTUATORS.has(ch)) {
      advance(1);
      tokens.push(makeToken(TokenType.PUNCTUATION, ch, startPos, pos()));
      continue;
    }

    // Unexpected character
    advance(1);
    const endPos = pos();
    addDiagnostic('NDA_LEX_UNEXPECTED_CHAR', `Unexpected character '${ch}'.`, startPos, endPos);
    tokens.push(makeToken(TokenType.INVALID, ch, startPos, endPos, { reason: 'NDA_LEX_UNEXPECTED_CHAR' }));
  }

  const eofPos = pos();
  tokens.push(makeToken(TokenType.EOF, '', eofPos, eofPos));

  return {
    tokens,
    comments,
    diagnostics
  };
}

module.exports = {
  tokenize
};
