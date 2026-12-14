'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  EXTENSION_NAME,
  LANGUAGE_ID,
  isNirqobaDocumentPath,
  formatStatusMessage
} = require('../src/core/extensionInfo');

test('isNirqobaDocumentPath recognizes .nrqba files and rejects others', () => {
  assert.equal(isNirqobaDocumentPath('main.nrqba'), true);
  assert.equal(isNirqobaDocumentPath('C:\\work\\GAME.NRQBA'), true);
  assert.equal(isNirqobaDocumentPath('main.nrq'), false);
  assert.equal(isNirqobaDocumentPath('.nrqba'), false);
  assert.equal(isNirqobaDocumentPath(''), false);
  assert.equal(isNirqobaDocumentPath(null), false);
});

test('formatStatusMessage reflects recognized Nirqoba document', () => {
  const withNirqoba = formatStatusMessage({
    version: '0.1.0',
    activeLanguageId: LANGUAGE_ID,
    activeFileName: 'hello.nrqba'
  });
  assert.match(withNirqoba, new RegExp(EXTENSION_NAME));
  assert.match(withNirqoba, /Nirqoba document recognized/);

  const withoutNirqoba = formatStatusMessage({
    version: '0.1.0',
    activeLanguageId: 'plaintext',
    activeFileName: 'notes.txt'
  });
  assert.match(withoutNirqoba, /Open a \.nrqba file/);
});

test('example .nrqba files exist under tests/examples', () => {
  const examplesDir = path.join(__dirname, 'examples');
  const entries = fs.readdirSync(examplesDir).filter((name) => isNirqobaDocumentPath(name));
  assert.ok(entries.length >= 2, 'Expected at least two .nrqba example files');
});
