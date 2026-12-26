import { BaseModel } from "./base.js"
import { Query } from "../query.js"
import { getBookReferenceFor, getBookReferencesFor, type BookReference } from "./concerns/book_referenceable.js"

const TABLE = "acessorios_magicos"

/**
 * An Acessório Mágico (magic accessory) in Tormenta20.
 *
 * Includes rings, amulets, cloaks, and other slotted magic items.
 *
 * @example
 * ```ts
 * AcessorioMagico.all()
 * AcessorioMagico.menores().all()
 * AcessorioMagico.maiores().all()
 * AcessorioMagico.find("anel_da_protecao")
 * ```
 */
export class AcessorioMagico extends BaseModel {
  /**
   * Power tier of the accessory: `"menor"`, `"medio"`, `"maior"` or `"artefato"`.
   *
   * This is the loot tier, not the item's physical kind (ring, amulet, cloak). The
   * tier drives the price and the random-loot roll range (`rollMin`/`rollMax`).
   * `menores()`, `medios()` and `maiores()` filter by tier; there is no `artefatos()`
   * scope — use `all()` and filter on `categoria` for that one.
   */
  get categoria(): string { return this._row.categoria as string }
  /** Price in tibares. */
  get preco(): number { return (this._row.preco as number) ?? 0 }
  /** Minimum roll on the random loot table, or `null`. */
  get rollMin(): number | null { return (this._row.roll_min as number) ?? null }
  /** Maximum roll on the random loot table, or `null`. */
  get rollMax(): number | null { return (this._row.roll_max as number) ?? null }
  get description(): string | null { return (this._row.description as string) ?? null }
  /** Free-form effect object from our own data; keys vary by record. `{}` when only {@link effects} exists. */
  get efeito(): Record<string, unknown> { return BaseModel.json(this._row.efeito, {}) }
  /** JSON array of typed mechanical effect objects. */
  get effects(): unknown[] { return BaseModel.json(this._row.effects, []) }

  /** Returns the sourcebook page reference, or `null` if not indexed. */
  bookReference(): BookReference | null { return getBookReferenceFor(this.id, TABLE) }

  /** Returns all sourcebook page references (multi-source), or an empty array if not indexed. */
  bookReferences(): BookReference[] { return getBookReferencesFor(this.id, TABLE) }

  toH() {
    return {
      id: this.id, name: this.name, categoria: this.categoria, preco: this.preco,
      roll_min: this.rollMin, roll_max: this.rollMax,
      description: this.description, efeito: this.efeito, effects: this.effects,
    }
  }

  static query(): Query<AcessorioMagico> { return BaseModel.makeQuery(TABLE, AcessorioMagico) }
  static all(): AcessorioMagico[] { return AcessorioMagico.query().all() }
  static find(id: string): AcessorioMagico | null { return AcessorioMagico.query().find(id) }
  static first(): AcessorioMagico | null { return AcessorioMagico.query().first() }
  static last(): AcessorioMagico | null { return AcessorioMagico.query().last() }
  static count(): number { return AcessorioMagico.query().count() }

  static menores(): Query<AcessorioMagico> { return AcessorioMagico.query().where("categoria = ?", "menor") }
  static medios(): Query<AcessorioMagico> { return AcessorioMagico.query().where("categoria = ?", "medio") }
  static maiores(): Query<AcessorioMagico> { return AcessorioMagico.query().where("categoria = ?", "maior") }
}
