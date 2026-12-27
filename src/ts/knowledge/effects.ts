/**
 * Effect/modifier search for the Knowledge Engine (SPEC §5.4, §9 fixture #5).
 *
 * Answers "which entities grant or modify X, and can the number be proven?".
 * Effect payloads in this database are polymorphic — a column may hold an
 * object, an array, a bare string or a boolean — so every payload is walked
 * into a flat list of `(path, key, value, text)` items and each item is
 * classified on its own:
 *
 * - `structured` — the target and the numeric modifier can both be shown from
 *   the data (exact structural match + numeric value);
 * - `text_match` — the target is mentioned, but the link is not exact (a
 *   qualified key such as `bonus_sobrevivencia_acampar`, a prose sentence, a
 *   multi-target list);
 * - `unclassified` — a possible relation with no trustworthy classification
 *   (hedged data, non-polar fields).
 *
 * `operation` is a **polarity** answer ("does this help or harm the
 * character?"), not "which word appeared in the key": `reducao_*`,
 * `evita_*`, `ignore_*`, `imune*` are benefits (`bonus`), `penalidade_*` and
 * `aumento_penalidade_*` are harms (`penalty`), and `dano`/`outro`/… are
 * `neutral`. See `detectOperation` for the ordered rules.
 *
 * Nothing here is inferred across entities: provenance is the entity itself
 * (`sources` from `bookReferences()`), the payload path (`source`) and the
 * original spelling of the datum (`text`). A value is only ever reported when
 * it was read from a data field — never computed, never guessed from
 * similarity.
 */

import { AcessorioMagico } from "../models/acessorio_magico.js"
import { Arma } from "../models/arma.js"
import { Armadura } from "../models/armadura.js"
import { Classe } from "../models/classe.js"
import { ClasseVariante } from "../models/classe_variante.js"
import { Divindade } from "../models/divindade.js"
import { Condicao } from "../models/condicao.js"
import { Encantamento } from "../models/encantamento.js"
import { Escudo } from "../models/escudo.js"
import { IndiceRemissivo } from "../models/indice_remissivo.js"
import { Item } from "../models/item.js"
import { Magia } from "../models/magia.js"
import { MaterialEspecial } from "../models/material_especial.js"
import { Melhoria } from "../models/melhoria.js"
import { Pericia, type PericiaAtributo } from "../models/pericia.js"
import { Poder } from "../models/poder.js"
import { Raca } from "../models/raca.js"
import { RevisaoBonus } from "../models/revisao_bonus.js"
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
import { TABELAS_COM_EFEITO } from "../registro.js"
import { normalize, stripAccents } from "./normalize.js"
import { queryTokens } from "./query.js"
import { CHANNEL_ORDER, textsFor } from "./text.js"
import { resolveLimit } from "./validation.js"
import { evaluateEligibility } from "./eligibility.js"
import { raceGrants, type RaceGrant } from "./race-grants.js"
import type {
  CharacterProfile,
  Eligibility,
  EntityType,
  MatchChannel,
  SearchResult,
  UnmetRequirement,
} from "./types.js"

// ── Public contract (SPEC §5.4) ──────────────────────────────────────────────

/** How far an evidence item can be proven from the data. */
export type EffectClassification = "structured" | "text_match" | "unclassified"

/**
 * Polarity of an effect for the character.
 *
 * - `bonus` — the entity helps the character (a bonus, or the removal of a
 *   drawback such as `reducao_penalidade_armadura`);
 * - `penalty` — the entity harms the character (a penalty, including
 *   `aumento_penalidade_armadura`);
 * - `neutral` — a modifier that is neither help nor harm (`dano`, `outro`,
 *   `controle`, `condição`, `truque`, `muda`).
 */
export type EffectOperation = "bonus" | "penalty" | "neutral"

/** One item of proof that an entity grants or modifies something. */
export interface EffectEvidence {
  /** Fragment in ORIGINAL spelling (never normalized). */
  text: string
  /** Numeric modifier — present ONLY when extractable from a data field. */
  value?: number
  operation?: EffectOperation
  /** Slug of the resolved target, e.g. `"intimidacao"`. */
  target?: string
  classification: EffectClassification
  /** Where the datum came from, e.g. `"itens.effects.bonus_intimidacao"`. */
  source?: string
}

/** A search result carrying the effect evidence that justified it. */
export interface EffectSearchResult extends SearchResult {
  effectEvidence: EffectEvidence[]
  /**
   * Whether the bonus to the requested target only applies in a certain
   * situation, according to the review in `revisao_bonus`. `null` = not
   * reviewed (or no single skill/attribute requested), never "no".
   */
  situational: boolean | null
  /** When a situational bonus applies, in Portuguese. */
  condition?: string
  /** Races that grant this racial ability; absent on everything else. */
  grantedBy?: RaceGrant[]
  /** Only when `character` is given. */
  eligibility?: Eligibility
  /** Only when `character` is given; empty when `eligibility` is `"cumpre"`. */
  unmetRequirements?: UnmetRequirement[]
}

/** Options for {@link searchEffects}. */
export interface EffectSearchOptions {
  /** Target to look for (`"Intimidação"`, `"Percepção"`, `"Destreza"`, …). */
  target?: string
  /** Polarity filter. `any` (default) does not filter. */
  operation?: "bonus" | "penalty" | "any"
  /** Restrict to these entity types. Default: all in-scope tables. */
  entityTypes?: EntityType[]
  /**
   * Restrict to entities whose `class_id` column equals this id
   * (`"guerreiro"`, `"barbaro"`, …) — the class that owns the power.
   *
   * Only `poderes` carries `class_id`; every table without the column drops
   * out when this filter is given, so the filter is in practice
   * `entityTypes: ["poder"]` + a class. Match is exact on the stored id
   * (trimmed input), and it exists so a broad target (`"ataque"` has more
   * candidates than the 50-result cap) can be narrowed to the class the question
   * names instead of paginated through.
   *
   * See {@link EffectSearchOptions.originId} for the sibling filter.
   */
  classId?: string
  /**
   * Restrict to entities whose `origin_id` column equals this id
   * (`"batedor"`, `"capanga"`, …) — the origin that grants the power.
   *
   * The sibling of `classId`: only `poderes` carries `origin_id`, so every
   * table without the column drops out and the filter is in practice
   * `entityTypes: ["poder"]` + an origin. Match is exact on the stored id
   * (trimmed input), and `classId` + `originId` combine as AND.
   */
  originId?: string
  /** Only items whose numeric value is `>= minValue` (value-less items are dropped). */
  minValue?: number
  /** Only items whose numeric value is `<= maxValue` (value-less items are dropped). */
  maxValue?: number
  /**
   * Number of results to skip, for pagination. Default 0.
   *
   * `limit` keeps its 50-result cap, so a broad target (`"ataque"`) that has
   * more candidates than the cap is walked with `offset: 0, 50, 100, …` instead
   * of being unreachable. `total` always reports the full count, before both
   * `offset` and `limit`.
   */
  offset?: number
  /** Default 10, silently capped at 50. */
  limit?: number
  bookIds?: string[]
  /**
   * Annotates each result with `eligibility`/`unmetRequirements` for this
   * character. Never filters or reorders: `total` and the list are the same
   * with and without it.
   */
  character?: CharacterProfile
}

/**
 * Response envelope for {@link searchEffects}.
 *
 * SPEC §5.4 literally returns `EffectSearchResult[]`; this package returns an
 * envelope so the Etapa 5 MCP handler can see `total` and truncation, exactly
 * like `searchKnowledge` / `searchRules` (SPEC §5 allows adapting the shape).
 */
export interface EffectSearchResponse {
  /** The requested `target` in original spelling; `""` when none was given. */
  query: string
  results: EffectSearchResult[]
  /** Entities after every filter, BEFORE `limit`. */
  total: number
  /** Key attribute of the requested skill; absent when the target is not a skill. */
  keyAttribute?: { target: string; name: string }
}

// ── Scope ────────────────────────────────────────────────────────────────────

/** Minimum shape an effect-bearing model must expose. */
interface EffectModel extends KnowledgeModelLike {
  toH(): Record<string, unknown>
}

interface EffectModelCtor {
  all(): EffectModel[]
}

/**
 * Canonical table order for this API: the registry tables with effect columns
 * (`colunasDeEfeito`), in registry order. Also the deterministic tie-breaker
 * between entities on the same tier.
 */
const TABLE_ORDER: readonly string[] = TABELAS_COM_EFEITO.map((e) => e.tabela)

/**
 * In-scope effect payloads (`colunasDeEfeito` in the table registry), addressed
 * by **model** key (the DB column name),
 * not by the JSON source key (`efeito` in the JSON becomes `effects` in the
 * DB for items/melhorias, and stays `efeito` for encantamentos/acessórios).
 *
 * Out of scope on purpose:
 * - `classes.abilities` / `classes.skills` — flat slug array and skill
 *   *choices*: no modifier value can be proven from either.
 * - `origens.benefits` — always `{ skills: [...], powers: [...] }`, i.e. NAMES
 *   without values.
 * - `pericias.uses` — describes when a skill is used, not a modifier.
 * - `poderes.prerequisites` — requirements, not modifiers.
 * - `ameacas` — stat blocks: absolute totals, not modifiers.
 * - `classes_variantes.diffs` — what the variant swaps, not modifiers.
 * - `pocoes`, `divindades`, `regras`, `tabelas`, `distincoes` — no effect payload.
 */
