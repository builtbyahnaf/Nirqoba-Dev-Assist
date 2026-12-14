'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { analyzeSource } = require('../src/language');

test('parse analyzes bundled .nrqba example files with zero diagnostics', () => {
  const examplesDir = path.join(__dirname, 'examples');
  for (const fileName of ['hello.nrqba', 'class_and_result.nrqba']) {
    const source = fs.readFileSync(path.join(examplesDir, fileName), 'utf8');
    const result = analyzeSource(source);
    assert.equal(result.diagnostics.length, 0, `${fileName} produced diagnostics: ${JSON.stringify(result.diagnostics)}`);
    assert.ok(result.ast.declarations.length >= 2);
  }
});

test('parse recognizes all major Nirqoba 0.996-prerelease declarations and nested scopes', () => {
  const source = `
module demo;
import result;
import "sub/gfx" as gfxlib;

public type HWND = ptr void;
const int MAX_ITEMS = 64;

@repr(C)
public struct PointC {
    public int32 x;
    public int32 y;
}

extern "C" __stdcall void function Sleep(uint32 ms);

interface Drawable {
    void function draw();
}

public class Widget {
    private int id;
    public static function create(int id) -> Widget {
        return Widget { id: id };
    }
    public int function get_id() {
        if (self.id > 0) {
            return self.id;
        }
        return 0;
    }
}

impl Drawable for Widget {
    public void function draw() {
        task_scope {
            with_timeout(100) {
                print("drawing");
            }
        }
    }
}
`;

  const { ast, diagnostics } = analyzeSource(source);
  assert.equal(diagnostics.length, 0, JSON.stringify(diagnostics));
  assert.equal(ast.moduleDecl.name, 'demo');
  assert.equal(ast.imports.length, 2);
  assert.equal(ast.imports[1].alias, 'gfxlib');

  const kinds = ast.declarations.map((d) => d.kind);
  assert.deepEqual(kinds, [
    'TypeAliasDecl',
    'ConstDecl',
    'StructDecl',
    'ExternDecl',
    'InterfaceDecl',
    'ClassDecl',
    'ImplDecl'
  ]);

  // Verify nested scope parent-child hierarchy exists
  const programScope = ast.scopes.find((s) => s.kind === 'program');
  const classScope = ast.scopes.find((s) => s.kind === 'class' && s.name === 'Widget');
  const methodScope = ast.scopes.find((s) => s.kind === 'method' && s.name === 'get_id');
  assert.ok(programScope && classScope && methodScope);
  assert.equal(classScope.parentId, programScope.id);
  assert.equal(methodScope.parentId, classScope.id);
});

test('parse detects invalid Nirqoba syntax and unsupported constructs', () => {
  const source = `
trait LegacyTrait {
    void function run();
}

fn bad_rust_fn(x: int) -> int {
    return x;
}

int function main() {
    let x: int = 5;
    if x > 0 {
        print(x);
    }
    try {
        print(1);
    } catch (e) {
        print(2);
    }
    return 0;
}
`;

  const { ast, diagnostics } = analyzeSource(source);
  const codes = diagnostics.map((d) => d.code);

  assert.ok(codes.includes('NDA_PARSE_RESERVED_TRAIT'));
  assert.ok(codes.includes('NDA_PARSE_INVALID_FUNCTION_SYNTAX'));
  assert.ok(codes.includes('NDA_PARSE_INVALID_VAR_SYNTAX'));
  assert.ok(codes.includes('NDA_PARSE_MISSING_PARENS'));
  assert.ok(codes.includes('NDA_PARSE_UNSUPPORTED_CONSTRUCT'));
  assert.equal(ast.unsupported.length, 2); // trait + try
});

test('parse recovers from malformed declaration to parse subsequent valid declarations', () => {
  const source = `
int function broken(int a {
    let int x = ;
}

int function healthy() {
    return 42;
}
`;

  const { ast, diagnostics } = analyzeSource(source);
  assert.ok(diagnostics.length >= 1);
  const healthy = ast.declarations.find((d) => d.kind === 'FuncDecl' && d.name === 'healthy');
  assert.ok(healthy, 'Subsequent valid declaration must still be parsed after error recovery');
  assert.equal(healthy.returnType, 'int');
});

test('parse handles large source files cleanly', () => {
  const lines = [];
  for (let i = 0; i < 600; i += 1) {
    lines.push(`int function fn_${i}(int x) { let int y = x + ${i}; return y; }`);
  }
  const source = lines.join('\n');
  const { ast, diagnostics } = analyzeSource(source);
  assert.equal(diagnostics.length, 0);
  assert.equal(ast.declarations.length, 600);
});
