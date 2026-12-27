import Database from "better-sqlite3"
import { readdirSync, readFileSync, rmSync, statSync } from "fs"
import { join, dirname } from "path"
import { fileURLToPath } from "url"
import { REGISTRO, TABELAS_SIMPLES } from "./registro.js"

const __dirname = dirname(fileURLToPath(import.meta.url))
const JSON_DIR = join(__dirname, "../../src/json")
const DB_PATH = process.env.TORMENTA20_DB_PATH ?? join(__dirname, "../../db/tormenta20.sqlite3")
const SCHEMA_PATH = join(__dirname, "../../db/schema.sql")
const PREREQUISITOS_PATH = join(__dirname, "../../src/schema/prerequisitos.json")

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf-8")) as T
}

function loadJsonFiles<T>(dir: string): T[] {
  const results: T[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      results.push(...loadJsonFiles<T>(full))
    } else if (entry.endsWith(".json")) {
      const parsed = readJson<T>(full)
      if (parsed && typeof parsed === "object" && "id" in (parsed as object) && (parsed as Record<string, unknown>).id !== "") {
        results.push(parsed)
      }
    }
  }
  return results
}

function loadJsonDir<T>(dir: string): T[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJson<T>(join(dir, f)))
    .filter((p) => (p as Record<string, unknown>).id !== "")
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** Source book of a record. The JSON omits `livro_id` for the basic book. */
function livroIdOf(data: Record<string, unknown>): string {
  return (data.livro_id as string | undefined) ?? "t20_eja"
}

/**
 * `insert()` only serializes objects, so a JSON column that may hold a bare
 * string or number (`"ver_texto"`, `"10/luz"`) has to be encoded before it.
 */
function jsonOrNull(value: unknown): string | null {
  return value == null ? null : JSON.stringify(value)
}

/** Every key of `data` that no column holds, so nothing in the JSON is lost. */
function leftovers(data: Record<string, unknown>, known: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).filter(([key]) => !known.includes(key)))
}

/**
 * Codepoint order for two records keyed by `id`.
 *
 * Used to make the `poderes` insert order deterministic (see `seedPoderes`).
 * `<`/`>` compare UTF-16 code units, which for the ASCII ids is the same order
 * as Ruby's `String#<=>` byte comparison — `localeCompare` would not be.
 */
function compareById(a: Record<string, unknown>, b: Record<string, unknown>): number {
  const left = String(a.id)
  const right = String(b.id)
  if (left < right) return -1
  if (left > right) return 1
  return 0
}

function listJsonFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      results.push(...listJsonFiles(full))
    } else if (entry.endsWith(".json")) {
      results.push(full)
    }
  }
  return results.sort()
}

function findNeedsReview(value: unknown, path: string, out: string[]): void {
  if (Array.isArray(value)) {
    value.forEach((v, i) => findNeedsReview(v, `${path}[${i}]`, out))
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "needs_review" && v !== null && v !== false) out.push(path)
      else findNeedsReview(v, path ? `${path}.${k}` : k, out)
    }
  }
}

// Refuses to seed when any JSON file still carries a `needs_review` flag.
// Remove the flag (after fixing the data) or delete the file before building.
function assertNoNeedsReview(): void {
  const flagged: string[] = []
  for (const file of listJsonFiles(JSON_DIR)) {
    try {
      const paths: string[] = []
      findNeedsReview(readJson<unknown>(file), "$", paths)
      for (const p of paths) flagged.push(`${file.replace(`${JSON_DIR}/`, "")} at ${p}`)
    } catch (e) {
      flagged.push(`${file.replace(`${JSON_DIR}/`, "")} (unparseable: ${(e as Error).message})`)
    }
  }
  if (flagged.length > 0) {
    console.error(`Refusing to seed: ${flagged.length} file(s) still need review:`)
    for (const f of flagged) console.error(`  - ${f}`)
    throw new Error("needs_review flags present; fix the data and remove the flags before building")
  }
}

// Mirrors Ruby `bin/build_db`'s `register_indice_remissivo`. Any entity whose
// JSON carries a `page` (or `pagina`) is auto-registered in the remissive
// index, so the TS seeder produces the same `indice_remissivo` table as Ruby.
export function registerIndiceRemissivo(
  db: Database.Database,
  data: Record<string, unknown>,
  table: string,
): void {
  const page = data.page ?? data.pagina
  if (page == null) return

  const livroId = (data.livro_id ?? data.book_id ?? "t20_eja") as string
  const termo = (data.name ?? data.id) as string
  const stmt = db.prepare(
    `INSERT INTO indice_remissivo (livro_id, termo, pagina, tabela, registro_id)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(livro_id, termo, pagina) DO UPDATE SET
       tabela = excluded.tabela,
       registro_id = excluded.registro_id`,
  )
  stmt.run(livroId, termo, Number(page), table, (data.id as string) ?? null)
}

/**
 * Removes the target database before seeding, mirroring `FileUtils.rm_f(DB_PATH)`
 * in `bin/build_db`.
 *
 * The schema uses `CREATE TABLE IF NOT EXISTS`, so seeding over an existing
 * file would keep every row whose id disappeared from `src/json/**` (a renamed
 * id, a deleted file) — and, now that the seeders use plain `INSERT`, fail on
 * every id that is still there. The
 * counts would then silently drift from the data: 31 stale poder rows after the
 * power-id rename. Rebuilding the file is the only way both seeders agree on a
 * fresh checkout and on a machine that seeds repeatedly.
 *
 * The `-wal`/`-shm` sidecars are removed too, so a half-written database cannot
 * be rolled forward into the new one.
 */