const SOURCE_COLUMNS: Readonly<Record<string, readonly string[]>> = Object.freeze(
  Object.fromEntries(TABELAS_COM_EFEITO.map((e) => [e.tabela, e.colunasDeEfeito])),
)

/**
 * One model constructor per table with an effect payload; `spec/ts/registro.test.ts`
 * checks it covers exactly the registry tables with `colunasDeEfeito`.
 *
 * @internal Exported only for that spec.
 */
export const TABLE_TO_MODEL: Readonly<Record<string, EffectModelCtor>> = Object.freeze({
  armas: Arma as unknown as EffectModelCtor,
  armaduras: Armadura as unknown as EffectModelCtor,
  escudos: Escudo as unknown as EffectModelCtor,
  itens: Item as unknown as EffectModelCtor,
  melhorias: Melhoria as unknown as EffectModelCtor,
  encantamentos: Encantamento as unknown as EffectModelCtor,
  materiais_especiais: MaterialEspecial as unknown as EffectModelCtor,
  acessorios_magicos: AcessorioMagico as unknown as EffectModelCtor,
  magias: Magia as unknown as EffectModelCtor,
  poderes: Poder as unknown as EffectModelCtor,
  racas: Raca as unknown as EffectModelCtor,
  condicoes: Condicao as unknown as EffectModelCtor,
  complicacoes: Complicacao as unknown as EffectModelCtor,
  armas_magicas_especificas: ArmaMagicaEspecifica as unknown as EffectModelCtor,
  armaduras_magicas_especificas: ArmaduraMagicaEspecifica as unknown as EffectModelCtor,
  esotericos_magicos: EsotericoMagico as unknown as EffectModelCtor,
  itens_liturgicos: ItemLiturgico as unknown as EffectModelCtor,
  artefatos: Artefato as unknown as EffectModelCtor,
  bases_tipos: BaseTipo as unknown as EffectModelCtor,
  comodos: Comodo as unknown as EffectModelCtor,
  mobilias: Mobilia as unknown as EffectModelCtor,
  construcoes_dominio: ConstrucaoDominio as unknown as EffectModelCtor,
})

// ── Vocabulary (built at runtime from `pericias`) ────────────────────────────

/**
 * Attribute/stat aliases, as **equivalence groups**. The data encodes the same
 * target in two spellings: the full Portuguese name (`racas.attribute_bonuses`
 * keys, `bonus_atributo`) and the short form used by `magias.effects[].attribute`
 * (`for`, `des`, `car`, …). Those are the same target and must match each
 * other, so each group lists every spelling of one attribute.
 *
 * The typo `cos` is deliberately NOT included: it is bad data, not an alias.
 */
const ATTRIBUTE_ALIAS_GROUPS: readonly (readonly string[])[] = [
  ["forca", "for"],
  ["destreza", "des"],
  ["constituicao", "con"],
  ["inteligencia", "int"],
  ["sabedoria", "sab"],
  ["carisma", "car"],
  ["pv"],
  ["pm"],
  ["def"],
  ["todos_os_testes"],
]

/**
 * Flat membership set: "is this token a known attribute alias?" (used to
 * resolve targets on both sides of the query).
 */
const ATTRIBUTE_ALIASES: ReadonlySet<string> = new Set(ATTRIBUTE_ALIAS_GROUPS.flat())

/**
 * `alias → every spelling of the same attribute` (each alias maps to its whole
 * group, itself included). Used to compare a requested target against the
 * spelling the data happens to use. Comparison is always **exact token**, never
 * substring: `"int"` matches `"inteligencia"` because they are group members,
 * not because one is contained in the other.
 */
const ATTRIBUTE_EQUIVALENTS: ReadonlyMap<string, ReadonlySet<string>> = (() => {
  const map = new Map<string, Set<string>>()
  for (const group of ATTRIBUTE_ALIAS_GROUPS) {
    for (const alias of group) {
      const equivalents = map.get(alias) ?? new Set<string>()
      for (const member of group) equivalents.add(member)
      map.set(alias, equivalents)
    }
  }
  return map
})()

/** Target vocabulary: skill ids/names (from the DB) + attribute aliases. */
interface Vocabulary {
  skills: ReadonlySet<string>
  aliases: ReadonlySet<string>
}

/**
 * Builds the skill vocabulary from `Pericia.all()` — never a hardcoded list.
 * Ids and display names are both accepted (`"luta"`, `"Luta"`), which also
 * normalizes the accented names (`"Percepção"` → `"percepcao"`).
 */
function loadVocabulary(): Vocabulary {
  const skills = new Set<string>()
  for (const pericia of Pericia.all()) {
    const id = normalizeKey(pericia.id)
    if (id.length > 0) skills.add(id)
    const name = normalizeKey(pericia.name)
    if (name.length > 0) skills.add(name)
  }
  return { skills, aliases: ATTRIBUTE_ALIASES }
}

/**
 * Comparison form that KEEPS underscores (unlike {@link normalize}, which
 * turns them into spaces, and would split `todos_os_testes`).
 */
function normalizeKey(input: string): string {
  return stripAccents(input).toLowerCase().trim().replace(/\s+/g, " ")
}

/** Padded token stream: `"luta_des"` → `" luta des "`. */
function tokenStream(input: string, separator: RegExp = /[^a-z0-9]+/): string {
  const tokens = stripAccents(input)
    .toLowerCase()
    .split(separator)
    .filter((token) => token.length > 0)
  return tokens.length === 0 ? "" : ` ${tokens.join(" ")} `
}

/** `true` when `needle` (already normalized) appears as a whole token run. */
function mentions(text: string, needle: string): boolean {
  if (needle.length === 0) return false
  const haystack = tokenStream(text)
  return haystack.length > 0 && haystack.includes(` ${needle} `)
}

// ── Requested target ─────────────────────────────────────────────────────────

/**
 * The `target` option, prepared for matching.
 *
 * `target` is documented as a target term (`"Intimidação"`), not a question, but
 * a host may still pass a whole sentence. {@link RequestedTarget.all} therefore
 * lists, in this order:
 *
 * 1. the whole target normalized with {@link normalizeKey}, which keeps `_`
 *    (needed for `todos_os_testes`, a real composite target);
 * 2. the target's content tokens (`./query.ts`: stopwords dropped, synonyms
 *    expanded) — `"bônus de ataque"` contributes `bonus` and `ataque`, `"atk"`
 *    contributes `ataque`.
 *
 * An item is relevant when it resolves to — or mentions — ANY of them; the
 * whole target comes first because it is the precise spelling a structural
 * target uses.
 */
interface RequestedTarget {
  readonly all: readonly string[]
}

function buildRequestedTarget(raw: string): RequestedTarget {
  const all: string[] = []
  for (const target of [normalizeKey(raw), ...queryTokens(raw).tokens]) {
    if (target.length > 0 && !all.includes(target)) all.push(target)
  }
  return { all }
}

/**
 * Discards the requested targets that cannot match anything in the scanned
 * data, then reports whether anything is left.
 *
 * This is the `searchEffects` half of the "unknown tokens" rule: a target such
 * as `"xyzzy123"` or a whole conversational sentence contributes tokens that
 * exist nowhere in the payloads, and letting them through would make the OR
 * matching return unrelated entities. Structural targets are kept when they are
 * a known skill/attribute (`todos_os_testes` is a real composite target that
 * appears as a key value, so it is also in `dataTokens`).
 *
 * @returns `undefined` when the call had no target at all (target-less
 *   modifier query), `null` when a target was given but nothing can match it,
 *   and the filtered target otherwise.
 */
function filterRequestedTarget(
  requested: RequestedTarget | undefined,
  dataTokens: ReadonlySet<string>,
  vocabulary: Vocabulary
): RequestedTarget | undefined | null {
  if (requested === undefined) return undefined
  const known = (target: string): boolean =>
    dataTokens.has(target) || vocabulary.skills.has(target) || vocabulary.aliases.has(target)
  const all = requested.all.filter(known)
  if (all.length === 0) return null
  return { all }
}

/**
 * `true` when the item mentions ANY requested target — in its payload path, in
 * its raw text, or through the PT-BR term of its enclosing element's `type`
 * (`attack_improvement` → `ataque`).
 */
function mentionsRequested(item: ExtractedItem, requested: RequestedTarget): boolean {
  for (const target of requested.all) {
    if (mentions(item.path, target)) return true
    if (mentions(item.rawText, target)) return true
    if (item.typeTerms?.includes(target)) return true
  }
  return false
}

/**
 * `true` when both (already normalized) tokens name the same target: either an
 * exact match or two spellings of the same attribute (`"carisma"`/`"car"`).
 *
 * Never a substring match: the equivalence map only contains whole aliases, so
 * `"int"` matches `"inteligencia"` as a group member, while `"intel"` — a mere
 * prefix — matches nothing.
 */
function sameTarget(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return false
  if (a === b) return true
  return ATTRIBUTE_EQUIVALENTS.get(a)?.has(b) ?? false
}

// ── Hedges ───────────────────────────────────────────────────────────────────

/**
 * Words that make polarity/applicability untrustworthy: the data may describe
 * an exception, a condition or a negation. Hedged items are `unclassified` and
 * their numeric value is CLEARED (we must not claim "+N" from a negated rule).
 *
 * `enquanto`/`durante` are NOT hedges: a duration condition does not flip
 * polarity, it only conditions it, and the condition stays visible in `text`.
 */
