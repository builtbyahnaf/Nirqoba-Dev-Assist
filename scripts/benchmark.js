'use strict';

const { performance } = require('node:perf_hooks');
const { tokenize, parse } = require('../src/language');

function buildSampleSource(blockCount) {
  const chunks = [
    'module bench;',
    'import result;',
    'const int LIMIT = 1024;',
    '@repr(C) struct Vec2 { public float x; public float y; }'
  ];

  for (let i = 0; i < blockCount; i += 1) {
    chunks.push(`
class Item_${i} {
    private int value;
    public static function create(int v) -> Item_${i} {
        return Item_${i} { value: v };
    }
    public int function compute(int delta) {
        var int acc = self.value + delta;
        if (acc > 100) {
            acc = acc - 10;
        } else {
            acc = acc + 10;
        }
        return acc;
    }
}`);
  }

  return chunks.join('\n');
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function runBenchmarkCase(label, blockCount, iterations = 15) {
  const source = buildSampleSource(blockCount);
  const lineCount = source.split('\n').length;
  const byteLength = Buffer.byteLength(source, 'utf8');

  // Warmup
  const warmLex = tokenize(source);
  parse(warmLex.tokens, warmLex.diagnostics);

  const lexTimes = [];
  const parseTimes = [];
  const totalTimes = [];
  let tokenCount = 0;
  let nodeCount = 0;

  if (typeof global.gc === 'function') {
    global.gc();
  }
  const heapBefore = process.memoryUsage().heapUsed;

  for (let i = 0; i < iterations; i += 1) {
    const t0 = performance.now();
    const lexRes = tokenize(source);
    const t1 = performance.now();
    const ast = parse(lexRes.tokens, lexRes.diagnostics);
    const t2 = performance.now();

    lexTimes.push(t1 - t0);
    parseTimes.push(t2 - t1);
    totalTimes.push(t2 - t0);
    tokenCount = ast.stats.tokenCount;
    nodeCount = ast.stats.nodeCount;
  }

  const heapAfter = process.memoryUsage().heapUsed;

  return {
    label,
    lines: lineCount,
    bytes: byteLength,
    tokenCount,
    nodeCount,
    lexMedianMs: Number(median(lexTimes).toFixed(3)),
    parseMedianMs: Number(median(parseTimes).toFixed(3)),
    totalMedianMs: Number(median(totalTimes).toFixed(3)),
    heapDeltaKB: Number(((heapAfter - heapBefore) / 1024).toFixed(1))
  };
}

const results = [
  runBenchmarkCase('small', 8),
  runBenchmarkCase('medium', 75),
  runBenchmarkCase('large', 230)
];

console.table(results);