export function removeExistingDatabase(path: string): void {
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${path}${suffix}`, { force: true })
  }
}

export function seed(): void {
  assertNoNeedsReview()
  removeExistingDatabase(DB_PATH)
  const db = new Database(DB_PATH)
  db.pragma("journal_mode = WAL")
  db.pragma("foreign_keys = OFF")

  const schema = readFileSync(SCHEMA_PATH, "utf-8")
  db.exec(schema)

  // Column types are read once per table so numbers bound into a TEXT column
  // can be rendered the way Ruby's sqlite3 gem does. better-sqlite3 binds every
  // JS number as REAL, and SQLite's TEXT affinity turns that into "1.0";
  // the Ruby gem binds an Integer as INTEGER and the same column stores "1".
  const columnTypes = new Map<string, Map<string, string>>()
  const typeOf = (table: string, column: string): string => {
    let types = columnTypes.get(table)
    if (!types) {
      types = new Map()
      for (const info of db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string; type: string }>) {
        types.set(info.name, info.type.toUpperCase())
      }
      columnTypes.set(table, types)
    }
    return types.get(column) ?? ""
  }

  const insert = db.transaction((table: string, rows: Record<string, unknown>[]) => {
    if (rows.length === 0) return
    const keys = Object.keys(rows[0])
    const cols = keys.join(", ")
    const vals = keys.map(() => "?").join(", ")
    // Plain INSERT: two JSON files with the same id in one table abort the
    // build instead of the second silently replacing the first.
    const stmt = db.prepare(`INSERT INTO ${table} (${cols}) VALUES (${vals})`)
    for (const row of rows) {
      const values = keys.map((k) => {
        const v = row[k]
        if (typeof v === "object" && v !== null) return JSON.stringify(v)
        if (typeof v === "number" && typeOf(table, k) === "TEXT") return String(v)
        return v
      })
      try {
        stmt.run(...values)
      } catch (e) {
        throw new Error(`${table}: falha ao inserir id ${JSON.stringify(row.id)}: ${(e as Error).message}`)
      }
    }
  })

  seedRacas(db, insert)
  seedOrigens(db, insert)
  seedDivindades(db, insert)
  seedClasses(db, insert)
  seedPoderes(db, insert)
  seedMagias(db, insert)
  seedEquipamentos(db, insert)
  seedItensSuperiores(db, insert)
  seedSimpleTables(db, insert)
  seedAmeacas(db, insert)
  seedCondicoes(db, insert)
  seedPericias(db, insert)
  seedRegras(db, insert)
  seedTabelas(db, insert)
  seedLivros(db, insert)
  seedItensmagicos(db, insert)
  preencherSobras(db)
  seedIndiceRemissivo()
  seedRevisaoBonus(db)

  db.pragma("foreign_keys = ON")

  // The npm tarball ships only `db/tormenta20.sqlite3` (`files` excludes
  // `-wal`/`-shm`). A WAL-mode database cannot be opened read-only without
  // creating the `-shm` file, which fails with "attempt to write a readonly
  // database" when the package is unpacked into a read-only directory. WAL is
  // kept *during* the build (faster writes); the artifact is converted back to
  // a plain rollback journal before closing so the shipped file opens read-only
  // anywhere. The Ruby seeder never enables WAL, so this also keeps both build
  // paths at `journal_mode = delete`.
  db.pragma("wal_checkpoint(TRUNCATE)")
  db.pragma("journal_mode = DELETE")
  db.close()
  console.log("✓ Tormenta 20 database seeded successfully")
}

export function mapRaca(r: Record<string, unknown>): Record<string, unknown> {
  return {
    id: r.id, name: r.name, description: r.description ?? null,
    size: r.size, movement: r.movement, vision: r.vision ?? "normal",
    vision_range: r.vision_range ?? null,
    attribute_bonuses: r.attribute_bonuses ?? {}, skill_bonuses: r.skill_bonuses ?? [],
    racial_abilities: r.racial_abilities ?? [],
    chosen_abilities_amount: r.chosen_abilities_amount ?? 0,
    available_chosen_abilities: r.available_chosen_abilities ?? [],
    chosen_attribute_bonus: r.chosen_attribute_bonus ?? null,
    ability_swap: r.ability_swap ?? null,
    page: r.page ?? null, livro_id: livroIdOf(r),
    longevidade: r.longevidade ?? null,
    // Ruby insists the column (explicit INSERT) → NULL when the JSON has no
    // `devotos`, which is how the base-book races are stored. `[]` would mean
    // "no deity" and is a different fact from "the book doesn't say".
    devotos: r.devotos ?? null,
  }
}

function seedRacas(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const racas = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "racas"))
  insert("racas", racas.map(mapRaca))
  racas.forEach((r) => registerIndiceRemissivo(db, r, "racas"))
}

function seedOrigens(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const origens = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "origens"))
  insert("origens", origens.map((o) => ({
    id: o.id, name: o.name, description: o.description ?? null,
    items: o.items ?? [], benefits: o.benefits ?? {}, unique_power: o.unique_power ?? null,
    livro_id: livroIdOf(o),
  })))
  origens.forEach((o) => registerIndiceRemissivo(db, o, "origens"))
}

function seedDivindades(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const divs = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "deuses"))
  insert("divindades", divs.map((d) => ({
    id: d.id, name: d.name, title: d.title ?? null, description: d.description ?? null,
    beliefs_objectives: d.beliefs_objectives ?? [], holy_symbol: d.holy_symbol ?? null,
    energy: d.energy ?? "qualquer", preferred_weapon: d.preferred_weapon ?? null,
    devotees: d.devotees ?? {}, granted_powers: d.granted_powers ?? [],
    obligations_restrictions: d.obligations_restrictions ?? null,
    rank: d.rank ?? "maior", natureza: d.natureza ?? null, status_divino: d.status_divino ?? null,
    livro_id: livroIdOf(d),
  })))
  divs.forEach((d) => registerIndiceRemissivo(db, d, "divindades"))
}

function seedClasses(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const classes = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "classes"))
  insert("classes", classes.map((c) => ({
    id: c.id, name: c.name,
    hit_points: c.hit_points ?? {}, mana_points: c.mana_points ?? {},
    skills: c.skills ?? {}, proficiencies: c.proficiencies ?? {},
    abilities: c.abilities ?? [], powers: c.powers ?? [],
    progression: c.progression ?? [],
    spellcasting: c.spellcasting && Object.keys(c.spellcasting as object).length > 0 ? c.spellcasting : null,
    livro_id: livroIdOf(c),
  })))
  classes.forEach((c) => registerIndiceRemissivo(db, c, "classes"))
}

// Within poderes_gerais/ the file's own `sub_type`/`type` decides the final type
// (not its sub-directory). Unmapped values (`poder_de_raca`, `poder_de_grupo`)
// are already valid `poderes.type` values and pass through.
const PODER_GERAL_TYPE_MAP: Record<string, string> = {
  poder_de_combate: "poder_combate",
  poder_de_destino: "poder_destino",
  poder_de_magia: "poder_magia",
}

/** JSON keys stored in their own `poderes` column; the rest goes to `data`. */
const PODER_COLUMN_KEYS = [
  "id", "name", "type", "sub_type", "description", "effects", "costs",
  "requirements", "prerequisites", "origin", "deities", "page", "livro_id",
] as const

const VOCABULARIO = readJson<{ aliases: Record<string, string>; nivelDeClasse: { padrao: string } }>(PREREQUISITOS_PATH)
const NIVEL_DE_CLASSE = new RegExp(VOCABULARIO.nivelDeClasse.padrao)

/** "Machado de Pedra" → `machado_de_pedra`, the shape of a class id. */
function idDeNome(nome: string): string {
  return nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, "_")
}

let classIds: Set<string> | undefined

function idsDeClasse(): Set<string> {
  classIds ??= new Set(
    ["classes", "classes_variantes"]
      .flatMap((pasta) => loadJsonFiles<{ id: string }>(join(JSON_DIR, pasta)))
      .map((c) => c.id),
  )
  return classIds
}

/**
 * Mirrors `normalize_prerequisites` in `bin/build_db`: canonical `type` names
 * (src/schema/prerequisitos.json), and a `character_lvl` whose note names a
 * class becomes `class_lvl`. Strings and values pass through untouched.
 */
export function normalizePrerequisites(list: unknown[]): unknown[] {
  return list.map((item) => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) return item
    const requisito = item as Record<string, unknown>
    if (typeof requisito.type !== "string") return requisito
    const type = VOCABULARIO.aliases[requisito.type] ?? requisito.type
    const nota = type === "character_lvl" && typeof requisito.note === "string"
      ? NIVEL_DE_CLASSE.exec(requisito.note)
      : null
    const classe = nota ? idDeNome(nota[2]) : null
    if (classe && idsDeClasse().has(classe)) {
      return { type: "class_lvl", sub_type: requisito.sub_type, class: classe, value: requisito.value }
    }
    return { ...requisito, type }
  })
}

/** Which entity owns the power, when it belongs to one. */
export interface PoderOwner {
  originId?: string | null
  classId?: string | null
  distincaoId?: string | null
}

/**
 * Mirrors `queue_poder` in `bin/build_db`.
 *
 * `effects`, `costs` and `prerequisites` are JSON-encoded as a whole, so a bare
 * string such as `"ver_texto"` is stored as a JSON string.
 */
export function mapPoder(
  p: Record<string, unknown>,
  type: string,
  owner: PoderOwner = {},
): Record<string, unknown> {
  const effectsDefault = type === "poder_classe" || type === "habilidade_de_raca" ? {} : []
  const requisitos = p.requirements ?? p.prerequisites ?? []
  return {
    id: p.id, name: p.name || p.id, type,
    description: p.description ?? null,
    effects: jsonOrNull(p.effects ?? effectsDefault),
    costs: jsonOrNull(p.costs ?? []),
    prerequisites: jsonOrNull(Array.isArray(requisitos) ? normalizePrerequisites(requisitos) : requisitos),
    origin_id: owner.originId ?? null,
    class_id: owner.classId ?? null,
    distincao_id: owner.distincaoId ?? null,
    deities: p.deities ?? [],
    data: leftovers(p, PODER_COLUMN_KEYS),
    livro_id: livroIdOf(p),
  }
}

function seedPoderes(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const poderesDir = join(JSON_DIR, "poderes")
  const rows: Record<string, unknown>[] = []
  const originals: Record<string, unknown>[] = []

  const push = (
    group: string,
    typeOf: (file: Record<string, unknown>) => string,
    ownerOf: (file: Record<string, unknown>) => PoderOwner = () => ({}),
  ): void => {
    const dir = join(poderesDir, group)
    if (!existsDir(dir)) return
    for (const file of loadJsonFiles<Record<string, unknown>>(dir)) {
      rows.push(mapPoder(file, typeOf(file), ownerOf(file)))
      originals.push(file)
    }
  }
  /** Sub-directories of `group`: one per class or distinction. */
  const owners = (group: string): string[] =>
    existsDir(join(poderesDir, group))
      ? readdirSync(join(poderesDir, group)).filter((d) => existsDir(join(poderesDir, group, d)))
      : []

  push("habilidades_de_raca", () => "habilidade_de_raca")
  push("habilidades_unicas_de_origem", () => "habilidade_unica_origem", (p) => ({
    originId: (p.origin as string) ?? null,
  }))
  push("poderes_concedidos", () => "poder_concedido")
  push("poderes_da_tormenta", () => "poder_tormenta")
  push("poderes_gerais", (p) => {
    const rawType = (p.sub_type ?? p.type ?? "poder_geral") as string
    return PODER_GERAL_TYPE_MAP[rawType] ?? rawType
  })
  for (const classId of owners("habilidades_de_classe")) {
    push(`habilidades_de_classe/${classId}`, () => "poder_classe", () => ({ classId }))
  }
  for (const distincaoId of owners("poderes_distincao")) {
    push(`poderes_distincao/${distincaoId}`, () => "poder_distincao", () => ({ distincaoId }))
  }

  // Each power id is unique, so the insert order is not part of the data; what
  // still depends on it is which row wins the `indice_remissivo` upsert when two
  // powers share the same term and page. Sorting by `id` (as `flush_poderes`
  // does in Ruby) keeps the DB independent of filesystem iteration order.
  rows.sort(compareById)
  originals.sort(compareById)
  insert("poderes", rows)
  originals.forEach((p) => registerIndiceRemissivo(db, p, "poderes"))
}

/**
 * Mirrors Ruby's `INSERT INTO magias` (bin/build_db#insert_magia).
 *
 * `effect_details`/`extra_costs` are flattened into their columns — the whole
 * blob is never stored in `effect_other_details`.
 */
export function mapMagia(m: Record<string, unknown>): Record<string, unknown> {
  const rawTarget = m.target
  const target: Record<string, unknown> = Array.isArray(rawTarget)
    ? ((rawTarget[0] as Record<string, unknown> | undefined) ?? {})
    : isPlainObject(rawTarget)
      ? rawTarget
      : {}
  const effectDetails = isPlainObject(m.effect_details) ? m.effect_details : {}
  const resistance = isPlainObject(m.resistance) ? m.resistance : {}
  const extraCosts = isPlainObject(m.extra_costs) ? m.extra_costs : {}
  return {
    id: m.id, name: m.name, type: m.type, circle: m.circle, school: m.school,
    execution: m.execution, execution_details: m.execution_details ?? null,
    range: m.range, duration: m.duration, duration_details: m.duration_details ?? null,
    counterspell: m.counterspell ?? null, description: m.description ?? "",
    target_amount: target.amount ?? null,
    // Ruby writes NULL when the JSON has no `up_to` (or it is null) and 0/1
    // only when the key is present — so 0 means "not up to", not "absent".
    target_up_to: target.up_to == null ? null : (target.up_to ? 1 : 0),
    target_type: target.type ?? null,
    effect: m.effect ?? null,
    effect_shape: effectDetails.shape ?? null,
    effect_dimension: effectDetails.dimension ?? null,
    effect_size: effectDetails.size ?? null,
    effect_other_details: effectDetails.other_details ?? null,
    area_effect: m.area_effect ?? null,
    area_effect_details: m.area_effect_details ?? null,
    resistance_effect: resistance.effect ?? null,
    resistance_skill: resistance.skill ?? null,
    extra_costs_material_component: extraCosts.material_component ?? null,
    extra_costs_material_cost: extraCosts.material_component_cost ?? null,
    extra_costs_pm_debuff: extraCosts.pm_debuff ?? null,
    extra_costs_pm_sacrifice: extraCosts.pm_sacrifice ?? null,
    enhancements: m.enhancements ?? [],
    effects: m.effects ?? [],
    livro_id: livroIdOf(m),
  }
}

function seedMagias(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const magias = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "magias"))
  insert("magias", magias.map(mapMagia))
  magias.forEach((m) => registerIndiceRemissivo(db, m, "magias"))
}

const ARMA_CATEGORY_MAP: Record<string, string> = {
  simples: "simples",
  marcial: "marciais",
  exotica: "exoticas",
  fogo: "fogo",
}

// Pure JSON→row mappers, exported so specs can assert the transform without
// running the destructive seeder against a real database.
export type RecordArmaRow = Record<string, unknown>
export type RecordItemRow = Record<string, unknown>
export type RecordMelhoriaRow = Record<string, unknown>
export type RecordArmaduraRow = Record<string, unknown>
export type RecordEscudoRow = Record<string, unknown>

export function mapArma(a: Record<string, unknown>): RecordArmaRow {
  // Ruby `bin/build_db` merges `habilidades` and `especial` into `properties`
  // via `[data["habilidades"], data["especial"]].flatten.compact`.
  const properties = [a.habilidades, a.especial].flat().filter(Boolean)
  return {
    id: a.id, name: a.name,
    category: ARMA_CATEGORY_MAP[a.proficiencia as string] ?? a.proficiencia,
    price: a.preco ?? 0,
    damage: a.dano ?? null,
    damage_type: a.tipo_dano ?? null,
    critical: a.critico ?? null,
    range: a.alcance === "corpo_a_corpo" || !a.alcance ? null : a.alcance,
    purpose: a.proposito ?? null,
    grip: a.empunhadura ?? null,
    weight: a.espacos ?? 0,
    properties,
    ammunition: a.municao ?? null,
    ranged_subtype: a.subtipo_distancia ?? null,
    description: a.description ?? null,
    livro_id: livroIdOf(a),
  }
}

/** Item JSON keys stored in their own column or folded into `effects`; the rest goes to `data`. */
const ITEM_COLUMN_KEYS = [
  "id", "name", "type", "categoria", "category", "preco", "espacos", "description",
  "effects", "efeito", "parceiro", "besta_de_carga", "alternativo", "restricoes",
  "isento_restricao_cavalgar_combate", "page", "livro_id",
] as const

export function mapItem(i: Record<string, unknown>): RecordItemRow {
  // `efeito` is the house style for 86 of ~165 item files; `effects` is the DB
  // column name. Prefer the primary `effects` key when present, else fall back
  // to `efeito` (which otherwise gets dropped).
  const effects: Record<string, unknown> = {
    ...((i.effects ?? i.efeito) as Record<string, unknown> | null | undefined),
  }
  // Animal partner blocks (parceiro, besta_de_carga, alternativo, restricoes,
  // isento_restricao_cavalgar_combate) live in JSON but only become queryable
  // via the DB if we copy them into the effects JSON column here.
  if (i.parceiro !== undefined) effects.parceiro = i.parceiro
  if (i.besta_de_carga !== undefined) effects.besta_de_carga = i.besta_de_carga
  if (i.alternativo !== undefined) effects.alternativo = i.alternativo
  if (i.restricoes !== undefined) effects.restricoes = i.restricoes
  if (i.isento_restricao_cavalgar_combate === true) {
    effects.isento_restricao_cavalgar_combate = true
  }
  return {
    id: i.id, name: i.name,
    // `equipamentos/itens/**` stores the category under the Portuguese
    // `categoria` key (Ruby reads only that); `category` is kept as a fallback
    // for files that follow the English convention.
    category: i.categoria ?? i.category ?? null,
    // Ruby stores `data["preco"]` as-is: an absent/null price is NULL, never 0
    // (0 is a real price for some animals/services).
    price: i.preco ?? null,
    weight: i.espacos ?? null,
    description: i.description ?? null,
    effects,
    data: leftovers(i, ITEM_COLUMN_KEYS),
    livro_id: livroIdOf(i),
  }
}

export function mapMelhoria(m: Record<string, unknown>): RecordMelhoriaRow {
  return {
    id: m.id, name: m.name, description: m.description ?? null,
    applicable_to: m.applicable_to ?? (m.categoria == null ? [] : [m.categoria].flat()),
    // Ruby reads only `price`; no melhoria file carries it, so the column is
    // NULL (0 would mean "free", which is not what the book says).
    price: m.price ?? null,
    // `efeito` is our free-form object; `effects` is the upstream's typed list.
    efeito: m.efeito ?? {},
    effects: m.effects ?? [],
    // Os arquivos usam as duas grafias (nenhum traz as duas) e às vezes um
    // texto solto em vez de lista; a coluna é sempre lista.
    prerequisites: [m.prerequisitos ?? m.prerequisites ?? []].flat(),
    incompatible_with: m.incompativel_com ?? [],
    restriction: jsonOrNull(m.restricao),
    livro_id: livroIdOf(m),
  }
}

/**
 * Mirrors Ruby's `INSERT INTO armaduras` (bin/build_db#seed_armaduras):
 * Portuguese keys only, `properties` = `[especial]` (or `[]` when the JSON has
 * no `especial`).
 */
export function mapArmadura(a: Record<string, unknown>): RecordArmaduraRow {
  return {
    id: a.id, name: a.name,
    category: a.categoria ?? a.category,
    price: a.preco ?? null,
    defense_bonus: a.bonus_defesa ?? a.defense_bonus ?? 0,
    armor_penalty: a.penalidade_armadura ?? a.armor_penalty ?? 0,
    weight: a.espacos ?? null,
    properties: a.especial == null ? [] : [a.especial],
    don_time: a.vestir_remover ?? null,
    sleep_fatigued: a.dormir_fatigado ? 1 : 0,
    description: a.description ?? null,
    livro_id: livroIdOf(a),
  }
}

/** Mirrors `seed_escudos` in Ruby: `properties` = `[especial]`, like armaduras. */
export function mapEscudo(e: Record<string, unknown>): RecordEscudoRow {
  return {
    id: e.id, name: e.name,
    category: e.categoria ?? null,
    price: e.preco ?? null,
    defense_bonus: e.bonus_defesa ?? e.defense_bonus ?? 0,
    armor_penalty: e.penalidade_armadura ?? e.armor_penalty ?? 0,
    weight: e.espacos ?? null,
    properties: e.properties ?? (e.especial == null ? [] : [e.especial]),
    attack: jsonOrNull(e.ataque),
    don_time: e.vestir_remover ?? null,
    description: e.description ?? null,
    livro_id: livroIdOf(e),
  }
}

function seedEquipamentos(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const eqDir = join(JSON_DIR, "equipamentos")

  const armas = loadJsonFiles<Record<string, unknown>>(join(eqDir, "armas"))
  insert("armas", armas.map(mapArma))
  armas.forEach((a) => registerIndiceRemissivo(db, a, "armas"))

  const armaduras = loadJsonFiles<Record<string, unknown>>(join(eqDir, "armaduras"))
  insert("armaduras", armaduras.map(mapArmadura))
  armaduras.forEach((a) => registerIndiceRemissivo(db, a, "armaduras"))

  const escudos = loadJsonFiles<Record<string, unknown>>(join(eqDir, "escudos"))
  insert("escudos", escudos.map(mapEscudo))
  escudos.forEach((e) => registerIndiceRemissivo(db, e, "escudos"))

  const itens = loadJsonFiles<Record<string, unknown>>(join(eqDir, "itens"))
  insert("itens", itens.map(mapItem))
  itens.forEach((i) => registerIndiceRemissivo(db, i, "itens"))
}

function seedItensSuperiores(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const dir = join(JSON_DIR, "itens_superiores")

  const materiais = loadJsonDir<Record<string, unknown>>(join(dir, "materiais_especiais"))
  insert("materiais_especiais", materiais.map((m) => ({
    id: m.id, name: m.name, description: m.description ?? null,
    applicable_to: m.applicable_to ?? [], price_modifier: m.precos_adicionais ?? m.price_modifier ?? {},
    effects: m.efeitos ?? {}, typed_effects: m.effects ?? {},
    appearance: m.aparencia ?? null, origin: m.origem ?? null,
    livro_id: livroIdOf(m),
  })))
  materiais.forEach((m) => registerIndiceRemissivo(db, m, "materiais_especiais"))

  const melhorias = loadJsonFiles<Record<string, unknown>>(join(dir, "melhorias"))
  insert("melhorias", melhorias.map(mapMelhoria))
  melhorias.forEach((m) => registerIndiceRemissivo(db, m, "melhorias"))

  const encantamentos = loadJsonFiles<Record<string, unknown>>(join(dir, "encantamentos"))
  insert("encantamentos", encantamentos.map((e) => ({
    id: e.id, name: e.name, description: e.description ?? null,
    categoria: e.categoria ?? "arma",
    escudo_only: e.escudo_only ? 1 : 0,
    conta_como_dois: e.conta_como_dois ? 1 : 0,
    maldicao: e.maldicao ? 1 : 0,
    prerequisitos: e.prerequisitos ?? [],
    efeito: e.efeito ?? {}, effects: e.effects ?? [],
    aplica_se_a: e.aplica_se_a ?? null,
    livro_id: livroIdOf(e),
  })))
  encantamentos.forEach((e) => registerIndiceRemissivo(db, e, "encantamentos"))
}

function seedCondicoes(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const condicoes = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "condicoes"))
  insert("condicoes", condicoes.map((c) => ({
    id: c.id, name: c.name, description: c.description ?? null,
    effects: c.effects ?? [], condition_type: c.condition_type ?? c.tipo ?? null,
    escalates_to: c.escalates_to ?? null,
    livro_id: livroIdOf(c),
  })))
  condicoes.forEach((c) => registerIndiceRemissivo(db, c, "condicoes"))
}

