'use strict';

const vscode = require('vscode');
const {
  EXTENSION_NAME,
  STATUS_COMMAND_ID,
  formatStatusMessage
} = require('./core/extensionInfo');
const { registerDiagnosticProvider } = require('./diagnosticProvider');
const { registerCodeActionProvider } = require('./codeActionProvider');
const { registerHoverProvider } = require('./hoverProvider');

let runtimeState = {
  active: false,
  activatedAt: null,
  outputChannel: null,
  diagnosticProvider: null
};

/**
 * Returns a snapshot of the extension's runtime lifecycle state.
 * Primarily used by automated lifecycle and regression tests.
 *
 * @returns {{ active: boolean, activatedAt: string | null }}
 */
function getRuntimeState() {
  return {
    active: runtimeState.active,
    activatedAt: runtimeState.activatedAt
  };
}

/**
 * Activates the Nirqoba Dev Assist extension.
 *
 * @param {import('vscode').ExtensionContext} context
 */
function activate(context) {
  const version = context && context.extension && context.extension.packageJSON
    ? context.extension.packageJSON.version
    : '0.1.0';

  const outputChannel = vscode.window.createOutputChannel(EXTENSION_NAME);
  const diagnosticProvider = registerDiagnosticProvider(context, { outputChannel });
  registerCodeActionProvider(context, diagnosticProvider);
  registerHoverProvider(context);
  runtimeState = {
    active: true,
    activatedAt: new Date().toISOString(),
    outputChannel,
    diagnosticProvider
  };

  outputChannel.appendLine(`[${runtimeState.activatedAt}] ${EXTENSION_NAME} v${version} activated (offline mode).`);

  // Show a brief, non-intrusive confirmation in the VS Code status bar on activation.
  vscode.window.setStatusBarMessage(`${EXTENSION_NAME} active (offline)`, 4000);

  const statusCommand = vscode.commands.registerCommand(STATUS_COMMAND_ID, () => {
    const editor = vscode.window.activeTextEditor;
    const document = editor && editor.document ? editor.document : null;
    const message = formatStatusMessage({
      version,
      activeLanguageId: document ? document.languageId : null,
      activeFileName: document ? document.fileName : null
    });

    outputChannel.appendLine(`[status] ${message}`);
    vscode.window.showInformationMessage(message);
    return message;
  });

  if (context && Array.isArray(context.subscriptions)) {
    context.subscriptions.push(outputChannel, statusCommand);
  }
}

/**
 * Deactivates the Nirqoba Dev Assist extension and releases resources.
 */
function deactivate() {
  if (runtimeState.diagnosticProvider && typeof runtimeState.diagnosticProvider.dispose === 'function') {
    runtimeState.diagnosticProvider.dispose();
  }
  if (runtimeState.outputChannel && typeof runtimeState.outputChannel.dispose === 'function') {
    runtimeState.outputChannel.dispose();
  }
  runtimeState = {
    active: false,
    activatedAt: null,
    outputChannel: null,
    diagnosticProvider: null
  };
}

module.exports = {
  activate,
  deactivate,
  getRuntimeState
};
