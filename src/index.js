'use strict';

/**
 * Public CommonJS entry point for the Shared Nirqoba Analysis Core.
 * Pure JavaScript, zero runtime dependencies, zero VS Code imports.
 * Designed for consumption by both Nirqoba Dev Assist (NDA) and future NCA CLI.
 */

const analysisCore = require('./core/analysisCore');
const workspace = require('./workspace');

module.exports = {
  ...analysisCore,
  ...workspace
};