function seedPericias(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const pericias = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "pericias"))
  insert("pericias", pericias.map((p) => ({
    id: p.id, name: p.name, atributo: p.atributo,
    trained_only: p.trained_only ? 1 : 0,
    armor_penalty: p.armor_penalty ? 1 : 0,
    resistance_skill: p.resistance_skill ? 1 : 0,
    description: p.description ?? null, uses: p.uses ?? [],
    livro_id: livroIdOf(p),
  })))
  pericias.forEach((p) => registerIndiceRemissivo(db, p, "pericias"))
}

function seedRegras(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  if (!existsDir(join(JSON_DIR, "regras"))) return
  const regras = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "regras"))
  insert("regras", regras.map((r) => {
    const data = leftovers(r, ["id", "name", "description", "livro_id"])
    return { id: r.id, name: r.name, description: r.description ?? null, data, livro_id: livroIdOf(r) }
  }))
  // Ruby's `seed_regras` transform moves everything except id/name/description
  // into `data`, so `register_indice_remissivo` never sees a top-level `page`
  // and skips regras. We mirror that observed behaviour (no registration).
}

function seedTabelas(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  if (!existsDir(join(JSON_DIR, "tabelas"))) return
  const tabelas = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "tabelas"))
  insert("tabelas", tabelas.map((t) => ({
    id: t.id, name: t.name, description: t.description ?? null,
    headers: t.headers ?? [],
    rows: t.rows ?? [],
    dice: t.dice ?? null,
    livro_id: livroIdOf(t),
  })))
  tabelas.forEach((t) => registerIndiceRemissivo(db, t, "tabelas"))
}

