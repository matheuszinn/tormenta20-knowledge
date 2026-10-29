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
 *
 * Query tokenization ({@link tokenizeQuery}) is the ONLY place where words are
 * dropped, and it drops only {@link STOPWORDS}: Portuguese function words and
 * conversational fillers. A word listed there can never match an entity, so the
 * list is a reviewed product decision. Polarity/condition words (`não`,
 * `exceto`, `apenas`, `menos`, `sem`, `enquanto`, `durante`) stay OUT of it.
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

// ── Query tokenization ───────────────────────────────────────────────────────

/**
 * Portuguese function words and conversational fillers dropped by
 * {@link tokenizeQuery}.
 *
 * **This list is a product decision, not a linguistic one.** A token listed
 * here can never match an entity text, so every entry trades recall for
 * precision. It contains only two kinds of word:
 *
 * 1. **function words** — articles, prepositions, conjunctions, pronouns,
 *    determiners, copulas/auxiliaries and question words. They appear in every
 *    T20 sentence and therefore discriminate nothing.
 * 2. **conversational fillers** — the verbs a person wraps a question in
 *    (`funciona`, `serve`, `significa`, `existe`, `deixa`, `faz`, …) and the
 *    generic actors/quantifiers (`personagem`, `alguém`, `coisa`, `mais`).
 *
 * Deliberately **absent** (see SPEC §6.2 — these words change the meaning of a
 * rule, so they must remain searchable):
 *
 * - `não`/`nao` — inverts the statement;
 * - `exceto`, `salvo`, `apenas`, `só`/`so`, `menos` — restrict or hedge it;
 * - `sem` — a negation of the complement;
 * - `enquanto`, `durante` — condition on a duration;
 * - `uma vez` — a frequency condition (`uma` alone IS a stopword, `vez` is not).
 *
 * Tokens are compared in the normalized form (`normalize` output: lowercase,
 * no accents), so `é` and `e` are the same entry, and `são` is listed as `sao`.
 *
 * **Numbers are not stopped here.** `tokenizeQuery("200")` is `["200"]` and
 * `tokenizeQuery("1d6")` is `["1d6"]` — whether a bare number counts as content
 * is a per-API decision taken at the search boundary (`contentSlots` in
 * `./query.ts`): `searchKnowledge`/`searchRules` drop it, `searchEffects` keeps
 * it because a numeric target is legitimate there.
 */
export const STOPWORDS: ReadonlySet<string> = new Set([
  // artigos e determinantes
  "a",
  "o",
  "as",
  "os",
  "um",
  "uma",
  "uns",
  "umas",
  "algum",
  "alguma",
  "alguns",
  "algumas",
  "cada",
  "qualquer",
  "quaisquer",
  // preposições e contrações
  "de",
  "do",
  "da",
  "dos",
  "das",
  "em",
  "no",
  "na",
  "nos",
  "nas",
  "num",
  "numa",
  "por",
  "pelo",
  "pela",
  "pelos",
  "pelas",
  "para",
  "pra",
  "pro",
  "com",
  "sem",
  "sob",
  "sobre",
  "entre",
  "ate",
  "apos",
  "desde",
  // conjunções e conectivos
  "e",
  "ou",
  "mas",
  "porem",
  "que",
  "se",
  "quando",
  "porque",
  "pois",
  "entao",
  "tambem",
  // pronomes, possessivos e demonstrativos
  "eu",
  "tu",
  "ele",
  "ela",
  "voce",
  "voces",
  "eles",
  "elas",
  "me",
  "mim",
  "te",
  "ti",
  "lhe",
  "lhes",
  "si",
  "consigo",
  "comigo",
  "contigo",
  "meu",
  "minha",
  "meus",
  "minhas",
  "teu",
  "tua",
  "teus",
  "tuas",
  "seu",
  "sua",
  "seus",
  "suas",
  "nosso",
  "nossa",
  "nossos",
  "nossas",
  "dele",
  "dela",
  "deles",
  "delas",
  "deste",
  "desta",
  "desse",
  "dessa",
  "este",
  "esta",
  "estes",
  "estas",
  "esse",
  "essa",
  "esses",
  "essas",
  "isso",
  "isto",
  "aquilo",
  "aquele",
  "aquela",
  "aqueles",
  "aquelas",
  // verbos auxiliares e cópulas (`é` normaliza para `e`, já listado)
  "sao",
  "foi",
  "foram",
  "era",
  "eram",
  "ser",
  "sendo",
  "sido",
  "estar",
  "estao",
  "estava",
  "estavam",
  "esteja",
  "tem",
  "tinha",
  "tinham",
  "ter",
  "tendo",
  "ha",
  "havia",
  "houve",
  // palavras interrogativas
  "como",
  "qual",
  "quais",
  "onde",
  "quem",
  "quanto",
  "quanta",
  "quantos",
  "quantas",
  // preenchimentos conversacionais
  "funciona",
  "funcionam",
  "funcionar",
  "funcionou",
  "serve",
  "servem",
  "servir",
  "significa",
  "significam",
  "existe",
  "existem",
  "teria",
  "gostaria",
  "quero",
  "queria",
  "preciso",
  "posso",
  "pode",
  "podem",
  "poderia",
  "faco",
  "faz",
  "fazem",
  "fazer",
  "feito",
  "deixa",
  "deixam",
  "deixar",
  "fica",
  "ficam",
  "ficar",
  "alguem",
  "algo",
  "coisa",
  "coisas",
  "personagem",
  "personagens",
  "mais",
  "muito",
  "muita",
  "muitos",
  "muitas",
  "bem",
  "assim",
  "ainda",
  "ja",
])

/**
 * Splits a free-text query into its **content tokens**.
 *
 * Pipeline: {@link normalize} → whitespace split → drop {@link STOPWORDS} →
 * drop tokens with no alphanumeric character (a bare `+` or `!!!` is not a
 * word). Synonyms are NOT expanded here — that is `expandToken`'s job in
 * `./synonyms.ts`, applied right after this call.
 *
 * Returns an empty array when the query carries no content at all (empty,
 * punctuation-only, or stopwords only). Callers MUST treat an empty token list
 * as "no match" — never as "match everything".
 *
 * @example
 * ```ts
 * tokenizeQuery("Como funciona intimidar?") // ["intimidar"]
 * tokenizeQuery("o que é bola de fogo")     // ["bola", "fogo"]
 * tokenizeQuery("qual é a do não")          // ["nao"]  (não NÃO é stopword)
 * tokenizeQuery("???")                      // []
 * ```
 */
export function tokenizeQuery(query: string): string[] {
  const tokens: string[] = []
  for (const token of tokenize(query)) {
    if (token.length === 0) continue
    if (!/[a-z0-9]/.test(token)) continue
    if (STOPWORDS.has(token)) continue
    tokens.push(token)
  }
  return tokens
}

