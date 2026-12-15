'use strict';

const { parseTypeRef } = require('../semantic/typeInfo');

const MANAGED_COLLECTION_TYPES = new Set([
  'List', 'HashMap', 'Set', 'Task', 'Channel', 'Mutex'
]);

function hasReprC(decl) {
  return Array.isArray(decl && decl.attributes) && decl.attributes.some((a) => a && a.raw === '@repr(C)');
}

function hasAnyReprCAttr(decl) {
  return Array.isArray(decl && decl.attributes) && decl.attributes.some((a) => a && a.name === 'repr');
}

function isManagedFieldType(typeInfo) {
  if (!typeInfo) return false;
  if (typeInfo.ownership === 'owned' || typeInfo.ownership === 'borrow' || typeInfo.ownership === 'borrow_mut') {
    return true;
  }
  if (typeInfo.kind === 'primitive' && (typeInfo.baseName === 'string_owned' || typeInfo.name === 'string_owned')) {
    return true;
  }
  if (typeInfo.kind === 'generic' && MANAGED_COLLECTION_TYPES.has(typeInfo.symbolName)) {
    return true;
  }
  if (typeInfo.kind === 'fixed_array' && typeInfo.elementType) {
    return isManagedFieldType(typeInfo.elementType);
  }
  return false;
}

/**
 * Extracts a by-value struct name if `typeInfo` directly names a struct (not `ptr Struct`).
 */
function getByValueStructName(typeInfo) {
  if (!typeInfo) return null;
  if (typeInfo.kind === 'named' && !typeInfo.modulePrefix) {
    return typeInfo.symbolName;
  }
  if (typeInfo.kind === 'fixed_array' && typeInfo.elementType) {
    return getByValueStructName(typeInfo.elementType);
  }
  return null;
}

/**
 * Validates `@repr(C)` structs, nested `@repr(C)` fields, managed fields,
 * and by-value struct usage in `extern` declarations.
 *
 * @param {object} ast
 * @returns {{ reprCStructs: Array<object>, findings: Array<object> }}
 */
function analyzeReprC(ast) {
  const reprCStructs = [];
  const findings = [];
  const structsByName = new Map();

  for (const decl of ast.declarations || []) {
    if (decl.kind === 'StructDecl' && decl.name) {
      structsByName.set(decl.name, {
        decl,
        isReprC: hasReprC(decl)
      });
    } else if (hasAnyReprCAttr(decl)) {
      findings.push({
        code: 'NDA_FFI_REPR_C_NON_STRUCT',
        severity: 'warning',
        message: `'@repr(C)' is only applicable to 'struct' declarations, not '${decl.kind}'.`,
        range: decl.range
      });
    }
  }

  for (const [name, info] of structsByName.entries()) {
    if (!info.isReprC) continue;
    const decl = info.decl;
    reprCStructs.push({ name, range: decl.range, fieldCount: (decl.fields || []).length });

    if (decl.generics) {
      findings.push({
        code: 'NDA_FFI_REPR_C_GENERIC',
        severity: 'error',
        message: `'@repr(C)' struct '${name}' cannot declare generic type parameters for C ABI layout.`,
        range: decl.range
      });
    }

    for (const field of decl.fields || []) {
      const parsed = parseTypeRef(field.type);
      if (isManagedFieldType(parsed)) {
        findings.push({
          code: 'NDA_FFI_REPR_C_MANAGED_FIELD',
          severity: 'error',
          message: `'@repr(C)' struct '${name}' field '${field.name || ''}' uses CDMM-managed/ownership type '${field.type}'; use raw C scalars, fixed arrays, or 'ptr T'.`,
          range: field.range
        });
        continue;
      }

      const nestedName = getByValueStructName(parsed);
      if (nestedName && structsByName.has(nestedName) && !structsByName.get(nestedName).isReprC) {
        findings.push({
          code: 'NDA_FFI_REPR_C_NESTED_NON_C',
          severity: 'error',
          message: `'@repr(C)' struct '${name}' embeds non-'@repr(C)' struct '${nestedName}' by value.`,
          range: field.range
        });
      }
    }
  }

  // Check `extern` parameters & return types for non-@repr(C) structs passed by value
  for (const decl of ast.declarations || []) {
    if (decl.kind !== 'ExternDecl') continue;

    const retType = parseTypeRef(decl.returnType);
    const retStruct = getByValueStructName(retType);
    if (retStruct && structsByName.has(retStruct) && !structsByName.get(retStruct).isReprC) {
      findings.push({
        code: 'NDA_FFI_NON_REPR_C_IN_EXTERN',
        severity: 'error',
        message: `Extern '${decl.name || ''}' returns non-'@repr(C)' struct '${retStruct}' by value; annotate '${retStruct}' with '@repr(C)'.`,
        range: decl.range
      });
    }

    for (const param of decl.params || []) {
      if (!param || param.kind !== 'Param') continue;
      const pType = parseTypeRef(param.type);
      const pStruct = getByValueStructName(pType);
      if (pStruct && structsByName.has(pStruct) && !structsByName.get(pStruct).isReprC) {
        findings.push({
          code: 'NDA_FFI_NON_REPR_C_IN_EXTERN',
          severity: 'error',
          message: `Extern '${decl.name || ''}' passes non-'@repr(C)' struct '${pStruct}' by value; annotate '${pStruct}' with '@repr(C)'.`,
          range: param.range || decl.range
        });
      }
    }
  }

  return { reprCStructs, findings };
}

module.exports = {
  analyzeReprC
};
