'use strict';

const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const originalLoad = Module._load;
const extensionPath = path.join(__dirname, '..', 'src', 'extension.js');

const fakeVscode = {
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
