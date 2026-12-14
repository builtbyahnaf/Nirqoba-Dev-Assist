'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { Severity, RULE_REGISTRY, diagnoseSource } = require('../src/diagnostics');
const { deduplicateAndSortDiagnostics } = require('../src/diagnostics/diagnostic');

test('diagnoseSource produces zero diagnostics on valid bundled .nrqba examples', () => {
  const examplesDir = path.join(__dirname, 'examples');
  for (const fileName of ['hello.nrqba', 'class_and_result.nrqba']) {
    const source = fs.readFileSync(path.join(examplesDir, fileName), 'utf8');
    const result = diagnoseSource(source);
    assert.equal(result.diagnostics.length, 0, `${fileName} produced diagnostics: ${JSON.stringify(result.diagnostics)}`);
  }
});

test('diagnoseSource flags deprecated numeric type aliases as warnings with canonical suggestions', () => {
  const source = `
int function main() {
    let i32 a = 1 as i32;
    let u64 b = 2 as u64;
    let f32 c = 1.5 as f32;
    let f64 d = 2.5 as f64;
    return 0;
}
`;
  const result = diagnoseSource(source);
  const aliasDiags = result.diagnostics.filter((d) => d.code === 'NDA_CONV_DEPRECATED_TYPE_ALIAS');
  assert.equal(aliasDiags.length, 8);
  assert.ok(aliasDiags.every((d) => d.severity === Severity.WARNING));
  assert.ok(aliasDiags[0].suggestion.includes('int32'));
});

test('diagnoseSource detects register placement misuse and address-of register binding', () => {
  const source = `
int function main() {
    var register int x = 1;
    register var int y = 2;
    let p = &y;
    return 0;
}
`;
  const result = diagnoseSource(source);
  const codes = result.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('NDA_CONV_REGISTER_ORDER'));
  assert.ok(codes.includes('NDA_CONV_REGISTER_ADDRESS_OF'));
});

test('diagnoseSource flags empty files at Information severity and respects rule config overrides', () => {
  const emptyRes = diagnoseSource('   \n// only comment\n');
  assert.equal(emptyRes.diagnostics.length, 1);
  assert.equal(emptyRes.diagnostics[0].code, 'NDA_DIAG_EMPTY_FILE');
  assert.equal(emptyRes.diagnostics[0].severity, Severity.INFORMATION);

  const disabledRes = diagnoseSource('   ', { rules: { NDA_DIAG_EMPTY_FILE: false } });
  assert.equal(disabledRes.diagnostics.length, 0);
});

test('diagnoseSource aggregates multiple lexical and syntax diagnostics with exact ranges', () => {
  const source = `
trait BadTrait {
    void function run();
}

int function main() {
    let x: i32 = 5;
    if x > 0 {
        let string s = "unterminated
    }
    return 0;
}
`;
  const result = diagnoseSource(source);
  const codes = result.diagnostics.map((d) => d.code);

  assert.ok(codes.includes('NDA_PARSE_RESERVED_TRAIT'));
  assert.ok(codes.includes('NDA_PARSE_INVALID_VAR_SYNTAX'));
  assert.ok(codes.includes('NDA_CONV_DEPRECATED_TYPE_ALIAS'));
  assert.ok(codes.includes('NDA_PARSE_MISSING_PARENS'));
  assert.ok(codes.includes('NDA_LEX_UNTERMINATED_STRING'));

  for (const d of result.diagnostics) {
    assert.ok(RULE_REGISTRY[d.code], `Rule ${d.code} must be registered`);
    assert.ok(d.range && d.range.start && d.range.end);
    assert.ok(d.explanation);
  }
});

test('deduplicateAndSortDiagnostics removes exact duplicates and sorts by offset', () => {
  const d1 = {
    code: 'NDA_TEST',
    severity: Severity.ERROR,
    message: 'dup',
    range: { start: { line: 1, column: 0, offset: 10 }, end: { line: 1, column: 3, offset: 13 } }
  };
  const d2 = {
    code: 'NDA_TEST',
    severity: Severity.ERROR,
    message: 'dup',
    range: { start: { line: 1, column: 0, offset: 10 }, end: { line: 1, column: 3, offset: 13 } }
  };
  const d0 = {
    code: 'NDA_FIRST',
    severity: Severity.WARNING,
    message: 'first',
    range: { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 2, offset: 2 } }
  };

  const out = deduplicateAndSortDiagnostics([d1, d2, d0]);
  assert.equal(out.length, 2);
  assert.equal(out[0].code, 'NDA_FIRST');
  assert.equal(out[1].code, 'NDA_TEST');
});
