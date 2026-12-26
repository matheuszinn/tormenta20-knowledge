/**
 * Rule search API for the Knowledge Engine (SPEC §5.2 / §6.3 / §7 `search_rules`).
 *
 * Etapa 3 scope:
 * - accent/case-insensitive lexical search over the two textual tables
 *   (`regras`, `tabelas`) **and** the skill rules (`pericias`), so SPEC §9
 *   fixture #4 ("onde a regra de Intimidação é explicada?") and the showcase
 *   query "como funciona intimidar" are answerable. `condicoes` stays out of
 *   scope (Etapa 4 / `searchEffects`);
 * - the remissive index (`indice_remissivo`) as a **discovery** source that
 *   returns pages and index terms;
 * - an explicit `matchKind` so an index occurrence is never presented as a
 *   semantic confirmation of a rule (SPEC §6.3);
 * - `evidence` populated with short justifying fragments, preserving the
 *   original spelling;
 * - no LLM, embeddings or network.
 *
 * Channel mapping (fixed by SPEC §5.1, shared verbatim with
 * `searchKnowledge` through `./text.ts`):
 *
 * | Source column                       | `matchedBy` channel |
 * | ----------------------------------- | ------------------- |
 * | `name`                              | `name`              |
 * | `description`                       | `description`       |
 * | `data` / `headers` / `rows`         | `effect`            |
 * | structured columns                  | `structured`        |
 * | remissive-index term                | `index`             |
 *
 * Entities are always adapted through `toSearchResult`, so `sources` keeps
 * every book+page from `bookReferences()` and no data is fabricated.
 */

import { IndiceRemissivo } from "../models/indice_remissivo.js"
import { Livro } from "../models/livro.js"
import { Pericia } from "../models/pericia.js"
import { Regra } from "../models/regra.js"
import { Tabela } from "../models/tabela.js"
import {
  TABLE_TO_ENTITY_TYPE,
  entityTypeFor,
  toSearchResult,
  type KnowledgeModelLike,
} from "./entity.js"
import { normalize, toIdCandidate } from "./normalize.js"
import {
  contentSlots,
  matchedSlotCount,
  queryTokens,
  satisfiesAllSlots,
  tokenSetForText,
  tokenSetOf,
} from "./query.js"
import { CHANNEL_ORDER, EFFECT_KEYS, STRUCTURED_KEYS, collectKeys, textsFor } from "./text.js"
import { MAX_LIMIT, resolveLimit, resolveOffset, validateQuery } from "./validation.js"
import type { EntityType, MatchChannel, SearchResult, SourceReference } from "./types.js"

/** How a rule-search result was produced. */
export type RuleMatchKind = "content" | "index"
// "content" = the entity's own content matched (id/name/description/data/rows)
// "index"   = only the remissive index matched (localization hint, NOT semantic confirmation)

/** Entity types covered by {@link searchRules}. */
export type RuleEntityType = Extract<EntityType, "regra" | "tabela" | "pericia">

/** One occurrence of an index term in the remissive index. */
export interface RuleIndexTerm extends SourceReference {
  /** Original spelling as printed in the book index. */
  term: string
  /** Printed page (required, unlike `SourceReference.page`). */
  page: number
  /** Table the entry links to, when associated. */
  table?: string
  /** Record id the entry links to, when associated. */
  recordId?: string
  /**
   * Public entity type of `recordId`, when associated and resolvable
   * (`entityTypeFor(table)`), so consumers can call
   * `getEntity({ id: recordId, type: entityType })` without knowing table names.
   */
  entityType?: EntityType
}