const HEDGE_PHRASES: readonly string[] = [
  "nao",
  "sem",
  "exceto",
  "salvo",
  "apenas",
  "menos",
  "uma vez",
]

function isHedged(text: string): boolean {
  const stream = tokenStream(text)
  if (stream.length === 0) return false
  return HEDGE_PHRASES.some((phrase) => stream.includes(` ${phrase} `))
}

// ── Item extraction ──────────────────────────────────────────────────────────

/** One leaf of an effect payload, before classification. */
interface ExtractedItem {
  /** Path inside the payload, e.g. `skill_bonus[0].value` or `bonus_intimidacao`. */
  path: string
  /** Last path segment (`value`, `intimidacao`, `amount`, …); `""` for array strings. */
  ownKey: string
  /** Original spelling of the value, rendered for citation (see {@link renderText}). */
  text: string
  /** Raw value string, used for hedge/mention detection (never rendered). */
  rawText: string
  /** Numeric value, only when the data really carries one. */
  value?: number
  /** `true` for JSON booleans — booleans never get an operation. */
  isBoolean: boolean
  /** Polarity implied by the enclosing array element's `type`. */
  elementOperation?: EffectOperation
  /** Target implied by the enclosing array element's `skill`/`attribute`. */
  elementTarget?: string
  /**
   * Every skill the enclosing element names when its `skill` is a list
   * (`{"skill": ["diplomacia", "intimidacao"], "value": 2}` is +2 in both).
   * `elementTarget` is the first; {@link resolveTarget} picks the requested one.
   */
  elementTargets?: readonly string[]
  /**
   * PT-BR terms implied by the enclosing array element's `type` (see
   * {@link EFFECT_TYPE_TERMS}), already normalized tokens.
   */
  typeTerms?: readonly string[]
  /**
   * Value gate implied by the enclosing array element's `type`: `"modifier"`
   * means the numeric `value`/`amount` is a modifier magnitude and may be
   * extracted; `"non_modifier"` means it is a total/CD/target count and must
   * NOT be reported as `+N`. `undefined` = no gate (object payloads and array
   * elements without a `type`).
   */
  valueGate?: "modifier" | "non_modifier"
}

/** Context inherited from the enclosing array element (its `type`/`skill`/`attribute`). */
interface ElementContext {
  operation?: EffectOperation
  target?: string
  targets?: readonly string[]
  typeTerms?: readonly string[]
  valueGate?: "modifier" | "non_modifier"
}

/** Dice tokens (`1d6`, `2d8`, `d20`), including inside compound words like `+2d8`. */
const DICE_TOKEN = /(?:^|[^a-z])d(?:[1-9]|1[0-9]|20)\b|(?:^|[^a-z])dados?\b/
const PER_UNIT = /(por nivel|por uso|por rodada)/

/**
 * Extracts a numeric value from a string ONLY when the string starts with a
 * signed integer and the number is not a roll or a per-unit rate.
 *
 * `"-5 em testes de Inteligência"` → `-5`; `"+10"` → `10`;
 * `"+1d6"`, `"1d6 perfuração"`, `"+1 por nível"`, `"5,1"`, `"pv,pm"` → none.
 */
function valueFromString(raw: string): number | undefined {
  const text = raw.trim()
  if (text.length === 0) return undefined
  const match = /^[+-]?\d+(?=\s|$)/.exec(text)
  if (!match) return undefined
  const normalizedForGuards = stripAccents(text).toLowerCase()
  if (DICE_TOKEN.test(normalizedForGuards)) return undefined
  if (PER_UNIT.test(normalizedForGuards)) return undefined
  const parsed = Number.parseInt(match[0], 10)
  return Number.isFinite(parsed) ? parsed : undefined
}

/**
 * Citations are rendered from the original datum: prose keeps its exact
 * spelling, numeric/boolean leaves are rendered as `key: value` so the
 * citation is readable (`bonus_intimidacao: 1`).
 */
function renderText(ownKey: string, raw: string, isProse: boolean): string {
  if (isProse) return raw
  return ownKey.length > 0 ? `${ownKey}: ${raw}` : raw
}

function pushItem(
  out: ExtractedItem[],
  path: string,
  ownKey: string,
  raw: string,
  value: number | undefined,
  isBoolean: boolean,
  isProse: boolean,
  context: ElementContext | undefined
): void {
  const item: ExtractedItem = {
    path,
    ownKey,
    text: renderText(ownKey, raw, isProse),
    rawText: raw,
    value,
    isBoolean,
  }
  if (context?.operation !== undefined) item.elementOperation = context.operation
  if (context?.target !== undefined) item.elementTarget = context.target
  if (context?.targets !== undefined) item.elementTargets = context.targets
  if (context?.typeTerms !== undefined) item.typeTerms = context.typeTerms
  if (context?.valueGate !== undefined) item.valueGate = context.valueGate
  out.push(item)
}

/**
 * Walks a polymorphic payload into leaf items.
 *
 * - object → one item per `(key, value)`; nested objects/arrays recurse;
 * - array → one item per element key (`[i].k`), strings at `[i]`;
 * - string/number/boolean → a single item.
 *
 * Array elements that are objects also contribute their `type`/`skill`/
 * `attribute` to every sibling leaf through {@link ElementContext}, because
 * `{"skill":"misticismo","value":2}` only means "+2 Misticismo" as a whole.
 */
function collectItems(payload: unknown, vocabulary: Vocabulary): ExtractedItem[] {
  const out: ExtractedItem[] = []
  walkValue(payload, "", "", undefined, vocabulary, out)
  return out
}

function walkValue(
  value: unknown,
  path: string,
  ownKey: string,
  context: ElementContext | undefined,
  vocabulary: Vocabulary,
  out: ExtractedItem[]
): void {
  if (value === null || value === undefined) return

  if (typeof value === "string") {
    pushItem(out, path, ownKey, value, valueFromString(value), false, true, context)
    return
  }
  if (typeof value === "number") {
    const numeric = Number.isFinite(value) ? value : undefined
    pushItem(out, path, ownKey, String(value), numeric, false, false, context)
    return
  }
  if (typeof value === "boolean") {
    pushItem(out, path, ownKey, value ? "true" : "false", undefined, true, false, context)
    return
  }

  if (Array.isArray(value)) {
    value.forEach((element, index) => {
      const elementPath = path.length > 0 ? `${path}[${index}]` : `[${index}]`
      if (element !== null && typeof element === "object" && !Array.isArray(element)) {
        const record = element as Record<string, unknown>
        const merged = mergeContext(context, elementContext(record, vocabulary))
        for (const [key, nested] of Object.entries(record)) {
          walkValue(nested, `${elementPath}.${key}`, key, merged, vocabulary, out)
        }
        return
      }
      walkValue(element, elementPath, "", context, vocabulary, out)
    })
    return
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>
    const own = objectEffectContext(record, ownKey, vocabulary)
    const inner = own ? mergeContext(context, own) : context
    for (const [key, nested] of Object.entries(record)) {
      walkValue(nested, path.length > 0 ? `${path}.${key}` : key, key, inner, vocabulary, out)
    }
  }
}

/**
 * Context of an effect written as an object instead of an array element:
 * `"skill_improvement": {"skill": "intimidacao", "value": 2}` means "+2
 * Intimidação" exactly like `[{"type": "skill_improvement", ...}]`.
 *
 * Only records that name a `skill`/`pericia` AND say they are a modifier — an
 * own `type`, or a key that is a modifier type (`skill_improvement`) or is a
 * bonus/penalty record (`bonus`, `skill_bonus`, `stackable_bonus`, `skill_penalty`) — get
 * one. `resistance: {"skill": "vontade"}` and `teste: {"pericia": …, "cd": 20}`
 * stay key-driven: a saving throw or a CD is not a bonus.
 */
/**
 * Keys that hold a single bonus/penalty record. Deliberately closed:
 * `evita_penalidade: {"pericia": "cura", "penalidade_sem_item": -5}` removes a
 * penalty, and claiming "-5 Cura" from it would invert the rule.
 */
const OBJECT_MODIFIER_KEY = /^(skill_|stackable_)?(bonus|penalty)$/

function objectEffectContext(
  record: Record<string, unknown>,
  ownKey: string,
  vocabulary: Vocabulary
): ElementContext | undefined {
  const skill = record["skill"] ?? record["pericia"]
  if (typeof skill !== "string" && !Array.isArray(skill)) return undefined
  const key = normalizeKey(ownKey)
  const hasType = typeof record["type"] === "string"
  const keyIsModifierType = key.length > 0 && isModifierType(key)
  if (!hasType && !keyIsModifierType && !OBJECT_MODIFIER_KEY.test(key)) return undefined
  // The key stands in for a missing `type` only when it is a known modifier
  // type; otherwise no value gate is set (an unknown type would drop the number).
  return elementContext(hasType || !keyIsModifierType ? record : { ...record, type: ownKey }, vocabulary)
}

function mergeContext(
  outer: ElementContext | undefined,
  inner: ElementContext
): ElementContext | undefined {
  if (!outer) return inner
  return {
    operation: inner.operation ?? outer.operation,
    target: inner.target ?? outer.target,
    targets: inner.target !== undefined ? inner.targets : outer.targets,
    typeTerms: inner.typeTerms ?? outer.typeTerms,
    valueGate: inner.valueGate ?? outer.valueGate,
  }
}

