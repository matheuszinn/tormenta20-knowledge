import type { SearchResult, EntityType } from "./types.js";
import { toSourceReferences } from "./sources.js";
import type { BookReference } from "../models/concerns/book_referenceable.js";

/**
 * Minimum shape a TS model must expose to be turned into a `SearchResult`.
 *
 * All current TS models with `bookReferences()` (plural) satisfy this.
 * `description` is optional: some models (e.g. `classe`) expose no such getter,
 * and models with a nullable description may return `null`.
 *
 * `toH()` is the model's own plain-object representation. It is optional so
 * structural test doubles still satisfy this interface; when it is absent the
 * curated `SearchResult.fields` block is omitted (never invented).
 */
export interface KnowledgeModelLike {
  readonly id: string;
  readonly name: string;
  readonly description?: string | null;
  bookReferences(): BookReference[];
  toH?(): Record<string, unknown>;
}

/**
 * Maps a TS model table name to its public `EntityType`.
 *
 * One canonical mapping — keep in sync with the `EntityType` union in
 * `./types.ts`. `poderes` collapses every power subtype
 * (`poder_concedido`, `poder_tormenta`, `poder_geral`, …) to `poder`.
 */
export const TABLE_TO_ENTITY_TYPE: Readonly<Record<string, EntityType>> = Object.freeze({
  armas: "arma",
  armaduras: "armadura",
  escudos: "escudo",
  itens: "item",
  melhorias: "melhoria",
  encantamentos: "encantamento",
  materiais_especiais: "material_especial",
  pocoes: "pocao",
  acessorios_magicos: "acessorio_magico",
  magias: "magia",
  poderes: "poder",
  classes: "classe",
  origens: "origem",
  racas: "raca",
  divindades: "divindade",
  condicoes: "condicao",
  regras: "regra",
  pericias: "pericia",
  tabelas: "tabela",
});

/**
 * Tables that are not user-facing entities and must never be adapted into a
 * `SearchResult`.
 *
 * - `indice_remissivo` is metadata (the remissive index itself).
 * - `livros` is the sourcebook registry.
 */
const NON_ENTITY_TABLES: ReadonlySet<string> = new Set(["indice_remissivo", "livros"]);

/**
 * Resolves the public `EntityType` for a table name.
 *
 * @returns The matching `EntityType`, or `null` for metadata tables and
 *   unknown table names.
 */
export function entityTypeFor(tableName: string): EntityType | null {
  if (NON_ENTITY_TABLES.has(tableName)) return null;
  return TABLE_TO_ENTITY_TYPE[tableName] ?? null;
}

// ── Curated structured fields ────────────────────────────────────────────────
//
// Everything a consumer needs that is NOT prose lives in structured columns, and
// the prose-only payload drops it (measurement in `docs/knowledge-query.md`
// §18.4: 6 of 15 natural-language questions were unanswerable even after a
// perfect hit). `SearchResult.fields` carries a **curated** slice of those
// columns — never the whole row — so the default (compact) answer can answer
// "quanto de vida o bárbaro tem?", "quais perícias a druida é obrigada a
// treinar?" and "o que o bárbaro ganha por nível?".
//
// Rules of the block:
//
// 1. **Mirrors the model.** Keys are the TS models' own names (`hit_points`,
//    `attribute_bonuses`, `class_id`, …), the same names `toH()` uses. The data
//    layer is the public API; translating names twice invites divergence.
// 2. **Curated per type.** Only the types below carry `fields`; a type whose
//    structured columns answer no question carries no block at all.
// 3. **Capped.** Every list has a ceiling (constants below). When a list was
//    cut, `fields.truncated` names it — silence would let a consumer claim "the
//    class has only the skills listed here".
// 4. **Absent ≠ empty.** Null scalars and empty lists are omitted rather than
//    serialized as `null`/`[]` (e.g. `costs` is `[]` in every power today).

/** `fields.skills.mandatory` cap (the largest class has 2). */
export const FIELDS_SKILLS_MANDATORY_MAX = 10;

/**
 * `fields.skills.choose_from` cap. Every class fits today (the largest offers
 * 18) — the cap is a ceiling, not a filter, so "which skills can I choose?"
 * is answered in full. A future class beyond it is flagged in
 * `fields.truncated`.
 */
