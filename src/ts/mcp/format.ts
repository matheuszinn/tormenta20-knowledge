/**
 * Response shaping shared by the four MCP tools (SPEC §7, amendment 4 §3–§4).
 *
 * Every payload returned to a client is built here, field by field — never by
 * spreading a `Knowledge.*` result. Two reasons:
 *
 * 1. **`score` must never leave the library.** It is an internal ordering
 *    signal; a number in the model's context reads as confidence.
 * 2. **The compact envelope is a frozen contract** (Etapa 6 builds fixtures on
 *    top of it). Explicit fields mean a new library field cannot leak into the
 *    AI-facing shape by accident.
 *
 * Truncation is always announced (`sourcesTruncated`, `effectEvidenceTruncated`,
 * `indexTermsTruncated`, `indexOccurrencesTruncated`): silently dropping
 * evidence would let a consumer claim "these are all the sources".
 *
 * The one field passed through verbatim is `result.fields`: the curated
 * structured block. It is already capped by the library
 * (`knowledge/entity.ts`); compact mode applies the extra compact caps
 * (`compactFields`) and flags them inside the block, so both transports answer
 * mechanical questions the same way.
 *
 * This module must not import `@modelcontextprotocol/*` — the tool layer is
 * reusable without the peer installed (amendment 4 §1).
 */

import type {
  EffectEvidence,
  EffectSearchResult,
  RuleIndexTerm,
  SearchResult,
  SourceReference,
  UnmetRequirement,
} from "../knowledge/index.js"
import { compactFields } from "../knowledge/entity.js"

// ── Tool result envelope ──────────────────────────────────────────────────────

/**
 * The result shape the MCP SDK accepts for a tool call, declared locally so
 * the tool layer has no dependency on the peer package.
 */
export interface ToolResult {
  content: Array<{ type: "text"; text: string }>
  isError?: boolean
}

/** Machine-readable error codes carried in {@link toolError}. */
export type ToolErrorCode = "INVALID_INPUT" | "UNKNOWN_TOOL" | "INTERNAL_ERROR"

/** Body of the JSON document put in `content[0].text` for an error result. */
export interface ToolErrorBody {
  error: ToolErrorCode
  message: string
  hint?: string
}

// ── Caps ──────────────────────────────────────────────────────────────────────

/** Compact: maximum description length, in characters, including the ellipsis. */
export const COMPACT_DESCRIPTION_MAX = 200

/** Compact: maximum number of `sources` per result. */
export const COMPACT_SOURCES_MAX = 3

/** Compact: maximum number of `effectEvidence` items per result. */
export const COMPACT_EFFECT_EVIDENCE_MAX = 5

/** Compact: maximum number of `indexTerms` per result and `indexOccurrences` per envelope. */
export const COMPACT_INDEX_MAX = 10

/** Verbose: maximum number of `effectEvidence` items per result (the library cap). */
export const VERBOSE_EFFECT_EVIDENCE_MAX = 10

/** Verbose: maximum number of `indexTerms` per result and `indexOccurrences` per envelope. */
export const VERBOSE_INDEX_MAX = 50

// ── Notes (PT-BR, only where the envelope needs a sentence) ───────────────────

/** Note appended to an empty search envelope. Empty results are data, not failure. */
export const EMPTY_RESULT_NOTE = "Nenhum resultado na base para esta consulta."

/** Note returned by `get_entity` when the id is not in the base. */
export function entityNotFoundNote(id: string): string {
  return `A base não contém a entidade ${JSON.stringify(id)}.`
}

// ── Primitive helpers ─────────────────────────────────────────────────────────

/**
 * Cuts `text` to at most `max` characters, ending with an ellipsis when
 * something was dropped. Never returns more than `max` characters.
 */
export function truncateText(text: string, max: number): string {
  if (text.length <= max) return text
  const head = text.slice(0, max - 1)
  return `${head.trimEnd()}…`
}

/**
 * Copies only the keys whose value is defined, so optional fields are omitted
 * instead of serialized as `null`/`undefined` (the library omits absent data
 * rather than inventing empty values).
 */
function definedOnly<T extends Record<string, unknown>>(source: T): T {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined) out[key] = value
  }
  return out as T
}

// ── Sources ───────────────────────────────────────────────────────────────────

/**
 * Compact source: `{ bookId, page, formatted }`.
 *
 * `bookId` is kept because it feeds the `bookIds` filter; `bookName` and
 * `bookAbbreviation` only appear on `verbose` (the `formatted` label already
 * carries the readable book name).
 */
export interface CompactSource {
  bookId?: string
  page?: number
  formatted?: string
}