/**
 * English `type` values found in `poderes.effects[]` / `magias.effects[]`
 * mapped to the PT-BR term a player searches for.
 *
 * The data encodes the *kind* of modifier in English (`attack_improvement`,
 * `PV_improvement`, `reduce_PM_cost`, …), so a query for "ataque" would never
 * reach `attack_improvement` by token matching — the word is simply not there.
 * This map is the only translation layer, and it is deliberately small: every
 * key below occurs in the seeded database, and every value is a token the base
 * already uses elsewhere (`ataque`, `defesa`, `dano`, `pericia`, `critico`,
 * `pv`, `pm`, `cd`, `manobra`, `alcance`, `deslocamento`).
 *
 * Rules:
 * - keys are `normalizeKey`d (`PM_improvement` → `pm_improvement`);
 * - unknown types are NOT expanded — a missing entry only means "no synonym",
 *   never a wrong one;
 * - the translation never replaces the evidence text: `type: attack_improvement`
 *   remains exactly as stored, the PT-BR terms only affect *which* entities are
 *   considered relevant.
 */
const EFFECT_TYPE_TERMS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  // ataque
  attack_improvement: Object.freeze(["ataque"]),
  attack_penalty: Object.freeze(["ataque"]),
  attack_test_improvment: Object.freeze(["ataque"]),
  extra_attack: Object.freeze(["ataque"]),
  // defesa
  defense_improvement: Object.freeze(["defesa"]),
  defense_improvment: Object.freeze(["defesa"]),
  defense_penalty: Object.freeze(["defesa"]),
  // dano
  damage_improvement: Object.freeze(["dano"]),
  damage_bonus: Object.freeze(["dano"]),
  damage_bonus_improvement: Object.freeze(["dano"]),
  damage_test_improvment: Object.freeze(["dano"]),
  damage_attr_bonus: Object.freeze(["dano"]),
  damage_reduce: Object.freeze(["dano"]),
  reduce_damage: Object.freeze(["dano"]),
  // perícias
  skill_improvement: Object.freeze(["pericia"]),
  skill_improvment: Object.freeze(["pericia"]),
  skill_test_improvement: Object.freeze(["pericia"]),
  // crítico
  critical_improvement: Object.freeze(["critico"]),
  // pontos de vida / mana
  pv_improvement: Object.freeze(["pv"]),
  pm_improvement: Object.freeze(["pm"]),
  reduce_pm_cost: Object.freeze(["pm", "custo"]),
  pm_cost_reduction: Object.freeze(["pm", "custo"]),
  // classe de dificuldade
  cd_improvement: Object.freeze(["cd"]),
  // manobras
  manouver_improvement: Object.freeze(["manobra"]),
  maneuver_improvment: Object.freeze(["manobra"]),
  manouver_test_improvement: Object.freeze(["manobra"]),
  // alcance / deslocamento
  range_improvement: Object.freeze(["alcance"]),
  displacement_improvement: Object.freeze(["deslocamento"]),
  move_improvement: Object.freeze(["deslocamento"]),
})

/**
 * Typed effects that spell their modifier in PT-BR: `bonus_defesa`,
 * `penalidade_pericia`, `reducao_custo_pm`, `aumento_cd_magia`. The prefix gives
 * the polarity and the rest names what is modified.
 *
 * `bonus_inimigo` is excluded: it is a bonus for the *enemy*. So is anything
 * temporary (`bonus_temporario`): 30 temporary PV is a total, not "+30 PV".
 */
const PREFIXED_MODIFIER_TYPE = /^(bonus|penalidade|reducao|aumento)_(?!inimigo$|temporari)(.+)$/

/** PT-BR terms of an array element's `type`, or `undefined` when unknown. */
function typeTermsFor(type: string): readonly string[] | undefined {
  const key = normalizeKey(type)
  if (key.length === 0) return undefined
  const known = EFFECT_TYPE_TERMS[key]
  if (known) return known
  // `bonus_defesa` / `penalidade_pericia`: the type already names its target in PT-BR.
  const match = PREFIXED_MODIFIER_TYPE.exec(key)
  return match ? match[2]!.split("_") : undefined
}

/**
 * Array-item `type`s whose numeric `value`/`amount` IS a modifier magnitude,
 * so the number may be reported as `+N`. Normalized with {@link normalizeKey}
 * (accents stripped, lowercased), hence `bonus` covers `bônus`,
 * `pm_improvement` covers `PM_improvement`, `cd_improvement` covers
 * `CD_improvement` and `reduce_pm_cost` covers `reduce_PM_cost`. The typo
 * `skill_improvment` exists in the data and is listed on purpose.
 */
const MODIFIER_TYPES: ReadonlySet<string> = new Set([
  // magias
  "bonus",
  "aumenta",
  "penalidade",
  "penalidade_cumulativa",
  "penalidade_culmulative", // spelling listed in the amendment
  "penalidade_culmulativa", // spelling actually found in the DB (`requiem`)
  // poderes
  "damage_improvement",
  "skill_improvement",
  "skill_improvment", // typo found in the data
  "defense_improvement",
  "attack_improvement",
  "critical_improvement",
  "pm_improvement",
  "pv_improvement",
  "cd_improvement",
  "manouver_improvement",
  "range_improvement",
  "displacement_improvement",
  "bonus_improvement",
  "reduce_pm_cost",
  "attack_penalty",
])

/**
 * Array-item `type`s whose numeric field is NOT a modifier magnitude: it is a
 * total (`cura: 200`), an absolute set (`set_carisma: 20`), a CD
 * (`outro` with `attribute: cd`), a number of targets (`amount_targets`) or
 * another non-polar count. Those items keep their evidence but lose `value`.
 *
 * This set is documentation + precedence, not an allow-list: the `type`
 * vocabulary in the data is open-ended (100+ spellings, including typos), so
 * {@link isModifierType} treats anything unrecognised as a NON-modifier too —
 * an unknown type must never become a number.
 */
const NON_MODIFIER_TYPES: ReadonlySet<string> = new Set([
  // magias
  "outro",
  "dano",
  "cura",
  "regenera",
  "set_carisma",
  "controle",
  "condicao",
  "veja_texto",
  "protecao",
  "convoca",
  "bloqueio",
  "agarrar",
  "transfere",
  "terreno",
  "status",
  "posicao",
  "ouro",
  "muda",
  "resistencia",
  // poderes
  "amount_targets",
  "extra_attack",
  "condition",
  "create_item",
  "learn_magic",
  "switch_skill_attr",
  "add_damage_attr",
  "use_damage_attr",
  "extra_action",
  "use_defense_attr",
])

/**
 * Does an array element's `type` allow reporting its numeric field as a
 * modifier magnitude?
 *
 * `acc_*` is an accumulation (`acc_carisma: 4` → "+4 Carisma") and counts as a
 * modifier; `set_*` is an absolute assignment (`set_carisma: 20`) and does not.
 * Everything else is decided by the two vocabularies above, with unknown
 * types falling on the safe side (no value).
 */
function isModifierType(raw: string): boolean {
  const type = normalizeKey(raw)
  if (type.length === 0) return false
  if (type.startsWith("acc_")) return true
  if (type.startsWith("set_")) return false
  if (NON_MODIFIER_TYPES.has(type)) return false
  return MODIFIER_TYPES.has(type) || PREFIXED_MODIFIER_TYPE.test(type)
}

/** Operation implied by an array element's `type` field (rule 5). */
function operationForType(type: string): EffectOperation | undefined {
  // `normalizeKey` strips accents, so `bônus`/`condição` arrive as
  // `bonus`/`condicao` — compare against the stripped forms only.
  const value = normalizeKey(type)
  if (value === "penalidade" || value === "penalty" || value === "attack_penalty") return "penalty"
  if (value === "bonus" || value === "aumenta") return "bonus"
  const prefix = PREFIXED_MODIFIER_TYPE.exec(value)?.[1]
  if (prefix) return prefix === "penalidade" || value.includes("_penalidade") && prefix === "aumento" ? "penalty" : "bonus"
  if (
    value === "dano" ||
    value === "outro" ||
    value === "controle" ||
    value === "condicao" ||
    value === "truque" ||
    value === "muda"
  ) {
    return "neutral"
  }
  return undefined
}

/** Resolves a skill id/name or attribute alias used as a field VALUE. */
function resolveTargetValue(raw: string, vocabulary: Vocabulary): string | undefined {
  const key = normalizeKey(raw)
  if (key.length === 0) return undefined
  if (vocabulary.skills.has(key)) return key
  if (vocabulary.aliases.has(key)) return key
  return undefined
}