export const FIELDS_SKILLS_CHOOSE_FROM_MAX = 18;

/** `fields.progression` cap — one row per level; every class has exactly 20. */
export const FIELDS_PROGRESSION_MAX = 20;

/**
 * **Compact-payload** cap for `fields.progression`: the first N levels.
 *
 * The library block keeps the whole table ({@link FIELDS_PROGRESSION_MAX});
 * `get_entity` and `verbose: true` return it entire. The compact payload — the
 * default search answer, where several classes can match one query — keeps
 * levels 1–{@link FIELDS_PROGRESSION_COMPACT_MAX}, which is where a class's
 * identity abilities land (from level 5 on, `progression` is mostly the
 * repeating `poder_de_<classe>` choice). Cutting there answers "o que a classe
 * ganha por nível?" without spending ~1 kB per matching class, and the cut is
 * announced in `fields.truncated`, so the consumer knows to ask `get_entity`
 * for levels 6–20.
 */
export const FIELDS_PROGRESSION_COMPACT_MAX = 5;

/**
 * `fields.effects` / `fields.prerequisites` / `fields.costs` cap. Most powers
 * have 1–2 entries; the longest list has 13, which is why the ceiling exists.
 */
export const FIELDS_POWER_LIST_MAX = 6;

/** `fields.data` cap: keys kept per object (`regras.data` is free-form). */
export const FIELDS_RULE_KEYS_MAX = 8;

/** `fields.data` cap: items kept per array. */
export const FIELDS_RULE_ITEMS_MAX = 8;

/** `fields.data` cap: container nesting levels (the deepest real rule uses five). */
export const FIELDS_RULE_DEPTH_MAX = 5;

/** `fields.data` cap: characters per string, including the ellipsis. */
export const FIELDS_RULE_STRING_MAX = 160;

/** The curated block, plus the honest list of fields that were capped. */
export type CuratedFields = Record<string, unknown> & { truncated?: string[] };

/** Result of one extractor: the fields to expose and what had to be cut. */
interface ExtractOutcome {
  fields: Record<string, unknown>;
  truncated: string[];
}

/**
 * Normalises a JSON column to the list shape this block publishes.
 *
 * The power columns are not uniformly arrays in the database: `effects` is an
 * array in 343 rows, a single object in 331 and a short prose pointer
 * (`"ver_texto"`) in 75 — which is why `Poder.effects` is typed `PoderJsonValue`
 * and not `unknown[]`. The payload keeps a list shape anyway, so a consumer
 * never has to branch: an array is used as is, an object becomes a one-item
 * list and a string a one-item list too. Empty values yield no list at all,
 * which omits the key (absent data is never serialized as `[]`).
 */
function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") return value.length > 0 ? [value] : [];
  if (isContainer(value) && Object.keys(value as Record<string, unknown>).length > 0) {
    return [value];
  }
  return [];
}

/** Keeps at most `max` items and reports whether anything was dropped. */
function capList(value: unknown, max: number): { items: unknown[]; dropped: boolean } {
  const items = asList(value);
  return { items: items.slice(0, max), dropped: items.length > max };
}

/** Reads a JSON value as a plain object, tolerating absent/non-object values. */
function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** `true` for arrays and plain objects — the values the depth cap applies to. */
function isContainer(value: unknown): value is object {
  return value !== null && typeof value === "object";
}

/**
 * Drops the keys that carry no data: `undefined`, `null` and empty objects.
 * Empty arrays are kept when the caller asked for them explicitly (an empty
 * `mandatory` list is a fact about the class, not a missing value).
 */
function withData(source: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined || value === null) continue;
    if (isContainer(value) && !Array.isArray(value) && Object.keys(value).length === 0) continue;
    out[key] = value;
  }
  return out;
}

/**
 * Collapses `regras.data` (free-form, up to 7 kB) to the caps above.
 *
 * Objects are cut to {@link FIELDS_RULE_KEYS_MAX} keys, arrays to
 * {@link FIELDS_RULE_ITEMS_MAX} items, strings to
 * {@link FIELDS_RULE_STRING_MAX} characters and container nesting to
 * {@link FIELDS_RULE_DEPTH_MAX} levels; anything deeper is dropped. Every rule
 * in the base fits inside the key/array/depth caps (the deepest uses five
 * levels, the widest array has eight items) — only long strings and the handful
 * of 2–7 kB blobs are actually shortened.
 */
