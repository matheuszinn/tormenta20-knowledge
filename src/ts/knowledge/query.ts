/**
 * Query tokenization shared by every Knowledge Engine search API.
 *
 * The engine used to compare the **whole normalized phrase** as a substring of
 * the entity text. That made the SPEC §9 example fail: `"intimidação"` matched
 * 37 entities, but `"como funciona intimidar"` matched **zero** — one
 * conversational word was enough to break the search. Measured on 15
 * natural-language questions, 1/15 hit (see `docs/knowledge-query.md` §18.4).
 *
 * This module turns a free-text query into the unit the matcher uses: a list of
 * **content tokens** grouped into **slots**.
 *
 * - a token is a normalized word (`./normalize.ts`, accents stripped);
 * - stopwords are dropped (`STOPWORDS`) — a query with no content token at all
 *   matches nothing, never everything;
 * - synonyms are expanded **additively** (`./synonyms.ts`): each slot keeps the
 *   token the user typed plus its canonical alternatives.
 *
 * A text satisfies a slot when any of the slot's alternatives occurs in it as a
 * whole token (never a prefix or a stem; the regular plural/singular form and a
 * one-letter typo are added as alternatives by {@link expandSlotsWithVocabulary},
 * only when that form exists in the data). Matching is therefore token → token:
 * `intimidacao` matches `Intimidação`, `assustar` matches the description
 * "Você pode assustar ou coagir…", and `intel` matches nothing.
 *
 * Determinism: slots keep first-occurrence order, `tokenSetOf` returns a set,
 * and every helper is order-independent. Nothing here sorts, so callers are
 * responsible for a stable tie-break (they do: canonical table order + raw id).
 */

import { normalize, tokenizeQuery } from "./normalize.js"
import { expandTokens } from "./synonyms.js"

/** The matching form of a free-text query. */
export interface QueryTokens {
  /**
   * The fully normalized query (`normalize` output). Only used for the
   * exact-phrase tiers (`id` and exact `name`) and for diagnostics — never as
   * the sole matching criterion.
   */
  phrase: string
  /**
   * Every alternative of every slot, flattened and deduplicated, original
   * spelling first. These are the needles used to build evidence snippets.
   */
  tokens: readonly string[]
  /**
   * One group per distinct content token, in first-occurrence order. A text
   * satisfies the slot when any member is present as a whole token.
   *
   * Empty when the query carries no content (stopwords/punctuation only).
   */
  slots: readonly (readonly string[])[]
}

/**
 * Tokenizes a query into content tokens, synonyms and slots.
 *
 * @example
 * ```ts
 * queryTokens("Como funciona intimidar?").slots
 * // [["intimidar", "intimidacao"]]
 * queryTokens("o que é bola de fogo").slots
 * // [["bola"], ["fogo"]]
 * queryTokens("de o a").slots
 * // []
 * ```
 */
export function queryTokens(query: string): QueryTokens {
  const slots = expandTokens(tokenizeQuery(query))
  const tokens: string[] = []
  for (const slot of slots) {
    for (const alternative of slot) {
      if (!tokens.includes(alternative)) tokens.push(alternative)
    }
  }
  return { phrase: normalize(query), tokens, slots }
}

/** Empty set reused for empty texts (never mutated). */
const EMPTY_TOKENS: ReadonlySet<string> = new Set<string>()

/**
 * Whole-token set of an already-normalized text (as produced by `textsFor`).
 *
 * `normalize` separates everything that is not `[a-z0-9+]` with a single space,
 * so splitting on spaces is exact. Returns an empty set for an empty text.
 */
export function tokenSetOf(normalizedText: string): ReadonlySet<string> {
  if (normalizedText.length === 0) return EMPTY_TOKENS
  return new Set(normalizedText.split(" ").filter((token) => token.length > 0))
}

/**
 * Whole-token set of **raw** text (not yet normalized).
 *
 * Convenience over {@link tokenSetOf} + `normalize` for sources that are not
 * pre-normalized, such as remissive-index terms.
 */
export function tokenSetForText(text: string): ReadonlySet<string> {
  return tokenSetOf(normalize(text))
}

/**
 * How many slots are satisfied by at least one of `sets`.
 *
 * `sets` are the token sets of the fields a caller wants to consider together
 * (e.g. name + structured + description + effects). A slot counts once, no
 * matter how many alternatives or how many fields matched it.
 */