function seedLivros(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  if (!existsDir(join(JSON_DIR, "livros"))) return
  const livros = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, "livros"))
  insert("livros", livros.map((l) => ({
    id: l.id, nome: l.nome, nome_curto: l.nome_curto,
  })))
  livros.forEach((l) => registerIndiceRemissivo(db, l, "livros"))
}

function seedItensmagicos(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  const base = join(JSON_DIR, "itens_magicos")

  if (existsDir(join(base, "pocoes"))) {
    const pocoes = loadJsonDir<Record<string, unknown>>(join(base, "pocoes"))
    insert("pocoes", pocoes.map((p) => ({
      id: p.id, name: p.name, subtipo: p.subtipo, spell_id: p.spell_id,
      pm_cost: p.pm_cost, categoria: p.categoria, preco: p.preco ?? null,
      roll_min: p.roll_min ?? null, roll_max: p.roll_max ?? null,
      aprimoramento: p.aprimoramento ?? null, description: p.description ?? null,
      livro_id: livroIdOf(p),
    })))
    pocoes.forEach((p) => registerIndiceRemissivo(db, p, "pocoes"))
  }

  if (existsDir(join(base, "acessorios"))) {
    const acessorios = loadJsonDir<Record<string, unknown>>(join(base, "acessorios"))
    insert("acessorios_magicos", acessorios.map((a) => ({
      id: a.id, name: a.name, categoria: a.categoria, preco: a.preco ?? null,
      roll_min: a.roll_min ?? null, roll_max: a.roll_max ?? null,
      description: a.description ?? null, efeito: a.efeito ?? {},
      effects: a.effects ?? [],
      livro_id: livroIdOf(a),
    })))
    acessorios.forEach((a) => registerIndiceRemissivo(db, a, "acessorios_magicos"))
  }
}

