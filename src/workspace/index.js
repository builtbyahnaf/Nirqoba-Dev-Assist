'use strict';

const { parseNirqobaToml } = require('./configuration');
const { IGNORED_DIRS, findProjectRoot, discoverNirqobaFiles } = require('./discovery');
const { STDLIB_MODULES, normalizePath, computeModuleIdentity } = require('./moduleResolver');
const {
  WorkspaceAnalyzer,
  createWorkspaceAnalyzer,
  analyzeWorkspace
} = require('./workspaceAnalyzer');

module.exports = {
  parseNirqobaToml,
  IGNORED_DIRS,
  findProjectRoot,
  discoverNirqobaFiles,
  STDLIB_MODULES,
  normalizePath,
  computeModuleIdentity,
  WorkspaceAnalyzer,
  createWorkspaceAnalyzer,
  analyzeWorkspace
};
