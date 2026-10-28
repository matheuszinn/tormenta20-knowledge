/**
 * @packageDocumentation
 *
 * Knowledge Engine — types, adapters and the programmatic search API for
 * querying the Tormenta20 base.
 *
 * Etapa 1 delivered the result model and source resolution. Etapa 2 adds
 * Portuguese normalization plus `searchKnowledge` / `getEntity` (lexical
 * ranking, no LLM/embeddings). `score` and `evidence` remain reserved for
 * later Etapas.
 *
 * @example
 * ```ts
 * import { Knowledge } from "tormenta20"
 *
 * Knowledge.searchKnowledge({ query: "intimidacao", types: ["item"] })
 * Knowledge.getEntity({ id: "adaga", type: "arma" })
 * ```
 */
export type {
  EntityType,
  SourceReference,
  MatchChannel,
  SearchResult,
  SearchOptions,
  SearchResponse,
  GetEntityOptions,
} from "./types.js";

export { toSourceReference, toSourceReferences } from "./sources.js";

export {
  entityTypeFor,
  toSearchResult,
  TABLE_TO_ENTITY_TYPE,
  type KnowledgeModelLike,
} from "./entity.js";

export {
  normalize,
  stripAccents,
  tokenize,
  toIdCandidate,
} from "./normalize.js";

export {
  searchKnowledge,
  getEntity,
  DEFAULT_LIMIT,
  MAX_LIMIT,
} from "./search.js";

export {
  searchRules,
  type RuleMatchKind,
  type RuleEntityType,
  type RuleIndexTerm,
  type RuleSearchResult,
  type RuleSearchOptions,
  type RuleSearchResponse,
} from "./rules.js";
