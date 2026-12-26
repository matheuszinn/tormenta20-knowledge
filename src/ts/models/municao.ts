import { BaseModel } from "./base.js"
import { Query } from "../query.js"
import { getBookReferenceFor, getBookReferencesFor, type BookReference } from "./concerns/book_referenceable.js"

const TABLE = "municoes"

/**
 * A Munição (ammunition pack) in Tormenta20.
 *
 * Each record is a pack (e.g. 20 arrows) with its price and the weapons that
 * fire it. A weapon points back to its ammunition through `Arma#ammunition`.
 *
 * @example
 * ```ts
 * Municao.find("flechas")
 * Municao.paraArma("arco_longo").all()
 * ```
 */
export class Municao extends BaseModel {
  /** Price of the pack in tibares. */
  get preco(): number | null { return (this._row.preco as number) ?? null }
  /** Units per pack. */
  get quantidade(): number | null { return (this._row.quantidade as number) ?? null }
  /** Weight in spaces (espaços). */
  get espacos(): number | null { return (this._row.espacos as number) ?? null }
  /** Ids of the weapons (`armas`) that use this ammunition. */
  get armasCompativeis(): string[] { return BaseModel.json(this._row.armas_compativeis, []) }
  /** Special rules, such as the reload action. */
  get especial(): Record<string, unknown> { return BaseModel.json(this._row.especial, {}) }
  get description(): string | null { return (this._row.description as string) ?? null }

  /** Returns the sourcebook page reference, or `null` if not indexed. */
  bookReference(): BookReference | null { return getBookReferenceFor(this.id, TABLE) }

  /** Returns all sourcebook page references (multi-source), or an empty array if not indexed. */
  bookReferences(): BookReference[] { return getBookReferencesFor(this.id, TABLE) }

  toH() {
    return {
      id: this.id, name: this.name, preco: this.preco, quantidade: this.quantidade,
      espacos: this.espacos, armas_compativeis: this.armasCompativeis, especial: this.especial,
      description: this.description, data: this.data,
    }
  }

  static query(): Query<Municao> { return BaseModel.makeQuery(TABLE, Municao) }
  static all(): Municao[] { return Municao.query().all() }
  static find(id: string): Municao | null { return Municao.query().find(id) }
  static first(): Municao | null { return Municao.query().first() }
  static last(): Municao | null { return Municao.query().last() }
  static count(): number { return Municao.query().count() }

  /** Ammunition fired by the weapon `armaId`. */
  static paraArma(armaId: string): Query<Municao> {
    return Municao.query().where("EXISTS (SELECT 1 FROM json_each(armas_compativeis) WHERE value = ?)", armaId)
  }
}
