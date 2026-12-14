'use strict';

/**
 * Pure-JS extension metadata and status helpers for Nirqoba Dev Assist (NDA).
 * Kept free of VS Code API imports so core utilities remain reusable by NCA.
 */

const EXTENSION_ID = 'nirqoba.nirqoba-dev-assist';
const EXTENSION_NAME = 'Nirqoba Dev Assist';
const LANGUAGE_ID = 'nirqoba';
const FILE_EXTENSION = '.nrqba';
const STATUS_COMMAND_ID = 'nirqobaDevAssist.status';

/**
 * Returns true if the given file path ends with the `.nrqba` extension.
 *
 * @param {unknown} filePath
 * @returns {boolean}
 */
function isNirqobaDocumentPath(filePath) {
  if (typeof filePath !== 'string') {
    return false;
  }
  const trimmed = filePath.trim();
  if (trimmed.length <= FILE_EXTENSION.length) {
    return false;
  }
  return trimmed.toLowerCase().endsWith(FILE_EXTENSION);
}

/**
 * Formats a concise status message for the VS Code interface.
 *
 * @param {{ version?: string, activeLanguageId?: string | null, activeFileName?: string | null }} [info]
 * @returns {string}
 */
function formatStatusMessage(info = {}) {
  const version = typeof info.version === 'string' && info.version.trim()
    ? info.version.trim()
    : '0.1.0';

  if (info.activeLanguageId === LANGUAGE_ID || isNirqobaDocumentPath(info.activeFileName)) {
    return `${EXTENSION_NAME} v${version} is active (offline) — Nirqoba document recognized.`;
  }

  return `${EXTENSION_NAME} v${version} is active (offline). Open a ${FILE_EXTENSION} file to begin.`;
}

module.exports = {
  EXTENSION_ID,
  EXTENSION_NAME,
  LANGUAGE_ID,
  FILE_EXTENSION,
  STATUS_COMMAND_ID,
  isNirqobaDocumentPath,
  formatStatusMessage
};
