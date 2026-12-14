'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('manifest defines Nirqoba language and .nrqba extension', () => {
  assert.equal(pkg.name, 'nirqoba-dev-assist');
  assert.equal(pkg.main, './src/extension.js');
  assert.ok(pkg.activationEvents.includes('onLanguage:nirqoba'));
  assert.ok(pkg.activationEvents.includes('onCommand:nirqobaDevAssist.status'));

  const languages = pkg.contributes && pkg.contributes.languages;
  assert.ok(Array.isArray(languages));
  const nirqobaLang = languages.find((lang) => lang.id === 'nirqoba');
  assert.ok(nirqobaLang, 'nirqoba language contribution must exist');
  assert.ok(nirqobaLang.extensions.includes('.nrqba'));
});

test('manifest registers minimal status command and zero runtime dependencies', () => {
  const commands = pkg.contributes && pkg.contributes.commands;
  assert.ok(Array.isArray(commands));
  assert.ok(commands.some((cmd) => cmd.command === 'nirqobaDevAssist.status'));
  assert.ok(!pkg.dependencies || Object.keys(pkg.dependencies).length === 0);
});
