/**
 * Programmatic search API for the Knowledge Engine (SPEC §5.2 / §5.3).
 *
 * Etapa 2 scope:
 * - accent/case-insensitive lexical search over the entity tables of the registry;
 * - deterministic `getEntity` lookup by ID (no ranking);
 * - `matchedBy` populated with the channels that hit;
 * - no `score`, no `evidence`, no LLM/embeddings (Etapas 3+/4+).
 *
 * Entity data is read through the model layer (`all()` / `find()` and each
 * model's `toH()` / getters), never by selecting raw rows from the search
 * module. Only the remissive index is read as a discovery source (via the
 * `IndiceRemissivo` model), and it is never returned as an entity.
 */

import { IndiceRemissivo } from "../models/indice_remissivo.js"
import { Arma } from "../models/arma.js"
import { Armadura } from "../models/armadura.js"
import { Escudo } from "../models/escudo.js"
import { Municao } from "../models/municao.js"
import { Item } from "../models/item.js"
import { Melhoria } from "../models/melhoria.js"
import { Encantamento } from "../models/encantamento.js"
import { MaterialEspecial } from "../models/material_especial.js"
import { Pocao } from "../models/pocao.js"
import { AcessorioMagico } from "../models/acessorio_magico.js"
import { Magia } from "../models/magia.js"
import { Poder } from "../models/poder.js"
import { Classe } from "../models/classe.js"
import { Origem } from "../models/origem.js"
import { Raca } from "../models/raca.js"
import { Divindade } from "../models/divindade.js"
import { Condicao } from "../models/condicao.js"
import { Regra } from "../models/regra.js"
import { Pericia } from "../models/pericia.js"
import { Tabela } from "../models/tabela.js"
import { Ameaca } from "../models/ameaca.js"
import { Distincao } from "../models/distincao.js"
import { ClasseVariante } from "../models/classe_variante.js"
import { Complicacao } from "../models/complicacao.js"
import { ArmaMagicaEspecifica } from "../models/arma_magica_especifica.js"
import { ArmaduraMagicaEspecifica } from "../models/armadura_magica_especifica.js"
import { EsotericoMagico } from "../models/esoterico_magico.js"
import { ItemLiturgico } from "../models/item_liturgico.js"
import { Artefato } from "../models/artefato.js"
import { BaseTipo } from "../models/base_tipo.js"
import { Comodo } from "../models/comodo.js"
import { Mobilia } from "../models/mobilia.js"
import { ConstrucaoDominio } from "../models/construcao_dominio.js"
import { TABLE_TO_ENTITY_TYPE, toSearchResult, type KnowledgeModelLike } from "./entity.js"
import { normalize, toIdCandidate } from "./normalize.js"
import {
  contentSlots,
  expandSlotsWithVocabulary,
  matchedSlotCount,
  queryTokens,
  satisfiesAllSlots,
  tokenSetForText,
  tokenSetOf,
} from "./query.js"
import { sourcesOf } from "./sources.js"
import { matchesCreatureFilter, resolveCreatureFilter, type CreatureLike } from "./creature.js"
import { CHANNEL_ORDER, collectKeys, textsFor } from "./text.js"
import { DEFAULT_LIMIT, MAX_LIMIT, resolveLimit, resolveOffset, validateQuery } from "./validation.js"
import type {
  EntityType,
  GetEntityOptions,
  MatchChannel,
  SearchOptions,
  SearchResponse,
  SearchResult,
} from "./types.js"

// Etapa 3: validation lives in `validation.ts`, text extraction in `text.ts`.
// The constants keep being exported from this module for compatibility.
export { DEFAULT_LIMIT, MAX_LIMIT } from "./validation.js"

/** Minimum shape a model must expose to be searched. */
interface SearchableModel extends KnowledgeModelLike {
  toH(): Record<string, unknown>
}

interface SearchableModelCtor {
  all(): SearchableModel[]
  find(id: string): SearchableModel | null
}

/**
 * Canonical table order. Also the deterministic tie-breaker between entities
 * that land on the same ranking tier.
 */
const TABLE_ORDER: readonly string[] = Object.keys(TABLE_TO_ENTITY_TYPE)

/**
 * One model constructor per public entity table. The table registry
 * (`src/schema/tabelas.json`) is the source of truth for which tables are
 * allowed; `spec/ts/registro.test.ts` checks this map covers it exactly.
 *
 * @internal Exported only for that spec.
 */
