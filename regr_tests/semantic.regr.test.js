'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { analyzeSemantics } = require('../src/semantic');

test('regression: real-world class, struct, impl, and generic code produces zero false semantic errors', () => {
  const source = `
module engine;
import result;

@repr(C)
public struct Vec2 {
    public float x;
    public float y;
}

interface Printable {
    void function show();
}

public class Counter {
    private int count;

    public static function new(int start) -> Counter {
        return Counter { count: start };
    }

    public int function next() {
        self.count = self.count + 1;
        return self.count;
    }
}

impl Printable for Counter {
    public void function show() {
        print(self.count);
    }
}

int function main() {
    var Counter c = Counter.new(0);
    let int v = c.next();
    print(v);
    return 0;
}
`;

  const res = analyzeSemantics(source);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics));
});

test('regression: malformed and incomplete code does not crash semantic analyzer', () => {
  const incomplete = `
int function broken(int a {
    let int x = 1;
    try {
        let int y = missing_inside_try;
    } catch (e) {
    }
`;
  assert.doesNotThrow(() => {
    const res = analyzeSemantics(incomplete);
    assert.ok(Array.isArray(res.symbols));
    assert.ok(Array.isArray(res.scopes));
  });
});

test('regression: cyclic type alias does not cause infinite recursion', () => {
  const cyclic = `
type A = B;
type B = A;

int function main() {
    return 0;
}
`;
  assert.doesNotThrow(() => {
    const res = analyzeSemantics(cyclic);
    assert.ok(res.diagnostics.some((d) => d.code === 'NDA_SEM_UNRESOLVED_TYPE'));
  });
});

test('regression: sweep-line scope lookup resolves deeply nested scopes and shadowing accurately', () => {
  const source = `
int function outer(int a) {
    let int x = a;
    if (x > 0) {
        let int x = 10;
        while (x > 0) {
            let int y = x;
            if (y > 5) {
                let int z = y + a;
                print(z);
            }
            x = x - 1;
        }
    }
    return x;
}
`;
  const res = analyzeSemantics(source);
  assert.equal(res.diagnostics.length, 0, JSON.stringify(res.diagnostics));
  const zSym = res.symbols.find((s) => s.name === 'z');
  assert.ok(zSym && zSym.references.length === 1);
});