function seedSimpleTables(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  // Tables whose JSON keys are the column names; each column maps to the value
  // stored when the JSON omits it. The list comes from src/schema/tabelas.json
  // (`seed: "simples"`), the same file bin/build_db reads.
  for (const { pasta, tabela: table, colunas } of TABELAS_SIMPLES) {
    const columns = colunas ?? {}
    if (!existsDir(join(JSON_DIR, pasta))) continue
    const records = loadJsonDir<Record<string, unknown>>(join(JSON_DIR, pasta))
    insert(table, records.map((r) => ({
      ...Object.fromEntries(Object.entries(columns).map(([column, missing]) => [column, r[column] ?? missing])),
      livro_id: livroIdOf(r),
    })))
    records.forEach((r) => registerIndiceRemissivo(db, r, table))
  }
}

export function mapAmeaca(a: Record<string, unknown>): Record<string, unknown> {
  const atributos = isPlainObject(a.atributos) ? a.atributos : {}
  return {
    id: a.id, name: a.name, nd: a.nd,
    tipo: a.tipo ?? null, subtipo: a.subtipo ?? null,
    tamanho: a.tamanho ?? "médio", grupo: a.grupo,
    pv: a.pv ?? null, pm: a.pm ?? null, defesa: a.defesa ?? null,
    for: atributos.for ?? null, des: atributos.des ?? null, con: atributos.con ?? null,
    int: atributos.int ?? null, sab: atributos.sab ?? null, car: atributos.car ?? null,
    iniciativa: a.iniciativa ?? null, percepcao: a.percepcao ?? null,
    deslocamento: a.deslocamento ?? {}, visao: a.visao ?? [],
    salvaguardas: a.salvaguardas ?? {},
    ataques: a.ataques ?? [], poderes_especiais: a.poderes_especiais ?? [],
    imunidades: a.imunidades ?? [], resistencias: a.resistencias ?? {},
    vulnerabilidades: a.vulnerabilidades ?? [],
    reducao_de_dano: jsonOrNull(a.reducao_de_dano),
    cura_acelerada: jsonOrNull(a.cura_acelerada),
    resistencia_a_magia: a.resistencia_a_magia ?? null,
    pericias: a.pericias ?? {}, equipamento: a.equipamento ?? [],
    tesouro: a.tesouro ?? null, description: a.description ?? null,
    familiar: jsonOrNull(a.familiar), parceiro: jsonOrNull(a.parceiro),
    livro_id: livroIdOf(a),
  }
}

