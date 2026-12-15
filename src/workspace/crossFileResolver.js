'use strict';

const { TokenType } = require('../language/tokens');

/**
 * Extracts exported top-level symbol table from a file's semantic declarations.
 *
 * @param {Array<object>} declarations
 * @returns {Map<string, object>}
 */
function buildModuleExports(declarations) {
  const exportsMap = new Map();
  for (const decl of declarations || []) {
    if (decl.kind === 'module' || decl.kind === 'import') continue;
    exportsMap.set(decl.name, {
      id: decl.id,
      name: decl.name,
      kind: decl.kind,
      visibility: decl.visibility || 'public',
      range: decl.range
    });
  }
  return exportsMap;
}

/**
 * Resolves cross-file qualified member accesses (`alias.member`, `alias::member`)
 * against resolved project module exports, enforcing `private` visibility (NRQ3030)
 * and missing member detection (NRQ3011).
 *
 * @param {object} fileRecord
 * @param {Map<string, object>} fileRecords
 * @returns {{ diagnostics: Array<object>, crossFileRefs: Array<object> }}
 */
function resolveCrossFileReferences(fileRecord, fileRecords) {
  const diagnostics = [];
  const crossFileRefs = [];

  const importsByAlias = new Map();
  for (const imp of fileRecord.resolvedImports || []) {
    if (imp.status === 'resolved' && imp.targetPath) {
      importsByAlias.set(imp.localAlias, imp.targetPath);
    }
  }

  if (importsByAlias.size === 0 || !Array.isArray(fileRecord.tokens)) {
    return { diagnostics, crossFileRefs };
  }

  const tokens = fileRecord.tokens;
  for (let i = 0; i < tokens.length - 2; i += 1) {
    const aliasTok = tokens[i];
    const sepTok = tokens[i + 1];
    const memberTok = tokens[i + 2];

    if (
      aliasTok.type === TokenType.IDENTIFIER &&
      (sepTok.value === '.' || sepTok.value === '::') &&
      memberTok.type === TokenType.IDENTIFIER
    ) {
      // Ensure aliasTok itself is not the RHS of an earlier `.`
      const prev = i > 0 ? tokens[i - 1] : null;
      if (prev && (prev.value === '.' || prev.value === '::')) continue;

      const targetPath = importsByAlias.get(aliasTok.value);
      if (!targetPath) continue;

      const targetRecord = fileRecords.get(targetPath);
      if (!targetRecord || !targetRecord.exports) continue;

      const memberRange = {
        start: { line: memberTok.line, column: memberTok.column, offset: memberTok.start },
        end: { line: memberTok.endLine, column: memberTok.endColumn, offset: memberTok.end }
      };

      const exported = targetRecord.exports.get(memberTok.value);
      if (!exported) {
        diagnostics.push({
          code: 'NDA_WS_UNRESOLVED_IMPORT_MEMBER',
          severity: 'error',
          message: `'${memberTok.value}' is not exported by module '${targetRecord.moduleName}' (NRQ3011).`,
          range: memberRange
        });
        continue;
      }

      if (exported.visibility === 'private') {
        diagnostics.push({
          code: 'NDA_WS_PRIVATE_ACCESS',
          severity: 'error',
          message: `Cannot access private member '${targetRecord.moduleName}.${memberTok.value}' from another module (NRQ3030).`,
          range: memberRange
        });
        continue;
      }

      crossFileRefs.push({
        fromFile: fileRecord.filePath,
        toFile: targetPath,
        symbolName: memberTok.value,
        symbolId: exported.id,
        range: memberRange
      });
    }
  }

  return { diagnostics, crossFileRefs };
}

module.exports = {
  buildModuleExports,
  resolveCrossFileReferences
};