/** A rule/table/skill entity matched by {@link searchRules}. */
export interface RuleSearchResult extends SearchResult {
  /** Narrowed to the tables `searchRules` covers. */
  type: RuleEntityType
  /**
   * `"index"` ⇔ `matchedBy` deep-equals `["index"]`. When `"index"`, the entity
   * was found only through the remissive index — a localization hint, never a
   * semantic confirmation.
   */
  matchKind: RuleMatchKind
  /**
   * Index entries that (a) match the query and (b) resolve to this entity via
   * `(tabela, registro_id)`. This is **not** the entity's full index listing:
   * an entity whose text matched but whose index term did not match the query
   * carries `indexTerms: []`. Always a subset of `RuleSearchResponse.indexOccurrences`.
   */
  indexTerms: RuleIndexTerm[]
}

/** Options for {@link searchRules}. */
export interface RuleSearchOptions {
  query: string
  /** Restrict to these entity types. Default: all of `regra`, `tabela`, `pericia`. */
  types?: RuleEntityType[]
  /** Default 10, silently capped at 50. */
  limit?: number
  /** Results to skip, for pagination. Default 0; `total` counts every match. */
  offset?: number
  bookIds?: string[]
  /** Default `true`. */
  includeIndex?: boolean
}

/** Response envelope for {@link searchRules}. */
export interface RuleSearchResponse {
  query: string
  results: RuleSearchResult[]
  /** Entity results after filters, BEFORE `limit`. */
  total: number
  /**
   * EVERY query-matching index entry, including orphans (`table`/`recordId`
   * unset) and entries linked to entities excluded by `types`, `bookIds` or
   * `limit`. Therefore every `results[].indexTerms` entry is contained here.
   * Deterministically ordered by `(bookId, page, term, table, recordId)` and
   * capped at 50.
   */
  indexOccurrences: RuleIndexTerm[]
  /** `true` when the 50-entry cap dropped occurrences from `indexOccurrences`. */
  indexOccurrencesTruncated: boolean
}

/** Minimum shape a rule/table/skill model must expose to be searched. */
interface RuleModel extends KnowledgeModelLike {
  toH(): Record<string, unknown>
}

interface RuleModelCtor {
  all(): RuleModel[]
}

/** Canonical order restricted to the covered tables, in `TABLE_TO_ENTITY_TYPE` order. */
const TABLE_ORDER: readonly string[] = Object.keys(TABLE_TO_ENTITY_TYPE).filter(
  (table) => table === "regras" || table === "pericias" || table === "tabelas"
)

const TABLE_TO_MODEL: Readonly<Record<string, RuleModelCtor>> = Object.freeze({
  regras: Regra as unknown as RuleModelCtor,
  pericias: Pericia as unknown as RuleModelCtor,
  tabelas: Tabela as unknown as RuleModelCtor,
})

interface BookInfo {
  name: string
  abbreviation: string
}

/** One entity with its token sets, scanned once per call (see the vocab pass). */
interface ScannedRuleEntity {
  table: string
  type: RuleEntityType
  model: RuleModel
  nameTokens: ReadonlySet<string>
  structuredTokens: ReadonlySet<string>
  descriptionTokens: ReadonlySet<string>
  effectTokens: ReadonlySet<string>
  /** `name === phrase` — precomputed because the phrase lives in the call scope. */
  nameExact: boolean
}

interface Candidate {
  table: string
  type: RuleEntityType
  model: RuleModel
  tier: number
  /** Number of query slots the entity satisfies (OR-tier ranking). */
  coverage: number
  channels: Set<MatchChannel>
  indexTerms: RuleIndexTerm[]
  /** `true` when the entity's own content matched (any non-index channel). */
  contentMatched: boolean
}

// ── Book metadata ────────────────────────────────────────────────────────────

type BookCache = Map<string, BookInfo | null>

function bookInfo(bookId: string, cache: BookCache): BookInfo | null {
  if (cache.has(bookId)) return cache.get(bookId) ?? null
  const livro = Livro.find(bookId)
  const info = livro ? { name: livro.name, abbreviation: livro.nomeCurto } : null
  cache.set(bookId, info)
  return info
}

// ── Index terms ──────────────────────────────────────────────────────────────