/** Target implied by an array element's `skill`/`attribute` fields (rules 3–4). */
function elementContext(
  element: Record<string, unknown>,
  vocabulary: Vocabulary
): ElementContext {
  const context: ElementContext = {}

  const type = element["type"]
  if (typeof type === "string") {
    const operation = operationForType(type)
    if (operation) context.operation = operation
    // The item's `type` governs whether the numeric field is a modifier or a
    // total (SPEC §5.4). Only elements that actually declare a `type` are
    // gated: `armas.properties`/`armaduras.properties` elements and
    // `skill_bonuses` records carry no `type` and stay key-driven.
    if (normalizeKey(type).length > 0) {
      context.valueGate = isModifierType(type) ? "modifier" : "non_modifier"
      const terms = typeTermsFor(type)
      if (terms) context.typeTerms = terms
    }
  }

  const skill = element["skill"] ?? element["pericia"]
  if (typeof skill === "string") {
    const resolved = resolveTargetValue(skill, vocabulary)
    if (resolved) context.target = resolved
  } else if (Array.isArray(skill)) {
    const resolved = skill
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => resolveTargetValue(entry, vocabulary))
      .filter((entry): entry is string => entry !== undefined)
    if (resolved.length > 0) {
      context.target = resolved[0]
      if (resolved.length > 1) context.targets = resolved
    }
  }

  if (context.target === undefined) {
    const attribute = element["attribute"] ?? element["atributo"]
    if (typeof attribute === "string") {
      for (const token of attribute.split(/[,\s]+/)) {
        if (token.length === 0) continue
        const resolved = resolveTargetValue(token, vocabulary)
        if (resolved) {
          context.target = resolved
          break
        }
      }
    }
  }

  return context
}

// ── Operations (polarity) ────────────────────────────────────────────────────

/**
 * Ordered polarity rules, first match wins (see the module docs).
 *
 * `key` is the item's own (last) path segment; `path` is the full payload
 * path. "Starts with" checks use `key` so nested leaves work
 * (`armadura_leve.reducao_dano`).
 */
function detectOperation(item: ExtractedItem): EffectOperation | undefined {
  // A boolean flag never gets a polarity: `true` cannot become "+N".
  if (item.isBoolean) return undefined

  const key = stripAccents(item.ownKey).toLowerCase()
  const path = stripAccents(item.path).toLowerCase()

  // 1. Removing a drawback is a benefit.
  if (/^(reducao_|evita_|ignore_|ignora_|imune|removes_)/.test(key)) return "bonus"
  if (path.includes("damage_reduction")) return "bonus"

  // 2. Increasing something is a benefit — unless the thing increased is a penalty.
  if (key.startsWith("aumento_") || key.startsWith("aumenta")) {
    const remainder = key.replace(/^aumento?_?/, "")
    return /(penalidade|penalty)/.test(remainder) ? "penalty" : "bonus"
  }

  // 3. A penalty is a harm.
  if (path.includes("penalidade_") || path.includes("penalty")) return "penalty"

  // 4. A bonus is a benefit (`bonus_*`, `*_bonus`, bare `bonus`/`bônus`).
  if (path.includes("bonus")) return "bonus"

  // 5. The array element's own `type`.
  if (item.elementOperation) return item.elementOperation

  // 6. Sign of the numeric value.
  if (item.value !== undefined) {
    if (item.value < 0) return "penalty"
    if (item.value > 0) return "bonus"
  }

  // 7. Non-polar field (`vision`, `movement_override`, `trigger`, …).
  return undefined
}

// ── Targets ──────────────────────────────────────────────────────────────────

/** Key prefixes that name a skill: `bonus_<skill>`, `penalidade_<skill>`, … */
const TARGET_PREFIXES: readonly string[] = [
  "bonus_de_",
  "bonus_",
  "penalidade_",
  "resistencia_",
  "aumento_",
]

/**
 * Resolves an item's target using ONLY exact structural rules:
 *
 * 1. `bonus_<skill>` / `penalidade_<skill>` / `resistencia_<skill>` /
 *    `aumento_<skill>` / `bonus_de_<skill>` / `<skill>_bonus`;
 * 2. the item's own key being exactly a skill id/name or an attribute alias
 *    (`skill_bonus.diplomacia`, `bonus_atributo.destreza`,
 *    `attribute_bonuses.sabedoria`);
 * 3. the enclosing array element's `skill` field (exact);
 * 4. the enclosing array element's `attribute` field (comma/space tokens).
 *
 * Anything else yields NO target: `bonus_cura_por_dado` is a healing-dice
 * bonus, not the Cura skill, and is a `text_match` at best.
 *
 * Rules 3–4 are only inherited by modifier-bearing leaves (`value`, `amount`,
 * `bonus`, …). Otherwise every sibling of a `{"skill": …, "value": …}` element
 * would claim the skill — `resistance_requirement: "vontade"` is a saving
 * throw, not a "+10 Vontade".
 */
function resolveTarget(
  item: ExtractedItem,
  vocabulary: Vocabulary,
  inheritsElementTarget: boolean,
  requested?: RequestedTarget
): string | undefined {
  const key = normalizeKey(item.ownKey)

  if (key.length > 0) {
    for (const prefix of TARGET_PREFIXES) {
      if (!key.startsWith(prefix)) continue
      const remainder = key.slice(prefix.length)
      if (vocabulary.skills.has(remainder)) return remainder
    }
    if (key.endsWith("_bonus")) {
      const remainder = key.slice(0, -"_bonus".length)
      if (vocabulary.skills.has(remainder)) return remainder
    }
    if (vocabulary.skills.has(key) || vocabulary.aliases.has(key)) return key
  }

  if (!inheritsElementTarget) return undefined
  // A list of skills (`["diplomacia", "intimidacao"]`) gives the value to each
  // one: report the one the caller asked for, the first otherwise.
  if (requested !== undefined && item.elementTargets !== undefined) {
    for (const target of requested.all) {
      const hit = item.elementTargets.find((candidate) => sameTarget(candidate, target))
      if (hit !== undefined) return hit
    }
  }
  return item.elementTarget
}

// ── Classification ───────────────────────────────────────────────────────────

/** Relevance weight of a classification, best first. */
const CLASSIFICATION_RANK: Readonly<Record<EffectClassification, number>> = Object.freeze({
  structured: 0,
  text_match: 1,
  unclassified: 2,
})

/**
 * Classifies one extracted item.
 *
 * - the enclosing array item's `type` says the number is not a modifier
 *   (`set_carisma`, `cura`, `outro`, unknown types, …) → `unclassified`, NO
 *   value and operation `neutral`: the raw text stays as evidence, but no
 *   `+N` is claimed (SPEC §5.4);
 * - the leaf is a bookkeeping field (price, cost, page, weight, duration, …)
 *   → same gate: the text stays, the number is dropped;
 * - hedge → `unclassified`, value cleared;
 * - exact target + numeric value → `structured`;
 * - exact target, or the requested target mentioned as a whole token run →
 *   `text_match` (the value, when the data had one, is kept);
 * - otherwise `unclassified`.
 */
function classifyItem(
  item: ExtractedItem,
  vocabulary: Vocabulary,
  requested: RequestedTarget | undefined,
  table: string,
  column: string
): EffectEvidence {
  const gatedOut =
    item.valueGate === "non_modifier" ||
    isBookkeepingLeaf(item.path) ||
    (column === "properties" && OBJECT_STAT_KEY.test(item.ownKey))
  const hedged = isHedged(item.rawText)
  const target = resolveTarget(item, vocabulary, isModifierLeaf(item.path, item.value), requested)
  const operation = gatedOut ? "neutral" : detectOperation(item)
  const value = gatedOut || hedged ? undefined : item.value

  let classification: EffectClassification
  if (gatedOut || hedged) {
    classification = "unclassified"
  } else if (target !== undefined && value !== undefined) {
    classification = "structured"
  } else if (target !== undefined || (requested !== undefined && mentionsRequested(item, requested))) {
    classification = "text_match"
  } else {
    classification = "unclassified"
  }

  const evidence: EffectEvidence = {
    text: item.text,
    classification,
    source: sourcePath(table, column, item.path),
  }
  if (value !== undefined) evidence.value = value
  if (operation !== undefined) evidence.operation = operation
  if (target !== undefined) evidence.target = target
  return evidence
}

/**
 * The object's own numbers inside `properties`: a shield's hit points and damage
 * reduction, the CD to escape a net. They describe the object, not a bonus.
 */
const OBJECT_STAT_KEY = /^(pv|rd|cd)$/

function sourcePath(table: string, column: string, path: string): string {
  const base = `${table}.${column}`
  if (path.length === 0) return base
  return path.startsWith("[") ? `${base}${path}` : `${base}.${path}`
}

// ── Modifier heuristic (target-less queries) ─────────────────────────────────

/**
 * "Modifier-ish" key segments, used to decide (a) which leaves inherit their
 * array element's target and (b) what a target-less query may return: such a
 * query must never return every JSON leaf as evidence.
 */
const MODIFIER_SEGMENT =
  /(bonus|bonific|penalidad|penalty|aument|increase|reduc|ignore|ignora|imune|evita|discount|improvement|modifier|^value$|^valor$|^amount$|^base$|^dano$|^damage$|^efeito$|^extra$)/

/**
 * Bookkeeping fields that are numbers but not modifiers: a page number, a
 * price, a PM cost, a weight or a movement rate must never be reported as
 * "+N". Checked against the item's own segment and its parent (so
 * `movement[0].value` is rejected too).
 */
const NON_MODIFIER_SEGMENT =
  /^(pagina|pagina_criatura|page|preco|price|custo|cost|espacos|weight|roll_min|roll_max|circle|nivel|level|movement|duracao|duration|target|id|created_at|updated_at)$/

