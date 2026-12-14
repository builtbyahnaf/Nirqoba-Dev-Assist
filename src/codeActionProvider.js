'use strict';

const vscode = require('vscode');
const { EXTENSION_NAME, LANGUAGE_ID } = require('./core/extensionInfo');
const { getFixesForDiagnostic, getFixAllAction } = require('./diagnostics');

function toInternalDiagnostic(vsDiag, document) {
  const startPos = vsDiag.range.start;
  const endPos = vsDiag.range.end;
  const startOffset = typeof document.offsetAt === 'function'
    ? document.offsetAt(startPos)
    : 0;
  const endOffset = typeof document.offsetAt === 'function'
    ? document.offsetAt(endPos)
    : startOffset;

  return {
    code: typeof vsDiag.code === 'string' ? vsDiag.code : String(vsDiag.code || ''),
    message: vsDiag.message,
    range: {
      start: { line: startPos.line, column: startPos.character, offset: startOffset },
      end: { line: endPos.line, column: endPos.character, offset: endOffset }
    }
  };
}

function toWorkspaceEdit(document, edits) {
  const wsEdit = new vscode.WorkspaceEdit();
  for (const edit of edits) {
    const vsRange = new vscode.Range(
      edit.range.start.line,
      edit.range.start.column,
      edit.range.end.line,
      edit.range.end.column
    );
    wsEdit.replace(document.uri, vsRange, edit.newText);
  }
  return wsEdit;
}

class NirqobaCodeActionProvider {
  /**
   * @param {{ getAnalyzedVersion?: Function }} [diagnosticProvider]
   */
  constructor(diagnosticProvider = null) {
    this.diagnosticProvider = diagnosticProvider;
  }

  provideCodeActions(document, _range, context) {
    if (!document || !context || !Array.isArray(context.diagnostics)) {
      return [];
    }

    // Stale document protection: do not offer fixes if diagnostics belong to an older version.
    if (this.diagnosticProvider && typeof this.diagnosticProvider.getAnalyzedVersion === 'function') {
      const analyzedVersion = this.diagnosticProvider.getAnalyzedVersion(document.uri);
      if (typeof analyzedVersion === 'number' && analyzedVersion !== document.version) {
        return [];
      }
    }

    const source = document.getText();
    const actions = [];
    const seenKeys = new Set();

    const ndaDiagnostics = context.diagnostics.filter((d) => d && d.source === EXTENSION_NAME);

    for (const vsDiag of ndaDiagnostics) {
      const internalDiag = toInternalDiagnostic(vsDiag, document);
      const fixes = getFixesForDiagnostic(internalDiag, source);

      for (const fix of fixes) {
        const key = `${fix.title}:${internalDiag.range.start.offset}:${internalDiag.range.end.offset}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);

        const action = new vscode.CodeAction(fix.title, vscode.CodeActionKind.QuickFix);
        action.diagnostics = [vsDiag];
        action.isPreferred = Boolean(fix.isPreferred);
        action.edit = toWorkspaceEdit(document, fix.edits);
        actions.push(action);
      }
    }

    // Offer coordinated SourceFixAll when >= 2 safe fixes exist in the document.
    if (vscode.languages && typeof vscode.languages.getDiagnostics === 'function') {
      const allDocDiags = vscode.languages
        .getDiagnostics(document.uri)
        .filter((d) => d && d.source === EXTENSION_NAME)
        .map((d) => toInternalDiagnostic(d, document));

      const fixAll = getFixAllAction(allDocDiags, source);
      if (fixAll) {
        const fixAllAction = new vscode.CodeAction(fixAll.title, vscode.CodeActionKind.SourceFixAll);
        fixAllAction.edit = toWorkspaceEdit(document, fixAll.edits);
        actions.push(fixAllAction);
      }
    }

    return actions;
  }
}

NirqobaCodeActionProvider.providedCodeActionKinds = [
  vscode.CodeActionKind.QuickFix,
  vscode.CodeActionKind.SourceFixAll
];

function registerCodeActionProvider(context, diagnosticProvider) {
  const provider = new NirqobaCodeActionProvider(diagnosticProvider);
  const disposable = vscode.languages.registerCodeActionsProvider(
    { language: LANGUAGE_ID },
    provider,
    { providedCodeActionKinds: NirqobaCodeActionProvider.providedCodeActionKinds }
  );

  if (context && Array.isArray(context.subscriptions)) {
    context.subscriptions.push(disposable);
  }
  return disposable;
}

module.exports = {
  NirqobaCodeActionProvider,
  registerCodeActionProvider
};
