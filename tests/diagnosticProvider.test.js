'use strict';

const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const originalLoad = Module._load;
const providerPath = path.join(__dirname, '..', 'src', 'diagnosticProvider.js');

const DiagnosticSeverity = {
  Error: 0,
  Warning: 1,
  Information: 2,
  Hint: 3
};

class Range {
  constructor(startLine, startChar, endLine, endChar) {
    this.start = { line: startLine, character: startChar };
    this.end = { line: endLine, character: endChar };
  }
}

class Diagnostic {
  constructor(range, message, severity) {
    this.range = range;
    this.message = message;
    this.severity = severity;
  }
}

const listeners = {
  open: null,
  change: null,
  close: null
};
const store = new Map();
let disposed = false;

const fakeVscode = {
  DiagnosticSeverity,
  Range,
  Diagnostic,
  languages: {
    createDiagnosticCollection() {
      disposed = false;
      return {
        set(uri, diags) {
          store.set(uri.toString(), diags);
        },
        delete(uri) {
          store.delete(uri.toString());
        },
        clear() {
          store.clear();
        },
        dispose() {
          disposed = true;
          store.clear();
        }
      };
    }
  },
  workspace: {
    textDocuments: [],
    onDidOpenTextDocument(cb) {
      listeners.open = cb;
      return { dispose() {} };
    },
    onDidChangeTextDocument(cb) {
      listeners.change = cb;
      return { dispose() {} };
    },
    onDidCloseTextDocument(cb) {
      listeners.close = cb;
      return { dispose() {} };
    }
  }
};

Module._load = function patchedLoad(request, parent, isMain) {
  if (request === 'vscode') {
    return fakeVscode;
  }
  return originalLoad.call(this, request, parent, isMain);
};

after(() => {
  Module._load = originalLoad;
  delete require.cache[require.resolve(providerPath)];
});

const { mapSeverity, registerDiagnosticProvider } = require(providerPath);

test('mapSeverity maps internal severities to VS Code severities', () => {
  assert.equal(mapSeverity('error'), DiagnosticSeverity.Error);
  assert.equal(mapSeverity('warning'), DiagnosticSeverity.Warning);
  assert.equal(mapSeverity('information'), DiagnosticSeverity.Information);
  assert.equal(mapSeverity('hint'), DiagnosticSeverity.Hint);
});

test('diagnostic provider updates on open/change, skips non-Nirqoba, and clears on close', () => {
  const context = { subscriptions: [] };
  const provider = registerDiagnosticProvider(context, { debounceMs: 0 });

  const nrqbaDoc = {
    uri: { toString: () => 'file:///test.nrqba' },
    fileName: 'test.nrqba',
    languageId: 'nirqoba',
    version: 1,
    getText: () => 'int function main() { let i32 x = 1; return 0; }'
  };

  const txtDoc = {
    uri: { toString: () => 'file:///notes.txt' },
    fileName: 'notes.txt',
    languageId: 'plaintext',
    version: 1,
    getText: () => 'let i32 x = 1;'
  };

  listeners.open(nrqbaDoc);
  listeners.open(txtDoc);

  assert.equal(store.has('file:///notes.txt'), false);
  assert.equal(store.get('file:///test.nrqba').length, 1);
  assert.equal(store.get('file:///test.nrqba')[0].severity, DiagnosticSeverity.Warning);

  // Incremental edit fixes the deprecated alias
  nrqbaDoc.version = 2;
  nrqbaDoc.getText = () => 'int function main() { let int32 x = 1 as int32; return 0; }';
  listeners.change({ document: nrqbaDoc });
  assert.equal(store.get('file:///test.nrqba').length, 0);

  // Close clears diagnostics
  listeners.close(nrqbaDoc);
  assert.equal(store.has('file:///test.nrqba'), false);

  provider.dispose();
  assert.equal(disposed, true);
});