export function matchedSlotCount(
  sets: readonly ReadonlySet<string>[],
  slots: readonly (readonly string[])[]
): number {
  let matched = 0
  for (const slot of slots) {
    if (sets.some((set) => slot.some((alternative) => set.has(alternative)))) matched += 1
  }
  return matched
}

/**
 * `true` when every slot is satisfied by at least one of `sets`.
 *
 * Always `false` for a query with zero slots: callers must treat "no content
 * token" as "no match", never as "match everything".
 */
export function satisfiesAllSlots(
  sets: readonly ReadonlySet<string>[],
  slots: readonly (readonly string[])[]
): boolean {
  if (slots.length === 0) return false
  return matchedSlotCount(sets, slots) === slots.length
}

// ── Content slots (free-text APIs) ───────────────────────────────────────────

/** Digits only (`123`, `200`). Dice strings such as `1d6` are NOT numeric. */
const NUMERIC_TOKEN = /^[0-9]+$/

/**
 * Is this token a bare number (`123`, `200`)?
 *
 * Dice/notation strings keep their letters and are **not** numeric: `1d6`,
 * `2d8+1` and `+2` remain content. See {@link contentSlots} for why the
 * free-text APIs drop the bare numbers.
 */
export function isNumericToken(token: string): boolean {
  return NUMERIC_TOKEN.test(token)
}

/**
 * Keeps the query slots that can still match, applying the two product rules
 * the free-text APIs share:
 *
 * 1. **a slot whose every alternative is absent from `vocabulary` is dropped** —
 *    an unknown word cannot bring anything back, and letting it through would
 *    make the OR tier match unrelated entities;
 * 2. **a purely numeric slot is dropped** when `dropNumeric` is set
 *    (`searchKnowledge` / `searchRules`; see the note below).
 *
 * The tokenizer itself keeps numbers: `tokenizeQuery("1d6")` is `["1d6"]` and
 * `tokenizeQuery("200")` is `["200"]`. The decision is taken here, at the API
 * boundary, because it is not a property of Portuguese — it is a property of
 * free-text search on this base.
 *
 * **Product decision (numeric tokens):** a number found in prose is almost
 * never what the reader searched for — it is a page reference ("…em Tormenta20,
 * página 123"), a price, a die or a table value. Because of that,
 * `searchKnowledge("xyzzy-inexistente-123")` used to return one entity and
 * `"adaga 152"` ranked by the page number. Both APIs now discard the bare
 * number and keep the words: `"adaga 152"` behaves exactly like `"adaga"`.
 *
 * **Not applied to `searchEffects`**: there the target is a structured concept
 * and a number is legitimate (`target: "200"` finds the `cura: 200` payload,
 * which is a shipped golden). `searchEffects` calls `queryTokens` directly, not
 * this helper.
 *
 * Returns an empty array when nothing survives — callers MUST treat that as
 * "no match", never as "match everything".
 */
export function contentSlots(
  slots: readonly (readonly string[])[],
  vocabulary: ReadonlySet<string>,
  options: { readonly dropNumeric?: boolean } = {}
): readonly (readonly string[])[] {
  const dropNumeric = options.dropNumeric === true
  return slots.filter((slot) => {
    if (dropNumeric && slot.every(isNumericToken)) return false
    return slot.some((alternative) => vocabulary.has(alternative))
  })
}

// ── Plural/singular and typo tolerance (vocabulary-bound) ───────────────────

/**
 * Plural ⇄ singular forms of a Portuguese token, by the regular rules only
 * (`-s`, `-es`, `-ões/-ães/-ãos` → `-ão`, `-ais/-éis/-óis` → `-al/-el/-ol`,
 * `-is` → `-il`, `-ns` → `-m`, and the reverse). The token itself is not part
 * of the result. Irregular words belong in `./synonyms.ts`.
 *
 * The forms are only candidates: {@link expandSlotsWithVocabulary} keeps the
 * ones that exist in the searched data, so `"intel"` and `"intimida"` still
 * match nothing.
 *
 * @example
 * ```ts
 * inflectionVariants("zumbis") // ["zumbi"]
 * inflectionVariants("dragao") // ["dragaos", "dragoes", "dragaes"]
 * ```
 */
