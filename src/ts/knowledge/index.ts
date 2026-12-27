/**
 * @packageDocumentation
 *
 * Knowledge Engine — types, adapters and the programmatic search API for
 * querying the Tormenta20 base.
 *
 * Etapa 1 delivered the result model and source resolution. Etapa 2 adds
 * Portuguese normalization plus `searchKnowledge` / `getEntity` (lexical
 * ranking, no LLM/embeddings); Etapa 3 adds `searchRules`, Etapa 4 adds
 * `searchEffects` (structured vs. textual effect evidence). `score` is never
 * populated. `interpretQuestion` is the deterministic NL→tool router
 * (`./interpreter.ts`): it turns a raw PT-BR question into the tool call that
 * answers it, still without any model.
 *
 * @example
 * ```ts
 * import { Knowledge } from "biblioteca-de-tanna-toh"
 *
 * Knowledge.searchKnowledge({ query: "intimidacao", types: ["item"] })
 * Knowledge.getEntity({ id: "adaga", type: "arma" })
 * Knowledge.searchEffects({ target: "Intimidação", operation: "bonus" })
 * Knowledge.interpretQuestion("como funciona a penalidade de armadura?")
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
  CharacterClass,
  CharacterProfile,
  Eligibility,
  UnmetRequirement,
  EligibilityResult,
} from "./types.js";

export { evaluateEligibility } from "./eligibility.js";
export { raceGrants, type RaceGrant, type RaceGrantForm } from "./race-grants.js";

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
  tokenizeQuery,
  toIdCandidate,
  STOPWORDS,
} from "./normalize.js";

export { SYNONYMS, SYNONYMS_VERSION, expandToken, expandTokens } from "./synonyms.js";

export {
  queryTokens,
  tokenSetOf,
  tokenSetForText,
  matchedSlotCount,
  satisfiesAllSlots,
  type QueryTokens,
} from "./query.js";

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

export {
  searchEffects,
  type EffectClassification,
  type EffectOperation,
  type EffectEvidence,
  type EffectSearchResult,
  type EffectSearchOptions,
  type EffectSearchResponse,
} from "./effects.js";

export {
  interpretQuestion,
  INTERPRETER_VERSION,
  type InterpretedCall,
  type InterpretedTool,
} from "./interpreter.js";