function capRuleValue(value: unknown, depth: number, dropped: { hit: boolean }): unknown {
  if (typeof value === "string") {
    if (value.length <= FIELDS_RULE_STRING_MAX) return value;
    dropped.hit = true;
    return `${value.slice(0, FIELDS_RULE_STRING_MAX - 1).trimEnd()}…`;
  }
  if (!isContainer(value)) return value;
  if (depth >= FIELDS_RULE_DEPTH_MAX) {
    dropped.hit = true;
    return undefined;
  }
  if (Array.isArray(value)) {
    if (value.length > FIELDS_RULE_ITEMS_MAX) dropped.hit = true;
    return value
      .slice(0, FIELDS_RULE_ITEMS_MAX)
      .map((item) => capRuleValue(item, isContainer(item) ? depth + 1 : depth, dropped))
      .filter((item) => item !== undefined);
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length > FIELDS_RULE_KEYS_MAX) dropped.hit = true;
  const out: Record<string, unknown> = {};
  for (const [key, nested] of entries.slice(0, FIELDS_RULE_KEYS_MAX)) {
    const capped = capRuleValue(nested, isContainer(nested) ? depth + 1 : depth, dropped);
    if (capped !== undefined) out[key] = capped;
  }
  return out;
}

/** `classe`: what the class gains per level, HP/MP and skill training. */
function classeFields(row: Record<string, unknown>): ExtractOutcome {
  const skills = asObject(row["skills"]);
  const mandatory = capList(skills["mandatory"], FIELDS_SKILLS_MANDATORY_MAX);
  const chooseFrom = capList(skills["choose_from"], FIELDS_SKILLS_CHOOSE_FROM_MAX);
  const progression = capList(row["progression"], FIELDS_PROGRESSION_MAX);

  const truncated: string[] = [];
  if (mandatory.dropped) truncated.push("skills.mandatory");
  if (chooseFrom.dropped) truncated.push("skills.choose_from");
  if (progression.dropped) truncated.push("progression");

  const fields = withData({
    hit_points: asObject(row["hit_points"]),
    mana_points: asObject(row["mana_points"]),
    skills: withData({
      mandatory: mandatory.items,
      choose_amount: skills["choose_amount"],
      choose_from: chooseFrom.items,
    }),
    progression: progression.items,
  });
  return { fields, truncated };
}

/** `raca`: size, speed, vision and the racial bonuses. */
function racaFields(row: Record<string, unknown>): ExtractOutcome {
  const skillBonuses = capList(row["skill_bonuses"], FIELDS_POWER_LIST_MAX);
  const fields = withData({
    size: row["size"],
    movement: row["movement"],
    vision: row["vision"],
    vision_range: row["vision_range"],
    attribute_bonuses: asObject(row["attribute_bonuses"]),
    // `skill_bonuses` is `[]` in every race today: absent, not `[]`.
    skill_bonuses: skillBonuses.items.length > 0 ? skillBonuses.items : undefined,
  });
  return { fields, truncated: skillBonuses.dropped ? ["skill_bonuses"] : [] };
}

/** `poder`: ownership (class/origin) plus what the power actually does. */
function poderFields(row: Record<string, unknown>): ExtractOutcome {
  const fields: Record<string, unknown> = {};
  const classId = row["class_id"];
  if (typeof classId === "string" && classId.length > 0) fields["class_id"] = classId;
  const originId = row["origin_id"];
  if (typeof originId === "string" && originId.length > 0) fields["origin_id"] = originId;

  const truncated: string[] = [];
  for (const [key, cap] of [
    ["effects", FIELDS_POWER_LIST_MAX],
    ["prerequisites", FIELDS_POWER_LIST_MAX],
    ["costs", FIELDS_POWER_LIST_MAX],
  ] as const) {
    const list = capList(row[key], cap);
    if (list.items.length === 0) continue; // empty lists are omitted, not serialized
    fields[key] = list.items;
    if (list.dropped) truncated.push(key);
  }
  return { fields, truncated };
}