function toIndexTerm(entry: IndiceRemissivo, cache: BookCache): RuleIndexTerm {
  const term: RuleIndexTerm = {
    term: entry.termo,
    page: entry.pagina,
    bookId: entry.livroId,
  }
  const book = bookInfo(entry.livroId, cache)
  // `livro_id` is NOT NULL and FK-bound to `livros`, so both are always
  // resolvable in practice; keep the guard to avoid inventing data.
  if (book) {
    term.bookName = book.name
    term.bookAbbreviation = book.abbreviation
    term.formatted = `${book.abbreviation}, p. ${entry.pagina}`
  }
  // `table`/`recordId`/`entityType` are only present for associated entries.
  if (entry.tabela && entry.registroId) {
    term.table = entry.tabela
    term.recordId = entry.registroId
    const entityType = entityTypeFor(entry.tabela)
    if (entityType) term.entityType = entityType
  }
  return term
}

function occurrenceKey(term: RuleIndexTerm): string {
  return [term.bookId, String(term.page), term.term, term.table ?? "", term.recordId ?? ""].join(
    "\u0000"
  )
}

/** Deterministic `(bookId, page, term, table, recordId)` ordering — no `localeCompare`. */
function compareIndexTerms(a: RuleIndexTerm, b: RuleIndexTerm): number {
  const aBook = a.bookId ?? ""
  const bBook = b.bookId ?? ""
  if (aBook !== bBook) return aBook < bBook ? -1 : 1
  if (a.page !== b.page) return a.page - b.page
  if (a.term !== b.term) return a.term < b.term ? -1 : 1
  const aTable = a.table ?? ""
  const bTable = b.table ?? ""
  if (aTable !== bTable) return aTable < bTable ? -1 : 1
  const aRecord = a.recordId ?? ""
  const bRecord = b.recordId ?? ""
  if (aRecord !== bRecord) return aRecord < bRecord ? -1 : 1
  return 0
}

// ── Evidence ─────────────────────────────────────────────────────────────────

/** Maximum number of evidence snippets per result. */
const MAX_EVIDENCE = 5

/** Maximum length of one quoted fragment, including the surrounding quotes. */
const MAX_FRAGMENT = 200

/**
 * Isolates a short quoted fragment of `original` around the best match of the
 * query's content tokens (`needles`).
 *
 * The haystack is normalized for the search, but the returned slice is always
 * taken from the **original** string (word windows over the raw text), so the
 * original spelling/glyphs are preserved and never the normalized form.
 *
 * The window is chosen deterministically: the first run of at most
 * `needles.length + 2` words that contains the most **distinct** needles (ties
 * go to the earliest run). A needle only matches as a whole token, exactly like
 * the matcher that decided the entity was relevant.
 */
function fragmentFor(original: string, needles: readonly string[]): string | undefined {
  if (!original || needles.length === 0) return undefined
  const text = original.replace(/\s+/g, " ").trim()
  if (!text) return undefined

  const words = text.split(" ")
  const normalizedWords = words.map((word) => normalize(word))
  const maxWindow = Math.max(1, needles.length + 2)

  let bestStart = -1
  let bestEnd = -1
  let bestCount = 0
  for (let start = 0; start < words.length; start += 1) {
    const seen = new Set<string>()
    for (let end = start; end < words.length && end < start + maxWindow; end += 1) {
      const word = normalizedWords[end]
      if (needles.includes(word)) seen.add(word)
      if (seen.size > bestCount) {
        bestCount = seen.size
        bestStart = start
        bestEnd = end
      }
    }
    if (bestCount === needles.length) break
  }
  if (bestStart < 0) return undefined

  const contextStart = Math.max(0, bestStart - 6)
  const contextEnd = Math.min(words.length, bestEnd + 7)
  let body = words.slice(contextStart, contextEnd).join(" ")
  if (contextStart > 0) body = `… ${body}`
  if (contextEnd < words.length) body = `${body} …`
  if (body.length > MAX_FRAGMENT - 3) body = `${body.slice(0, MAX_FRAGMENT - 4)}…`
  return `"${body}"`
}

