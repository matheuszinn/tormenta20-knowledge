import { Query } from "../query.js"

const TABLE = "revisao_bonus"

/**
 * Revisão de um bônus para um alvo (perícia ou atributo): diz se o que um
 * registro dá àquele alvo é fixo ou situacional. É metadado, como o
 * {@link IndiceRemissivo}: não tem `id`, a chave é (`alvo`, `tabela`,
 * `registroId`). Sem linha, o bônus ainda não foi revisado.
 *
 * @example
 * ```ts
 * RevisaoBonus.forAlvo("enganacao")
 * ```
 */
export class RevisaoBonus {
  constructor(private readonly _row: Record<string, unknown>) {}

  /** Slug da perícia ou do atributo (`"enganacao"`, `"carisma"`). */
  get alvo(): string { return this._row.alvo as string }
  /** Tabela do registro revisado. */
  get tabela(): string { return this._row.tabela as string }
  /** ID do registro em `tabela`. */
  get registroId(): string { return this._row.registro_id as string }
  /** `true` se o bônus só vale em certa condição. */
  get situacional(): boolean { return this._row.situacional === 1 }
  /** Quando o bônus situacional vale; `null` nos fixos. */
  get condicao(): string | null { return (this._row.condicao as string) ?? null }

  toH() {
    return {
      alvo: this.alvo,
      tabela: this.tabela,
      registro_id: this.registroId,
      situacional: this.situacional,
      condicao: this.condicao,
    }
  }

  static query(): Query<RevisaoBonus> { return new Query(TABLE, (row) => new RevisaoBonus(row)) }
  static all(): RevisaoBonus[] { return RevisaoBonus.query().all() }
  static count(): number { return RevisaoBonus.query().count() }

  /** Revisões de um alvo, ordenadas por tabela e registro. */
  static forAlvo(alvo: string): RevisaoBonus[] {
    return RevisaoBonus.query().where("alvo = ?", alvo).order("tabela, registro_id").all()
  }
}
