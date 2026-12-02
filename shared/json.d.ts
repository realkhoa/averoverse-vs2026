/**
 * @file shared/json.d.ts
 * @brief Ambient module declaration for static JSON imports.
 * @details Prevents TypeScript from parsing multi-megabyte Pokédex/catalog JSON files into
 *          hundreds of thousands of inferred AST literal types during CI typechecking.
 */

declare module '*.json' {
  const value: unknown;
  export default value;
}