function pushEvidence(out: string[], snippet: string | undefined): void {
  if (!snippet) return
  if (out.includes(snippet)) return
  if (out.length < MAX_EVIDENCE) out.push(snippet)
}

/**
 * Builds at most {@link MAX_EVIDENCE} justifying snippets, in channel order.
 *
 * One slot is kept for the index citation when there is one, so a rule with a
 * large `data` blob never loses its page to repeated quotes.
 *
 * Returns `undefined` when nothing can be isolated — and always `undefined` for
 * index-only matches: there is no content fragment to quote, and quoting the
 * index would fabricate a semantic confirmation (SPEC §6.3).
 */
function buildEvidence(
  candidate: Candidate,
  needles: readonly string[],
  indexTerms: RuleIndexTerm[]
): string[] | undefined {
  if (!candidate.contentMatched) return undefined

  const out: string[] = []
  const model = candidate.model

  const contentMax = indexTerms.length > 0 ? MAX_EVIDENCE - 1 : MAX_EVIDENCE
  if (candidate.channels.has("name")) {
    pushEvidence(out, fragmentFor(model.name, needles))
  }
  if (candidate.channels.has("description")) {
    const description = typeof model.description === "string" ? model.description : ""
    pushEvidence(out, fragmentFor(description, needles))
  }
  if (candidate.channels.has("structured")) {
    const parts: string[] = []
    collectKeys(model.toH(), STRUCTURED_KEYS, parts)
    for (const part of parts) {
      pushEvidence(out, fragmentFor(part, needles))
      if (out.length >= contentMax) break
    }
  }
  if (candidate.channels.has("effect")) {
    const parts: string[] = []
    collectKeys(model.toH(), EFFECT_KEYS, parts, true)
    for (const part of parts) {
      pushEvidence(out, fragmentFor(part, needles))
      if (out.length >= contentMax) break
    }
  }
  for (const term of indexTerms) {
    const label = term.bookAbbreviation ?? term.bookId ?? ""
    pushEvidence(out, `${label}, p. ${term.page} — ${term.term}`)
    if (out.length >= MAX_EVIDENCE) break
  }

  return out.length > 0 ? out : undefined
}

// ── Candidate bookkeeping ────────────────────────────────────────────────────

function candidateKey(type: RuleEntityType, id: string): string {
  return `${type}\u0000${id}`
}

function upsertCandidate(
  candidates: Map<string, Candidate>,
  table: string,
  type: RuleEntityType,
  model: RuleModel,
  tier: number,
  coverage: number,
  channels: Iterable<MatchChannel>,
  contentMatched: boolean
): Candidate {
  const key = candidateKey(type, model.id)
  const existing = candidates.get(key)
  if (existing) {
    existing.tier = Math.min(existing.tier, tier)
    existing.coverage = Math.max(existing.coverage, coverage)
    for (const channel of channels) existing.channels.add(channel)
    existing.contentMatched = existing.contentMatched || contentMatched
    return existing
  }
  const candidate: Candidate = {
    table,
    type,
    model,
    tier,
    coverage,
    channels: new Set(channels),
    indexTerms: [],
    contentMatched,
  }
  candidates.set(key, candidate)
  return candidate
}

function addIndexTerm(candidate: Candidate, term: RuleIndexTerm): void {
  const key = occurrenceKey(term)
  if (candidate.indexTerms.some((existing) => occurrenceKey(existing) === key)) return
  candidate.indexTerms.push(term)
}

function tablesForTypes(types?: RuleEntityType[]): string[] {
  if (!types || types.length === 0) return [...TABLE_ORDER]
  const wanted = new Set<RuleEntityType>(types)
  return TABLE_ORDER.filter((table) =>
    wanted.has(TABLE_TO_ENTITY_TYPE[table] as RuleEntityType)
  )
}