/** `regra`: the free-form structured blob, capped (see {@link capRuleValue}). */
function regraFields(row: Record<string, unknown>): ExtractOutcome {
  const data = asObject(row["data"]);
  if (Object.keys(data).length === 0) return { fields: {}, truncated: [] };
  const dropped = { hit: false };
  const capped = capRuleValue(data, 0, dropped) as Record<string, unknown>;
  return { fields: { data: capped }, truncated: dropped.hit ? ["data"] : [] };
}

/** The curated map: entity type → fields. Types absent here carry no `fields`. */
const CURATED_FIELDS: Readonly<Partial<Record<EntityType, (row: Record<string, unknown>) => ExtractOutcome>>> =
  Object.freeze({
    classe: classeFields,
    raca: racaFields,
    poder: poderFields,
    regra: regraFields,
  });

/**
 * Builds the curated `fields` block for one entity row.
 *
 * @param type - Public entity type (decides which curated set applies).
 * @param row - The model's `toH()` output (not a raw database row).
 * @returns The curated block, or `undefined` when the type has none or the row
 *   carries nothing to expose (fields are never invented).
 */
export function curatedFields(
  type: EntityType,
  row: Record<string, unknown>
): CuratedFields | undefined {
  const extract = CURATED_FIELDS[type];
  if (!extract) return undefined;
  const { fields, truncated } = extract(row);
  if (Object.keys(fields).length === 0) return undefined;
  return truncated.length > 0 ? { ...fields, truncated } : fields;
}

/**
 * Applies the **compact-payload** caps to an already curated `fields` block.
 *
 * Today that is {@link FIELDS_PROGRESSION_COMPACT_MAX} for
 * `fields.progression`: the search payload shows the first levels and names
 * `progression` in `fields.truncated`, while `get_entity` / `verbose: true`
 * keep the full table. Both transports (MCP and REST) call this through the
 * formatter, so they stay identical; a block that already fits is returned
 * untouched (no `truncated` key is invented).
 *
 * @param fields - A block produced by {@link curatedFields}.
 * @returns The block, capped and flagged, or the same object when nothing was cut.
 */
export function compactFields(fields: Record<string, unknown>): Record<string, unknown> {
  const progression = fields["progression"];
  if (!Array.isArray(progression) || progression.length <= FIELDS_PROGRESSION_COMPACT_MAX) {
    return fields;
  }
  const truncated = new Set(Array.isArray(fields["truncated"]) ? fields["truncated"] : []);
  truncated.add("progression");
  return {
    ...fields,
    progression: progression.slice(0, FIELDS_PROGRESSION_COMPACT_MAX),
    truncated: [...truncated],
  };
}

/**
 * Converts a TS model instance into a public `SearchResult`.
 *
 * `matchedBy` is left empty; `score` and `evidence` are unset. Etapa 2 (search)
 * populates these as the query matches the entity.
 *
 * `description` is omitted when `null`/empty (never stored as an empty string).
 * `sources` is always an array — possibly empty if the entity has no index
 * entry.
 *
 * `fields` (curated structured data, see {@link curatedFields}) is added for
 * `classe`, `raca`, `poder` and `regra`; it is omitted for every other type and
 * for models that expose no `toH()`.
 *
 * @throws `TypeError` if the table name maps to no public `EntityType`
 *   (metadata table or unknown table).
 */
export function toSearchResult(model: KnowledgeModelLike, tableName: string): SearchResult {
  const type = entityTypeFor(tableName);
  if (type === null) {
    throw new TypeError(
      `Cannot map table "${tableName}" to an EntityType (metadata or unknown table).`
    );
  }
  const result: SearchResult = {
    id: model.id,
    type,
    name: model.name,
    sources: toSourceReferences(model.bookReferences()),
    matchedBy: [],
  };
  const description = model.description;
  if (typeof description === "string" && description.length > 0) {
    result.description = description;
  }
  if (model.toH && CURATED_FIELDS[type]) {
    const fields = curatedFields(type, model.toH());
    if (fields) result.fields = fields;
  }
  return result;
}
