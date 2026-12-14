'use strict';

const vscode = require('vscode');
const { EXTENSION_NAME, LANGUAGE_ID, isNirqobaDocumentPath } = require('./core/extensionInfo');
const { Severity, diagnoseSource } = require('./diagnostics');

function mapSeverity(severity) {
  switch (severity) {
    case Severity.ERROR:
      return vscode.DiagnosticSeverity.Error;
    case Severity.WARNING:
      return vscode.DiagnosticSeverity.Warning;
    case Severity.INFORMATION:
      return vscode.DiagnosticSeverity.Information;
    case Severity.HINT:
      return vscode.DiagnosticSeverity.Hint;
    default:
      return vscode.DiagnosticSeverity.Error;
  }
}

function isNirqobaDocument(document) {
  if (!document) return false;
  return document.languageId === LANGUAGE_ID || isNirqobaDocumentPath(document.fileName);
}

function toVscodeDiagnostic(diag) {
  const startLine = diag.range && diag.range.start ? Math.max(0, diag.range.start.line) : 0;
  const startChar = diag.range && diag.range.start ? Math.max(0, diag.range.start.column) : 0;
  const endLine = diag.range && diag.range.end ? Math.max(startLine, diag.range.end.line) : startLine;
  const endChar = diag.range && diag.range.end ? Math.max(0, diag.range.end.column) : startChar;

  const range = new vscode.Range(startLine, startChar, endLine, endChar);
  const fullMessage = diag.suggestion ? `${diag.message} ${diag.suggestion}` : diag.message;
  const vsDiag = new vscode.Diagnostic(range, fullMessage, mapSeverity(diag.severity));
  vsDiag.code = diag.code;
  vsDiag.source = EXTENSION_NAME;
  return vsDiag;
}

/**
 * Registers the VS Code diagnostic collection and document listeners for `.nrqba` files.
 *
 * @param {import('vscode').ExtensionContext} context
 * @param {{ debounceMs?: number, outputChannel?: import('vscode').OutputChannel }} [options]
 * @returns {{ collection: import('vscode').DiagnosticCollection, refreshDocument: Function, dispose: Function }}
 */
function registerDiagnosticProvider(context, options = {}) {
  const debounceMs = typeof options.debounceMs === 'number' ? options.debounceMs : 150;
  const outputChannel = options.outputChannel || null;

  const collection = vscode.languages.createDiagnosticCollection('nirqoba-dev-assist');
  const pendingTimers = new Map();
  const analyzedVersions = new Map();

  function refreshDocument(document, force = false) {
    if (!isNirqobaDocument(document)) {
      return;
    }

    const key = document.uri.toString();
    const version = typeof document.version === 'number' ? document.version : -1;
    if (!force && analyzedVersions.get(key) === version) {
      return;
    }

    try {
      const result = diagnoseSource(document.getText());
      const vsDiagnostics = result.diagnostics.map(toVscodeDiagnostic);
      collection.set(document.uri, vsDiagnostics);
      analyzedVersions.set(key, version);
    } catch (err) {
      if (outputChannel && typeof outputChannel.appendLine === 'function') {
        outputChannel.appendLine(`[diagnostics] Error analyzing ${document.fileName}: ${err.message}`);
      }
    }
  }

  function scheduleRefresh(document) {
    if (!isNirqobaDocument(document)) {
      return;
    }
    const key = document.uri.toString();
    if (pendingTimers.has(key)) {
      clearTimeout(pendingTimers.get(key));
      pendingTimers.delete(key);
    }

    if (debounceMs <= 0) {
      refreshDocument(document, true);
      return;
    }

    const timer = setTimeout(() => {
      pendingTimers.delete(key);
      refreshDocument(document, true);
    }, debounceMs);
    pendingTimers.set(key, timer);
  }

  function clearDocument(document) {
    if (!document || !document.uri) return;
    const key = document.uri.toString();
    if (pendingTimers.has(key)) {
      clearTimeout(pendingTimers.get(key));
      pendingTimers.delete(key);
    }
    analyzedVersions.delete(key);
    collection.delete(document.uri);
  }

  // Analyze already-open Nirqoba documents on activation.
  if (vscode.workspace && Array.isArray(vscode.workspace.textDocuments)) {
    for (const doc of vscode.workspace.textDocuments) {
      refreshDocument(doc, true);
    }
  }

  const openSub = vscode.workspace.onDidOpenTextDocument((doc) => {
    refreshDocument(doc, true);
  });

  const changeSub = vscode.workspace.onDidChangeTextDocument((event) => {
    if (event && event.document) {
      scheduleRefresh(event.document);
    }
  });

  const closeSub = vscode.workspace.onDidCloseTextDocument((doc) => {
    clearDocument(doc);
  });

  function dispose() {
    for (const timer of pendingTimers.values()) {
      clearTimeout(timer);
    }
    pendingTimers.clear();
    analyzedVersions.clear();
    openSub.dispose();
    changeSub.dispose();
    closeSub.dispose();
    collection.clear();
    collection.dispose();
  }

  const providerDisposable = { dispose };
  if (context && Array.isArray(context.subscriptions)) {
    context.subscriptions.push(providerDisposable);
  }

  function getAnalyzedVersion(uri) {
    if (!uri) return null;
    const key = uri.toString();
    return analyzedVersions.has(key) ? analyzedVersions.get(key) : null;
  }

  return {
    collection,
    refreshDocument,
    getAnalyzedVersion,
    dispose
  };
}

module.exports = {
  mapSeverity,
  toVscodeDiagnostic,
  registerDiagnosticProvider
};