/**
 * Bookkeeping **prefixes**: the same fields when they carry a qualifier
 * (`custo_adaptacao: 200`, `custo_pm: 2`, `preco_base`, `espaco_ocupado`, …).
 * Anchored at the start of the key, so a real modifier that merely *contains*
 * one of these words keeps its value: `reducao_custo_pm`,
 * `reducao_custo_pm_magia`, `reducao_custo_pm_habilidade` and
 * `reducao_penalidade_armadura` all start with `reducao_` and are untouched.
 *
 * `duracao_`/`duration_` are here because a duration in rounds is a length of
 * time, not a magnitude (`duracao_rodadas: 3` on the poison items). Bare
 * `duracao`/`duration` are in {@link NON_MODIFIER_SEGMENT} ("1 rodada"). No
 * `duracao_*`/`duration_*` key in the data is a genuine modifier (checked: only
 * `duracao_rodadas` and `duration_details` exist).
 */
const NON_MODIFIER_PREFIX =
  /^(custo_|preco_|price_|peso_|weight_|espaco_|pagina_|roll_min_|roll_max_|duracao_|duration_)/

/** Is this path segment bookkeeping (a price, a cost, a page, a weight, …)? */
function isBookkeepingSegment(segment: string): boolean {
  return NON_MODIFIER_SEGMENT.test(segment) || NON_MODIFIER_PREFIX.test(segment)
}

/** Own segment plus the nearest non-index parent segment. */
function segmentContext(path: string): { own: string; parent: string } {
  const segments = path.split(/[.[\]]+/).filter((segment) => segment.length > 0)
  let index = segments.length - 1
  const own = segments[index] ?? ""
  index -= 1
  while (index >= 0 && /^\d+$/.test(segments[index])) index -= 1
  return { own, parent: index >= 0 ? segments[index] : "" }
}

function isModifierLeaf(path: string, value: number | undefined): boolean {
  const { own } = segmentContext(path)
  return value !== undefined || MODIFIER_SEGMENT.test(stripAccents(own).toLowerCase())
}

function isModifierItem(item: ExtractedItem): boolean {
  if (isBookkeepingLeaf(item.path)) return false
  return isModifierLeaf(item.path, item.value)
}

/**
 * Does the item sit on — or directly under — a bookkeeping field (a price, a
 * cost, a page, a weight, a page range, a duration)? Such a leaf may be real
 * data, but its number is never a modifier magnitude: the caller keeps the text
 * and drops the number.
 */
function isBookkeepingLeaf(path: string): boolean {
  const { own, parent } = segmentContext(path)
  return (
    isBookkeepingSegment(stripAccents(own).toLowerCase()) ||
    isBookkeepingSegment(stripAccents(parent).toLowerCase())
  )
}

// ── Prose channel ────────────────────────────────────────────────────────────

/** Splits prose into sentences, preserving the original spelling. */
function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?;:])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0)
}

/**
 * Sentences of `description` that mention any requested target.
 *
 * Prose is discovery, not proof: the evidence is `text_match` (or
 * `unclassified` when the sentence is hedged) and never carries a `target`
 * field — no structural resolution happened.
 */
function collectProseEvidence(
  model: EffectModel,
  table: string,
  requested: RequestedTarget
): EffectEvidence[] {
  const description = typeof model.description === "string" ? model.description : ""
  if (description.length === 0) return []

  const out: EffectEvidence[] = []
  for (const sentence of splitSentences(description)) {
    if (!requested.all.some((target) => mentions(sentence, target))) continue
    const hedged = isHedged(sentence)
    const evidence: EffectEvidence = {
      text: sentence,
      classification: hedged ? "unclassified" : "text_match",
      source: `${table}.description`,
    }
    const value = hedged ? undefined : valueFromString(sentence)
    if (value !== undefined) evidence.value = value
    out.push(evidence)
    if (out.length >= 3) break
  }
  return out
}

/**
 * The entity `name` as effect evidence.
 *
 * The name was previously invisible to `searchEffects`: `target: "valentao"`
 * returned nothing even though the power is literally called "Valentão", because
 * only effect payloads and descriptions were scanned. The name is a whole-token
 * match (`mentions`), keeps its original spelling, and is classified
 * `text_match` — it proves the entity is *about* the target, not a number.
 */
function collectNameEvidence(
  model: EffectModel,
  table: string,
  requested: RequestedTarget
): EffectEvidence[] {
  const name = typeof model.name === "string" ? model.name : ""
  if (name.length === 0) return []
  if (!requested.all.some((target) => mentions(name, target))) return []
  return [
    {
      text: name,
      classification: "text_match",
      source: `${table}.name`,
    },
  ]
}

// ── Candidate assembly ───────────────────────────────────────────────────────

interface Candidate {
  table: string
  model: EffectModel
  effectEvidence: EffectEvidence[]
  bestRank: number
  hasValue: boolean
  bestAbs: number
}

/** Deterministic evidence ordering: classification, then `source`. */
function compareEvidence(a: EffectEvidence, b: EffectEvidence): number {
  const rankDiff = CLASSIFICATION_RANK[a.classification] - CLASSIFICATION_RANK[b.classification]
  if (rankDiff !== 0) return rankDiff
  const aSource = a.source ?? ""
  const bSource = b.source ?? ""
  if (aSource !== bSource) return aSource < bSource ? -1 : 1
  if (a.text === b.text) return 0
  return a.text < b.text ? -1 : 1
}

/** Maximum number of evidence items kept per result. */
const MAX_EFFECT_EVIDENCE = 10

/** Maximum number of `SearchResult.evidence` snippets (same cap as `searchRules`). */
const MAX_RESULT_EVIDENCE = 5

function summarise(evidence: EffectEvidence[]): {
  bestRank: number
  hasValue: boolean
  bestAbs: number
} {
  let bestRank = CLASSIFICATION_RANK.unclassified
  let hasValue = false
  let bestAbs = 0
  for (const item of evidence) {
    const rank = CLASSIFICATION_RANK[item.classification]
    if (rank < bestRank) bestRank = rank
    if (item.value !== undefined) {
      hasValue = true
      const magnitude = Math.abs(item.value)
      if (magnitude > bestAbs) bestAbs = magnitude
    }
  }
  return { bestRank, hasValue, bestAbs }
}

/**
 * Index channel: normalized `termo`s per `(tabela, registro_id)`, built once
 * per call. The remissive index is a discovery hint (SPEC §6.3), never proof,
 * so it only ever contributes a `matchedBy` channel.
 */
type IndexMap = Map<string, string[]>

function buildIndexMap(): IndexMap {
  const map: IndexMap = new Map()
  for (const entry of IndiceRemissivo.all()) {
    const table = entry.tabela
    const recordId = entry.registroId
    if (!table || !recordId) continue
    const key = `${table}\u0000${recordId}`
    const terms = map.get(key) ?? []
    terms.push(normalize(entry.termo))
    map.set(key, terms)
  }
  return map
}

/** Attribute named by `pericias.atributo`. */
const KEY_ATTRIBUTES: Readonly<Record<PericiaAtributo, { target: string; name: string }>> = Object.freeze({
  FOR: { target: "forca", name: "Força" },
  DES: { target: "destreza", name: "Destreza" },
  CON: { target: "constituicao", name: "Constituição" },
  INT: { target: "inteligencia", name: "Inteligência" },
  SAB: { target: "sabedoria", name: "Sabedoria" },
  CAR: { target: "carisma", name: "Carisma" },
})

/**
 * The one skill/attribute slug the request names (`"car"` → `"carisma"`), as
 * used by `revisao_bonus.alvo`. `undefined` when it names none, or more than
 * one: a review cannot then be attributed to a target.
 */
function targetSlug(
  requested: RequestedTarget | undefined,
  vocabulary: Vocabulary
): string | undefined {
  const slugs = new Set<string>()
  for (const target of requested?.all ?? []) {
    const group = ATTRIBUTE_ALIAS_GROUPS.find((aliases) => aliases.includes(target))
    if (group) slugs.add(group[0]!)
    else if (vocabulary.skills.has(target)) slugs.add(target)
  }
  return slugs.size === 1 ? [...slugs][0] : undefined
}

/** What `buildResult` needs to annotate a result, loaded once per call. */
interface Annotations {
  /** `tabela\0registroId` → review of the requested target. */
  reviews: ReadonlyMap<string, RevisaoBonus>
  grants: ReadonlyMap<string, readonly RaceGrant[]>
  character: CharacterProfile | undefined
}

function loadAnnotations(
  slug: string | undefined,
  character: CharacterProfile | undefined
): Annotations {
  const reviews = new Map<string, RevisaoBonus>()
  for (const review of slug === undefined ? [] : RevisaoBonus.forAlvo(slug)) {
    reviews.set(`${review.tabela}\u0000${review.registroId}`, review)
  }
  return { reviews, grants: raceGrants(), character }
}

function annotate(result: EffectSearchResult, candidate: Candidate, annotations: Annotations): void {
  const { table, model } = candidate
  const review = annotations.reviews.get(`${table}\u0000${model.id}`)
  if (review) {
    result.situational = review.situacional
    if (review.condicao !== null) result.condition = review.condicao
  }

  const granted = table === "poderes" ? annotations.grants.get(model.id) : undefined
  if (granted) result.grantedBy = granted.map((grant) => ({ ...grant }))

  if (annotations.character) {
    Object.assign(
      result,
      evaluateEligibility(table, model.toH(), annotations.character, annotations.grants)
    )
  }
}

