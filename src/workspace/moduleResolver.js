'use strict';

const path = require('node:path');

const STDLIB_MODULES = new Set([
  'list', 'hashmap', 'set', 'text_map', 'string', 'file', 'fs',
  'math', 'math3d', 'env', 'time', 'random', 'terminal', 'option', 'result',
  'types', 'user32', 'kernel32', 'gdi32', 'audio', 'graphics', 'win32',
  'vulkan', 'vulkan_types', 'swapchain', 'pipeline', 'win32_vulkan',
  'memory', 'gc', 'drop', 'channel', 'task', 'system'
]);

function normalizePath(filePath) {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function fileStem(filePath) {
  return path.basename(filePath, path.extname(filePath));
}

function computeModuleIdentity(filePath, ast) {
  if (ast && ast.moduleDecl && ast.moduleDecl.name) {
    return ast.moduleDecl.name;
  }
  return fileStem(filePath);
}

/**
 * Resolves a single `import` declaration against project files, dependency paths, and stdlib.
 */
function resolveImportTarget(importerPath, imp, filesByNorm, filesByModuleName, searchDirs = []) {
  const importerDir = path.dirname(importerPath);
  const localAlias = imp.alias || (imp.isPath ? fileStem(imp.target) : imp.target);

  if (imp.isPath) {
    const rawTarget = imp.target.endsWith('.nrqba') ? imp.target : `${imp.target}.nrqba`;
    const candidate = normalizePath(path.resolve(importerDir, rawTarget));
    if (filesByNorm.has(candidate)) {
      return { status: 'resolved', targetPath: candidate, localAlias };
    }
    for (const dir of searchDirs) {
      const depCand = normalizePath(path.resolve(dir, rawTarget));
      if (filesByNorm.has(depCand)) {
        return { status: 'resolved', targetPath: depCand, localAlias };
      }
    }
    return { status: 'missing', localAlias };
  }

  // Bare module import: check importerDir/<name>.nrqba -> searchDirs -> module index -> stdlib
  const localCand = normalizePath(path.resolve(importerDir, `${imp.target}.nrqba`));
  if (filesByNorm.has(localCand)) {
    return { status: 'resolved', targetPath: localCand, localAlias };
  }

  for (const dir of searchDirs) {
    const depCand = normalizePath(path.resolve(dir, `${imp.target}.nrqba`));
    if (filesByNorm.has(depCand)) {
      return { status: 'resolved', targetPath: depCand, localAlias };
    }
  }

  if (filesByModuleName.has(imp.target)) {
    return { status: 'resolved', targetPath: filesByModuleName.get(imp.target), localAlias };
  }

  if (STDLIB_MODULES.has(imp.target)) {
    return { status: 'stdlib', localAlias };
  }

  return { status: 'missing', localAlias };
}

/**
 * Detects import cycles in `dependencyGraph` (`Map<normPath, Set<normPath>>`).
 * Returns per-file cycle diagnostics.
 */
function detectImportCycles(dependencyGraph, fileRecords) {
  const diagnosticsByFile = new Map();
  const state = new Map(); // 0 = unvisited, 1 = visiting, 2 = visited
  const stack = [];

  function dfs(node) {
    state.set(node, 1);
    stack.push(node);

    const neighbors = dependencyGraph.get(node);
    if (neighbors) {
      for (const next of neighbors) {
        const nextState = state.get(next) || 0;
        if (nextState === 1) {
          const cycleStart = stack.indexOf(next);
          const cycleNames = stack.slice(cycleStart).map((p) => {
            const rec = fileRecords.get(p);
            return rec ? rec.moduleName : fileStem(p);
          });
          cycleNames.push(cycleNames[0]);

          const rec = fileRecords.get(node);
          const impRange = rec && rec.resolvedImports && rec.resolvedImports.find((r) => r.targetPath === next);
          if (!diagnosticsByFile.has(node)) diagnosticsByFile.set(node, []);
          diagnosticsByFile.get(node).push({
            code: 'NDA_WS_CYCLIC_IMPORT',
            severity: 'error',
            message: `Cyclic module import detected: ${cycleNames.join(' -> ')} (NRQ3029).`,
            range: impRange ? impRange.range : { start: { line: 0, column: 0, offset: 0 }, end: { line: 0, column: 0, offset: 0 } }
          });
        } else if (nextState === 0) {
          dfs(next);
        }
      }
    }

    stack.pop();
    state.set(node, 2);
  }

  for (const node of dependencyGraph.keys()) {
    if ((state.get(node) || 0) === 0) {
      dfs(node);
    }
  }

  return diagnosticsByFile;
}

module.exports = {
  STDLIB_MODULES,
  normalizePath,
  fileStem,
  computeModuleIdentity,
  resolveImportTarget,
  detectImportCycles
};
