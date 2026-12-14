'use strict';

const { TokenType } = require('../language/tokens');
const { getRuleMetadata } = require('./ruleRegistry');
const {
  resolveRuleSeverity,
  extractSourceContext,
  createDiagnostic
} = require('./diagnostic');

const DEPRECATED_ALIAS_MAP = Object.freeze({
  i8: 'int8',
  i16: 'int16',
  i32: 'int32',
  i64: 'int64',
  u8: 'uint8',
  u16: 'uint16',
  u32: 'uint32',
  u64: 'uint64',
  f32: 'float',
  f64: 'double'
});

function tokenRange(tok) {
  return {
    start: { line: tok.line, column: tok.column, offset: tok.start },
    end: { line: tok.endLine, column: tok.endColumn, offset: tok.end }
  };
}

/**
 * Enriches raw tokenizer/parser diagnostics with registry metadata and source context.
 *
 * @param {Array<object>} rawDiagnostics
 * @param {string} source
 * @param {Record<string, unknown>} [ruleConfig]
 * @returns {Array<object>}
 */
function enrichLanguageDiagnostics(rawDiagnostics, source, ruleConfig = {}) {
  const result = [];
  for (const raw of rawDiagnostics) {
    const meta = getRuleMetadata(raw.code);
    const defaultSev = meta ? meta.defaultSeverity : (raw.severity || 'error');
    const severity = resolveRuleSeverity(raw.code, defaultSev, ruleConfig);
    if (!severity) continue;

    const startLine = raw.range && raw.range.start ? raw.range.start.line : 0;
    result.push(
      createDiagnostic({
        code: raw.code,
        severity,
        message: raw.message,
        explanation: meta ? meta.rationale : null,
        suggestion: meta ? meta.suggestion : null,
        range: raw.range,
        sourceContext: extractSourceContext(source, startLine)
      })
    );
  }
  return result;
}

/**
 * Flags deprecated numeric type aliases (`i8`..`i64`, `u8`..`u64`, `f32`, `f64`).
 */
function evaluateDeprecatedAliases({ tokens, source, ruleConfig }) {
  const code = 'NDA_CONV_DEPRECATED_TYPE_ALIAS';
  const meta = getRuleMetadata(code);
  const severity = resolveRuleSeverity(code, meta.defaultSeverity, ruleConfig);
  if (!severity) return [];

  const diagnostics = [];
  for (const tok of tokens) {
    if (tok.type === TokenType.KEYWORD && tok.meta && tok.meta.classification === 'alias') {
      const replacement = DEPRECATED_ALIAS_MAP[tok.value];
      diagnostics.push(
        createDiagnostic({
          code,
          severity,
          message: `Deprecated numeric type alias '${tok.value}'; use canonical '${replacement}' instead.`,
          explanation: meta.rationale,
          suggestion: `Replace '${tok.value}' with '${replacement}'.`,
          range: tokenRange(tok),
          sourceContext: extractSourceContext(source, tok.line)
        })
      );
    }
  }
  return diagnostics;
}

/**
 * Detects `register` modifier misuse:
 * 1. `let register` or `var register` (wrong keyword order).
 * 2. Taking address `&name` of a `register`-qualified variable in the same function/scope.
 */
function evaluateRegisterMisuse({ tokens, source, ruleConfig }) {
  const diagnostics = [];

  const orderCode = 'NDA_CONV_REGISTER_ORDER';
  const orderMeta = getRuleMetadata(orderCode);
  const orderSeverity = resolveRuleSeverity(orderCode, orderMeta.defaultSeverity, ruleConfig);

  const addrCode = 'NDA_CONV_REGISTER_ADDRESS_OF';
  const addrMeta = getRuleMetadata(addrCode);
  const addrSeverity = resolveRuleSeverity(addrCode, addrMeta.defaultSeverity, ruleConfig);

  const registerNames = new Set();

  for (let i = 0; i < tokens.length - 1; i += 1) {
    const tok = tokens[i];
    const next = tokens[i + 1];

    // 1. `let register` / `var register`
    if (orderSeverity && (tok.value === 'let' || tok.value === 'var') && next.value === 'register') {
      diagnostics.push(
        createDiagnostic({
          code: orderCode,
          severity: orderSeverity,
          message: `'register' must precede '${tok.value}' (write 'register ${tok.value} ...', not '${tok.value} register').`,
          explanation: orderMeta.rationale,
          suggestion: `Rewrite as 'register ${tok.value}'.`,
          range: {
            start: tokenRange(tok).start,
            end: tokenRange(next).end
          },
          sourceContext: extractSourceContext(source, tok.line)
        })
      );
    }

    // Track `register (let|var) <Type?> <name>` bindings
    if (tok.value === 'register' && (next.value === 'let' || next.value === 'var')) {
      for (let k = i + 2; k < Math.min(tokens.length, i + 8); k += 1) {
        const candidate = tokens[k];
        if (candidate.value === '=' || candidate.value === ';') {
          if (k > i + 2 && tokens[k - 1].type === TokenType.IDENTIFIER) {
            registerNames.add(tokens[k - 1].value);
          }
          break;
        }
      }
    }

    // 2. `&registerVar`
    if (addrSeverity && tok.value === '&' && next.type === TokenType.IDENTIFIER && registerNames.has(next.value)) {
      diagnostics.push(
        createDiagnostic({
          code: addrCode,
          severity: addrSeverity,
          message: `Cannot take address '&${next.value}' of a 'register' binding.`,
          explanation: addrMeta.rationale,
          suggestion: addrMeta.suggestion,
          range: {
            start: tokenRange(tok).start,
            end: tokenRange(next).end
          },
          sourceContext: extractSourceContext(source, tok.line)
        })
      );
    }
  }

  return diagnostics;
}

/**
 * Reports empty / trivia-only files (NRQ1005) at Information severity.
 */
function evaluateEmptyFile({ ast, source, ruleConfig }) {
  if (!ast || !ast.isEmpty) return [];
  const code = 'NDA_DIAG_EMPTY_FILE';
  const meta = getRuleMetadata(code);
  const severity = resolveRuleSeverity(code, meta.defaultSeverity, ruleConfig);
  if (!severity) return [];

  return [
    createDiagnostic({
      code,
      severity,
      message: 'Empty Nirqoba source file (NRQ1005): add at least one declaration.',
      explanation: meta.rationale,
      suggestion: meta.suggestion,
      range: ast.range,
      sourceContext: extractSourceContext(source, 0)
    })
  ];
}

module.exports = {
  DEPRECATED_ALIAS_MAP,
  enrichLanguageDiagnostics,
  evaluateDeprecatedAliases,
  evaluateRegisterMisuse,
  evaluateEmptyFile
};
