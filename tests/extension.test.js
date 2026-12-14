'use strict';

const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const originalLoad = Module._load;
const extensionPath = path.join(__dirname, '..', 'src', 'extension.js');

const registeredCommands = new Map();
const infoMessages = [];
const statusBarMessages = [];
const outputLines = [];
let activeEditor = null;
let outputDisposed = false;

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
    get activeTextEditor() {
      return activeEditor;
    },
    createOutputChannel() {
      outputDisposed = false;
      return {
        appendLine(line) {
          outputLines.push(line);
        },
        dispose() {
          outputDisposed = true;
        }
      };
    },
    setStatusBarMessage(text, hideAfterTimeout) {
      statusBarMessages.push({ text, hideAfterTimeout });
      return { dispose() {} };
    },
    showInformationMessage(message) {
      infoMessages.push(message);
      return Promise.resolve(undefined);
    }
  },
  commands: {
    registerCommand(id, handler) {
      registeredCommands.set(id, handler);
      return {
        dispose() {
          registeredCommands.delete(id);
        }
      };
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

test('extension activates, executes status command, and deactivates cleanly', () => {
  const context = {
    subscriptions: [],
    extension: { packageJSON: { version: '0.1.0' } }
  };

  extension.activate(context);
  assert.equal(extension.getRuntimeState().active, true);
  assert.ok(statusBarMessages.length >= 1);
  assert.ok(outputLines.some((line) => line.includes('activated (offline mode)')));
  assert.ok(registeredCommands.has('nirqobaDevAssist.status'));
  assert.equal(context.subscriptions.length, 5);

  activeEditor = {
    document: {
      languageId: 'nirqoba',
      fileName: 'tests/examples/hello.nrqba'
    }
  };
  const handler = registeredCommands.get('nirqobaDevAssist.status');
  const result = handler();
  assert.match(result, /Nirqoba document recognized/);
  assert.ok(infoMessages.includes(result));

  for (const disposable of context.subscriptions) {
    disposable.dispose();
  }
  extension.deactivate();
  assert.equal(extension.getRuntimeState().active, false);
  assert.equal(outputDisposed, true);
});
