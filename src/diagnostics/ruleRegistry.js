'use strict';

const { Severity } = require('./severity');

/**
 * Authoritative registry of Nirqoba Dev Assist (NDA) diagnostic rules
 * for Nirqoba 0.996-prerelease.
 */
const RULE_REGISTRY = Object.freeze({
  // --- Lexical rules ---
  NDA_LEX_UNTERMINATED_STRING: {
    code: 'NDA_LEX_UNTERMINATED_STRING',
    defaultSeverity: Severity.ERROR,
    category: 'lexical',
    nirqobaVersion: '0.996-prerelease',
    title: 'Unterminated string literal',
    description: 'A double-quoted string literal reached end-of-line or EOF without a closing quote.',
    rationale: 'Nirqoba string literals are single-line and must be closed with `"` (NRQ1007).',
    suggestion: 'Add a closing `"` or use `\\n` for line breaks.'
  },
  NDA_LEX_UNTERMINATED_CHAR: {
    code: 'NDA_LEX_UNTERMINATED_CHAR',
    defaultSeverity: Severity.ERROR,
    category: 'lexical',
    nirqobaVersion: '0.996-prerelease',
    title: 'Unterminated character literal',
    description: 'A single-quoted character literal reached end-of-line or EOF without a closing quote.',
    rationale: 'Nirqoba character literals must be closed with `\'` (NRQ1011).',
    suggestion: "Add a closing `'` around the character."
  },
  NDA_LEX_INVALID_CHAR: {
    code: 'NDA_LEX_INVALID_CHAR',
    defaultSeverity: Severity.ERROR,
    category: 'lexical',
    nirqobaVersion: '0.996-prerelease',
    title: 'Invalid character literal',
    description: 'Character literal is empty (`\'\'`).',
    rationale: 'A `char` literal must represent a single Unicode scalar value or valid escape.',
    suggestion: "Provide a character such as `'a'` or `'\\0'`."
  },
  NDA_LEX_INVALID_ESCAPE: {
    code: 'NDA_LEX_INVALID_ESCAPE',
    defaultSeverity: Severity.ERROR,
    category: 'lexical',
    nirqobaVersion: '0.996-prerelease',
    title: 'Invalid escape sequence',
    description: 'Unknown or malformed escape sequence inside a string or character literal.',
    rationale: 'Nirqoba only permits \\n, \\r, \\t, \\\\, \\", \\\', \\0, \\e, and \\xNN (NRQ1006).',
    suggestion: 'Use a supported escape sequence or escape the backslash as `\\\\`.'
  },
  NDA_LEX_INVALID_NUMBER: {
    code: 'NDA_LEX_INVALID_NUMBER',
    defaultSeverity: Severity.ERROR,
    category: 'lexical',
    nirqobaVersion: '0.996-prerelease',
    title: 'Malformed numeric literal',
    description: 'Numeric literal is missing digits after `0x`, `0b`, or exponent `e`/`E`.',
    rationale: 'Hex, binary, and scientific-notation literals require at least one digit (NRQ1010).',
    suggestion: 'Complete the numeric literal digits.'
  },
  NDA_LEX_UNTERMINATED_COMMENT: {
    code: 'NDA_LEX_UNTERMINATED_COMMENT',
    defaultSeverity: Severity.ERROR,
    category: 'lexical',
    nirqobaVersion: '0.996-prerelease',
    title: 'Unterminated block comment',
    description: 'A `/*` block comment reached EOF without a closing `*/`.',
    rationale: 'Nirqoba block comments do not nest and must be closed with `*/` (NRQ1007).',
    suggestion: 'Add a closing `*/`.'
  },
  NDA_LEX_UNEXPECTED_CHAR: {
    code: 'NDA_LEX_UNEXPECTED_CHAR',
    defaultSeverity: Severity.ERROR,
    category: 'lexical',
    nirqobaVersion: '0.996-prerelease',
    title: 'Unexpected character',
    description: 'Encountered a character outside Nirqoba\'s lexical alphabet.',
    rationale: 'Characters such as `` ` ``, `$`, or `#` are not valid Nirqoba tokens outside strings/comments.',
    suggestion: 'Remove or replace the unexpected character.'
  },

  // --- Syntactic & structural rules ---
  NDA_PARSE_RESERVED_TRAIT: {
    code: 'NDA_PARSE_RESERVED_TRAIT',
    defaultSeverity: Severity.ERROR,
    category: 'unsupported',
    nirqobaVersion: '0.996-prerelease',
    title: 'Reserved `trait` keyword',
    description: '`trait` is reserved for post-1.0 in Nirqoba 0.996-prerelease.',
    rationale: 'Using `trait` fails compilation with NRQ3036; behavioral contracts use `interface` + `impl`.',
    example: 'interface Drawable { void function draw(); }\nimpl Drawable for Widget { public void function draw() { } }',
    suggestion: 'Replace `trait` with `interface` and implement it via `impl Interface for Type`.'
  },
  NDA_PARSE_UNSUPPORTED_CONSTRUCT: {
    code: 'NDA_PARSE_UNSUPPORTED_CONSTRUCT',
    defaultSeverity: Severity.ERROR,
    category: 'unsupported',
    nirqobaVersion: '0.996-prerelease',
    title: 'Unsupported `try`/`catch` construct',
    description: 'Nirqoba does not support exception-based `try`/`catch` control flow.',
    rationale: 'Errors are explicit values handled via `Result<T, E>`, `Option<T>`, `?`, or `attempt ... fetch_error`.',
    example: 'let int v = attempt check_value(n) fetch_error {\n    error_type Empty: fallback 0;\n};',
    suggestion: 'Use `Result<T, E>` with `switch`/`match` or `attempt ... fetch_error`.'
  },
  NDA_PARSE_INVALID_FUNCTION_SYNTAX: {
    code: 'NDA_PARSE_INVALID_FUNCTION_SYNTAX',
    defaultSeverity: Severity.ERROR,
    category: 'syntax',
    nirqobaVersion: '0.996-prerelease',
    title: 'Invalid top-level function syntax',
    description: 'Top-level functions must place the return type before `function`, not `fn`.',
    rationale: 'Nirqoba uses `ReturnType function name(...)` at top level (`fn` is only for closure/function types).',
    example: 'int function add(int a, int b) { return a + b; }',
    suggestion: 'Rewrite as `int function name(...)`.'
  },
  NDA_PARSE_INVALID_VAR_SYNTAX: {
    code: 'NDA_PARSE_INVALID_VAR_SYNTAX',
    defaultSeverity: Severity.ERROR,
    category: 'syntax',
    nirqobaVersion: '0.996-prerelease',
    title: 'Invalid variable declaration syntax',
    description: 'Variable type must precede the variable name, not follow a colon (`let x: int`).',
    rationale: 'Nirqoba requires `let <Type> <name> = <expr>;` or inferred `let <name> = <expr>;`.',
    example: 'let int x = 5;',
    suggestion: 'Move the type before the variable name and remove `:`.'
  },
  NDA_PARSE_MISSING_PARENS: {
    code: 'NDA_PARSE_MISSING_PARENS',
    defaultSeverity: Severity.ERROR,
    category: 'syntax',
    nirqobaVersion: '0.996-prerelease',
    title: 'Missing required parentheses',
    description: 'Parentheses are mandatory around conditions in `if`, `while`, `for`, and `switch`.',
    rationale: 'Nirqoba requires `if (cond) { ... }`, `while (cond) { ... }`, `switch (val) { ... }`.',
    example: 'if (x > 0) { print(x); }',
    suggestion: 'Wrap the condition or discriminant in `(...)`.'
  },
  NDA_PARSE_UNCLOSED_DELIMITER: {
    code: 'NDA_PARSE_UNCLOSED_DELIMITER',
    defaultSeverity: Severity.ERROR,
    category: 'syntax',
    nirqobaVersion: '0.996-prerelease',
    title: 'Unclosed delimiter',
    description: 'An opening `{`, `(`, `[`, or `<` delimiter has no matching closer.',
    rationale: 'Unbalanced delimiters prevent clean block or expression termination.',
    suggestion: 'Add the matching closing delimiter.'
  },
  NDA_PARSE_EXPECTED_SEMICOLON: {
    code: 'NDA_PARSE_EXPECTED_SEMICOLON',
    defaultSeverity: Severity.ERROR,
    category: 'syntax',
    nirqobaVersion: '0.996-prerelease',
    title: 'Missing semicolon',
    description: 'Statements and declarations in Nirqoba must be terminated with `;`.',
    rationale: 'Nirqoba is semicolon-terminated, including `let x = match ...;` and `attempt ...;`.',
    suggestion: 'Add `;` at the end of the statement.'
  },

  // --- Convention & Nirqoba-specific rules ---
  NDA_CONV_DEPRECATED_TYPE_ALIAS: {
    code: 'NDA_CONV_DEPRECATED_TYPE_ALIAS',
    defaultSeverity: Severity.WARNING,
    category: 'convention',
    nirqobaVersion: '0.996-prerelease',
    title: 'Deprecated numeric type alias',
    description: 'Legacy short numeric aliases (`i8`..`i64`, `u8`..`u64`, `f32`, `f64`) are deprecated.',
    rationale: 'Nirqoba 0.963+ standardizes on canonical names (`int8`..`int64`, `uint8`..`uint64`, `float`, `double`).',
    example: 'let int32 count = 42 as int32;',
    suggestion: 'Replace with the canonical Nirqoba type name.'
  },
  NDA_CONV_REGISTER_ORDER: {
    code: 'NDA_CONV_REGISTER_ORDER',
    defaultSeverity: Severity.ERROR,
    category: 'syntax',
    nirqobaVersion: '0.996-prerelease',
    title: 'Invalid `register` modifier placement',
    description: '`register` must appear before `let` or `var`, never after.',
    rationale: 'Nirqoba requires `register let x = ...;` or `register var x = ...;` (never `var register`).',
    example: 'register var int i = 0;',
    suggestion: 'Move `register` before `let`/`var`.'
  },
  NDA_CONV_REGISTER_ADDRESS_OF: {
    code: 'NDA_CONV_REGISTER_ADDRESS_OF',
    defaultSeverity: Severity.ERROR,
    category: 'convention',
    nirqobaVersion: '0.996-prerelease',
    title: 'Address-of (`&`) on `register` binding',
    description: 'Taking the address of a `register`-qualified binding with `&` is forbidden.',
    rationale: '`register` bindings lower to pure SSA registers and cannot have their address taken.',
    example: 'var int x = 10;\nvar ptr int p = &x;',
    suggestion: 'Remove `register` if you need a pointer to this variable.'
  },
  NDA_DIAG_EMPTY_FILE: {
    code: 'NDA_DIAG_EMPTY_FILE',
    defaultSeverity: Severity.INFORMATION,
    category: 'convention',
    nirqobaVersion: '0.996-prerelease',
    title: 'Empty Nirqoba source file',
    description: 'File contains no non-trivia tokens (NRQ1005).',
    rationale: 'The Nirqoba compiler rejects empty or comment-only `.nrqba` files with NRQ1005.',
    suggestion: 'Add at least one declaration (for example, `int function main() { return 0; }`).'
  },

  // --- Semantic rules ---
  NDA_SEM_DUPLICATE_SYMBOL: {
    code: 'NDA_SEM_DUPLICATE_SYMBOL',
    defaultSeverity: Severity.ERROR,
    category: 'semantic',
    nirqobaVersion: '0.996-prerelease',
    title: 'Duplicate declaration in same scope',
    description: 'Two declarations share the same name in the exact same block or module scope.',
    rationale: 'Nirqoba forbids redeclaring variables in the same block (NRQ3012) or duplicate top-level functions (NRQ3016).',
    example: 'var int x = 1;\nx = 2;',
    suggestion: 'Rename one declaration or reassign the existing variable.'
  },
  NDA_SEM_DUPLICATE_IMPORT: {
    code: 'NDA_SEM_DUPLICATE_IMPORT',
    defaultSeverity: Severity.ERROR,
    category: 'semantic',
    nirqobaVersion: '0.996-prerelease',
    title: 'Duplicate import binding',
    description: 'Two imports bind the same module stem or `as` alias in the same file.',
    rationale: 'Conflicting import bindings in a module fail compilation with NRQ3032.',
    example: 'import "dir_a/util" as util_a;\nimport "dir_b/util" as util_b;',
    suggestion: 'Disambiguate one import using `import "..." as <unique_alias>;`.'
  },
  NDA_SEM_UNRESOLVED_REFERENCE: {
    code: 'NDA_SEM_UNRESOLVED_REFERENCE',
    defaultSeverity: Severity.ERROR,
    category: 'semantic',
    nirqobaVersion: '0.996-prerelease',
    title: 'Undeclared identifier',
    description: 'Identifier is not declared in any enclosing lexical scope and is not a known built-in or import.',
    rationale: 'Referencing an undeclared identifier fails compilation with NRQ3011.',
    suggestion: 'Declare the identifier or import the module that defines it.'
  },
  NDA_SEM_UNRESOLVED_TYPE: {
    code: 'NDA_SEM_UNRESOLVED_TYPE',
    defaultSeverity: Severity.ERROR,
    category: 'semantic',
    nirqobaVersion: '0.996-prerelease',
    title: 'Unknown type name',
    description: 'Type name does not match any primitive, built-in type, generic parameter, or user-defined type in scope.',
    rationale: 'Using an unknown type name fails compilation with NRQ2003.',
    suggestion: 'Import the defining module, declare the type, or use a canonical Nirqoba type.'
  },
  NDA_SEM_MAIN_PARAMETERS: {
    code: 'NDA_SEM_MAIN_PARAMETERS',
    defaultSeverity: Severity.ERROR,
    category: 'semantic',
    nirqobaVersion: '0.996-prerelease',
    title: 'Parameters not allowed on `main`',
    description: 'Entry point `main` must take zero parameters.',
    rationale: 'Nirqoba entry point `main` accepts no parameters (NRQ3004); CLI arguments are read via `env.args()`.',
    example: 'import env;\nint function main() {\n    var list.List<string_owned> argv = env.args();\n    return 0;\n}',
    suggestion: 'Remove parameters from `main` and use `import env; env.args()`.'
  },

  // --- HMMM / CDMM Memory Model rules ---
  NDA_MEM_NULLPTR_WITHOUT_NULLABLE: {
    code: 'NDA_MEM_NULLPTR_WITHOUT_NULLABLE',
    defaultSeverity: Severity.ERROR,
    category: 'memory',
    nirqobaVersion: '0.996-prerelease',
    title: 'Null-initialized pointer missing `@Nullable`',
    description: 'Local pointer bindings initialized to `nullptr` require the `@Nullable` attribute.',
    rationale: 'Nirqoba non-nullable pointers forbid unannotated `nullptr` initialization (CODING_AGENTS.md Rule 8).',
    example: '@Nullable var ptr void raw = nullptr;',
    suggestion: 'Add `@Nullable` before the variable declaration.'
  },
  NDA_MEM_NULLABLE_ON_NON_POINTER: {
    code: 'NDA_MEM_NULLABLE_ON_NON_POINTER',
    defaultSeverity: Severity.WARNING,
    category: 'memory',
    nirqobaVersion: '0.996-prerelease',
    title: '`@Nullable` on non-pointer type',
    description: '`@Nullable` is applied to a primitive/non-pointer declaration.',
    rationale: 'Only pointer types (`ptr T`) can hold `nullptr` in Nirqoba.',
    example: 'var int count = 0;',
    suggestion: 'Remove `@Nullable` from non-pointer declarations.'
  },
  NDA_MEM_REPEATED_BORROW: {
    code: 'NDA_MEM_REPEATED_BORROW',
    defaultSeverity: Severity.INFORMATION,
    category: 'memory',
    nirqobaVersion: '0.996-prerelease',
    title: 'Repeated borrow in straight-line block',
    description: 'Multiple `&` borrows of the same binding occur in the same straight-line block.',
    rationale: 'Reusing a `borrow ptr` local across consecutive calls avoids repeated borrow creation when ownership does not change.',
    example: 'var borrow ptr list.List<uint8> view = &buf;\nlist.list_len<uint8>(view);',
    suggestion: 'Consider binding a reusable `borrow ptr` local if the owner is not mutated between calls.'
  },
  NDA_MEM_UNPAIRED_ALLOCATION: {
    code: 'NDA_MEM_UNPAIRED_ALLOCATION',
    defaultSeverity: Severity.WARNING,
    category: 'memory',
    nirqobaVersion: '0.996-prerelease',
    title: 'Unpaired `memory.allocate` call',
    description: 'Manual `memory.allocate` binding has no matching `memory.deallocate` or `return` in the enclosing function.',
    rationale: 'Manual `memory.allocate<T>` storage is not automatically freed by CDMM and should be paired with `defer memory.deallocate(...)` or returned.',
    example: 'var buf = memory.allocate<byte>(64);\ndefer memory.deallocate(buf);',
    suggestion: 'Add `defer memory.deallocate(<var>);` or prefer `memory.owned_array<T>` for automatic CDMM cleanup.'
  },
  NDA_MEM_EXPLICIT_GC_HINT: {
    code: 'NDA_MEM_EXPLICIT_GC_HINT',
    defaultSeverity: Severity.INFORMATION,
    category: 'memory',
    nirqobaVersion: '0.996-prerelease',
    title: 'Explicit `gc.collect()` invocation',
    description: 'Explicitly triggers a full generational incremental GC cycle.',
    rationale: 'Nirqoba GC is strictly opt-in; functions without managed allocations emit zero GC overhead.',
    example: 'var arr = memory.owned_array<int>(64);',
    suggestion: 'Prefer deterministic `owned` / `memory.owned_array<T>` or arenas unless managed GC is specifically needed.'
  },

  // --- FFI & ABI rules ---
  NDA_FFI_UNKNOWN_ABI: {
    code: 'NDA_FFI_UNKNOWN_ABI',
    defaultSeverity: Severity.WARNING,
    category: 'ffi',
    nirqobaVersion: '0.996-prerelease',
    title: 'Unrecognized extern ABI string',
    description: 'Extern ABI string is not in the documented Nirqoba ABI set.',
    rationale: 'Documented ABI strings are `"C"`, `"cdecl"`, `"stdcall"`, `"system"`, `"fastcall"`, `"win64"`, `"sysv64"`, and `"vectorcall"`.',
    example: 'extern "C" __stdcall void function Sleep(uint32 ms);',
    suggestion: 'Use `"C"` or another documented Nirqoba ABI string.'
  },
  NDA_FFI_CONFLICTING_CALLCONV: {
    code: 'NDA_FFI_CONFLICTING_CALLCONV',
    defaultSeverity: Severity.ERROR,
    category: 'ffi',
    nirqobaVersion: '0.996-prerelease',
    title: 'Duplicate or conflicting calling conventions',
    description: 'Multiple or conflicting calling-convention annotations appear on the same `extern` declaration.',
    rationale: 'Nirqoba rejects duplicate or conflicting calling-convention annotations on `extern` declarations (NRQ3015).',
    example: 'extern "C" __stdcall void function Sleep(uint32 ms);',
    suggestion: 'Specify a single calling convention on the `extern` declaration.'
  },
  NDA_FFI_VARIADIC_CALLCONV: {
    code: 'NDA_FFI_VARIADIC_CALLCONV',
    defaultSeverity: Severity.ERROR,
    category: 'ffi',
    nirqobaVersion: '0.996-prerelease',
    title: 'Callee-cleanup calling convention on variadic `extern`',
    description: 'Variadic `extern` declarations (`...`) cannot use callee-cleanup conventions (`__stdcall`, `__fastcall`, `__vectorcall`).',
    rationale: 'Callee-cleanup conventions require a fixed argument count; variadic C functions must use caller-cleanup (`__cdecl`, NRQ3015).',
    example: 'extern "C" __cdecl int32 function printf(ptr byte fmt, ...);',
    suggestion: 'Use `__cdecl` for variadic `extern "C"` functions.'
  },
  NDA_FFI_PLATFORM_CALLCONV: {
    code: 'NDA_FFI_PLATFORM_CALLCONV',
    defaultSeverity: Severity.WARNING,
    category: 'ffi',
    nirqobaVersion: '0.996-prerelease',
    title: 'Target-platform calling convention mismatch',
    description: 'The specified calling convention may not apply to the configured target platform.',
    rationale: '`__stdcall`/`__win64`/`__fastcall`/`__vectorcall` target Windows, whereas `__sysv64` targets SysV x86_64.',
    example: 'extern "C" __cdecl int32 function puts(ptr byte s);',
    suggestion: 'Verify the calling convention matches the target ABI.'
  },
  NDA_FFI_REPR_C_NON_STRUCT: {
    code: 'NDA_FFI_REPR_C_NON_STRUCT',
    defaultSeverity: Severity.WARNING,
    category: 'ffi',
    nirqobaVersion: '0.996-prerelease',
    title: '`@repr(C)` on non-struct declaration',
    description: '`@repr(C)` is intended for `struct` declarations.',
    rationale: 'Nirqoba enforces C ABI field ordering and alignment via `@repr(C)` on `struct` types.',
    example: '@repr(C)\nstruct PointC { public int32 x; public int32 y; }',
    suggestion: 'Remove `@repr(C)` from non-struct declarations.'
  },
  NDA_FFI_REPR_C_GENERIC: {
    code: 'NDA_FFI_REPR_C_GENERIC',
    defaultSeverity: Severity.ERROR,
    category: 'ffi',
    nirqobaVersion: '0.996-prerelease',
    title: 'Generic `@repr(C)` struct',
    description: '`@repr(C)` structs cannot declare generic type parameters.',
    rationale: 'C ABI layouts require concrete, monomorphic field types.',
    example: '@repr(C)\nstruct PointC { public int32 x; public int32 y; }',
    suggestion: 'Define a concrete non-generic `@repr(C)` struct for FFI.'
  },
  NDA_FFI_REPR_C_MANAGED_FIELD: {
    code: 'NDA_FFI_REPR_C_MANAGED_FIELD',
    defaultSeverity: Severity.ERROR,
    category: 'ffi',
    nirqobaVersion: '0.996-prerelease',
    title: 'CDMM-managed field in `@repr(C)` struct',
    description: '`@repr(C)` struct contains a Nirqoba ownership-bearing or CDMM-managed field.',
    rationale: 'C ABI structs must use C-compatible scalars, fixed arrays, or raw unowned pointers (`ptr T`, `ptr fn(...) -> R`).',
    example: '@repr(C)\nstruct BufferC { public ptr byte data; public uint32 len; }',
    suggestion: 'Replace managed/owned fields with raw `ptr T` or C-compatible scalar types.'
  },
  NDA_FFI_REPR_C_NESTED_NON_C: {
    code: 'NDA_FFI_REPR_C_NESTED_NON_C',
    defaultSeverity: Severity.ERROR,
    category: 'ffi',
    nirqobaVersion: '0.996-prerelease',
    title: 'Non-`@repr(C)` struct embedded in `@repr(C)` struct',
    description: '`@repr(C)` struct embeds a Nirqoba struct that lacks `@repr(C)` by value.',
    rationale: 'Default Nirqoba structs reorder fields widest-alignment-first; nested by-value structs in `@repr(C)` must also be `@repr(C)`.',
    example: '@repr(C)\nstruct Inner { public int32 a; }\n@repr(C)\nstruct Outer { public Inner inner; }',
    suggestion: 'Annotate the nested struct with `@repr(C)`.'
  },
  NDA_FFI_NON_REPR_C_IN_EXTERN: {
    code: 'NDA_FFI_NON_REPR_C_IN_EXTERN',
    defaultSeverity: Severity.ERROR,
    category: 'ffi',
    nirqobaVersion: '0.996-prerelease',
    title: 'Non-`@repr(C)` struct in `extern` signature',
    description: '`extern` declaration passes or returns a non-`@repr(C)` struct by value.',
    rationale: 'Only `@repr(C)` structs may cross a C FFI boundary by value (SYNTAX_GUIDELINES.md §18.2).',
    example: '@repr(C)\nstruct Rect { public int32 w; public int32 h; }\nextern "C" void function draw_rect(Rect r);',
    suggestion: 'Annotate the struct with `@repr(C)` or pass it via `ptr`.'
  },

  // --- Workspace & Module rules ---
  NDA_WS_INVALID_MANIFEST: {
    code: 'NDA_WS_INVALID_MANIFEST',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: '0.996-prerelease',
    title: 'Invalid `Nirqoba.toml` manifest',
    description: 'Syntax error in `Nirqoba.toml` project manifest.',
    rationale: 'Malformed `Nirqoba.toml` files are rejected by the compiler with NRQ5011.',
    example: '[package]\nname = "my_app"\nversion = "0.1.0"',
    suggestion: 'Fix the TOML syntax in `Nirqoba.toml`.'
  },
  NDA_WS_MISSING_ENTRY_POINT: {
    code: 'NDA_WS_MISSING_ENTRY_POINT',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: '0.996-prerelease',
    title: 'Missing `[bin].path` entry point',
    description: 'The entry-point file configured in `Nirqoba.toml` `[bin].path` does not exist.',
    rationale: 'Missing binary entry points fail project builds with NRQ5012.',
    example: '[bin]\nname = "my_app"\npath = "src/main.nrqba"',
    suggestion: 'Create the configured entry-point `.nrqba` file or update `[bin].path`.'
  },
  NDA_WS_DUPLICATE_MODULE: {
    code: 'NDA_WS_DUPLICATE_MODULE',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: '0.996-prerelease',
    title: 'Duplicate module identity',
    description: 'Multiple files in the workspace declare or resolve to the same module name.',
    rationale: 'Duplicate module names in a project fail compilation with NRQ3031.',
    suggestion: 'Give each module a unique `module <name>;` declaration or filename.'
  },
  NDA_WS_MISSING_MODULE: {
    code: 'NDA_WS_MISSING_MODULE',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: '0.996-prerelease',
    title: 'Imported module not found',
    description: 'Imported module or relative path was not found in the project, dependencies, or standard library.',
    rationale: 'Unresolved module imports fail compilation with NRQ3028.',
    suggestion: 'Check the module name/path or add the dependency in `Nirqoba.toml`.'
  },
  NDA_WS_CYCLIC_IMPORT: {
    code: 'NDA_WS_CYCLIC_IMPORT',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: '0.996-prerelease',
    title: 'Cyclic module import',
    description: 'Modules form a circular `import` dependency chain.',
    rationale: 'Cyclic module dependencies are rejected by the Nirqoba compiler (NRQ3029).',
    suggestion: 'Extract shared types or functions into a separate module to break the cycle.'
  },
  NDA_WS_PRIVATE_ACCESS: {
    code: 'NDA_WS_PRIVATE_ACCESS',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: '0.996-prerelease',
    title: 'Private module member access',
    description: 'Attempted to access a `private` declaration from another module.',
    rationale: 'Cross-module access to `private` symbols fails compilation with NRQ3030.',
    example: 'public int function area(int w, int h) { return w * h; }',
    suggestion: 'Mark the target declaration `public` if cross-module access is intended.'
  },
  NDA_WS_UNRESOLVED_IMPORT_MEMBER: {
    code: 'NDA_WS_UNRESOLVED_IMPORT_MEMBER',
    defaultSeverity: Severity.ERROR,
    category: 'workspace',
    nirqobaVersion: '0.996-prerelease',
    title: 'Member not exported by imported module',
    description: 'Qualified member does not exist among the imported module\'s top-level declarations.',
    rationale: 'Referencing a non-existent module member fails compilation with NRQ3011.',
    suggestion: 'Check the member spelling in the target module.'
  }
});

function getRuleMetadata(code) {
  return RULE_REGISTRY[code] || null;
}

module.exports = {
  RULE_REGISTRY,
  getRuleMetadata
};