function buildResult(
  candidate: Candidate,
  requested: RequestedTarget | undefined,
  indexMap: IndexMap | null,
  annotations: Annotations
): EffectSearchResult {
  const base = toSearchResult(candidate.model, candidate.table)
  const channels = new Set<MatchChannel>()

  const hasEffectEvidence = candidate.effectEvidence.some(
    (item) => item.classification === "structured" || item.classification === "text_match"
  )
  const hasProse = candidate.effectEvidence.some(
    (item) => item.source === `${candidate.table}.description`
  )

  if (hasEffectEvidence) channels.add("effect")
  if (hasProse) channels.add("description")

  if (requested !== undefined) {
    const texts = textsFor(candidate.model)
    if (requested.all.some((target) => mentions(texts.name, target))) channels.add("name")
    if (requested.all.some((target) => mentions(texts.structured, target)))
      channels.add("structured")
    const terms = indexMap?.get(`${candidate.table}\u0000${candidate.model.id}`)
    if (terms?.some((term) => requested.all.some((target) => mentions(term, target))))
      channels.add("index")
  }

  const result: EffectSearchResult = {
    ...base,
    matchedBy: CHANNEL_ORDER.filter((channel) => channels.has(channel)),
    effectEvidence: candidate.effectEvidence,
    situational: null,
  }
  annotate(result, candidate, annotations)

  const evidence = candidate.effectEvidence
    .map((item) => item.text)
    .filter((text, position, all) => all.indexOf(text) === position)
    .slice(0, MAX_RESULT_EVIDENCE)
  if (evidence.length > 0) result.evidence = evidence

  return result
}

// ── Validation ───────────────────────────────────────────────────────────────

function validateTarget(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError("target não pode ser vazio ou conter apenas espaços (searchEffects).")
  }
  return value
}

/**
 * Validates an id filter (`classId`, `originId`) that names a real column
 * value (`poderes.class_id`, `poderes.origin_id`).
 *
 * Omitted/`null` = no filter. Unlike `target`, the value is trimmed and
 * compared exactly — an id that does not exist simply yields an empty page,
 * like any other filter that matches nothing.
 *
 * @throws {RangeError} when `value` is not a non-empty string.
 */
function validateIdFilter(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new RangeError(`${name} não pode ser vazio ou conter apenas espaços (searchEffects).`)
  }
  return value.trim()
}

/** Levenshtein distance. */
function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      const substitution = previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
      current.push(Math.min(previous[j]! + 1, current[j - 1]! + 1, substitution))
    }
    previous = current
  }
  return previous[b.length]!
}

/**
 * Validates a character id against the ids that exist, suggesting up to 3
 * close ones: a typo must not read as "the character does not qualify".
 */
function validateCharacterId(value: unknown, name: string, known: readonly string[]): string {
  const id = validateIdFilter(value ?? "", name)!
  if (known.includes(id)) return id
  const maxDistance = Math.max(2, Math.floor(id.length / 3))
  const close = known
    .map((candidate) => ({ candidate, distance: editDistance(id, candidate) }))
    .filter(({ distance }) => distance <= maxDistance)
    .sort((a, b) => a.distance - b.distance || (a.candidate < b.candidate ? -1 : 1))
    .slice(0, 3)
    .map(({ candidate }) => `"${candidate}"`)
  const hint = close.length > 0 ? ` Ids próximos: ${close.join(", ")}.` : ""
  throw new RangeError(`${name} desconhecido: "${id}".${hint} (searchEffects)`)
}

function validateLevel(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 20) {
    throw new RangeError(`${name} deve ser um número inteiro entre 1 e 20 (searchEffects).`)
  }
  return value
}

function validateCharacter(value: CharacterProfile | undefined): CharacterProfile | undefined {
  if (value === undefined || value === null) return undefined
  const { raca, divindade, nivel, classes } = value
  const character: CharacterProfile = {}
  const ids = (models: readonly { id: string }[]): string[] => models.map((model) => model.id)

  if (raca !== undefined) {
    character.raca = validateCharacterId(raca, "character.raca", ids(Raca.all()))
  }
  if (divindade !== undefined) {
    character.divindade = validateCharacterId(divindade, "character.divindade", ids(Divindade.all()))
  }
  if (nivel !== undefined) character.nivel = validateLevel(nivel, "character.nivel")
  if (classes !== undefined) {
    if (!Array.isArray(classes)) {
      throw new RangeError("character.classes deve ser uma lista de { id, nivel } (searchEffects).")
    }
    const known = [...ids(Classe.all()), ...ids(ClasseVariante.all())]
    character.classes = classes.map((entry) => ({
      id: validateCharacterId(entry?.id, "character.classes[].id", known),
      nivel: validateLevel(entry?.nivel, "character.classes[].nivel"),
    }))
  }
  const soma = character.classes?.reduce((total, c) => total + c.nivel, 0) ?? 0
  if (character.nivel !== undefined && character.nivel < soma) {
    throw new RangeError(
      `character.nivel (${character.nivel}) não pode ser menor que a soma de character.classes[].nivel (${soma}) (searchEffects).`
    )
  }
  return character
}

function validateOperation(value: unknown): "bonus" | "penalty" | "any" {
  if (value === undefined) return "any"
  if (value === "bonus" || value === "penalty" || value === "any") return value
  throw new RangeError('operation deve ser "bonus", "penalty" ou "any" (searchEffects).')
}

/**
 * Validates `offset`, the pagination cursor.
 *
 * Defaults to 0. Not capped: an offset beyond `total` simply yields an empty
 * page (like every other list API), and a negative/non-integer value is invalid
 * input rather than a silent 0.
 *
 * @throws {RangeError} when `offset` is negative or not an integer.
 */
function resolveOffset(offset: unknown): number {
  if (offset === undefined) return 0
  if (typeof offset !== "number" || !Number.isInteger(offset)) {
    throw new RangeError("offset deve ser um número inteiro não negativo (searchEffects).")
  }
  if (offset < 0) {
    throw new RangeError("offset deve ser um número inteiro não negativo (searchEffects).")
  }
  return offset
}

function validateBound(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RangeError(`${name} deve ser um número finito (searchEffects).`)
  }
  return value
}

function validateBounds(
  minValue: unknown,
  maxValue: unknown
): { minValue?: number; maxValue?: number } {
  const min = validateBound(minValue, "minValue")
  const max = validateBound(maxValue, "maxValue")
  if (min !== undefined && max !== undefined && min > max) {
    throw new RangeError("minValue não pode ser maior que maxValue (searchEffects).")
  }
  const bounds: { minValue?: number; maxValue?: number } = {}
  if (min !== undefined) bounds.minValue = min
  if (max !== undefined) bounds.maxValue = max
  return bounds
}

