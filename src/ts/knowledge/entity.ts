import type { SearchResult, EntityType } from "./types.js";
import { sourcesOf } from "./sources.js";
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
  /** `livro_id` column — the book of record when the index has no entry. */
  readonly livroId?: string;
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
  ameacas: "criatura",
  distincoes: "distincao",
  classes_variantes: "classe_variante",
  complicacoes: "complicacao",
  armas_magicas_especificas: "arma_magica_especifica",
  armaduras_magicas_especificas: "armadura_magica_especifica",
  esotericos_magicos: "esoterico_magico",
  itens_liturgicos: "item_liturgico",
  artefatos: "artefato",
  bases_tipos: "base_tipo",
  comodos: "comodo",
  mobilias: "mobilia",
  construcoes_dominio: "construcao_dominio",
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
// 2. **Curated per type.** Every user-facing type except `tabela` carries a
//    block; `tabela` is a generic `headers`/`rows` grid whose row-level shape is
//    not modelled, so it has no curated fields today.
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
 * `fields.effects` / `fields.prerequisites` / `fields.costs` cap (poder) and
 * `fields.effects` cap (condicao, magia). Most powers have 1–2 entries; the
 * longest list has 13, which is why the ceiling exists. The same ceiling is
 * reused for the other mechanical lists (conditions top out at 4, spells at 5)
 * so the block stays one shape across entity types.
 */
export const FIELDS_POWER_LIST_MAX = 6;

/**
 * `fields.properties` cap (`arma`, `armadura`, `escudo`).
 *
 * The descriptors answer "what does this equipment do?" (`arremessavel`,
 * `sem_destreza_defesa`, `reducao_deslocamento`); the largest list in the base
 * has 4 entries. It is a ceiling, not a filter — a future item beyond it is
 * announced in `fields.truncated`.
 */
export const FIELDS_PROPERTIES_MAX = 4;

/**
 * `fields.enhancements` cap (`magia`).
 *
 * The longest spell has 13 aprimoramentos (`conjurar_monstro`, ~2.4 kB); the
 * block publishes the first 6 and names the cut. Six answers "what can I spend
 * extra PM on?" for almost every spell without carrying the whole list.
 */
export const FIELDS_MAGIA_ENHANCEMENTS_MAX = 6;

/**
 * **Compact-payload** cap for `fields.enhancements` (first 1).
 *
 * The default search answer returns the spell, not its whole upgrade tree: the
 * first aprimoramento is the canonical one (`+2d6` on Bola de Fogo) and costs
 * ~0.2 kB instead of ~0.6 kB. The cut is announced, so `get_entity` is the
 * documented next step for "quais são todos os aprimoramentos?".
 */
export const FIELDS_MAGIA_ENHANCEMENTS_COMPACT_MAX = 1;

/**
 * `fields.uses` cap (`pericia`).
 *
 * Every use carries a prose description; the largest skill has 6 uses (~2.8 kB
 * before the string cap). Six is the full list today — a ceiling, never a
 * silent filter.
 */
export const FIELDS_PERICIA_USES_MAX = 6;

/**
 * **Compact-payload** cap for `fields.uses` (first 3).
 *
 * A search for a skill usually returns several skills at once
 * (`"intimidação" limit 5`); three use descriptions answer "what can I do with
 * this?" without spending ~1 kB per hit. The cut is announced.
 */
export const FIELDS_PERICIA_USES_COMPACT_MAX = 3;

/**
 * `fields.applicable_to` cap (`melhoria`, `material_especial`).
 *
 * The longest material can be applied to 5 equipment kinds; the limit is a
 * ceiling so an unexpected growth is flagged instead of shipped.
 */
export const FIELDS_APPLICABLE_TO_MAX = 8;

/**
 * `fields.granted_powers` cap (`divindade`).
 *
 * A deity grants at most 4 powers today; the ceiling exists because the list
 * grows with the pantheon's content, not with this block's budget.
 */