function entityTypeForTable(table: string): RuleEntityType {
  return TABLE_TO_ENTITY_TYPE[table] as RuleEntityType
}

// ── Result assembly ──────────────────────────────────────────────────────────

function buildResult(candidate: Candidate, needles: readonly string[]): RuleSearchResult {
  const base = toSearchResult(candidate.model, candidate.table)
  const indexTerms = [...candidate.indexTerms].sort(compareIndexTerms)
  const result: RuleSearchResult = {
    ...base,
    type: entityTypeForTable(candidate.table),
    matchedBy: CHANNEL_ORDER.filter((channel) => candidate.channels.has(channel)),
    matchKind: candidate.contentMatched ? "content" : "index",
    indexTerms,
  }
  const evidence = buildEvidence(candidate, needles, indexTerms)
  if (evidence) result.evidence = evidence
  return result
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Searches rules, reference tables and skills by free-text query, using the
 * remissive index as a discovery source.
 *
 * The query is **tokenized** (`./query.ts`): stopwords are dropped, synonyms
 * are expanded, and every tier is evaluated per token. A query that reduces to
 * zero content tokens matches nothing.
 *
 * Ranking (deterministic, SPEC §6.4 — the same tiers as `searchKnowledge`):
 *
 * | tier | meaning |
 * |---|---|
 * | 0 | exact ID match (also accepts a slugified query) |
 * | 1 | exact normalized `name` |
 * | 2 | `name` contains **all** content tokens |
 * | 3 | `name` contains **any** content token |
 * | 4 | structured columns contain **all** content tokens |
 * | 5 | structured columns contain **any** content token |
 * | 6 | `description` contains **all** content tokens |
 * | 7 | `description` contains **any** content token |
 * | 8 | `data`/`headers`/`rows` contain **all** content tokens (`effect` channel) |
 * | 9 | `data`/`headers`/`rows` contain **any** content token (`effect` channel) |
 * | 10 | index-only match (no content match) |
 *
 * Ties inside a tier are broken by how many query slots the entity satisfies
 * (`coverage`, descending), then by canonical table order (`regras`, `pericias`,
 * `tabelas`) and then by `id` using raw string comparison — never
 * `localeCompare`. Results are deduplicated by `(type, id)` and keep every
 * source from `bookReferences()`.
 *
 * **Tokens that do not exist in the searched data are discarded from the
 * query** before matching, exactly like `searchKnowledge`: the vocabulary is
 * built in the same pass that reads the models (restricted to the tables
 * selected by `types`, plus the remissive index, which is part of this API's
 * searchable data). When no token survives, the response is empty — an
 * all-unknown query must never match everything (SPEC §9 fixture #10). A
 * meaningful but unknown token belongs in `./synonyms.ts`.
 *
 * **A purely numeric token carries no content either** (product decision, see
 * {@link contentSlots}): page references and table values in prose are not what
 * the reader searched for, so `"xyzzy-inexistente-123"` is empty instead of
 * matching "página 123". Dice strings such as `1d6` are still content. The rule
 * is not applied to `searchEffects`.
 *
 * `matchedBy` uses the fixed channel order `name, description, effect,
 * structured, index`. Invariant: `matchKind === "index"` ⇔ `matchedBy` equals
 * `["index"]`. An index-only result is a **localization hint**, not a semantic
 * confirmation (SPEC §6.3), and therefore carries no `evidence`.
 *
 * The index pass requires **all** content tokens in the index term: index terms
 * are short labels, so an OR there would return unrelated pages. Evidence
 * snippets quote the original spelling of the matching fragment — synonyms
 * never rewrite the user's words.
 *
 * `indexOccurrences` is a superset of every result's `indexTerms`: it includes
 * orphans and entries filtered out by `types`, `bookIds` or `limit`, and is
 * capped at 50 (`indexOccurrencesTruncated` flags the cap).
 *
 * @throws {RangeError} when `query` is empty/whitespace, or when `limit` is
 *   negative or not an integer.
 */
export function searchRules(options: RuleSearchOptions): RuleSearchResponse {
  const query = validateQuery(options?.query, "searchRules")
  const limit = resolveLimit(options?.limit)
  const offset = resolveOffset(options?.offset, "searchRules")
  const types = options?.types
  const bookIds = options?.bookIds
  const includeIndex = options?.includeIndex !== false
  const parsed = queryTokens(query)

  // A query with no content token (punctuation-only or stopwords-only) must
  // never match everything.
  if (parsed.slots.length === 0) {
    return {
      query,
      results: [],
      total: 0,
      indexOccurrences: [],
      indexOccurrencesTruncated: false,
    }
  }

  const tables = tablesForTypes(types)
  const allowedTypes = new Set(tables.map((table) => entityTypeForTable(table)))
  const wantedBooks =
    bookIds && bookIds.length > 0 ? new Set(bookIds.filter((id) => id.length > 0)) : null
  if (wantedBooks && wantedBooks.size === 0) {
    return {
      query,
      results: [],
      total: 0,
      indexOccurrences: [],
      indexOccurrencesTruncated: false,
    }
  }

  const idCandidate = toIdCandidate(parsed.phrase)
  const candidates = new Map<string, Candidate>()
  const modelByTableId = new Map<string, RuleModel>()
  const bookCache: BookCache = new Map()

  // 0: one pass over the models — cache the token sets AND build the vocabulary
  // of every token that actually exists in the searched data.
  const scanned: ScannedRuleEntity[] = []
  const vocabulary = new Set<string>()
  for (const table of tables) {
    const ctor = TABLE_TO_MODEL[table]
    if (!ctor) continue
    const type = entityTypeForTable(table)

    for (const model of ctor.all()) {
      modelByTableId.set(`${table}\u0000${model.id}`, model)

      const texts = textsFor(model)
      const entry: ScannedRuleEntity = {
        table,
        type,
        model,
        nameTokens: tokenSetOf(texts.name),
        structuredTokens: tokenSetOf(texts.structured),
        descriptionTokens: tokenSetOf(texts.description),
        effectTokens: tokenSetOf(texts.effects),
        nameExact: parsed.phrase.length > 0 && texts.name === parsed.phrase,
      }
      scanned.push(entry)
      for (const set of [
        entry.nameTokens,
        entry.structuredTokens,
        entry.descriptionTokens,
        entry.effectTokens,
      ]) {
        for (const token of set) vocabulary.add(token)
      }
    }
  }

  // The remissive index is part of this API's searchable data, so its terms
  // feed the vocabulary too (loaded once, reused by the index pass).
  const indexEntries = includeIndex ? IndiceRemissivo.all() : []
  for (const entry of indexEntries) {
    for (const token of tokenSetForText(entry.termo)) vocabulary.add(token)
  }

  // Discard query tokens that cannot match anything in this data set, and the
  // bare numbers (a page reference is not a search term — see `contentSlots`).
  const slots = contentSlots(parsed.slots, vocabulary, { dropNumeric: true })
  if (slots.length === 0) {
    return {
      query,
      results: [],
      total: 0,
      indexOccurrences: [],
      indexOccurrencesTruncated: false,
    }
  }
  const tokens = parsed.tokens

  // 1–9: lexical/structured content passes over the cached token sets.
  for (const entity of scanned) {
    const { table, type, model } = entity
    const nameTokens = entity.nameTokens
    const structuredTokens = entity.structuredTokens
    const descriptionTokens = entity.descriptionTokens
    const effectTokens = entity.effectTokens
    const sets = [nameTokens, structuredTokens, descriptionTokens, effectTokens]

    const nameMatched = matchedSlotCount([nameTokens], slots)
    const structuredMatched = matchedSlotCount([structuredTokens], slots)
    const descriptionMatched = matchedSlotCount([descriptionTokens], slots)
    const effectMatched = matchedSlotCount([effectTokens], slots)

    const idHit = idCandidate.length > 0 && model.id === idCandidate
    const nameExact = entity.nameExact
    const nameAll = nameMatched === slots.length
    const nameAny = nameMatched > 0
    const structuredAll = structuredMatched === slots.length
    const structuredAny = structuredMatched > 0
    const descriptionAll = descriptionMatched === slots.length
    const descriptionAny = descriptionMatched > 0
    const effectAll = effectMatched === slots.length
    const effectAny = effectMatched > 0

    if (!idHit && !nameAny && !structuredAny && !descriptionAny && !effectAny) continue

    const channels: MatchChannel[] = []
    if (nameAny) channels.push("name")
    if (descriptionAny) channels.push("description")
    if (effectAny) channels.push("effect")
    if (structuredAny || idHit) channels.push("structured")

    const tier = idHit
      ? 0
      : nameExact
        ? 1
        : nameAll
          ? 2
          : nameAny
            ? 3
            : structuredAll
              ? 4
              : structuredAny
                ? 5
                : descriptionAll
                  ? 6
                  : descriptionAny
                    ? 7
                    : effectAll
                      ? 8
                      : 9

    upsertCandidate(
      candidates,
      table,
      type,
      model,
      tier,
      matchedSlotCount(sets, slots),
      channels,
      true
    )
  }

  // 10: remissive index — discovery source. Every matching occurrence is
  // reported (orphans included). Associated entries resolving to a covered
  // entity are merged into it and may be its only match.
  const indexOccurrences: RuleIndexTerm[] = []
  if (includeIndex) {
    const seenOccurrences = new Set<string>()
    for (const entry of indexEntries) {
      if (!satisfiesAllSlots([tokenSetForText(entry.termo)], slots)) continue
      if (wantedBooks && !wantedBooks.has(entry.livroId)) continue

      const term = toIndexTerm(entry, bookCache)
      const key = occurrenceKey(term)
      if (!seenOccurrences.has(key)) {
        seenOccurrences.add(key)
        indexOccurrences.push(term)
      }

      const table = entry.tabela
      const recordId = entry.registroId
      if (!table || !recordId) continue
      const type = entityTypeFor(table)
      if (!type || !allowedTypes.has(type as RuleEntityType)) continue
      if (table !== "regras" && table !== "pericias" && table !== "tabelas") continue
      const model = modelByTableId.get(`${table}\u0000${recordId}`)
      if (!model) continue

      const candidate = upsertCandidate(
        candidates,
        table,
        type as RuleEntityType,
        model,
        10,
        slots.length,
        ["index"],
        false
      )
      addIndexTerm(candidate, term)
    }
  }

  indexOccurrences.sort(compareIndexTerms)

  const ordered = [...candidates.values()].sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier
    if (a.coverage !== b.coverage) return b.coverage - a.coverage
    const tableDiff = TABLE_ORDER.indexOf(a.table) - TABLE_ORDER.indexOf(b.table)
    if (tableDiff !== 0) return tableDiff
    if (a.model.id < b.model.id) return -1
    if (a.model.id > b.model.id) return 1
    return 0
  })

  const built = ordered.map((candidate) => buildResult(candidate, tokens))
  const filtered = wantedBooks
    ? built.filter((result) =>
        result.sources.some(
          (source) => typeof source.bookId === "string" && wantedBooks.has(source.bookId)
        )
      )
    : built

  const total = filtered.length
  const results = filtered.slice(offset, offset + limit)

  return {
    query,
    results,
    total,
    indexOccurrences: indexOccurrences.slice(0, MAX_LIMIT),
    indexOccurrencesTruncated: indexOccurrences.length > MAX_LIMIT,
  }
}
