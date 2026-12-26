import { BaseModel } from "./base.js"
import { Query } from "../query.js"
import { getBookReferenceFor, getBookReferencesFor, type BookReference } from "./concerns/book_referenceable.js"

const TABLE = "poderes"

/**
 * Valid power type identifiers.
 *
 * - `habilidade_unica_origem` — unique power granted by a character origin
 * - `poder_concedido` — power granted by a deity to a devotee
 * - `poder_tormenta` — corruption power from Tormenta exposure
 * - `poder_classe` — class feature power
 * - `habilidade_de_raca` — racial ability
 * - `poder_geral` — general power (feat)
 * - `poder_combate` — combat power
 * - `poder_destino` — destiny power
 * - `poder_magia` — magic power
 * - `poder_de_raca` — race power (Heróis de Arton)
 * - `poder_de_grupo` — group power (Heróis de Arton)
 * - `poder_distincao` — distinction power; see `distincaoId`
 */
export type PoderType =
  | "habilidade_unica_origem" | "poder_concedido" | "poder_tormenta"
  | "poder_classe" | "habilidade_de_raca" | "poder_geral"
  | "poder_combate" | "poder_destino" | "poder_magia"
  | "poder_de_raca" | "poder_de_grupo" | "poder_distincao"

/**
 * Parsed value of a `poderes` JSON column (`effects`, `prerequisites`).
 *
 * **These columns are not lists.** Measured over the 752 powers in the base,
 * `effects` is an array in 343 rows, a single object in 331
 * (`{"immunity_penalties": [...]}`), a short prose pointer in 75
 * (`"ver_texto"`, `"ver_description"`) and SQL `NULL` in 3; `prerequisites` is
 * an array in 629, `NULL` in 119 and a prose pointer in 4. The JSON is the
 * source of truth and the seeder copies it verbatim, so the getters expose the
 * parsed value **as it is** instead of pretending it is a list — a type that
 * says `unknown[]` would be a lie that only shows up at runtime.
 *
 * Callers that need a list must normalise. `knowledge/entity.ts` does it for
 * the public payload (`asList`: array as-is, object → one-item list, string →
 * one-item list, empty → omitted); `knowledge/text.ts` flattens the blob for
 * matching. `costs` is the one column that really is always an array (752/752)
 * and keeps `unknown[]`.
 */
export type PoderJsonValue = unknown[] | Record<string, unknown> | string | null

/**
 * A Poder (power or ability) in Tormenta20.
 *
 * Powers represent feats, class features, racial abilities, deity-granted
 * powers, and Tormenta corruption abilities.
 *
 * @example
 * ```ts
 * Poder.poderesCombate().all()          // all combat powers
 * Poder.byOrigin("nobre").all()         // powers from the Nobre origin
 * Poder.byDeity("khalmyr").all()        // powers granted by Khalmyr
 * Poder.find("arma_do_tempo")           // find by id
 * ```
 */
export class Poder extends BaseModel {
  get type(): PoderType { return this._row.type as PoderType }
  get description(): string | null { return (this._row.description as string) ?? null }
  /**
   * Parsed `effects` column — **not** necessarily a list: an array, a single
   * object, or a short prose pointer (`"ver_texto"`). See {@link PoderJsonValue}
   * for the measured shapes and why the type is honest about them.
   */
  get effects(): PoderJsonValue { return BaseModel.json<PoderJsonValue>(this._row.effects, []) }
  /** JSON array of activation cost descriptors (PM costs, etc.). Always an array. */
  get costs(): unknown[] { return BaseModel.json(this._row.costs, []) }
  /** Parsed `prerequisites` column — a list, or a prose pointer (`"ver_texto"`). */
  get prerequisites(): PoderJsonValue { return BaseModel.json<PoderJsonValue>(this._row.prerequisites, []) }
  /** ID of the associated {@link Origem}, or `null` for non-origin powers. */
  get originId(): string | null { return (this._row.origin_id as string) ?? null }
  /** ID of the associated {@link Classe}, or `null` for non-class powers. */
  get classId(): string | null { return (this._row.class_id as string) ?? null }
  /** ID of the associated {@link Distincao}, or `null` for non-distinction powers. */
  get distincaoId(): string | null { return (this._row.distincao_id as string) ?? null }
  /** IDs of deities that grant this power (for `poder_concedido`). */
  get deities(): string[] { return BaseModel.json(this._row.deities, []) }
  /** Remaining JSON fields without a column of their own (`race`, `choices`, `race_scope`…). */
  get data(): Record<string, unknown> { return BaseModel.json(this._row.data, {}) }

  /** Returns the sourcebook page reference, or `null` if not indexed. */
  bookReference(): BookReference | null { return getBookReferenceFor(this.id, TABLE) }

  /** Returns all sourcebook page references (multi-source), or an empty array if not indexed. */
  bookReferences(): BookReference[] { return getBookReferencesFor(this.id, TABLE) }

  toH() {
    return {
      id: this.id, name: this.name, type: this.type, description: this.description,
      effects: this.effects, costs: this.costs, prerequisites: this.prerequisites,
      origin_id: this.originId, class_id: this.classId, distincao_id: this.distincaoId,
      deities: this.deities, data: this.data,
    }
  }

  static query(): Query<Poder> { return BaseModel.makeQuery(TABLE, Poder) }
  static all(): Poder[] { return Poder.query().all() }
  static find(id: string): Poder | null { return Poder.query().find(id) }
  static first(): Poder | null { return Poder.query().first() }
  static last(): Poder | null { return Poder.query().last() }
  static count(): number { return Poder.query().count() }

  /** Returns powers matching the given type. */
  static byType(type: PoderType): Query<Poder> { return Poder.query().where("type = ?", type) }
  /** Returns powers associated with the given origin ID. */
  static byOrigin(originId: string): Query<Poder> { return Poder.query().where("origin_id = ?", originId) }
  /** Returns powers associated with the given class ID. */
  static byClass(classId: string): Query<Poder> { return Poder.query().where("class_id = ?", classId) }
  /** Returns powers belonging to the given distinction ID. */
  static byDistincao(distincaoId: string): Query<Poder> { return Poder.query().where("distincao_id = ?", distincaoId) }
  /** Returns powers granted by the given deity ID. */
  static byDeity(deityId: string): Query<Poder> { return Poder.query().where("deities LIKE ?", `%${deityId}%`) }

  static habilidadesUnicas(): Query<Poder> { return Poder.byType("habilidade_unica_origem") }
  static poderesConcedidos(): Query<Poder> { return Poder.byType("poder_concedido") }
  static poderesClasse(): Query<Poder> { return Poder.byType("poder_classe") }
  static poderesGerais(): Query<Poder> { return Poder.byType("poder_geral") }
  static habilidadesDeRaca(): Query<Poder> { return Poder.byType("habilidade_de_raca") }
  static poderesTormenta(): Query<Poder> { return Poder.byType("poder_tormenta") }
  static poderesCombate(): Query<Poder> { return Poder.byType("poder_combate") }
  static poderesDestino(): Query<Poder> { return Poder.byType("poder_destino") }
  static poderesMagia(): Query<Poder> { return Poder.byType("poder_magia") }
  static poderesDeRaca(): Query<Poder> { return Poder.byType("poder_de_raca") }
  static poderesDeGrupo(): Query<Poder> { return Poder.byType("poder_de_grupo") }
  static poderesDistincao(): Query<Poder> { return Poder.byType("poder_distincao") }
}
