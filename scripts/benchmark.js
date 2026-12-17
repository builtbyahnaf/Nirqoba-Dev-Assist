'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { tokenize, parse } = require('../src/language');
const { analyzeSemantics } = require('../src/semantic');
const { analyzeMemory } = require('../src/memory');
const { analyzeFfi } = require('../src/ffi');
const { diagnoseSource } = require('../src/diagnostics');
const { analyzeFile, createWorkspaceAnalyzer } = require('../src');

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
  const warmAst = parse(warmLex.tokens, warmLex.diagnostics);
  const warmSem = analyzeSemantics({ ast: warmAst, tokens: warmLex.tokens });
  analyzeMemory(source, { ast: warmAst, tokens: warmLex.tokens, semantic: warmSem });
  analyzeFfi(source, { ast: warmAst, tokens: warmLex.tokens, semantic: warmSem });
  diagnoseSource(source);

  const lexTimes = [];
  const parseTimes = [];
  const semanticTimes = [];
  const memTimes = [];
  const ffiTimes = [];
  const diagTimes = [];
  let tokenCount = 0;
  let nodeCount = 0;
  let symbolCount = 0;
  let diagnosticCount = 0;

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
    const semRes = analyzeSemantics({ ast, tokens: lexRes.tokens });
    const t3 = performance.now();
    analyzeMemory(source, { ast, tokens: lexRes.tokens, semantic: semRes });
    const t4 = performance.now();
    analyzeFfi(source, { ast, tokens: lexRes.tokens, semantic: semRes });
    const t5 = performance.now();
    const diagRes = diagnoseSource(source);
    const t6 = performance.now();

    lexTimes.push(t1 - t0);
    parseTimes.push(t2 - t1);
    semanticTimes.push(t3 - t2);
    memTimes.push(t4 - t3);
    ffiTimes.push(t5 - t4);
    diagTimes.push(t6 - t5);
    tokenCount = ast.stats.tokenCount;
    nodeCount = ast.stats.nodeCount;
    symbolCount = semRes.stats.symbolCount;
    diagnosticCount = diagRes.stats.diagnosticCount;
  }

  const heapAfter = process.memoryUsage().heapUsed;

  const lexMedian = median(lexTimes);
  const parseMedian = median(parseTimes);
  const semMedian = median(semanticTimes);
  const memMedian = median(memTimes);
  const ffiMedian = median(ffiTimes);
  const diagTotalMedian = median(diagTimes);

  return {
    label,
    lines: lineCount,
    bytes: byteLength,
    tokenCount,
    nodeCount,
    symbolCount,
    diagnosticCount,
    lexMedianMs: Number(lexMedian.toFixed(3)),
    parseMedianMs: Number(parseMedian.toFixed(3)),
    semMedianMs: Number(semMedian.toFixed(3)),
    memMedianMs: Number(memMedian.toFixed(3)),
    ffiMedianMs: Number(ffiMedian.toFixed(3)),
    diagTotalMedianMs: Number(diagTotalMedian.toFixed(3)),
    heapDeltaKB: Number(((heapAfter - heapBefore) / 1024).toFixed(1))
  };
}

const results = [
  runBenchmarkCase('small', 8),
  runBenchmarkCase('medium', 75),
  runBenchmarkCase('large', 230)
];

console.table(results);

// Workspace multi-file & incremental benchmark
const wsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nda-bench-ws-'));
try {
  fs.writeFileSync(path.join(wsDir, 'Nirqoba.toml'), '[package]\nname = "bench_ws"\n[bin]\nname = "bench_ws"\npath = "src/main.nrqba"\n');
  fs.mkdirSync(path.join(wsDir, 'src'), { recursive: true });
  const moduleCount = 12;
  const imports = [];
  for (let m = 0; m < moduleCount; m += 1) {
    imports.push(`import mod_${m};`);
    fs.writeFileSync(
      path.join(wsDir, 'src', `mod_${m}.nrqba`),
      `module mod_${m};\npublic int function fn_${m}(int x) { return x + ${m}; }\n`
    );
  }
  fs.writeFileSync(
    path.join(wsDir, 'src', 'main.nrqba'),
    `${imports.join('\n')}\nint function main() { return mod_0.fn_0(1); }\n`
  );

  const ws = createWorkspaceAnalyzer({ projectRoot: wsDir });
  const t0 = performance.now();
  const summary = ws.indexWorkspace(wsDir);
  const t1 = performance.now();
  ws.updateFile(
    path.join(wsDir, 'src', 'mod_0.nrqba'),
    'module mod_0;\npublic int function fn_0(int x) { return x + 42; }\n',
    2
  );
  const t2 = performance.now();
  analyzeFile(fs.readFileSync(path.join(wsDir, 'src', 'main.nrqba'), 'utf8'));
  const t3 = performance.now();
  ws.dispose();

  console.table([{
    label: 'workspace',
    files: summary.fileCount,
    modules: summary.moduleCount,
    indexMs: Number((t1 - t0).toFixed(3)),
    incrementalUpdateMs: Number((t2 - t1).toFixed(3)),
    analyzeFileMs: Number((t3 - t2).toFixed(3))
  }]);
} finally {
  fs.rmSync(wsDir, { recursive: true, force: true });
}
