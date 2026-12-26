import { BaseModel } from "./base.js"
import { Query } from "../query.js"
import { getBookReferenceFor, getBookReferencesFor, type BookReference } from "./concerns/book_referenceable.js"

const TABLE = "materiais_especiais"

/**
 * A Material Especial (special material) that equipment can be crafted from.
 *
 * @example
 * ```ts
 * MaterialEspecial.all()
 * MaterialEspecial.find("adamante")
 * ```
 */
export class MaterialEspecial extends BaseModel {
  get description(): string | null { return (this._row.description as string) ?? null }
  /** What the material looks like, or `null`. */
  get appearance(): string | null { return (this._row.appearance as string) ?? null }
  /** Where the material comes from, or `null`. */
  get origin(): string | null { return (this._row.origin as string) ?? null }
  /** JSON array of equipment types this material can be used for. */
  get applicableTo(): unknown[] { return BaseModel.json(this._row.applicable_to, []) }
  /** JSON object with price modifier data (multiplier or flat bonus). */
  get priceModifier(): Record<string, unknown> { return BaseModel.json(this._row.price_modifier, {}) }
  /** JSON object with mechanical effects granted by the material. */
  get effects(): Record<string, unknown> { return BaseModel.json(this._row.effects, {}) }
  /** Same effects as lists of typed objects, keyed by item type. `{}` when the data has none. */
  get typedEffects(): Record<string, unknown> { return BaseModel.json(this._row.typed_effects, {}) }

  /** Returns the sourcebook page reference, or `null` if not indexed. */
  bookReference(): BookReference | null { return getBookReferenceFor(this.id, TABLE) }

  /** Returns all sourcebook page references (multi-source), or an empty array if not indexed. */
  bookReferences(): BookReference[] { return getBookReferencesFor(this.id, TABLE) }

  toH() {
    return {
      id: this.id, name: this.name, description: this.description,
      applicable_to: this.applicableTo, price_modifier: this.priceModifier, effects: this.effects,
      typed_effects: this.typedEffects, appearance: this.appearance, origin: this.origin,
    }
  }

  static query(): Query<MaterialEspecial> { return BaseModel.makeQuery(TABLE, MaterialEspecial) }
  static all(): MaterialEspecial[] { return MaterialEspecial.query().all() }
  static find(id: string): MaterialEspecial | null { return MaterialEspecial.query().find(id) }
  static first(): MaterialEspecial | null { return MaterialEspecial.query().first() }
  static last(): MaterialEspecial | null { return MaterialEspecial.query().last() }
  static count(): number { return MaterialEspecial.query().count() }
}