function tablesForTypes(types?: EntityType[]): string[] {
  if (!types || types.length === 0) return [...TABLE_ORDER]
  const wanted = new Set(types)
  return TABLE_ORDER.filter((table) => wanted.has(TABLE_TO_ENTITY_TYPE[table] as EntityType))
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Searches entities that grant or modify a target, keeping "proven" and
 * "possible" matches apart.
 *
 * The `target` is matched **by token** (`./query.ts`): the whole normalized
 * target (`todos_os_testes` stays one key) plus its content tokens with
 * synonyms expanded (`atk` → `ataque`, see `./synonyms.ts`). Three channels feed
 * the match:
 *
 * 1. effect payloads — paths, keys, prose values and array-element `type`s.
 *    The English type vocabulary is translated to PT-BR by
 *    {@link EFFECT_TYPE_TERMS}, so `"ataque"` reaches `attack_improvement`;
 * 2. the entity `name` — `"valentao"` finds the power "Valentão" (source
 *    `<table>.name`, classification `text_match`);
 * 3. the entity `description`, sentence by sentence (source `<table>.description`).
 *
 * Targets that cannot match anything in the scanned data are discarded before
 * matching — the vocabulary is collected in the same pass that extracts the
 * payloads (names, descriptions, paths and raw values). A sentence such as
 * `"o que é"` or an unknown word therefore returns nothing instead of dragging
 * unrelated entities in through OR matching; a meaningful-but-unknown word
 * belongs in `./synonyms.ts`.
 *
 * Ordering is deterministic: best classification (`structured` >
 * `text_match` > `unclassified`), entities with a numeric value first, then
 * ABSOLUTE value descending (`|−5|` outranks `|−2|`), then canonical table
 * order, then `id` (raw string comparison — never `localeCompare`).
 *
 * `effectEvidence` lists at most 10 items (structured first, then
 * `text_match`, then `unclassified`; `source` ascending inside a group) and
 * `SearchResult.evidence` mirrors up to 5 of their `text`s, like `searchRules`.
 * Every `text` keeps its ORIGINAL spelling — synonyms and type translations are
 * matching aids only and never rewrite what is cited.
 *
 * `total` counts every match after the filters and BEFORE `offset`/`limit`;
 * `offset` (default 0) paginates through it, `limit` is capped at 50.
 * `score` is never set: it is an internal signal that must not be read as a
 * probability of truth.
 *
 * `classId` filters entities by their `class_id` column (only `poderes` has
 * one), so "qual poder de guerreiro aumenta ataque e dano?" can be narrowed to
 * the owning class instead of walking every `"ataque"` candidate past the
 * 50-result cap. `originId` does the same for `poderes.origin_id`, the origin
 * that grants the power; both may be combined (AND). Without them the behaviour
 * is exactly the one described above.
 *
 * Each result also says which races grant it (`grantedBy`), whether the review
 * marked it situational for the requested skill/attribute (`situational`,
 * `condition`) and, given `character`, whether that character can take it
 * (`eligibility`, `unmetRequirements`). These are annotations: they never
 * change which entities are returned or their order. When the target is a
 * skill, `keyAttribute` names its key attribute.
 *
 * @throws {RangeError} when `character` carries an unknown id or a level that
 *   is not an integer from 1 to 20, when `target` is empty/whitespace, when `classId` or
 *   `originId` is not a non-empty string, when `operation` is not
 *   `bonus`/`penalty`/`any`, when `minValue > maxValue`, when a bound is
 *   not a finite number, when `offset`/`limit` is negative or not an integer.
 */
export function searchEffects(options?: EffectSearchOptions): EffectSearchResponse {
  const rawTarget = validateTarget(options?.target)
  const operation = validateOperation(options?.operation)
  const classId = validateIdFilter(options?.classId, "classId")
  const originId = validateIdFilter(options?.originId, "originId")
  const { minValue, maxValue } = validateBounds(options?.minValue, options?.maxValue)
  const limit = resolveLimit(options?.limit)
  const offset = resolveOffset(options?.offset)
  const character = validateCharacter(options?.character)
  const requested = rawTarget === undefined ? undefined : buildRequestedTarget(rawTarget)
  const bookIds = options?.bookIds
  const tables = tablesForTypes(options?.entityTypes)

  const vocabulary = loadVocabulary()
  const { scanned, dataTokens } = scanEntities(tables, vocabulary, { classId, originId })
  const effectiveRequested = filterRequestedTarget(requested, dataTokens, vocabulary)
  if (effectiveRequested === null) {
    return { query: rawTarget ?? "", results: [], total: 0 }
  }

  const candidates = collectCandidates(
    scanned,
    vocabulary,
    effectiveRequested,
    operation,
    minValue,
    maxValue
  )
  const ordered = candidates.sort(compareCandidates)
  const indexMap = effectiveRequested !== undefined ? buildIndexMap() : null
  const slug = targetSlug(effectiveRequested, vocabulary)
  const annotations = loadAnnotations(slug, character)
  const atributo = slug === undefined ? undefined : Pericia.find(slug)?.atributo
  const skill = atributo ? { keyAttribute: { ...KEY_ATTRIBUTES[atributo] } } : {}

  if (!bookIds || bookIds.length === 0) {
    return {
      query: rawTarget ?? "",
      results: ordered
        .slice(offset, offset + limit)
        .map((candidate) => buildResult(candidate, effectiveRequested, indexMap, annotations)),
      total: ordered.length,
      ...skill,
    }
  }

  const wanted = new Set(bookIds)
  const built = ordered
    .map((candidate) => buildResult(candidate, effectiveRequested, indexMap, annotations))
    .filter((result) =>
      result.sources.some((source) => source.bookId !== undefined && wanted.has(source.bookId))
    )

  return {
    query: rawTarget ?? "",
    results: built.slice(offset, offset + limit),
    total: built.length,
    ...skill,
  }
}

/** One extracted payload item together with the column it came from. */
interface ScannedItem {
  item: ExtractedItem
  /** DB column (the `sourcePath` prefix), e.g. `effects`. */
  column: string
}

/** One entity with its extracted payload items, scanned once per call. */
interface ScannedEffectEntity {
  table: string
  model: EffectModel
  items: ScannedItem[]
}

/** Adds the tokens of `text` (underscore-splitting, like `mentions`) to `out`. */
function addStreamTokens(out: Set<string>, text: string): void {
  if (text.length === 0) return
  for (const token of tokenStream(text).split(" ")) {
    if (token.length > 0) out.add(token)
  }
}

/**
 * Single pass over the in-scope entities.
 *
 * Walks every effect payload once and caches the extracted items, while
 * collecting the **data vocabulary** — every token an item is matched against:
 * the entity `name`, its `description`, each payload `path` and each raw value.
 * `searchEffects` then discards requested tokens absent from that vocabulary, so
 * an unknown word cannot drag unrelated entities in through OR matching.
 *
 * `classId`/`originId` narrow the scan to the entities that carry that
 * `class_id`/`origin_id` (`poderes` is the only table with the columns).
 * Filtering here rather than after classification keeps the data vocabulary
 * consistent with the filtered scope.
 */
function scanEntities(
  tables: readonly string[],
  vocabulary: Vocabulary,
  filters: { classId: string | undefined; originId: string | undefined }
): { scanned: ScannedEffectEntity[]; dataTokens: Set<string> } {
  const scanned: ScannedEffectEntity[] = []
  const dataTokens = new Set<string>()

  for (const table of tables) {
    const ctor = TABLE_TO_MODEL[table]
    if (!ctor) continue
    const columns = SOURCE_COLUMNS[table] ?? []

    for (const model of ctor.all()) {
      const plain = model.toH()
      if (filters.classId !== undefined) {
        const owner = typeof plain["class_id"] === "string" ? plain["class_id"] : null
        if (owner !== filters.classId) continue
      }
      if (filters.originId !== undefined) {
        const origin = typeof plain["origin_id"] === "string" ? plain["origin_id"] : null
        if (origin !== filters.originId) continue
      }
      const items: ScannedItem[] = []

      for (const column of columns) {
        const payload = plain[column]
        if (payload === undefined || payload === null) continue
        // `efeito` and `effects` describe the SAME effect in two shapes: the
        // second is only read when the first is empty, never added to it.
        if (column === "effects" && columns.includes("efeito") && items.length > 0) continue
        for (const item of collectItems(payload, vocabulary)) items.push({ item, column })
      }

      addStreamTokens(dataTokens, model.name)
      if (typeof model.description === "string") addStreamTokens(dataTokens, model.description)
      for (const { item } of items) {
        addStreamTokens(dataTokens, item.path)
        addStreamTokens(dataTokens, item.rawText)
      }

      scanned.push({ table, model, items })
    }
  }

  return { scanned, dataTokens }
}

function collectCandidates(
  scanned: readonly ScannedEffectEntity[],
  vocabulary: Vocabulary,
  requested: RequestedTarget | undefined,
  operation: "bonus" | "penalty" | "any",
  minValue: number | undefined,
  maxValue: number | undefined
): Candidate[] {
  const candidates: Candidate[] = []

  for (const entity of scanned) {
    const { table, model, items } = entity
    const collected: EffectEvidence[] = []

    for (const { item, column } of items) {
      const evidence = classifyItem(item, vocabulary, requested, table, column)
      if (!isRelevant(item, evidence, requested)) continue
      if (!passesFilters(evidence, operation, minValue, maxValue)) continue
      collected.push(evidence)
    }

    if (requested !== undefined) {
      for (const evidence of collectNameEvidence(model, table, requested)) {
        if (!passesFilters(evidence, operation, minValue, maxValue)) continue
        collected.push(evidence)
      }
      for (const evidence of collectProseEvidence(model, table, requested)) {
        if (!passesFilters(evidence, operation, minValue, maxValue)) continue
        collected.push(evidence)
      }
    }

    if (collected.length === 0) continue
    const limited = collected.sort(compareEvidence).slice(0, MAX_EFFECT_EVIDENCE)
    candidates.push({
      table,
      model,
      effectEvidence: limited,
      ...summarise(limited),
    })
  }

  return candidates
}

/**
 * Keeps only the evidence relevant to the query.
 *
 * With a target, an item must resolve to one of the requested targets (exactly,
 * or through an attribute-alias group: `"Carisma"` ⇄ `"car"`) or mention one of
 * them as a whole token run — in its path, its raw text or its element's
 * translated `type`. Without a target there is nothing to match, so the item
 * must carry a modifier (a numeric value or a modifier-ish key) — otherwise
 * every JSON leaf would become evidence.
 */
function isRelevant(
  item: ExtractedItem,
  evidence: EffectEvidence,
  requested: RequestedTarget | undefined
): boolean {
  if (requested === undefined) return isModifierItem(item)
  if (requested.all.some((target) => sameTarget(evidence.target, target))) return true
  return mentionsRequested(item, requested)
}

/**
 * Applies the `operation`/`minValue`/`maxValue` filters item by item.
 *
 * An item with NO resolved operation is dropped when a specific operation is
 * requested (we cannot claim it is a bonus). An item with NO numeric value is
 * dropped when a bound is given (we must not claim "+N" we cannot prove).
 */
function passesFilters(
  evidence: EffectEvidence,
  operation: "bonus" | "penalty" | "any",
  minValue: number | undefined,
  maxValue: number | undefined
): boolean {
  if (operation !== "any" && evidence.operation !== operation) return false
  if (minValue !== undefined || maxValue !== undefined) {
    if (evidence.value === undefined) return false
    if (minValue !== undefined && evidence.value < minValue) return false
    if (maxValue !== undefined && evidence.value > maxValue) return false
  }
  return true
}

/** Deterministic result ordering (magnitude of the largest proven value). */
function compareCandidates(a: Candidate, b: Candidate): number {
  if (a.bestRank !== b.bestRank) return a.bestRank - b.bestRank
  if (a.hasValue !== b.hasValue) return a.hasValue ? -1 : 1
  if (a.bestAbs !== b.bestAbs) return b.bestAbs - a.bestAbs
  const tableDiff = TABLE_ORDER.indexOf(a.table) - TABLE_ORDER.indexOf(b.table)
  if (tableDiff !== 0) return tableDiff
  if (a.model.id < b.model.id) return -1
  if (a.model.id > b.model.id) return 1
  return 0
}