function seedAmeacas(db: Database.Database, insert: ReturnType<typeof Database.prototype.transaction>): void {
  if (!existsDir(join(JSON_DIR, "ameacas"))) return
  const ameacas = loadJsonFiles<Record<string, unknown>>(join(JSON_DIR, "ameacas"))
  insert("ameacas", ameacas.map(mapAmeaca))
  ameacas.forEach((a) => registerIndiceRemissivo(db, a, "ameacas"))
}

/** Chaves que nenhuma tabela guarda em `data`: vão para o `indice_remissivo`. */
const CHAVES_DO_INDICE = ["page", "pagina"]

/**
 * Sobras do JSON em `<tabela>.data`, para toda tabela do registro sem
 * `dataPropria`. Roda depois da carga, sobre os mesmos arquivos que cada seeder
 * lê, e grava toda chave de primeiro nível que não é coluna, não foi
 * transformada (`chavesTransformadas`) nem ignorada (`chavesIgnoradas`).
 * Igual a `fill_leftovers` em bin/build_db.
 */
function preencherSobras(db: Database.Database): void {
  for (const entrada of REGISTRO) {
    if (entrada.dataPropria) continue
    const dir = join(JSON_DIR, entrada.pasta)
    if (!existsDir(dir)) continue
    const colunas = (db.prepare(`PRAGMA table_info(${entrada.tabela})`).all() as Array<{ name: string }>).map((c) => c.name)
    const conhecidas = [
      ...colunas, ...CHAVES_DO_INDICE,
      ...Object.keys(entrada.chavesTransformadas), ...Object.keys(entrada.chavesIgnoradas),
    ]
    const update = db.prepare(`UPDATE ${entrada.tabela} SET data = ? WHERE id = ?`)
    const registros = entrada.recursiva
      ? loadJsonFiles<Record<string, unknown>>(dir)
      : loadJsonDir<Record<string, unknown>>(dir)
    db.transaction(() => {
      for (const registro of registros) {
        if (typeof registro.id !== "string" || registro.id === "") continue
        const sobras = leftovers(registro, conhecidas)
        if (Object.keys(sobras).length === 0) continue
        if (update.run(JSON.stringify(sobras), registro.id).changes !== 1) {
          throw new Error(`${entrada.tabela}: sobras de ${registro.id} sem linha no banco`)
        }
      }
    })()
  }
}

