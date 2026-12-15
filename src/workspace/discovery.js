'use strict';

const fs = require('node:fs');
const path = require('node:path');

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  '.vscode-test',
  'target',
  'build',
  'dist'
]);

/**
 * Walks up from `startPath` to locate the nearest directory containing `Nirqoba.toml`.
 *
 * @param {string} startPath
 * @returns {{ projectRoot: string | null, manifestPath: string | null }}
 */
function findProjectRoot(startPath) {
  if (typeof startPath !== 'string' || !startPath.trim()) {
    return { projectRoot: null, manifestPath: null };
  }

  let curr = path.resolve(startPath);
  try {
    if (fs.existsSync(curr) && fs.statSync(curr).isFile()) {
      curr = path.dirname(curr);
    }
  } catch {
    curr = path.dirname(curr);
  }

  while (true) {
    const candidate = path.join(curr, 'Nirqoba.toml');
    if (fs.existsSync(candidate)) {
      return { projectRoot: curr, manifestPath: candidate };
    }
    const parent = path.dirname(curr);
    if (parent === curr) {
      break;
    }
    curr = parent;
  }

  return { projectRoot: null, manifestPath: null };
}

/**
 * Recursively discovers all `.nrqba` source files under `rootDir`, sorted deterministically.
 *
 * @param {string} rootDir
 * @returns {Array<string>}
 */
function discoverNirqobaFiles(rootDir) {
  if (typeof rootDir !== 'string' || !fs.existsSync(rootDir)) {
    return [];
  }

  const results = [];

  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          walk(path.join(dir, entry.name));
        }
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.nrqba')) {
        results.push(path.resolve(dir, entry.name));
      }
    }
  }

  walk(path.resolve(rootDir));
  results.sort((a, b) => a.localeCompare(b));
  return results;
}

module.exports = {
  IGNORED_DIRS,
  findProjectRoot,
  discoverNirqobaFiles
};