export const FIELDS_GRANTED_POWERS_MAX = 8;

/**
 * **Compact-payload** cap for `fields.obligations_restrictions` (`divindade`):
 * characters kept, including the ellipsis.
 *
 * The obligation is a prose paragraph (up to 691 characters). A search hit
 * needs the gist — "não pode mentir" — not the full oath; `get_entity` returns
 * the prose entire. The cut is announced inside `fields.truncated`.
 */
export const FIELDS_DIVINDADE_OBLIGATIONS_COMPACT_MAX = 100;

/** `fields.items` cap (`origem`): the largest starting kit has 4 entries. */
export const FIELDS_ORIGEM_ITEMS_MAX = 4;

/** `fields.data` cap: keys kept per object (`regras.data` is free-form). */
export const FIELDS_RULE_KEYS_MAX = 8;

/** `fields.data` cap: items kept per array. */
export const FIELDS_RULE_ITEMS_MAX = 8;

/** Free-form blob cap: container nesting levels (the deepest real rule uses five). */
export const FIELDS_RULE_DEPTH_MAX = 5;

/** Free-form blob cap: characters per string, including the ellipsis. */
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
 * Returns a non-empty string, or `undefined` so {@link withData} omits it.
 *
 * The models coerce absent text to `""` in a few places (`aprimoramento`,
 * `escalates_to`), and an empty string is absence — never serialized.
 */
