'use strict';

const PRIMITIVE_TYPES = new Set([
  'int', 'int8', 'int16', 'int32', 'int64',
  'uint', 'uint8', 'uint16', 'uint32', 'uint64',
  'isize', 'usize', 'byte',
  'int4', 'uint4', 'int12', 'uint12', 'int24', 'uint24', 't1',
  'float', 'double', 'float16',
  'float4', 'float8', 'float12', 'float24',
  'ufloat4', 'ufloat8', 'ufloat12', 'ufloat16', 'ufloat24',
  'i8', 'i16', 'i32', 'i64', 'u8', 'u16', 'u32', 'u64', 'f32', 'f64',
  'bool', 'char', 'string', 'string_owned', 'void'
]);

function splitTopLevelCommas(text) {
  const parts = [];
  let depthAngle = 0;
  let depthParen = 0;
  let depthBracket = 0;
  let start = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '<') depthAngle += 1;
    else if (ch === '>') depthAngle = Math.max(0, depthAngle - 1);
    else if (ch === '(') depthParen += 1;
    else if (ch === ')') depthParen = Math.max(0, depthParen - 1);
    else if (ch === '[') depthBracket += 1;
    else if (ch === ']') depthBracket = Math.max(0, depthBracket - 1);
    else if (ch === ',' && depthAngle === 0 && depthParen === 0 && depthBracket === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  const tail = text.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * Parses a Nirqoba type string into a structured TypeInfo representation.
 * Preserves ownership/borrow qualifiers for future HMMM/CDMM analysis.
 *
 * @param {string | null | undefined} typeText
 * @returns {object | null}
 */
function parseTypeRef(typeText) {
  if (typeof typeText !== 'string') {
    return null;
  }
  const raw = typeText.trim();
  if (!raw) {
    return null;
  }

  // Fixed-size array suffix: `T[N]`
  const arrayMatch = /^(.*)\[([^\]]+)\]$/.exec(raw);
  if (arrayMatch && !raw.startsWith('(')) {
    const elementType = parseTypeRef(arrayMatch[1]);
    return {
      kind: 'fixed_array',
      raw,
      elementType,
      sizeExpr: arrayMatch[2].trim(),
      ownership: elementType ? elementType.ownership : null
    };
  }

  // `borrow mut? ptr T` or `borrow mut? array_view<T>`
  if (raw.startsWith('borrow ')) {
    const rest = raw.slice('borrow '.length).trim();
    const isMut = rest.startsWith('mut ');
    const afterMut = isMut ? rest.slice('mut '.length).trim() : rest;
    const ownership = isMut ? 'borrow_mut' : 'borrow';

    if (afterMut.startsWith('array_view')) {
      const genMatch = /^array_view\s*<(.*)>$/.exec(afterMut);
      return {
        kind: 'array_view',
        raw,
        ownership,
        elementType: genMatch ? parseTypeRef(genMatch[1]) : null
      };
    }

    const inner = parseTypeRef(afterMut);
    return {
      kind: 'borrow',
      raw,
      ownership,
      inner
    };
  }

  // `owned ... ptr T`
  if (raw.startsWith('owned ')) {
    const rest = raw.slice('owned '.length).trim();
    const inner = parseTypeRef(rest);
    return {
      kind: 'owned',
      raw,
      ownership: 'owned',
      inner
    };
  }

  // `ptr T`
  if (raw.startsWith('ptr ')) {
    const inner = parseTypeRef(raw.slice('ptr '.length).trim());
    return {
      kind: 'pointer',
      raw,
      ownership: 'ptr',
      inner
    };
  }

  // Function type: `fn(...) -> T`
  if (raw.startsWith('fn')) {
    const arrowIdx = raw.lastIndexOf('->');
    return {
      kind: 'function',
      raw,
      ownership: null,
      returnType: arrowIdx !== -1 ? parseTypeRef(raw.slice(arrowIdx + 2)) : null
    };
  }

  // Tuple type: `(T1, T2)`
  if (raw.startsWith('(') && raw.endsWith(')')) {
    return {
      kind: 'tuple',
      raw,
      ownership: null
    };
  }

  // Generic type: `Name<T1, T2>` or `mod.Name<T1, T2>`
  const ltIdx = raw.indexOf('<');
  if (ltIdx !== -1 && raw.endsWith('>')) {
    const basePart = raw.slice(0, ltIdx).trim().replace(/\s+/g, '');
    const argsPart = raw.slice(ltIdx + 1, -1).trim();
    const generics = splitTopLevelCommas(argsPart).map((arg) => parseTypeRef(arg)).filter(Boolean);
    const dotParts = basePart.split(/\.|::/);
    return {
      kind: 'generic',
      raw,
      baseName: basePart,
      modulePrefix: dotParts.length > 1 ? dotParts[0] : null,
      symbolName: dotParts[dotParts.length - 1],
      generics,
      ownership: null
    };
  }

  const normalized = raw.replace(/\s+/g, '');
  if (PRIMITIVE_TYPES.has(normalized)) {
    return {
      kind: 'primitive',
      raw,
      baseName: normalized,
      ownership: null
    };
  }

  const dotParts = normalized.split(/\.|::/);
  return {
    kind: 'named',
    raw,
    baseName: normalized,
    modulePrefix: dotParts.length > 1 ? dotParts[0] : null,
    symbolName: dotParts[dotParts.length - 1],
    ownership: null
  };
}

module.exports = {
  PRIMITIVE_TYPES,
  parseTypeRef
};
