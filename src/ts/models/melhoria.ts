import { BaseModel } from "./base.js"
import { Query } from "../query.js"
import { getBookReferenceFor, getBookReferencesFor, type BookReference } from "./concerns/book_referenceable.js"

const TABLE = "melhorias"

/**
 * A Melhoria (item upgrade/improvement) in Tormenta20.
 *
 * Melhorias are purchased enhancements applied to existing equipment.
 *
 * @example
 * ```ts
 * Melhoria.all()
 * Melhoria.find("resistente")
 * ```
 */
export class Melhoria extends BaseModel {
  get description(): string | null { return (this._row.description as string) ?? null }
  /** Melhorias required before this one (ids, or a free-text requirement). */
  get prerequisites(): string[] { return BaseModel.json(this._row.prerequisites, []) }
  /** Ids of melhorias that cannot share an item with this one. */
  get incompatibleWith(): string[] { return BaseModel.json(this._row.incompatible_with, []) }
  /** Item restriction (e.g. `{ tipo: "armadura_pesada" }`), or `null`. */
  get restriction(): Record<string, unknown> | null { return BaseModel.json(this._row.restriction, null) }
  /** JSON array of equipment types this melhoria can be applied to. */
  get applicableTo(): unknown[] { return BaseModel.json(this._row.applicable_to, []) }
  /**
   * Price in tibares, or `null` when the source data has no price.
   *
   * The column is NULL for every current improvement, so coercing it to `0`
   * would publish an absent value as if it were a real price.
   */
  get price(): number | null { return (this._row.price as number | null) ?? null }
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
      id: this.id, name: this.name, description: this.description,
      applicable_to: this.applicableTo, price: this.price,
      efeito: this.efeito, effects: this.effects,
      prerequisites: this.prerequisites, incompatible_with: this.incompatibleWith, restriction: this.restriction,
    }
  }

  static query(): Query<Melhoria> { return BaseModel.makeQuery(TABLE, Melhoria) }
  static all(): Melhoria[] { return Melhoria.query().all() }
  static find(id: string): Melhoria | null { return Melhoria.query().find(id) }
  static first(): Melhoria | null { return Melhoria.query().first() }
  static last(): Melhoria | null { return Melhoria.query().last() }
  static count(): number { return Melhoria.query().count() }
}
