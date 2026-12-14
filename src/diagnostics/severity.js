'use strict';

/**
 * Internal diagnostic severity levels, independent of VS Code.
 */
const Severity = Object.freeze({
  ERROR: 'error',
  WARNING: 'warning',
  INFORMATION: 'information',
  HINT: 'hint'
});

const VALID_SEVERITIES = new Set(Object.values(Severity));

module.exports = {
  Severity,
  VALID_SEVERITIES
};