function text(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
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

/**
 * Caps a free-form blob (object, array of descriptors, or prose string) with
 * {@link capRuleValue}, plus an extra item ceiling for arrays.
 *
 * `maxItems` applies to the top-level array only; nested lists stay under the
 * generic {@link FIELDS_RULE_ITEMS_MAX}. Empty values yield `undefined` so the
 * key is omitted (absence is never serialized as `{}`/`[]`), and any cut sets
 * `dropped` so the caller can announce it in `fields.truncated`.
 */
function capBlob(value: unknown, maxItems: number): { value: unknown; dropped: boolean } {
  if (Array.isArray(value)) {
    const list = capList(value, maxItems);
    if (list.items.length === 0) return { value: undefined, dropped: list.dropped };
    const dropped = { hit: list.dropped };
    const items = list.items
      .map((item) => capRuleValue(item, 0, dropped))
      .filter((item) => item !== undefined);
    return { value: items.length > 0 ? items : undefined, dropped: dropped.hit };
  }
  if (isContainer(value)) {
    if (Object.keys(value as Record<string, unknown>).length === 0) {
      return { value: undefined, dropped: false };
    }
    const dropped = { hit: false };
    return { value: capRuleValue(value, 0, dropped), dropped: dropped.hit };
  }
  if (typeof value === "string" && value.length > 0) {
    const dropped = { hit: false };
    return { value: capRuleValue(value, 0, dropped), dropped: dropped.hit };
  }
  return { value: undefined, dropped: false };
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
  const distincaoId = row["distincao_id"];
  if (typeof distincaoId === "string" && distincaoId.length > 0) {
    fields["distincao_id"] = distincaoId;
  }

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

/**
 * `arma`: the mechanical block that answers "how much damage / what price /
 * does it have a range?" — the data the payload used to drop.
 */
function armaFields(row: Record<string, unknown>): ExtractOutcome {
  const properties = capBlob(row["properties"], FIELDS_PROPERTIES_MAX);
  const fields = withData({
    category: row["category"],
    damage: row["damage"],
    damage_type: row["damage_type"],
    critical: row["critical"],
    range: row["range"],
    weight: row["weight"],
    price: row["price"],
    properties: properties.value,
  });
  return { fields, truncated: properties.dropped ? ["properties"] : [] };
}

/** `armadura`: defense bonus and armor penalty — the measured gap of §18.4. */
function armaduraFields(row: Record<string, unknown>): ExtractOutcome {
  const properties = capBlob(row["properties"], FIELDS_PROPERTIES_MAX);
  const fields = withData({
    category: row["category"],
    defense_bonus: row["defense_bonus"],
    armor_penalty: row["armor_penalty"],
    weight: row["weight"],
    price: row["price"],
    properties: properties.value,
  });
  return { fields, truncated: properties.dropped ? ["properties"] : [] };
}

/** `escudo`: same mechanics as armor, without a `category` column. */
function escudoFields(row: Record<string, unknown>): ExtractOutcome {
  const properties = capBlob(row["properties"], FIELDS_PROPERTIES_MAX);
  const fields = withData({
    defense_bonus: row["defense_bonus"],
    armor_penalty: row["armor_penalty"],
    weight: row["weight"],
    price: row["price"],
    properties: properties.value,
  });
  return { fields, truncated: properties.dropped ? ["properties"] : [] };
}

/** `item`: what the general item costs, weighs and does. */
function itemFields(row: Record<string, unknown>): ExtractOutcome {
  const effects = capBlob(row["effects"], FIELDS_RULE_ITEMS_MAX);
  const fields = withData({
    category: row["category"],
    price: row["price"],
    weight: row["weight"],
    effects: effects.value,
  });
  return { fields, truncated: effects.dropped ? ["effects"] : [] };
}

/** `pocao`: PM cost, loot tier, price and roll range (how to find it). */
function pocaoFields(row: Record<string, unknown>): ExtractOutcome {
  const fields = withData({
    pm_cost: row["pm_cost"],
    categoria: row["categoria"],
    preco: row["preco"],
    roll_min: row["roll_min"],
    roll_max: row["roll_max"],
    aprimoramento: text(row["aprimoramento"]),
  });
  return { fields, truncated: [] };
}

/**
 * The mechanical effect of `melhorias`/`encantamentos`/`acessorios_magicos`.
 *
 * Those tables carry two columns: `efeito` (this project's keyed object) and
 * `effects` (the typed list that comes from upstream). `efeito` wins when it has
 * content; otherwise the typed list is published, always under the key `efeito`.
 */
function effectBlob(row: Record<string, unknown>): { value: unknown; dropped: boolean } {
  const own = capBlob(row["efeito"], FIELDS_RULE_ITEMS_MAX);
  return own.value !== undefined ? own : capBlob(row["effects"], FIELDS_RULE_ITEMS_MAX);
}

/** `acessorio_magico`: tier, price, loot roll and the mechanical effect. */
function acessorioMagicoFields(row: Record<string, unknown>): ExtractOutcome {
  const efeito = effectBlob(row);
  const fields = withData({
    categoria: row["categoria"],
    preco: row["preco"],
    roll_min: row["roll_min"],
    roll_max: row["roll_max"],
    efeito: efeito.value,
  });
  return { fields, truncated: efeito.dropped ? ["efeito"] : [] };
}

/** `encantamento`: where it applies, slot cost, prerequisites and effect. */
function encantamentoFields(row: Record<string, unknown>): ExtractOutcome {
  const prerequisitos = capList(row["prerequisitos"], FIELDS_POWER_LIST_MAX);
  const efeito = effectBlob(row);
  const fields = withData({
    categoria: row["categoria"],
    escudo_only: row["escudo_only"],
    conta_como_dois: row["conta_como_dois"],
    prerequisitos: prerequisitos.items.length > 0 ? prerequisitos.items : undefined,
    efeito: efeito.value,
  });
  const truncated: string[] = [];
  if (prerequisitos.dropped) truncated.push("prerequisitos");
  if (efeito.dropped) truncated.push("efeito");
  return { fields, truncated };
}

/** `melhoria`: where it fits, its price and its mechanical effect. */
function melhoriaFields(row: Record<string, unknown>): ExtractOutcome {
  const applicableTo = capList(row["applicable_to"], FIELDS_APPLICABLE_TO_MAX);
  const efeito = effectBlob(row);
  const fields = withData({
    applicable_to: applicableTo.items.length > 0 ? applicableTo.items : undefined,
    price: row["price"],
    efeito: efeito.value,
  });
  const truncated: string[] = [];
  if (applicableTo.dropped) truncated.push("applicable_to");
  if (efeito.dropped) truncated.push("efeito");
  return { fields, truncated };
}

/** `material_especial`: which equipment it fits and how it changes the price. */
function materialEspecialFields(row: Record<string, unknown>): ExtractOutcome {
  const applicableTo = capList(row["applicable_to"], FIELDS_APPLICABLE_TO_MAX);
  const priceModifier = capBlob(row["price_modifier"], FIELDS_RULE_ITEMS_MAX);
  const fields = withData({
    applicable_to: applicableTo.items.length > 0 ? applicableTo.items : undefined,
    price_modifier: priceModifier.value,
  });
  const truncated: string[] = [];
  if (applicableTo.dropped) truncated.push("applicable_to");
  if (priceModifier.dropped) truncated.push("price_modifier");
  return { fields, truncated };
}

/** `pericia`: attribute, training/armor/saving-throw flags and use cases. */
function periciaFields(row: Record<string, unknown>): ExtractOutcome {
  const uses = capBlob(row["uses"], FIELDS_PERICIA_USES_MAX);
  const fields = withData({
    atributo: row["atributo"],
    trained_only: row["trained_only"],
    armor_penalty: row["armor_penalty"],
    resistance_skill: row["resistance_skill"],
    uses: uses.value,
  });
  return { fields, truncated: uses.dropped ? ["uses"] : [] };
}

/** `condicao`: the condition family, its mechanical effects and escalation. */
function condicaoFields(row: Record<string, unknown>): ExtractOutcome {
  const effects = capBlob(row["effects"], FIELDS_POWER_LIST_MAX);
  const fields = withData({
    condition_type: row["condition_type"],
    effects: effects.value,
    escalates_to: text(row["escalates_to"]),
  });
  return { fields, truncated: effects.dropped ? ["effects"] : [] };
}

/**
 * `magia`: circle, school, casting time, range/duration, target and the
 * aprimoramentos. `Magia.toH()` folds the target columns into one `target`
 * object (`{ amount, upTo, type }`), so that is the name exposed here.
 */
function magiaFields(row: Record<string, unknown>): ExtractOutcome {
  const enhancements = capBlob(row["enhancements"], FIELDS_MAGIA_ENHANCEMENTS_MAX);
  const effects = capBlob(row["effects"], FIELDS_POWER_LIST_MAX);
  const fields = withData({
    circle: row["circle"],
    school: row["school"],
    execution: row["execution"],
    range: row["range"],
    duration: row["duration"],
    target: asObject(row["target"]),
    enhancements: enhancements.value,
    effects: effects.value,
  });
  const truncated: string[] = [];
  if (enhancements.dropped) truncated.push("enhancements");
  if (effects.dropped) truncated.push("effects");
  return { fields, truncated };
}

/** `divindade`: title, energy, granted powers, devotees and obligations. */
function divindadeFields(row: Record<string, unknown>): ExtractOutcome {
  const grantedPowers = capList(row["granted_powers"], FIELDS_GRANTED_POWERS_MAX);
  const devotees = capBlob(row["devotees"], FIELDS_RULE_ITEMS_MAX);
  const obligations = capBlob(row["obligations_restrictions"], FIELDS_RULE_STRING_MAX);
  const fields = withData({
    title: text(row["title"]),
    energy: row["energy"],
    granted_powers: grantedPowers.items.length > 0 ? grantedPowers.items : undefined,
    devotees: devotees.value,
    preferred_weapon: text(row["preferred_weapon"]),
    obligations_restrictions: obligations.value,
    holy_symbol: text(row["holy_symbol"]),
  });
  const truncated: string[] = [];
  if (grantedPowers.dropped) truncated.push("granted_powers");
  if (devotees.dropped) truncated.push("devotees");
  if (obligations.dropped) truncated.push("obligations_restrictions");
  return { fields, truncated };
}

/** `origem`: starting kit, skill/power benefits and the unique power. */
function origemFields(row: Record<string, unknown>): ExtractOutcome {
  const items = capBlob(row["items"], FIELDS_ORIGEM_ITEMS_MAX);
  const benefits = capBlob(row["benefits"], FIELDS_RULE_ITEMS_MAX);
  const fields = withData({
    benefits: benefits.value,
    items: items.value,
    unique_power: text(row["unique_power"]),
  });
  const truncated: string[] = [];
  if (items.dropped) truncated.push("items");
  if (benefits.dropped) truncated.push("benefits");
  return { fields, truncated };
}

/**
 * Builds an extractor that copies `scalars` and caps `blobs` (long text, lists
 * and objects), keeping the model's key names. Enough for the tables whose
 * columns need no reshaping.
 */
function plainFields(
  scalars: readonly string[],
  blobs: readonly string[],
  maxItems = FIELDS_RULE_ITEMS_MAX
): (row: Record<string, unknown>) => ExtractOutcome {
  return (row) => {
    const source: Record<string, unknown> = {};
    const truncated: string[] = [];
    for (const key of scalars) source[key] = row[key] === "" ? undefined : row[key];
    for (const key of blobs) {
      const blob = capBlob(row[key], maxItems);
      source[key] = blob.value;
      if (blob.dropped) truncated.push(key);
    }
    return { fields: withData(source), truncated };
  };
}

/** `criatura`: the whole stat block (`ameacas`). */
const criaturaFields = plainFields(
  [
    "nd",
    "tipo",
    "subtipo",
    "tamanho",
    "grupo",
    "pv",
    "pm",
    "defesa",
    "iniciativa",
    "percepcao",
    "reducao_de_dano",
    "cura_acelerada",
    "resistencia_a_magia",
  ],
  [
    "atributos",
    "salvaguardas",
    "deslocamento",
    "visao",
    "ataques",
    "poderes_especiais",
    "imunidades",
    "resistencias",
    "vulnerabilidades",
    "pericias",
    "equipamento",
    "tesouro",
    "familiar",
    "parceiro",
  ]
);

/** The curated map: entity type → fields. Types absent here carry no `fields`. */
const CURATED_FIELDS: Readonly<Partial<Record<EntityType, (row: Record<string, unknown>) => ExtractOutcome>>> =
  Object.freeze({
    arma: armaFields,
    armadura: armaduraFields,
    escudo: escudoFields,
    item: itemFields,
    pocao: pocaoFields,
    acessorio_magico: acessorioMagicoFields,
    encantamento: encantamentoFields,
    melhoria: melhoriaFields,
    material_especial: materialEspecialFields,
    pericia: periciaFields,
    condicao: condicaoFields,
    magia: magiaFields,
    divindade: divindadeFields,
    origem: origemFields,
    classe: classeFields,
    raca: racaFields,
    poder: poderFields,
    regra: regraFields,
    criatura: criaturaFields,
    distincao: plainFields(["marca_nome", "nivel_minimo"], ["admissao", "marca_descricao"]),
    classe_variante: plainFields(["base_class_id"], ["diffs"]),
    complicacao: plainFields(["categoria"], ["effects"]),
    arma_magica_especifica: plainFields(["base_weapon", "preco"], ["effects"]),
    armadura_magica_especifica: plainFields(["subtipo", "base_item", "preco"], ["effects"]),
    esoterico_magico: plainFields(["categoria", "preco", "roll_min", "roll_max"], ["effects"]),
    item_liturgico: plainFields(
      ["subtipo", "base_item", "classificacao", "preco"],
      ["deities", "effects"]
    ),
    artefato: plainFields([], ["effects"]),
    base_tipo: plainFields([], ["effects"]),
    comodo: plainFields(["prerequisito"], ["effects"]),
    mobilia: plainFields(["preco", "comodo_alvo"], ["effects"]),
    construcao_dominio: plainFields(["categoria", "custo", "prerequisito"], ["effects"]),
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
 * **Compact-payload** caps: field → maximum length when the default search
 * answer is built.
 *
 * The library block keeps the full list (`get_entity` and `verbose: true` pay
 * for detail); the compact block shows where each answer starts and announces
 * the cut in `fields.truncated`, so the consumer knows to ask `get_entity`.
 */
const COMPACT_LIST_CAPS: Readonly<Record<string, number>> = Object.freeze({
  progression: FIELDS_PROGRESSION_COMPACT_MAX,
  enhancements: FIELDS_MAGIA_ENHANCEMENTS_COMPACT_MAX,
  uses: FIELDS_PERICIA_USES_COMPACT_MAX,
});

/** Compact-payload string caps: field → characters kept, ellipsis included. */
const COMPACT_STRING_CAPS: Readonly<Record<string, number>> = Object.freeze({
  obligations_restrictions: FIELDS_DIVINDADE_OBLIGATIONS_COMPACT_MAX,
});

/**
 * Compact-payload omissions: detail-only fields, dropped whole from the search
 * answer (never from `get_entity`/`verbose`).
 *
 * `devotees` (which races and classes worship the deity) is the least-asked
 * question of the `divindade` block — it is flavour, not a rule — and it is the
 * field that puts a multi-deity query (`"adaga"`, `"khalmyr"`) over budget.
 */
const COMPACT_OMIT: ReadonlySet<string> = new Set(["devotees"]);

/** Cuts `value` to `max` characters, ending with an ellipsis when it was cut. */
function truncateTo(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Applies the **compact-payload** caps to an already curated `fields` block.
 *
 * Today that is: the first levels of `fields.progression` (classes), the first
 * aprimoramento of `fields.enhancements` (spells), the first uses of
 * `fields.uses` (skills) — see {@link COMPACT_LIST_CAPS}; a shortened
 * `fields.obligations_restrictions` (deities) — {@link COMPACT_STRING_CAPS}; and
 * the omission of detail-only fields — {@link COMPACT_OMIT}. Both transports
 * (MCP and REST) call this through the formatter, so they stay identical; a
 * block that already fits is returned untouched (no `truncated` key is
 * invented).
 *
 * @param fields - A block produced by {@link curatedFields}.
 * @returns The block, capped and flagged, or the same object when nothing was cut.
 */
export function compactFields(fields: Record<string, unknown>): Record<string, unknown> {
  const compact = { ...fields };
  const cuts: string[] = [];
  for (const [key, max] of Object.entries(COMPACT_LIST_CAPS)) {
    const value = fields[key];
    if (Array.isArray(value) && value.length > max) {
      compact[key] = value.slice(0, max);
      cuts.push(key);
    }
  }
  for (const [key, max] of Object.entries(COMPACT_STRING_CAPS)) {
    const value = fields[key];
    if (typeof value === "string" && value.length > max) {
      compact[key] = truncateTo(value, max);
      cuts.push(key);
    }
  }
  for (const key of COMPACT_OMIT) {
    if (key in compact) {
      delete compact[key];
      cuts.push(key);
    }
  }
  if (cuts.length === 0) return fields;
  const truncated = new Set(Array.isArray(fields["truncated"]) ? fields["truncated"] : []);
  for (const cut of cuts) truncated.add(cut);
  return { ...compact, truncated: [...truncated] };
}

/**
 * Converts a TS model instance into a public `SearchResult`.
 *
 * `matchedBy` is left empty; `score` and `evidence` are unset. Etapa 2 (search)
 * populates these as the query matches the entity.
 *
 * `description` is omitted when `null`/empty (never stored as an empty string).
 * `sources` is always an array: the index entries, else the page-less book the
 * record declares, else empty (see `sourcesOf`).
 *
 * `fields` (curated structured data, see {@link curatedFields}) is added for
 * every type except `tabela`; it is omitted for models that expose no `toH()`.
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
    sources: sourcesOf(model),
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