function seedIndiceRemissivo(): void {
  if (!existsDir(join(JSON_DIR, "indice_remissivo"))) return
  const rows: Record<string, unknown>[] = []

  for (const file of readdirSync(join(JSON_DIR, "indice_remissivo"))) {
    if (!file.endsWith(".json")) continue
    const livroId = file.replace(".json", "")
    const entries = JSON.parse(readFileSync(join(JSON_DIR, "indice_remissivo", file), "utf-8")) as Record<string, unknown>[]
    if (!Array.isArray(entries)) continue
    for (const e of entries) {
      if (!e.termo || !e.pagina) continue
      rows.push({
        livro_id: livroId,
        termo: e.termo,
        pagina: Number(e.pagina),
        tabela: e.tabela ?? null,
        registro_id: e.registro_id ?? null,
      })
    }
  }

  if (rows.length === 0) return
  const db2 = new Database(DB_PATH)
  const stmt = db2.prepare("INSERT OR REPLACE INTO indice_remissivo (livro_id, termo, pagina, tabela, registro_id) VALUES (?, ?, ?, ?, ?)")
  const run = db2.transaction(() => {
    for (const r of rows) stmt.run(r.livro_id, r.termo, r.pagina, r.tabela, r.registro_id)
  })
  run()
  db2.close()
}