export function inflectionVariants(token: string): string[] {
  if (token.length < 3 || !/^[a-z]+$/.test(token)) return []
  const out: string[] = []
  const add = (form: string): void => {
    if (form.length >= 2 && form !== token && !out.includes(form)) out.push(form)
  }
  // plural → singular
  if (/(oes|aes|aos)$/.test(token)) add(`${token.slice(0, -3)}ao`)
  if (/ais$/.test(token)) add(`${token.slice(0, -3)}al`)
  if (/eis$/.test(token)) add(`${token.slice(0, -3)}el`)
  if (/ois$/.test(token)) add(`${token.slice(0, -3)}ol`)
  if (/[^aeo]is$/.test(token)) add(`${token.slice(0, -2)}il`)
  if (/ns$/.test(token)) add(`${token.slice(0, -2)}m`)
  if (/(r|z|s)es$/.test(token)) add(token.slice(0, -2))
  if (/s$/.test(token)) add(token.slice(0, -1))
  // singular → plural
  if (!token.endsWith("s")) {
    if (token.endsWith("ao")) {
      add(`${token}s`)
      add(`${token.slice(0, -2)}oes`)
      add(`${token.slice(0, -2)}aes`)
    } else if (/al$/.test(token)) add(`${token.slice(0, -2)}ais`)
    else if (/el$/.test(token)) add(`${token.slice(0, -2)}eis`)
    else if (/ol$/.test(token)) add(`${token.slice(0, -2)}ois`)
    else if (/il$/.test(token)) add(`${token.slice(0, -2)}is`)
    else if (/m$/.test(token)) add(`${token.slice(0, -1)}ns`)
    else if (/[rz]$/.test(token)) add(`${token}es`)
    else add(`${token}s`)
  }
  return out
}

/**
 * `true` when `a` and `b` differ by exactly one typing error that is not at
 * the end of the word: one substitution, one swap of adjacent letters, or one
 * letter added/removed before the last letter.
 *
 * An edit at the end is excluded on purpose: `"intimida"` → `"intimidar"` is
 * a truncated word, not a typo, and a truncated word is a prefix match, which
 * the engine never does.
 */
export function isOneTypoAway(a: string, b: string): boolean {
  if (a === b) return false
  const la = a.length
  const lb = b.length
  if (Math.abs(la - lb) > 1) return false
  if (a[la - 1] !== b[lb - 1]) {
    // the last letter differs: only a swap of the two last letters counts
    return la === lb && la >= 2 && a.slice(0, -2) === b.slice(0, -2) &&
      a[la - 1] === b[lb - 2] && a[la - 2] === b[lb - 1]
  }
  if (la === lb) {
    let first = -1
    let diffs = 0
    for (let i = 0; i < la; i += 1) {
      if (a[i] !== b[i]) {
        diffs += 1
        if (first === -1) first = i
      }
    }
    if (diffs === 1) return true
    return diffs === 2 && first + 1 < la && a[first] === b[first + 1] && a[first + 1] === b[first]
  }
  const [shorter, longer] = la < lb ? [a, b] : [b, a]
  for (let i = 0; i < longer.length - 1; i += 1) {
    if (longer.slice(0, i) + longer.slice(i + 1) === shorter) return true
  }
  return false
}

/** Shortest token a typo is corrected for (shorter words have too many neighbours). */
export const MIN_TYPO_LENGTH = 5

/**
 * Adds to each slot the forms that exist in `vocabulary`:
 *
 * 1. **plural/singular** of every alternative ({@link inflectionVariants});
 * 2. **typo correction**, only for a slot with no alternative in the data:
 *    every vocabulary token one typo away ({@link isOneTypoAway}), for words of
 *    at least {@link MIN_TYPO_LENGTH} letters. Several corrections are all
 *    kept, in sorted order, so the result does not depend on scan order.
 *
 * Additive: a slot never loses an alternative. A slot that still has nothing
 * in the data is dropped later by {@link contentSlots}, as before.
 */
export function expandSlotsWithVocabulary(
  slots: readonly (readonly string[])[],
  vocabulary: ReadonlySet<string>
): readonly (readonly string[])[] {
  return slots.map((slot) => {
    const expanded = [...slot]
    for (const alternative of slot) {
      for (const form of inflectionVariants(alternative)) {
        if (vocabulary.has(form) && !expanded.includes(form)) expanded.push(form)
      }
    }
    if (expanded.some((alternative) => vocabulary.has(alternative))) return expanded
    const corrections: string[] = []
    for (const alternative of slot) {
      if (alternative.length < MIN_TYPO_LENGTH || !/^[a-z]+$/.test(alternative)) continue
      for (const known of vocabulary) {
        if (isOneTypoAway(alternative, known) && !corrections.includes(known)) corrections.push(known)
      }
    }
    corrections.sort()
    for (const known of corrections) if (!expanded.includes(known)) expanded.push(known)
    return expanded
  })
}
