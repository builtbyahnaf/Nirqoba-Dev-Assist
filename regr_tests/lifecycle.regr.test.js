'use strict';

const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const originalLoad = Module._load;
const extensionPath = path.join(__dirname, '..', 'src', 'extension.js');

const fakeVscode = {
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  CodeActionKind: { QuickFix: 'quickfix', SourceFixAll: 'source.fixAll' },
  Range: class Range {
    constructor(sl, sc, el, ec) {
      this.start = { line: sl, character: sc };
      this.end = { line: el, character: ec };
    }
  },
  Diagnostic: class Diagnostic {
    constructor(range, message, severity) {
      this.range = range;
      this.message = message;
      this.severity = severity;
    }
  },
  CodeAction: class CodeAction {
    constructor(title, kind) {
      this.title = title;
      this.kind = kind;
    }
  },
  WorkspaceEdit: class WorkspaceEdit {
    replace() {}
  },
  MarkdownString: class MarkdownString {
    constructor(value = '') {
      this.value = value;
    }
  },
  Hover: class Hover {
    constructor(contents, range) {
      this.contents = contents;
      this.range = range;
    }
  },
  languages: {
    createDiagnosticCollection() {
      return { set() {}, delete() {}, clear() {}, dispose() {} };
    },
    registerCodeActionsProvider() {
      return { dispose() {} };
    },
    registerHoverProvider() {
      return { dispose() {} };
    },
    getDiagnostics() {
      return [];
    }
  },
  workspace: {
    textDocuments: [],
    onDidOpenTextDocument() { return { dispose() {} }; },
    onDidChangeTextDocument() { return { dispose() {} }; },
    onDidCloseTextDocument() { return { dispose() {} }; }
  },
  window: {
    activeTextEditor: null,
    createOutputChannel() {
      return { appendLine() {}, dispose() {} };
    },
    setStatusBarMessage() {
      return { dispose() {} };
    },
    showInformationMessage() {
      return Promise.resolve(undefined);
    }
  },
  commands: {
    registerCommand() {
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
  delete require.cache[require.resolve(extensionPath)];
});

const extension = require(extensionPath);

test('regression: repeated activate and deactivate cycles leave clean state', () => {
  for (let i = 0; i < 3; i += 1) {
    const context = { subscriptions: [] };
    extension.activate(context);
    assert.equal(extension.getRuntimeState().active, true);
    extension.deactivate();
    assert.equal(extension.getRuntimeState().active, false);
    assert.equal(extension.getRuntimeState().activatedAt, null);
  }
});

test('regression: deactivate before activate does not throw', () => {
  assert.doesNotThrow(() => extension.deactivate());
  assert.equal(extension.getRuntimeState().active, false);
});
