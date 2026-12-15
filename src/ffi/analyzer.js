'use strict';

const { analyzeCallingConventions } = require('./callingConventions');
const { analyzeReprC } = require('./reprC');
const { analyzeHandles } = require('./handles');

/**
 * Pure-JS FFI & ABI analysis runner.
 * Reuses pre-computed `ast` and `semantic` without duplicate parsing.
 *
 * @param {string} _source
 * @param {{ ast: object, semantic: object }} context
 * @param {{ target?: string | null }} [options]
 * @returns {object}
 */
function runFfiAnalysis(_source, context, options = {}) {
  const { ast, semantic } = context;

  const cc = analyzeCallingConventions(ast, options);
  const repr = analyzeReprC(ast);
  const handles = analyzeHandles(semantic);

  const findings = [
    ...cc.findings,
    ...repr.findings,
    ...handles.findings
  ];

  return {
    ffiDeclarations: cc.ffiDeclarations,
    reprCStructs: repr.reprCStructs,
    opaqueHandles: handles.opaqueHandles,
    platformTarget: options.target || null,
    findings,
    unsupported: semantic.unsupported || [],
    stats: {
      externCount: cc.ffiDeclarations.length,
      reprCStructCount: repr.reprCStructs.length,
      opaqueHandleCount: handles.opaqueHandles.length,
      findingCount: findings.length
    }
  };
}

module.exports = {
  runFfiAnalysis
};
