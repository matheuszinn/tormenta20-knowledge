/**
 * Programmatic search API for the Knowledge Engine (SPEC §5.2 / §5.3).
 *
 * Etapa 2 scope:
 * - accent/case-insensitive lexical search over the 19 entity tables;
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
import { TABLE_TO_ENTITY_TYPE, toSearchResult, type KnowledgeModelLike } from "./entity.js"
import { normalize, toIdCandidate } from "./normalize.js"
import type {
  EntityType,
  GetEntityOptions,
  MatchChannel,
  SearchOptions,
  SearchResponse,
  SearchResult,
} from "./types.js"

/** Default number of results when `limit` is omitted (SPEC §5.2). */
export const DEFAULT_LIMIT = 10

/** Hard upper bound applied silently to larger limits (SPEC §5.2). */
export const MAX_LIMIT = 50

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
 * One model constructor per public entity table. `TABLE_TO_ENTITY_TYPE` is the
 * source of truth for which tables are allowed; this map must cover it exactly.
 */
const TABLE_TO_MODEL: Readonly<Record<string, SearchableModelCtor>> = Object.freeze({
  armas: Arma as unknown as SearchableModelCtor,
  armaduras: Armadura as unknown as SearchableModelCtor,
  escudos: Escudo as unknown as SearchableModelCtor,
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

/**
 * Structured scalar/list fields used by the `structured` channel: type,
 * category, school, skill lists and similar columns that describe the entity
 * rather than its prose.
 */
const STRUCTURED_KEYS: ReadonlySet<string> = new Set([
  "type",
  "category",
  "categoria",
  "school",
  "subtype",
  "circle",
  "condition_type",
  "atributo",
  "energy",
  "size",
  "vision",
  "damage_type",
  "execution",
  "range",
  "duration",
  "trained_only",
  "armor_penalty",
  "resistance_skill",
  "escudo_only",
  "conta_como_dois",
  "escalates_to",
  "skills",
  "proficiencies",
  "applicable_to",
  "longevidade",
  "devotos",
])

/**
 * Structured mechanical fields used by the `effect` channel. These are JSON
 * blobs exposed by the model getters (`effects`, `efeito`, `benefits`, …).
 */
const EFFECT_KEYS: ReadonlySet<string> = new Set([
  "effects",
  "efeito",
  "properties",
  "enhancements",
  "benefits",
  "uses",
  "abilities",
  "powers",
  "prerequisites",
  "costs",
  "items",
  "deities",
  "data",
  "headers",
  "rows",
  "spellcasting",
  "progression",
  "attribute_bonuses",
  "skill_bonuses",
  "racial_abilities",
  "available_chosen_abilities",
  "beliefs_objectives",
  "granted_powers",
  "devotees",
  "obligations_restrictions",
  "holy_symbol",
  "title",
  "preferred_weapon",
  "target",
  "resistance",
  "extra_costs",
])

/** Order used when emitting `matchedBy` (stable and documented). */
const CHANNEL_ORDER: readonly MatchChannel[] = [
  "name",
  "description",
  "effect",
  "structured",
  "index",
]

interface Candidate {
  table: string
  type: EntityType
  model: SearchableModel
  tier: number
  channels: Set<MatchChannel>
}

interface ModelTexts {
  name: string
  description: string
  structured: string
  effects: string
}

// ── Validation ────────────────────────────────────────────────────────────────

function validateQuery(query: unknown): string {
  if (typeof query !== "string" || query.trim().length === 0) {
    throw new RangeError(
      "query não pode ser vazia ou conter apenas espaços (searchKnowledge)."
    )
  }
  return query
}

function resolveLimit(limit: unknown): number {
  if (limit === undefined) return DEFAULT_LIMIT
  if (typeof limit !== "number" || !Number.isInteger(limit)) {
    throw new RangeError("limit deve ser um número inteiro não negativo.")
  }
  if (limit < 0) {
    throw new RangeError("limit deve ser um número inteiro não negativo.")
  }
  // SPEC §5.2: validate and cap the maximum rather than failing the request.
  return Math.min(limit, MAX_LIMIT)
}

function tablesForTypes(types?: EntityType[]): string[] {
  if (!types || types.length === 0) return [...TABLE_ORDER]
  const wanted = new Set(types)
  return TABLE_ORDER.filter((table) => wanted.has(TABLE_TO_ENTITY_TYPE[table] as EntityType))
}

// ── Text extraction (model layer) ────────────────────────────────────────────

function collectText(value: unknown, out: string[], collectObjectKeys = false): void {
  if (value === null || value === undefined) return
  if (typeof value === "string") {
    out.push(value)
    return
  }
  if (typeof value === "number" || typeof value === "boolean") {
    out.push(String(value))
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectText(item, out, collectObjectKeys)
    return
  }
  if (typeof value === "object") {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      // JSON effect blobs encode meaning in their keys as well as their values
      // (e.g. `{ "bonus_intimidacao": 1 }`), so effect extraction must include
      // object keys. Description/structured extraction does not need them.
      if (collectObjectKeys) out.push(key)
      collectText(nested, out, collectObjectKeys)
    }
  }
}

function collectKeys(
  source: Record<string, unknown>,
  keys: ReadonlySet<string>,
  out: string[],
  collectObjectKeys = false
): void {
  for (const key of keys) {
    if (!(key in source)) continue
    collectText(source[key], out, collectObjectKeys)
  }
}

function textsFor(model: SearchableModel): ModelTexts {
  const plain = model.toH()
  const structuredParts: string[] = []
  const effectParts: string[] = []
  collectKeys(plain, STRUCTURED_KEYS, structuredParts)
  collectKeys(plain, EFFECT_KEYS, effectParts, true)

  const description = typeof model.description === "string" ? model.description : ""

  return {
    name: normalize(model.name),
    description: normalize(description),
    structured: normalize(structuredParts.join(" ")),
    effects: normalize(effectParts.join(" ")),
  }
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
  channels: Iterable<MatchChannel>
): void {
  const key = candidateKey(type, model.id)
  const existing = candidates.get(key)
  if (existing) {
    existing.tier = Math.min(existing.tier, tier)
    for (const channel of channels) existing.channels.add(channel)
    return
  }
  candidates.set(key, { table, type, model, tier, channels: new Set(channels) })
}

function matchesBookFilter(model: SearchableModel, bookIds?: string[]): boolean {
  if (!bookIds || bookIds.length === 0) return true
  const wanted = new Set(bookIds)
  return model.bookReferences().some((ref) => wanted.has(ref.bookId))
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Searches the knowledge base by free-text query.
 *
 * Ranking (deterministic, SPEC §6.4):
 * 1. exact ID match (also accepts a slugified query, e.g. `"Bola de Fogo"` →
 *    `bola_de_fogo`);
 * 2. normalized name whole-string match;
 * 3. normalized name substring;
 * 4. structured field match (type/category/school/skill list/etc.);
 * 5. description substring;
 * 6. effects/structured mechanical fields substring;
 * 7. remissive-index term match.
 *
 * Ties are broken by canonical table order and then by `id`. Results are
 * deduplicated by `(type, id)`; every source from `bookReferences()` is kept.
 *
 * @throws {RangeError} when `query` is empty/whitespace, or when `limit` is
 *   negative or not an integer.
 */
export function searchKnowledge(options: SearchOptions): SearchResponse {
  const query = validateQuery(options?.query)
  const limit = resolveLimit(options?.limit)
  const types = options?.types
  const bookIds = options?.bookIds
  const includeIndex = options?.includeIndex !== false
  const normalizedQuery = normalize(query)

  // Punctuation-only queries normalize to "", which must not match everything.
  if (normalizedQuery.length === 0) {
    return { query, results: [], total: 0 }
  }

  const tables = tablesForTypes(types)
  const allowedTypes = new Set(tables.map((table) => TABLE_TO_ENTITY_TYPE[table] as EntityType))
  const idCandidate = toIdCandidate(normalizedQuery)

  const candidates = new Map<string, Candidate>()
  const modelByTableId = new Map<string, SearchableModel>()

  // 1–6: lexical/structured passes over the model layer.
  for (const table of tables) {
    const ctor = TABLE_TO_MODEL[table]
    if (!ctor) continue
    const type = TABLE_TO_ENTITY_TYPE[table] as EntityType

    for (const model of ctor.all()) {
      modelByTableId.set(`${table}\u0000${model.id}`, model)

      const texts = textsFor(model)
      const idHit = idCandidate.length > 0 && model.id === idCandidate
      const nameHit = texts.name.includes(normalizedQuery)
      const nameExact = texts.name === normalizedQuery
      const structuredHit =
        texts.structured.length > 0 && texts.structured.includes(normalizedQuery)
      const descriptionHit =
        texts.description.length > 0 && texts.description.includes(normalizedQuery)
      const effectHit = texts.effects.length > 0 && texts.effects.includes(normalizedQuery)

      if (!idHit && !nameHit && !structuredHit && !descriptionHit && !effectHit) continue

      const channels: MatchChannel[] = []
      if (nameHit) channels.push("name")
      if (descriptionHit) channels.push("description")
      if (effectHit) channels.push("effect")
      if (structuredHit || idHit) channels.push("structured")

      const tier = idHit ? 0 : nameExact ? 1 : nameHit ? 2 : structuredHit ? 3 : descriptionHit ? 4 : 5

      upsertCandidate(candidates, table, type, model, tier, channels)
    }
  }

  // 7: remissive index as a discovery source (never a SearchResult itself).
  if (includeIndex) {
    for (const entry of IndiceRemissivo.all()) {
      const table = entry.tabela
      const registroId = entry.registroId
      if (!table || !registroId) continue
      const type = TABLE_TO_ENTITY_TYPE[table] as EntityType | undefined
      if (!type || !allowedTypes.has(type)) continue
      if (!normalize(entry.termo).includes(normalizedQuery)) continue

      const model = modelByTableId.get(`${table}\u0000${registroId}`)
      if (!model) continue
      upsertCandidate(candidates, table, type, model, 6, ["index"])
    }
  }

  const ordered = [...candidates.values()].sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier
    const tableDiff = TABLE_ORDER.indexOf(a.table) - TABLE_ORDER.indexOf(b.table)
    if (tableDiff !== 0) return tableDiff
    if (a.model.id < b.model.id) return -1
    if (a.model.id > b.model.id) return 1
    return 0
  })

  const filtered = ordered.filter((candidate) => matchesBookFilter(candidate.model, bookIds))
  const total = filtered.length

  const results: SearchResult[] = filtered.slice(0, limit).map((candidate) => {
    const result = toSearchResult(candidate.model, candidate.table)
    result.matchedBy = CHANNEL_ORDER.filter((channel) => candidate.channels.has(channel))
    return result
  })

  return { query, results, total }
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