/**
 * `src/json/revisao_bonus/<alvo>.json` → `revisao_bonus` (o nome do arquivo é o
 * alvo). Roda depois das tabelas de entidade: o registro revisado precisa existir.
 * Igual a `seed_revisao_bonus` em bin/build_db.
 */
function seedRevisaoBonus(db: Database.Database): void {
  const dir = join(JSON_DIR, "revisao_bonus")
  if (!existsDir(dir)) return
  const tabelas = new Set(REGISTRO.map((e) => e.tabela))
  const stmt = db.prepare("INSERT INTO revisao_bonus (alvo, tabela, registro_id, situacional, condicao) VALUES (?, ?, ?, ?, ?)")

  db.transaction(() => {
    for (const file of readdirSync(dir).sort()) {
      if (!file.endsWith(".json")) continue
      const alvo = file.replace(".json", "")
      const entradas = readJson<unknown>(join(dir, file))
      if (!Array.isArray(entradas)) throw new Error(`revisao_bonus/${file}: o arquivo precisa ser uma lista`)
      for (const entrada of entradas as Record<string, unknown>[]) {
        const { tabela, registro_id: id, situacional, condicao } = entrada
        const onde = `revisao_bonus/${file}: ${String(tabela)}.${String(id)}`
        if (typeof tabela !== "string" || !tabelas.has(tabela)) throw new Error(`${onde}: tabela desconhecida`)
        if (typeof situacional !== "boolean") throw new Error(`${onde}: \`situacional\` precisa ser true ou false`)
        if (situacional && (typeof condicao !== "string" || condicao.trim() === "")) {
          throw new Error(`${onde}: situacional sem \`condicao\``)
        }
        if (typeof id !== "string" || !db.prepare(`SELECT 1 FROM ${tabela} WHERE id = ?`).get(id)) {
          throw new Error(`revisao_bonus/${file}: ${tabela} não tem o registro ${String(id)}`)
        }
        stmt.run(alvo, tabela, id, situacional ? 1 : 0, condicao ?? null)
      }
    }
  })()
}

function existsDir(path: string): boolean {
  try { return statSync(path).isDirectory() } catch { return false }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seed()
}