export const TABLE_TO_MODEL: Readonly<Record<string, SearchableModelCtor>> = Object.freeze({
  armas: Arma as unknown as SearchableModelCtor,
  armaduras: Armadura as unknown as SearchableModelCtor,
  escudos: Escudo as unknown as SearchableModelCtor,
  municoes: Municao as unknown as SearchableModelCtor,
  itens: Item as unknown as SearchableModelCtor,
  melhorias: Melhoria as unknown as SearchableModelCtor,
  encantamentos: Encantamento as unknown as SearchableModelCtor,
  materiais_especiais: MaterialEspecial as unknown as SearchableModelCtor,
  pocoes: Pocao as unknown as SearchableModelCtor,
  acessorios_magicos: AcessorioMagico as unknown as SearchableModelCtor,
  magias: Magia as unknown as SearchableModelCtor,
  poderes: Poder as unknown as SearchableModelCtor,
  classes: Classe as unknown as SearchableModelCtor,
  origens: Origem as unknown as SearchableModelCtor,
  racas: Raca as unknown as SearchableModelCtor,
  divindades: Divindade as unknown as SearchableModelCtor,
  condicoes: Condicao as unknown as SearchableModelCtor,
  regras: Regra as unknown as SearchableModelCtor,
  pericias: Pericia as unknown as SearchableModelCtor,
  tabelas: Tabela as unknown as SearchableModelCtor,
  ameacas: Ameaca as unknown as SearchableModelCtor,
  distincoes: Distincao as unknown as SearchableModelCtor,
  classes_variantes: ClasseVariante as unknown as SearchableModelCtor,
  complicacoes: Complicacao as unknown as SearchableModelCtor,
  armas_magicas_especificas: ArmaMagicaEspecifica as unknown as SearchableModelCtor,
  armaduras_magicas_especificas: ArmaduraMagicaEspecifica as unknown as SearchableModelCtor,
  esotericos_magicos: EsotericoMagico as unknown as SearchableModelCtor,
  itens_liturgicos: ItemLiturgico as unknown as SearchableModelCtor,
  artefatos: Artefato as unknown as SearchableModelCtor,
  bases_tipos: BaseTipo as unknown as SearchableModelCtor,
  comodos: Comodo as unknown as SearchableModelCtor,
  mobilias: Mobilia as unknown as SearchableModelCtor,
  construcoes_dominio: ConstrucaoDominio as unknown as SearchableModelCtor,
})

const ENTITY_TYPE_TO_TABLES: ReadonlyMap<EntityType, readonly string[]> = (() => {
  const map = new Map<EntityType, string[]>()
  for (const [table, type] of Object.entries(TABLE_TO_ENTITY_TYPE)) {
    const tables = map.get(type) ?? []
    tables.push(table)
    map.set(type, tables)
  }
  return map
})()

interface Candidate {
  table: string
  type: EntityType
  model: SearchableModel
  tier: number
  /** Number of query slots the entity satisfies (OR-tier ranking). */
  coverage: number
  /** Weighted relevance inside the scored tier (see {@link searchKnowledge}). */
  score: number
  channels: Set<MatchChannel>
}

/** One entity with its token sets, scanned once per call (see the vocab pass). */
interface ScannedEntity {
  table: string
  type: EntityType
  model: SearchableModel
  nameTokens: ReadonlySet<string>
  structuredTokens: ReadonlySet<string>
  descriptionTokens: ReadonlySet<string>
  effectTokens: ReadonlySet<string>
  /** `name === phrase` — precomputed because the phrase lives in the call scope. */
  nameExact: boolean
}

function tablesForTypes(types?: EntityType[]): string[] {
  if (!types || types.length === 0) return [...TABLE_ORDER]
  const wanted = new Set(types)
  return TABLE_ORDER.filter((table) => wanted.has(TABLE_TO_ENTITY_TYPE[table] as EntityType))
}

// ── Candidate bookkeeping ────────────────────────────────────────────────────

function candidateKey(type: EntityType, id: string): string {
  return `${type}\u0000${id}`
}

function upsertCandidate(
  candidates: Map<string, Candidate>,
  table: string,
  type: EntityType,
  model: SearchableModel,
  tier: number,
  coverage: number,
  channels: Iterable<MatchChannel>,
  score = 0
): void {
  const key = candidateKey(type, model.id)
  const existing = candidates.get(key)
  if (existing) {
    existing.tier = Math.min(existing.tier, tier)
    existing.coverage = Math.max(existing.coverage, coverage)
    existing.score = Math.max(existing.score, score)
    for (const channel of channels) existing.channels.add(channel)
    return
  }
  candidates.set(key, { table, type, model, tier, coverage, score, channels: new Set(channels) })
}

