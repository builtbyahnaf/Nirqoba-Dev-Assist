'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeSource } = require('../src/language');

test('regression: contextual keywords remain valid as field or variable names', () => {
  const source = `
struct Packet {
    public int manual;
    public int file;
}

int function main() {
    let int fallback = 10;
    return fallback;
}
`;
  const { ast, diagnostics } = analyzeSource(source);
  assert.equal(diagnostics.length, 0, JSON.stringify(diagnostics));
  assert.equal(ast.declarations[0].fields.length, 2);
});

test('regression: unclosed block comment or unclosed brace at EOF does not infinite-loop', () => {
  const unclosedBrace = 'int function main() {\n  let int x = 1;\n';
  const res1 = analyzeSource(unclosedBrace);
  assert.ok(res1.diagnostics.some((d) => d.code === 'NDA_PARSE_UNCLOSED_DELIMITER'));

  const unclosedComment = 'int function main() { return 0; }\n/* unclosed';
  const res2 = analyzeSource(unclosedComment);
  assert.ok(res2.diagnostics.some((d) => d.code === 'NDA_LEX_UNTERMINATED_COMMENT'));
  assert.equal(res2.ast.declarations.length, 1);
});

test('regression: class method with trailing -> ReturnType syntax parses cleanly', () => {
  const source = `
class Box {
    private int val;
    public function value() -> int {
        return self.val;
    }
}
`;
  const { ast, diagnostics } = analyzeSource(source);
  assert.equal(diagnostics.length, 0, JSON.stringify(diagnostics));
  const method = ast.declarations[0].members[1];
  assert.equal(method.kind, 'MethodDecl');
  assert.equal(method.name, 'value');
  assert.equal(method.returnType, 'int');
});