/** A shaped source list plus the honest truncation flag. */
export interface ShapedSources {
  sources: Array<CompactSource | SourceReference>
  truncated: boolean
}

/** Shapes the source list, applying the compact cap and flag. */
export function shapeSources(sources: SourceReference[], verbose: boolean): ShapedSources {
  const limit = verbose ? sources.length : COMPACT_SOURCES_MAX
  const visible = sources.slice(0, limit).map((source) =>
    verbose
      ? definedOnly({
          bookId: source.bookId,
          bookName: source.bookName,
          bookAbbreviation: source.bookAbbreviation,
          page: source.page,
          formatted: source.formatted,
          url: source.url,
        })
      : definedOnly({
          bookId: source.bookId,
          page: source.page,
          formatted: source.formatted,
        })
  )
  return { sources: visible, truncated: visible.length < sources.length }
}

// ── Result payloads ───────────────────────────────────────────────────────────

/** A shaped `search_knowledge` result. Key set is frozen (golden test). */
export interface SearchResultPayload {
  id: string
  type: string
  name: string
  description?: string
  sources: Array<CompactSource | SourceReference>
  sourcesTruncated?: boolean
  matchedBy: string[]
  evidence?: string[]
  fields?: Record<string, unknown>
}

/** A shaped `search_rules` result: a search result plus the rule channels. */
export interface RuleResultPayload extends SearchResultPayload {
  matchKind: "content" | "index"
  indexTerms: Array<CompactIndexTerm | RuleIndexTerm>
  indexTermsTruncated?: boolean
}

/** A shaped `search_effects` result: a search result plus the effect proof. */
export interface EffectResultPayload extends SearchResultPayload {
  effectEvidence: Array<CompactEffectEvidence | EffectEvidence>
  effectEvidenceTruncated?: boolean
  situational: boolean | null
  condition?: string
  grantedBy?: EffectSearchResult["grantedBy"]
  eligibility?: EffectSearchResult["eligibility"]
  unmetRequirements?: Array<CompactUnmetRequirement | UnmetRequirement>
}

/** Compact unmet requirement: the raw `requisito` is verbose-only. */
export type CompactUnmetRequirement = Omit<UnmetRequirement, "requisito">

/**
 * Compact index term: enough to locate the page and, via `entityType` +
 * `recordId`, to call `get_entity` without knowing table names.
 */
export interface CompactIndexTerm {
  term: string
  page: number
  bookId?: string
  formatted?: string
  entityType?: string
  recordId?: string
}

/**
 * Compact effect evidence.
 *
 * `classification`, `value`, `operation`, `target` and `text` are contract
 * fields (amendment 4 §4) and are never renamed or dropped. `source` is kept
 * because it is the proof path inside the payload (`itens.effects.bonus_intimidacao`).
 */
export interface CompactEffectEvidence {
  classification: string
  text: string
  source?: string
  value?: number
  operation?: string
  target?: string
}

/** Shapes a base search result, common to all three search tools. */
function shapeBase(result: SearchResult, verbose: boolean): SearchResultPayload {
  const { sources, truncated } = shapeSources(result.sources, verbose)
  const payload: SearchResultPayload = definedOnly({
    id: result.id,
    type: result.type,
    name: result.name,
    description:
      result.description === undefined
        ? undefined
        : verbose
          ? result.description
          : truncateText(result.description, COMPACT_DESCRIPTION_MAX),
    sources,
    sourcesTruncated: truncated ? true : undefined,
    matchedBy: [...result.matchedBy],
    evidence: result.evidence && result.evidence.length > 0 ? [...result.evidence] : undefined,
    // The structured block is **the answer**, so it is present in the compact
    // payload too — but compact mode applies its own caps (`compactFields`,
    // e.g. the first progression levels instead of all 20) and announces them
    // in `fields.truncated`. `verbose` (and therefore `get_entity`) keeps the
    // full curated block. Both live in the library, so MCP and REST agree.
    fields:
      result.fields === undefined ? undefined : verbose ? result.fields : compactFields(result.fields),
  })
  return payload
}

/** Shapes a `searchKnowledge` result. */
export function shapeSearchResult(result: SearchResult, verbose: boolean): SearchResultPayload {
  return shapeBase(result, verbose)
}

/** Shapes one index term (`RuleIndexTerm`) for `search_rules`. */
export function shapeIndexTerm(
  term: RuleIndexTerm,
  verbose: boolean
): CompactIndexTerm | RuleIndexTerm {
  if (verbose) {
    return definedOnly({
      term: term.term,
      page: term.page,
      bookId: term.bookId,
      bookName: term.bookName,
      bookAbbreviation: term.bookAbbreviation,
      formatted: term.formatted,
      url: term.url,
      table: term.table,
      recordId: term.recordId,
      entityType: term.entityType,
    })
  }
  return definedOnly({
    term: term.term,
    page: term.page,
    bookId: term.bookId,
    formatted: term.formatted,
    entityType: term.entityType,
    recordId: term.recordId,
  })
}

