'use strict';

const fs = require('node:fs');
const path = require('node:path');

function stripComment(line) {
  let inDouble = false;
  let inSingle = false;
  let escaped = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inDouble) {
      escaped = true;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '#' && !inDouble && !inSingle) {
      return line.slice(0, i);
    }
  }
  return line;
}

function parseValue(raw, lineIndex, diagnostics) {
  const trimmed = raw.trim();
  if (!trimmed) {
    diagnostics.push({
      code: 'NDA_WS_INVALID_MANIFEST',
      severity: 'error',
      message: 'Expected value after `=` in Nirqoba.toml.',
      range: { start: { line: lineIndex, column: 0, offset: 0 }, end: { line: lineIndex, column: raw.length, offset: 0 } }
    });
    return null;
  }

  if ((trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)) {
    return trimmed.slice(1, -1);
  }

  if (trimmed.startsWith('"') || trimmed.startsWith("'")) {
    diagnostics.push({
      code: 'NDA_WS_INVALID_MANIFEST',
      severity: 'error',
      message: 'Unterminated string literal in Nirqoba.toml.',
      range: { start: { line: lineIndex, column: 0, offset: 0 }, end: { line: lineIndex, column: trimmed.length, offset: 0 } }
    });
    return trimmed;
  }

  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^-?\d+$/.test(trimmed)) return Number(trimmed);

  // Array literal: ["a", "b"]
  if (trimmed.startsWith('[')) {
    if (!trimmed.endsWith(']')) {
      diagnostics.push({
        code: 'NDA_WS_INVALID_MANIFEST',
        severity: 'error',
        message: 'Unclosed array literal in Nirqoba.toml.',
        range: { start: { line: lineIndex, column: 0, offset: 0 }, end: { line: { line: lineIndex }, column: trimmed.length, offset: 0 } }
      });
      return [];
    }
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((item) => parseValue(item, lineIndex, diagnostics));
  }

  // Inline table: { path = "../lib/win32" }
  if (trimmed.startsWith('{')) {
    if (!trimmed.endsWith('}')) {
      diagnostics.push({
        code: 'NDA_WS_INVALID_MANIFEST',
        severity: 'error',
        message: 'Unclosed inline table in Nirqoba.toml.',
        range: { start: { line: lineIndex, column: 0, offset: 0 }, end: { line: lineIndex, column: trimmed.length, offset: 0 } }
      });
      return {};
    }
    const inner = trimmed.slice(1, -1).trim();
    const table = {};
    if (!inner) return table;
    for (const pair of inner.split(',')) {
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) {
        diagnostics.push({
          code: 'NDA_WS_INVALID_MANIFEST',
          severity: 'error',
          message: 'Expected `key = value` inside inline table in Nirqoba.toml.',
          range: { start: { line: lineIndex, column: 0, offset: 0 }, end: { line: lineIndex, column: trimmed.length, offset: 0 } }
        });
        continue;
      }
      const k = pair.slice(0, eqIdx).trim();
      const v = parseValue(pair.slice(eqIdx + 1), lineIndex, diagnostics);
      table[k] = v;
    }
    return table;
  }

  diagnostics.push({
    code: 'NDA_WS_INVALID_MANIFEST',
    severity: 'error',
    message: `Invalid value '${trimmed}' in Nirqoba.toml.`,
    range: { start: { line: lineIndex, column: 0, offset: 0 }, end: { line: lineIndex, column: trimmed.length, offset: 0 } }
  });
  return trimmed;
}

/**
 * Parses and validates a `Nirqoba.toml` manifest string without external TOML dependencies.
 * Preserves unknown sections and fields per compiler behavior.
 *
 * @param {string} content
 * @param {string | null} [projectRoot]
 * @returns {{
 *   valid: boolean,
 *   package: object | null,
 *   bin: object | null,
 *   dependencies: Record<string, unknown>,
 *   build: object | null,
 *   raw: Record<string, unknown>,
 *   dependencyPaths: Array<{ name: string, path: string, resolvedPath: string | null }>,
 *   diagnostics: Array<object>
 * }}
 */
function parseNirqobaToml(content, projectRoot = null) {
  if (typeof content !== 'string') {
    throw new TypeError('parseNirqobaToml(content): content must be a string');
  }

  const lines = content.split(/\r?\n/);
  const raw = {};
  const diagnostics = [];
  let currentSection = null;

  for (let i = 0; i < lines.length; i += 1) {
    const cleaned = stripComment(lines[i]).trim();
    if (!cleaned) continue;

    if (cleaned.startsWith('[')) {
      if (!cleaned.endsWith(']') || cleaned.length < 3) {
        diagnostics.push({
          code: 'NDA_WS_INVALID_MANIFEST',
          severity: 'error',
          message: 'Malformed section header in Nirqoba.toml.',
          range: { start: { line: i, column: 0, offset: 0 }, end: { line: i, column: cleaned.length, offset: 0 } }
        });
        continue;
      }
      const sectionName = cleaned.slice(1, -1).trim();
      if (!raw[sectionName]) raw[sectionName] = {};
      currentSection = raw[sectionName];
      continue;
    }

    const eqIdx = cleaned.indexOf('=');
    if (eqIdx === -1) {
      diagnostics.push({
        code: 'NDA_WS_INVALID_MANIFEST',
        severity: 'error',
        message: 'Expected `key = value` assignment in Nirqoba.toml.',
        range: { start: { line: i, column: 0, offset: 0 }, end: { line: i, column: cleaned.length, offset: 0 } }
      });
      continue;
    }

    const key = cleaned.slice(0, eqIdx).trim();
    const val = parseValue(cleaned.slice(eqIdx + 1), i, diagnostics);
    if (currentSection) {
      currentSection[key] = val;
    } else {
      raw[key] = val;
    }
  }

  const pkgSection = raw.package && typeof raw.package === 'object' ? raw.package : null;
  const binSection = raw.bin && typeof raw.bin === 'object' ? raw.bin : null;
  const depsSection = raw.dependencies && typeof raw.dependencies === 'object' ? raw.dependencies : {};
  const buildSection = raw.build && typeof raw.build === 'object' ? raw.build : null;

  const dependencyPaths = [];
  for (const [depName, depVal] of Object.entries(depsSection)) {
    const depPath = typeof depVal === 'string'
      ? depVal
      : (depVal && typeof depVal.path === 'string' ? depVal.path : null);
    if (depPath) {
      dependencyPaths.push({
        name: depName,
        path: depPath,
        resolvedPath: projectRoot ? path.resolve(projectRoot, depPath) : null
      });
    }
  }

  if (projectRoot && binSection && typeof binSection.path === 'string') {
    const binFullPath = path.resolve(projectRoot, binSection.path);
    if (!fs.existsSync(binFullPath)) {
      diagnostics.push({
        code: 'NDA_WS_MISSING_ENTRY_POINT',
        severity: 'error',
        message: `Configured [bin].path '${binSection.path}' does not exist (NRQ5012).`,
        range: { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } }
      });
    }
  }

  return {
    valid: diagnostics.length === 0,
    package: pkgSection,
    bin: binSection,
    dependencies: depsSection,
    build: buildSection,
    raw,
    dependencyPaths,
    diagnostics
  };
}

module.exports = {
  parseNirqobaToml
};
