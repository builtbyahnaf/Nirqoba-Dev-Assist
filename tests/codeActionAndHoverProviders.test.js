'use strict';

const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const originalLoad = Module._load;
const codeActionPath = path.join(__dirname, '..', 'src', 'codeActionProvider.js');
const hoverPath = path.join(__dirname, '..', 'src', 'hoverProvider.js');

const DiagnosticSeverity = { Error: 0, Warning: 1, Information: 2, Hint: 3 };
const CodeActionKind = { QuickFix: 'quickfix', SourceFixAll: 'source.fixAll' };

class Range {
  constructor(sl, sc, el, ec) {
    this.start = { line: sl, character: sc };
    this.end = { line: el, character: ec };
  }
}

class CodeAction {
  constructor(title, kind) {
    this.title = title;
    this.kind = kind;
  }
}

class WorkspaceEdit {
  constructor() {
    this.replacements = [];
  }
  replace(uri, range, newText) {
    this.replacements.push({ uri, range, newText });
  }
}

class MarkdownString {
  constructor(value = '') {
    this.value = value;
  }
}

class Hover {
  constructor(contents, range) {
    this.contents = contents;
    this.range = range;
  }
}

let publishedDiagnostics = [];

const fakeVscode = {
  DiagnosticSeverity,
  CodeActionKind,
  Range,
  CodeAction,
  WorkspaceEdit,
  MarkdownString,
  Hover,
  languages: {
    getDiagnostics() {
      return publishedDiagnostics;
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
  delete require.cache[require.resolve(codeActionPath)];
  delete require.cache[require.resolve(hoverPath)];
});

const { NirqobaCodeActionProvider } = require(codeActionPath);
const { NirqobaHoverProvider } = require(hoverPath);

test('NirqobaCodeActionProvider generates WorkspaceEdit and blocks stale document versions', () => {
  const text = 'int function main() { let i32 x = 1; return 0; }';
  const vsDiag = {
    source: 'Nirqoba Dev Assist',
    code: 'NDA_CONV_DEPRECATED_TYPE_ALIAS',
    message: "Deprecated numeric type alias 'i32'",
    range: new Range(0, 26, 0, 29),
    severity: DiagnosticSeverity.Warning
  };
  publishedDiagnostics = [vsDiag];

  const doc = {
    uri: { toString: () => 'file:///a.nrqba' },
    version: 3,
    getText: () => text,
    offsetAt: (pos) => pos.character
  };

  let analyzedVersion = 3;
  const provider = new NirqobaCodeActionProvider({
    getAnalyzedVersion: () => analyzedVersion
  });

  const actions = provider.provideCodeActions(doc, vsDiag.range, { diagnostics: [vsDiag] });
  assert.equal(actions.length, 1);
  assert.equal(actions[0].title, "Replace 'i32' with 'int32'");
  assert.equal(actions[0].edit.replacements[0].newText, 'int32');

  // Stale document protection: document moved to version 4 before diagnostics refreshed
  doc.version = 4;
  const staleActions = provider.provideCodeActions(doc, vsDiag.range, { diagnostics: [vsDiag] });
  assert.equal(staleActions.length, 0);
});

test('NirqobaHoverProvider returns Markdown hover for NDA diagnostics and null outside range', () => {
  const vsDiag = {
    source: 'Nirqoba Dev Assist',
    code: 'NDA_CONV_DEPRECATED_TYPE_ALIAS',
    message: "Deprecated numeric type alias 'i32'",
    range: new Range(0, 26, 0, 29),
    severity: DiagnosticSeverity.Warning
  };
  publishedDiagnostics = [vsDiag];

  const doc = { uri: { toString: () => 'file:///a.nrqba' } };
  const hoverProvider = new NirqobaHoverProvider();

  const hover = hoverProvider.provideHover(doc, { line: 0, character: 27 });
  assert.ok(hover);
  assert.match(hover.contents.value, /NDA_CONV_DEPRECATED_TYPE_ALIAS/);

  const miss = hoverProvider.provideHover(doc, { line: 0, character: 0 });
  assert.equal(miss, null);
});
