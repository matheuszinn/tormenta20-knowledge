/**
 * Public types for the Knowledge Engine — querying the Tormenta20 base.
 *
 * These mirror SPEC §5.1 but are the authoritative surface for the TypeScript
 * package. A few entity types not present in the SPEC are included here:
 * `pericia`, `tabela` and `acessorio_magico` (each backed by its own table).
 */

/**
 * The kinds of entities the knowledge base can return.
 *
 * `criatura` is any stat block of the `ameacas` table, NPCs included. `npc` stays
 * reserved: the base has no separate NPC table, so it never appears in results.
 *
 * `pericia`, `tabela` and `acessorio_magico` are not enumerated in the SPEC
 * §5.1 union but are real tables in the database with public `EntityType`s.
 */
export type EntityType =
  | "arma"
  | "armadura"
  | "escudo"
  | "municao"
  | "item"
  | "melhoria"
  | "encantamento"
  | "material_especial"
  | "pocao"
  | "acessorio_magico"
  | "magia"
  | "poder"
  | "classe"
  | "origem"
  | "raca"
  | "divindade"
  | "condicao"
  | "regra"
  | "pericia"
  | "tabela"
  | "criatura"
  | "distincao"
  | "classe_variante"
  | "complicacao"
  | "arma_magica_especifica"
  | "armadura_magica_especifica"
  | "esoterico_magico"
  | "item_liturgico"
  | "artefato"
  | "base_tipo"
  | "comodo"
  | "mobilia"
  | "construcao_dominio"
  | "npc"; // reserved — no table; creatures and NPCs alike are `criatura`

/**
 * A single place where an entity appears: a book and page.
 *
 * Provenance rule: a `SourceReference` must come from an existing index entry
 * (`indice_remissivo` joined to `livros`). Pages are never inferred. Every
 * optional field is only present when the source data provides it — do not
 * invent a book name, abbreviation, page or URL.
 */
export interface SourceReference {
  /** `livros.id`, e.g. `"t20_eja"` or `"ameacas_de_arton"`. */
  bookId?: string;
  /** Full book name, e.g. `"Tormenta 20 - Edição Jogo do Ano"`. */
  bookName?: string;
  /** Short book abbreviation, e.g. `"T20 - EJA"`. */
  bookAbbreviation?: string;
  /** Printed page number. */
  page?: number;
  /** Human-readable label, e.g. `"T20 - EJA, p. 56"`. */
  formatted?: string;
  /** Optional canonical link to the source, when one exists. */
  url?: string;
}

/**
 * The channel through which a query matched an entity.
 *
 * - `name` — the display name matched.
 * - `description` — the free-text description matched.
 * - `effect` — a structured effect/modifier field matched.
 * - `index` — the remissive index matched.
 * - `structured` — a structured column/filter matched.
 */
export type MatchChannel = "name" | "description" | "effect" | "index" | "structured";

/**
 * A single entity returned by a knowledge query.
 *
 * - `sources` lists **every** book+page where the entity appears; it is never
 *   inferred and may be empty when the entity has no index entry.
 * - `matchedBy` lists the channels that contributed to the match. Etapa 1
 *   (adapters) always leaves it empty; Etapa 2 (search) populates it.
 * - `score` is an internal ordering signal, **not** a probability of truth.
 *   Do not present it to users as such.
 * - `evidence` carries text snippets justifying each match. Etapa 2 leaves it
 *   unset; Etapa 3 (`searchRules`) is the first API to populate it.
 * - `description` is omitted entirely (not stored as an empty string) when the
 *   entity has no description.
 * - `fields` carries the curated structured data of the entity (see below).
 */