/** Weight of the best field a slot matched in, for the scored tier. */
const FIELD_WEIGHT = Object.freeze({ name: 3, structured: 2, description: 1.5, effect: 1 })

/**
 * Name tie-break shared by every tier: a name that starts with the first query
 * token comes first, then the shorter name. Returns 0 when it cannot decide.
 */
function compareByName(a: SearchableModel, b: SearchableModel, firstSlot: readonly string[]): number {
  const nameA = normalize(a.name)
  const nameB = normalize(b.name)
  const startsA = firstSlot.some((token) => nameA === token || nameA.startsWith(`${token} `))
  const startsB = firstSlot.some((token) => nameB === token || nameB.startsWith(`${token} `))
  if (startsA !== startsB) return startsA ? -1 : 1
  return nameA.length - nameB.length
}

function matchesBookFilter(model: SearchableModel, bookIds?: string[]): boolean {
  if (!bookIds || bookIds.length === 0) return true
  const wanted = new Set(bookIds)
  return sourcesOf(model).some((source) => source.bookId !== undefined && wanted.has(source.bookId))
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Searches the knowledge base by free-text query.
 *
 * The query is **tokenized**, not compared as a phrase (`./query.ts`): stopwords
 * are dropped, synonyms are expanded, and every tier below is evaluated per
 * token. A query that reduces to zero content tokens matches nothing.
 *
 * Ranking (deterministic, SPEC §6.4). Tiers:
 *
 * | tier | meaning |
 * |---|---|
 * | 0 | exact ID match (also accepts a slugified query, e.g. `"Bola de Fogo"` → `bola_de_fogo`) |
 * | 1 | exact normalized `name` |
 * | 2 | `name` contains **all** content tokens (AND) |
 * | 3 | anything else that matched a token, ordered by **relevance** |
 * | 4 | remissive-index term contains **all** content tokens (and nothing else matched) |
 *
 * Relevance (tier 3, since 2026-12): every matched slot adds
 * `idf × field weight`, where `idf = ln(1 + N / df)` over the scanned entities
 * (a word found in few entities says more than one found in hundreds) and the
 * weight is the best field the slot matched in (`name` 3, `structured` 2,
 * `description` 1.5, `effect` 1). Before, a single common word in the name
 * ("monstro", "personagem") beat a description that matched the whole
 * question; measured on the vague questions of `eval/cases/nl-vagas.json`.
 *
 * Ties are broken, in order, by relevance, by how many slots matched
 * (`coverage`), by the **name**: a name that starts with the first query token
 * comes first, then the shorter name; then canonical table order, then `id`
 * (raw string comparison, never `localeCompare`). Results are deduplicated by
 * `(type, id)` and every source from `bookReferences()` is kept.
 *
 * Plural/singular and one-letter typos are added to the slots before matching
 * (`expandSlotsWithVocabulary`), only with forms that exist in the data.
 *
 * Creature filters (`ndMin`, `ndMax`, `creatureType`, `movement`) restrict the
 * search to `criatura` and drop the sheets that fail them before ranking; with
 * an empty `query` they list the passing sheets by ND, then name.
 *
 * **Tokens that do not exist in the searched data are discarded from the
 * query** before matching (the vocabulary is built in the same pass that reads
 * the models, restricted to the tables selected by `types`, plus the remissive
 * index when it is enabled). Without that rule the OR tier leaks generic words:
 * `"zzz-nada"` matched 9 entities through `nada`, and an SQL payload matched 72
 * through `itens`. When no token survives, the result is empty — a query full
 * of unknown words must never match everything (SPEC §9 fixture #10:
 * `"xyzzy123"` → empty list). A token that is missing but meaningful belongs in
 * `./synonyms.ts`, not in a fuzzy matcher.
 *
 * **A purely numeric token carries no content either** (product decision, see
 * {@link contentSlots}): `123` in prose is a page number, a price or a die roll,
 * not what the reader searched for. So `"xyzzy-inexistente-123"` is an empty
 * result instead of one hit on a page reference, and `"adaga 152"` behaves
 * exactly like `"adaga"`. Dice strings (`1d6`) keep their letters and are still
 * content. This rule is deliberately **not** applied to `searchEffects`, where
 * `target: "200"` is a legitimate structured query.
 *
 * The index tier uses AND on purpose: index terms are short labels, so an OR
 * there would return unrelated pages without any content evidence.
 *
 * @throws {RangeError} when `query` is empty/whitespace, or when `limit` or
 *   `offset` is negative or not an integer.
 */
export function searchKnowledge(options: SearchOptions): SearchResponse {
  const creatureFilter = resolveCreatureFilter(options, "searchKnowledge")
  const hasText = typeof options?.query === "string" && options.query.trim().length > 0
  const limit = resolveLimit(options?.limit)
  const offset = resolveOffset(options?.offset, "searchKnowledge")
  const types = options?.types
  const bookIds = options?.bookIds
  const tables = creatureFilter
    ? tablesForTypes(types).filter((table) => table === CREATURE_TABLE)
    : tablesForTypes(types)
  const keep = (table: string, model: SearchableModel): boolean =>
    creatureFilter === null ||
    (table === CREATURE_TABLE && matchesCreatureFilter(model as unknown as CreatureLike, creatureFilter))

  if (creatureFilter && !hasText) return listCreatures(tables, keep, bookIds, limit, offset)

  const query = validateQuery(options?.query, "searchKnowledge")
  const includeIndex = options?.includeIndex !== false
  const parsed = queryTokens(query)

  // A query with no content token (punctuation-only or stopwords-only) must
  // never match everything.
  if (parsed.slots.length === 0) {
    return { query, results: [], total: 0 }
  }

  const allowedTypes = new Set(tables.map((table) => TABLE_TO_ENTITY_TYPE[table] as EntityType))
  const idCandidate = toIdCandidate(parsed.phrase)

  const candidates = new Map<string, Candidate>()
  const modelByTableId = new Map<string, SearchableModel>()

  // 0: one pass over the models — cache the token sets AND build the vocabulary
  // of every token that actually exists in the searched data.
  const scanned: ScannedEntity[] = []
  const vocabulary = new Set<string>()
  for (const table of tables) {
    const ctor = TABLE_TO_MODEL[table]
    if (!ctor) continue
    const type = TABLE_TO_ENTITY_TYPE[table] as EntityType

    for (const model of ctor.all()) {
      if (!keep(table, model)) continue
      modelByTableId.set(`${table}\u0000${model.id}`, model)

      const texts = textsFor(model)
      const entry: ScannedEntity = {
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

  // The remissive index is a discovery source, so its terms are part of the
  // searchable vocabulary too (loaded once and reused by the index pass).
  const indexEntries = includeIndex ? IndiceRemissivo.all() : []
  for (const entry of indexEntries) {
    for (const token of tokenSetForText(entry.termo)) vocabulary.add(token)
  }

  // Discard query tokens that cannot match anything in this data set, and the
  // bare numbers (a page reference is not a search term — see `contentSlots`).
  const slots = contentSlots(expandSlotsWithVocabulary(parsed.slots, vocabulary), vocabulary, {
    dropNumeric: true,
  })
  if (slots.length === 0) {
    return { query, results: [], total: 0 }
  }

  // Inverse document frequency per slot: a word present in few entities says
  // more about the question than one present in hundreds.
  const slotIdf = slots.map((slot) => {
    let documents = 0
    for (const entity of scanned) {
      const sets = [entity.nameTokens, entity.structuredTokens, entity.descriptionTokens, entity.effectTokens]
      if (sets.some((set) => slot.some((alternative) => set.has(alternative)))) documents += 1
    }
    return Math.log(1 + scanned.length / Math.max(1, documents))
  })

  // 1–9: lexical/structured passes over the cached token sets.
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

    void structuredAll
    void descriptionAll
    void effectAll
    const tier = idHit ? 0 : nameExact ? 1 : nameAll ? 2 : 3

    let score = 0
    slots.forEach((slot, index) => {
      const has = (set: ReadonlySet<string>): boolean => slot.some((alternative) => set.has(alternative))
      const weight = has(nameTokens)
        ? FIELD_WEIGHT.name
        : has(structuredTokens)
          ? FIELD_WEIGHT.structured
          : has(descriptionTokens)
            ? FIELD_WEIGHT.description
            : has(effectTokens)
              ? FIELD_WEIGHT.effect
              : 0
      score += weight * (slotIdf[index] as number)
    })

    upsertCandidate(
      candidates,
      table,
      type,
      model,
      tier,
      matchedSlotCount(sets, slots),
      channels,
      score
    )
  }

  // 10: remissive index as a discovery source (never a SearchResult itself).
  for (const entry of indexEntries) {
    const table = entry.tabela
    const registroId = entry.registroId
    if (!table || !registroId) continue
    const type = TABLE_TO_ENTITY_TYPE[table] as EntityType | undefined
    if (!type || !allowedTypes.has(type)) continue
    const termTokens = tokenSetForText(entry.termo)
    if (!satisfiesAllSlots([termTokens], slots)) continue

    const model = modelByTableId.get(`${table}\u0000${registroId}`)
    if (!model) continue
    upsertCandidate(candidates, table, type, model, 4, slots.length, ["index"])
  }

  const ordered = [...candidates.values()].sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier
    if (a.score !== b.score) return b.score - a.score
    if (a.coverage !== b.coverage) return b.coverage - a.coverage
    const nameDiff = compareByName(a.model, b.model, slots[0] ?? [])
    if (nameDiff !== 0) return nameDiff
    const tableDiff = TABLE_ORDER.indexOf(a.table) - TABLE_ORDER.indexOf(b.table)
    if (tableDiff !== 0) return tableDiff
    if (a.model.id < b.model.id) return -1
    if (a.model.id > b.model.id) return 1
    return 0
  })

  const filtered = ordered.filter((candidate) => matchesBookFilter(candidate.model, bookIds))
  const total = filtered.length

  const results: SearchResult[] = filtered.slice(offset, offset + limit).map((candidate) => {
    const result = toSearchResult(candidate.model, candidate.table)
    result.matchedBy = CHANNEL_ORDER.filter((channel) => candidate.channels.has(channel))
    return result
  })

  return { query, results, total }
}

/** Table that holds the creatures the creature filters apply to. */
const CREATURE_TABLE = "ameacas"

/**
 * A creature filter with no text: every creature that passes, ordered by ND
 * (ascending), then name, then id. `matchedBy` is `["structured"]` because the
 * match comes from the sheet fields, not from text.
 */
function listCreatures(
  tables: readonly string[],
  keep: (table: string, model: SearchableModel) => boolean,
  bookIds: string[] | undefined,
  limit: number,
  offset: number
): SearchResponse {
  const found: { table: string; model: SearchableModel }[] = []
  for (const table of tables) {
    const ctor = TABLE_TO_MODEL[table]
    if (!ctor) continue
    for (const model of ctor.all()) {
      if (keep(table, model) && matchesBookFilter(model, bookIds)) found.push({ table, model })
    }
  }
  found.sort((a, b) => {
    const ndA = (a.model as unknown as CreatureLike).nd
    const ndB = (b.model as unknown as CreatureLike).nd
    if (ndA !== ndB) return ndA - ndB
    const nameA = normalize(a.model.name)
    const nameB = normalize(b.model.name)
    if (nameA !== nameB) return nameA < nameB ? -1 : 1
    return a.model.id < b.model.id ? -1 : a.model.id > b.model.id ? 1 : 0
  })
  const results = found.slice(offset, offset + limit).map(({ table, model }) => {
    const result = toSearchResult(model, table)
    result.matchedBy = ["structured"]
    return result
  })
  return { query: "", results, total: found.length }
}

/**
 * Looks up a single entity by ID, optionally constrained to a `type`.
 *
 * Deterministic and unranked (SPEC §5.3): the first table in canonical order
 * that contains the ID wins when `type` is omitted. IDs are compared exactly
 * first, then lowercased, then slugified (`"Bola de Fogo"` → `bola_de_fogo`).
 *
 * `matchedBy` is left empty: a lookup is not a match against a query. Sources
 * are resolved through `bookReferences()` (all pages, all books).
 *
 * @throws {RangeError} when `id` is empty/whitespace.
 */
export function getEntity(options: GetEntityOptions): SearchResult | null {
  if (typeof options?.id !== "string" || options.id.trim().length === 0) {
    throw new RangeError("id não pode ser vazio ou conter apenas espaços (getEntity).")
  }

  const rawId = options.id.trim()
  const candidates = [
    rawId,
    rawId.toLowerCase(),
    toIdCandidate(normalize(rawId)),
  ].filter((candidate, index, all) => candidate.length > 0 && all.indexOf(candidate) === index)

  const tables = options.type ? ENTITY_TYPE_TO_TABLES.get(options.type) ?? [] : TABLE_ORDER

  for (const table of tables) {
    const ctor = TABLE_TO_MODEL[table]
    if (!ctor) continue
    for (const candidate of candidates) {
      const model = ctor.find(candidate)
      if (model) return toSearchResult(model, table)
    }
  }

  return null
}
