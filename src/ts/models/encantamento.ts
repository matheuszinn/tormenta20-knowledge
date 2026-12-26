import { BaseModel } from "./base.js"
import { Query } from "../query.js"
import { getBookReferenceFor, getBookReferencesFor, type BookReference } from "./concerns/book_referenceable.js"

const TABLE = "encantamentos"

/** What kind of item the enchantment applies to. */
export type EncantamentoCategoria = "arma" | "armadura" | "esoterico" | "acessorio"

/**
 * An Encantamento (magical enchantment) that can be applied to weapons or armor/shields.
 *
 * @example
 * ```ts
 * Encantamento.armas().all()
 * Encantamento.armadurasEscudos().all()
 * Encantamento.escudoOnly().all()
 * Encantamento.find("afiado")
 * ```
 */
export class Encantamento extends BaseModel {
  get description(): string | null { return (this._row.description as string) ?? null }
  /** Item kind when it is neither weapon nor armor (e.g. `"vestuário"`), or `null`. */
  get aplicaSeA(): string | null { return (this._row.aplica_se_a as string) ?? null }
  get categoria(): EncantamentoCategoria { return this._row.categoria as EncantamentoCategoria }
  /** `true` if this enchantment can only be applied to shields (not regular armors). */
  get escudoOnly(): boolean { return BaseModel.bool(this._row.escudo_only) }
  /** `true` if this enchantment counts as two enchantment slots. */
  get contaComoDois(): boolean { return BaseModel.bool(this._row.conta_como_dois) }
  /** `true` if this is a curse (negative effect on the wielder) rather than a positive enchantment. */
  get maldicao(): boolean { return BaseModel.bool(this._row.maldicao) }
  /** JSON array of prerequisite descriptors. */
  get prerequisitos(): unknown[] { return BaseModel.json(this._row.prerequisitos, []) }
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
      id: this.id, name: this.name, description: this.description, categoria: this.categoria,
      escudo_only: this.escudoOnly, conta_como_dois: this.contaComoDois, maldicao: this.maldicao,
      prerequisitos: this.prerequisitos, efeito: this.efeito, effects: this.effects,
      aplica_se_a: this.aplicaSeA,
    }
  }

  static query(): Query<Encantamento> { return BaseModel.makeQuery(TABLE, Encantamento) }
  static all(): Encantamento[] { return Encantamento.query().all() }
  static find(id: string): Encantamento | null { return Encantamento.query().find(id) }
  static first(): Encantamento | null { return Encantamento.query().first() }
  static last(): Encantamento | null { return Encantamento.query().last() }
  static count(): number { return Encantamento.query().count() }

  /** Returns enchantments that apply to weapons. */
  static armas(): Query<Encantamento> { return Encantamento.query().where("categoria = ?", "arma") }
  /** Returns enchantments that apply to armors and shields. */
  static armadurasEscudos(): Query<Encantamento> { return Encantamento.query().where("categoria = ?", "armadura") }
  /** Returns armor/shield enchantments applicable only to shields. */
  static escudoOnly(): Query<Encantamento> { return Encantamento.query().where("escudo_only = 1") }
  /** Returns curses (negative enchantments). */
  static maldicoes(): Query<Encantamento> { return Encantamento.query().where("maldicao = 1") }
  /** Returns regular (non-curse) enchantments. */
  static naoMaldicoes(): Query<Encantamento> { return Encantamento.query().where("maldicao IS NULL OR maldicao = 0") }
}
