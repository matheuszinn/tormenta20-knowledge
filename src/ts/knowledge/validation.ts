/**
 * Query/limit validation shared by the Knowledge Engine search entry points.
 *
 * Extracted from `search.ts` verbatim (Etapa 3) so `searchRules` can reuse the
 * exact same rules instead of duplicating them. Behavior is unchanged for
 * `searchKnowledge`.
 */

/** Default number of results when `limit` is omitted (SPEC §5.2). */
export const DEFAULT_LIMIT = 10

/** Hard upper bound applied silently to larger limits (SPEC §5.2). */
export const MAX_LIMIT = 50

/**
 * Validates the free-text query.
 *
 * @param query - Raw query value.
 * @param fnName - Public function name used in the error message (e.g.
 *   `"searchKnowledge"`, `"searchRules"`).
 * @throws {RangeError} when `query` is not a string or is empty/whitespace-only.
 */
export function validateQuery(query: unknown, fnName: string): string {
  if (typeof query !== "string" || query.trim().length === 0) {
    throw new RangeError(
      `query não pode ser vazia ou conter apenas espaços (${fnName}).`
    )
  }
  return query
}

/**
 * Validates and caps `limit`.
 *
 * Defaults to {@link DEFAULT_LIMIT}; larger values are silently capped at
 * {@link MAX_LIMIT} (SPEC §5.2: validate and cap the maximum rather than
 * failing the request).
 *
 * @throws {RangeError} when `limit` is negative or not an integer.
 */
/**
 * Validates `offset` (results to skip, for pagination). Default 0, no cap:
 * `total` still reports the full count, so a caller walks `0, 50, 100, …`.
 *
 * @throws {RangeError} when `offset` is negative or not an integer.
 */
export function resolveOffset(offset: unknown, caller: string): number {
  if (offset === undefined) return 0
  if (typeof offset !== "number" || !Number.isInteger(offset) || offset < 0) {
    throw new RangeError(`offset deve ser um número inteiro não negativo (${caller}).`)
  }
  return offset
}

export function resolveLimit(limit: unknown): number {
  if (limit === undefined) return DEFAULT_LIMIT
  if (typeof limit !== "number" || !Number.isInteger(limit)) {
    throw new RangeError("limit deve ser um número inteiro não negativo.")
  }
  if (limit < 0) {
    throw new RangeError("limit deve ser um número inteiro não negativo.")
  }
  return Math.min(limit, MAX_LIMIT)
}
