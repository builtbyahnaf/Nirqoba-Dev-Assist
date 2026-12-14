'use strict';

const vscode = require('vscode');
const { EXTENSION_NAME, LANGUAGE_ID } = require('./core/extensionInfo');
const { getHoversAtPosition } = require('./diagnostics');

class NirqobaHoverProvider {
  provideHover(document, position) {
    if (!document || !position || !vscode.languages || typeof vscode.languages.getDiagnostics !== 'function') {
      return null;
    }

    // Reuse published diagnostics at this position without re-parsing source text.
    const docDiagnostics = vscode.languages
      .getDiagnostics(document.uri)
      .filter((d) => d && d.source === EXTENSION_NAME)
      .map((d) => ({
        code: typeof d.code === 'string' ? d.code : String(d.code || ''),
        message: d.message,
        range: {
          start: { line: d.range.start.line, column: d.range.start.character },
          end: { line: d.range.end.line, column: d.range.end.character }
        }
      }));

    if (docDiagnostics.length === 0) {
      return null;
    }

    const hovers = getHoversAtPosition(docDiagnostics, {
      line: position.line,
      column: position.character
    });

    if (hovers.length === 0) {
      return null;
    }

    const combinedMarkdown = hovers.map((h) => h.markdown).join('\n\n---\n\n');
    const md = new vscode.MarkdownString(combinedMarkdown);
    const firstRange = hovers[0].range;
    const vsRange = firstRange
      ? new vscode.Range(
          firstRange.start.line,
          firstRange.start.column,
          firstRange.end.line,
          firstRange.end.column
        )
      : undefined;

    return new vscode.Hover(md, vsRange);
  }
}

function registerHoverProvider(context) {
  const provider = new NirqobaHoverProvider();
  const disposable = vscode.languages.registerHoverProvider(
    { language: LANGUAGE_ID },
    provider
  );

  if (context && Array.isArray(context.subscriptions)) {
    context.subscriptions.push(disposable);
  }
  return disposable;
}

module.exports = {
  NirqobaHoverProvider,
  registerHoverProvider
};