export interface SearchResult {
  id: string;
  type: EntityType;
  name: string;
  description?: string;
  sources: SourceReference[];
  matchedBy: MatchChannel[];
  score?: number;
  evidence?: string[];
  /**
   * Curated structured fields for this entity, so a consumer can answer
   * mechanical questions ("quanto de vida o bárbaro tem?", "o que a classe
   * ganha por nível?") from the default payload instead of the prose alone.
   *
   * **Not a raw database row.** Each entity type exposes a small, fixed slice:
   *
   * | type    | keys |
   * |---------|------|
   * | `classe` | `hit_points`, `mana_points`, `skills` (`mandatory`, `choose_amount`, `choose_from`), `progression` |
   * | `raca`   | `size`, `movement`, `vision`, `vision_range`, `attribute_bonuses`, `skill_bonuses` |
   * | `poder`  | `class_id`, `origin_id`, `effects`, `prerequisites`, `costs` |
   * | `regra`  | `data` |
   *
   * Key names mirror the TypeScript models (`toH()`), not the printed book, so
   * the payload and the library API never diverge. Values are the model's own
   * values — never inferred.
   *
   * Lists are capped (`FIELDS_*_MAX` in `knowledge/entity.ts`; largest caps:
   * 20 progression rows, 18 choosable skills, 6 power effects and 6
   * prerequisites, and rule data cut to 8 keys / 8 items / 5 levels / 160 chars
   * per string). When something was cut, `fields.truncated` names the affected
   * field. Absent data is omitted, never serialized as `null` or `[]`.
   *
   * The **compact** transport payload (the default `search_knowledge` /
   * `search_rules` / `search_effects` answer) trims `progression` to its first
   * 5 levels and says so in `fields.truncated`; `get_entity` and
   * `verbose: true` return all 20. This block always carries the library's full
   * curated set — the compact caps are applied by the formatter.
   *
   * The block is omitted for types that have no curated set.
   */
  fields?: Record<string, unknown>;
}

/** Options for a general knowledge query. Etapa 2 consumes these. */
export interface SearchOptions {
  /**
   * Texto livre. Não pode ser vazio, exceto quando um filtro de criatura
   * (`ndMin`, `ndMax`, `creatureType`, `movement`) é passado: aí `""` lista as
   * criaturas que passam no filtro, por ND e nome.
   */
  query: string;
  types?: EntityType[];
  limit?: number;
  /**
   * Results to skip, for pagination. Default 0. `limit` keeps its 50 cap and
   * `total` counts every match, so a broad query is walked `0, 50, 100, …`.
   */
  offset?: number;
  bookIds?: string[];
  includeIndex?: boolean;
  /** ND mínimo (inclusivo). Restringe a busca a `criatura`. */
  ndMin?: number;
  /** ND máximo (inclusivo). Restringe a busca a `criatura`. */
  ndMax?: number;
  /** Tipo da ficha (`Morto-vivo`, `Construto`, …). Restringe a busca a `criatura`. */
  creatureType?: string;
  /** Modo de deslocamento (`voo`, `natacao`, …). Restringe a busca a `criatura`. */
  movement?: string;
}

/**
 * Response envelope for a general knowledge query.
 *
 * `total` is the number of matches before `limit` is applied (always populated,
 * even for empty results). It is required, matching `RuleSearchResponse` and
 * `EffectSearchResponse`.
 */
export interface SearchResponse {
  query: string;
  results: SearchResult[];
  total: number;
}

/** Options for looking up a single entity by ID. */
export interface GetEntityOptions {
  id: string;
  type?: EntityType;
}

/** One class of a character; `id` as in `classes`/`classes_variantes`. */
export interface CharacterClass {
  id: string;
  nivel: number;
}

/** What is known about a character. Every field is optional. */
export interface CharacterProfile {
  raca?: string;
  divindade?: string;
  /** Character level; when omitted, the sum of `classes[].nivel`. */
  nivel?: number;
  classes?: CharacterClass[];
}

export type Eligibility = "cumpre" | "nao_cumpre" | "nao_classificado";

export interface UnmetRequirement {
  /**
   * The requirement as found in the data (typed object or string). Gates that
   * come from a column are wrapped: `{ racas }`, `{ class_id }`, `{ deities }`,
   * `{ origin_id }`, `{ distincao_id }`.
   */
  requisito: unknown;
  /** `"nao_cumpre"` or `"nao_classificado"`. */
  estado: Exclude<Eligibility, "cumpre">;
  /** Human-readable reason, in Portuguese. */
  motivo: string;
}

export interface EligibilityResult {
  eligibility: Eligibility;
  unmetRequirements: UnmetRequirement[];
}