/** Shapes a `searchRules` result, including `matchKind` and its index terms. */
export function shapeRuleResult(
  result: SearchResult & { matchKind: "content" | "index"; indexTerms: RuleIndexTerm[] },
  verbose: boolean
): RuleResultPayload {
  const cap = verbose ? VERBOSE_INDEX_MAX : COMPACT_INDEX_MAX
  const terms = result.indexTerms.slice(0, cap).map((term) => shapeIndexTerm(term, verbose))
  return {
    ...shapeBase(result, verbose),
    matchKind: result.matchKind,
    indexTerms: terms,
    ...(result.indexTerms.length > terms.length ? { indexTermsTruncated: true } : {}),
  }
}

/**
 * Shapes one effect-evidence item.
 *
 * Unlike the result payloads, evidence is **identical** in compact and verbose
 * mode: every field is proof (`classification` says how strong, `value` says
 * how much, `source` says where), and the list is short. Only the number of
 * items differs (5 vs. 10).
 */
export function shapeEffectEvidence(evidence: EffectEvidence): CompactEffectEvidence {
  return definedOnly({
    classification: evidence.classification,
    text: evidence.text,
    source: evidence.source,
    value: evidence.value,
    operation: evidence.operation,
    target: evidence.target,
  })
}

/** Shapes a `searchEffects` result, including its evidence block. */
export function shapeEffectResult(
  result: EffectSearchResult,
  verbose: boolean
): EffectResultPayload {
  const cap = verbose ? VERBOSE_EFFECT_EVIDENCE_MAX : COMPACT_EFFECT_EVIDENCE_MAX
  const evidence = result.effectEvidence.slice(0, cap)
  return {
    ...shapeBase(result, verbose),
    effectEvidence: evidence.map((item) => shapeEffectEvidence(item)),
    ...(result.effectEvidence.length > evidence.length ? { effectEvidenceTruncated: true } : {}),
    situational: result.situational,
    ...definedOnly({
      condition: result.condition,
      grantedBy: result.grantedBy,
      eligibility: result.eligibility,
      unmetRequirements: verbose
        ? result.unmetRequirements
        : result.unmetRequirements?.map(({ estado, motivo }) => ({ estado, motivo })),
    }),
  }
}

// ── Envelopes ─────────────────────────────────────────────────────────────────

/** Envelope shared by the three search tools. Key set is frozen (golden test). */
export interface SearchEnvelope<Result> {
  query: string
  total: number
  returned: number
  results: Result[]
  note?: string
}

/** Envelope of `search_rules`, which also reports the remissive-index hits. */
export interface RuleSearchEnvelope<Result> extends SearchEnvelope<Result> {
  indexOccurrences: Array<CompactIndexTerm | RuleIndexTerm>
  indexOccurrencesTruncated: boolean
}

/** Builds the shared envelope, adding the PT-BR note only when empty. */
export function searchEnvelope<Result>(
  query: string,
  total: number,
  results: Result[]
): SearchEnvelope<Result> {
  const envelope: SearchEnvelope<Result> = {
    query,
    total,
    returned: results.length,
    results,
  }
  if (results.length === 0) envelope.note = EMPTY_RESULT_NOTE
  return envelope
}

// ── Errors ────────────────────────────────────────────────────────────────────

/**
 * Builds an `isError` tool result carrying a PT-BR JSON body.
 *
 * Never includes a stack trace: the client (an AI) sees a code, a sentence and
 * an actionable hint; the diagnostic detail stays in the server's stderr.
 */
export function toolError(code: ToolErrorCode, message: string, hint?: string): ToolResult {
  const body: ToolErrorBody = definedOnly({ error: code, message, hint })
  return {
    content: [{ type: "text", text: JSON.stringify(body) }],
    isError: true,
  }
}

/**
 * Converts an unexpected exception into a generic `INTERNAL_ERROR` result and
 * writes the detail to stderr only — never to the model's context.
 */
export function internalError(error: unknown, toolName: string): ToolResult {
  const detail = error instanceof Error ? error.stack ?? error.message : String(error)
  console.error(`[tanna-toh-mcp] erro interno em ${toolName}: ${detail}`)
  return toolError(
    "INTERNAL_ERROR",
    "Erro interno ao consultar a base de conhecimento.",
    "Tente novamente. Se o erro persistir, reinicie o servidor MCP."
  )
}
