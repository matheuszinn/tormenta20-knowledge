/**
 * Portuguese text normalization for the Knowledge Engine.
 *
 * The public API always returns the **original** entity names and descriptions
 * (`SearchResult.name` / `.description`). Normalization is an internal
 * comparison layer only: it must never leak into the displayed data.
 *
 * Rules (SPEC §6.2):
 * - case-insensitive;
 * - accent-insensitive (NFD + combining-mark removal);
 * - whitespace runs collapse to a single space and edges are trimmed;
 * - punctuation separates tokens, except `+`, which is preserved because
 *   Tormenta20 modifiers are written as `+N` (e.g. `"+2 em Intimidação"`).
 *
 * The function deliberately does **not** remove words such as `não`,
 * `exceto`, `apenas`, `uma vez` or `enquanto` — they can invert a rule.
 */

/** Unicode combining marks (U+0300–U+036F), produced by NFD decomposition. */
const COMBINING_MARKS = /[\u0300-\u036f]/g

/**
 * Characters that are meaningful in Tormenta20 modifier notation and are kept
 * as-is by {@link normalize}. Everything else that is not `[a-z0-9]` becomes a
 * token separator.
 */
const KEPT_PUNCTUATION = /[+]/g

/**
 * Strips diacritics while preserving case and all other characters.
 *
 * Uses canonical decomposition (NFD) followed by removal of combining marks,
 * so `"Intimidação"` becomes `"Intimidacao"` and `"ç"` becomes `"c"`.
 *
 * @example
 * ```ts
 * stripAccents("Intimidação") // "Intimidacao"
 * stripAccents("café")        // "cafe"
 * ```
 */
export function stripAccents(input: string): string {
  if (!input) return ""
  return input.normalize("NFD").replace(COMBINING_MARKS, "")
}

/**
 * Normalizes a Portuguese string for comparison.
 *
 * Steps: strip accents → lowercase → replace non-alphanumerics with spaces →
 * collapse whitespace → trim. `+` is kept (see module docs).
 *
 * @example
 * ```ts
 * normalize("  Intimidação!  ")       // "intimidacao"
 * normalize("Bola-de-Fogo")           // "bola de fogo"
 * normalize("Bônus de +2 em Luta")    // "bonus de +2 em luta"
 * normalize("   ")                    // ""
 * ```
 */
export function normalize(input: string): string {
  if (!input) return ""

  // Protect `+` from the generic separator pass, then restore it.
  const protectedPlus = "\u0000"
  return stripAccents(input)
    .toLowerCase()
    .replace(KEPT_PUNCTUATION, protectedPlus)
    .replace(/[^a-z0-9\u0000]+/g, " ")
    .replace(/\u0000/g, "+")
    .trim()
    .replace(/\s+/g, " ")
}

/**
 * Splits a normalized string into whitespace-separated tokens.
 *
 * Returns an empty array for empty/whitespace/punctuation-only input.
 *
 * @example
 * ```ts
 * tokenize("Intimidação e Luta") // ["intimidacao", "e", "luta"]
 * tokenize("!!!")                // []
 * ```
 */
export function tokenize(input: string): string[] {
  const normalized = normalize(input)
  return normalized.length === 0 ? [] : normalized.split(" ")
}

/**
 * Converts a normalized query into a likely database ID.
 *
 * IDs in the Tormenta20 database are lowercase snake_case without accents
 * (e.g. `"bola_de_fogo"`), so a human query such as `"Bola de Fogo"` can be
 * compared against them after this transformation.
 *
 * @example
 * ```ts
 * toIdCandidate("Bola de Fogo")    // "bola_de_fogo"
 * toIdCandidate("Intimidação")     // "intimidacao"
 * toIdCandidate("!!!")             // ""
 * ```
 */
export function toIdCandidate(input: string): string {
  const normalized = normalize(input)
  if (normalized.length === 0) return ""
  // `+` is meaningful for text matching but never part of a database ID.
  return normalized.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")
}
