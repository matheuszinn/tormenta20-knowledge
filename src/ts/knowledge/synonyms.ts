/**
 * Synonym dictionary for the Knowledge Engine — **versioned and reviewed**.
 *
 * ## What this is
 *
 * A small, explicit map from a **colloquial token** to the **canonical token(s)**
 * the Tormenta20 database actually uses. It exists because some words a player
 * types never appear in the data: `atk` is always `ataque`, `vida` is stored as
 * `pv`, and nobody wrote the verb `assustar` in an effect payload. Token
 * matching (see `./query.ts`) cannot invent that link; only a dictionary can.
 *
 * It is **not** a stemmer, a fuzzy matcher or an embedded model. Regular
 * plural/singular and one-letter typos are handled in `./query.ts`
 * (`expandSlotsWithVocabulary`); this file holds only word → word links. Every entry below was justified by a
 * query against `db/tormenta20.sqlite3` — the canonical term is always a token
 * that exists in the base (documented per entry).
 *
 * ## Contract
 *
 * - {@link SYNONYMS} maps a normalized token (lowercase, no accents — the form
 *   `normalize` produces) to its canonical alternatives.
 * - {@link expandToken} returns those alternatives (`[]` when there is no
 *   entry, i.e. the token is already canonical).
 * - {@link expandTokens} builds the matching *slots* used by the search APIs:
 *   one slot per distinct query token, and each slot keeps the **original**
 *   token as an alternative next to the canonical ones. Expansion is therefore
 *   **additive**: a synonym widens what can match, it never discards what the
 *   user typed.
 * - Matching never rewrites user-facing text. Evidence snippets and
 *   `SearchResult.name`/`.description` keep the original spelling; the
 *   dictionary only influences which entities are considered.
 *
 * ## Versioning
 *
 * {@link SYNONYMS_VERSION} is bumped whenever an entry is added, changed or
 * removed. Bump the minor version for additions, the major for removals or
 * re-targets (a removed synonym silently loses recall, so it must be visible in
 * a diff). This constant is the audit trail the SPEC §6.2 asks for: a reviewed,
 * extensible dictionary rather than an opaque embedding table.
 *
 * ## How to add the next synonym
 *
 * 1. Verify the **canonical** term really exists in the base, e.g.
 *    `sqlite3 db/tormenta20.sqlite3 "select id,name from pericias"` or by
 *    running `searchKnowledge`/`searchEffects` with the canonical term.
 * 2. Only add the entry when the colloquial token is genuinely absent from the
 *    data (or is a table abbreviation like `atk`).
 * 3. Add it below with a comment stating the justification, bump
 *    {@link SYNONYMS_VERSION}, and add a spec in
 *    `spec/ts/knowledge/tokenization.test.ts`.
 */

/**
 * Version of {@link SYNONYMS}. Bump on every edit (see the module docs).
 *
 * - `1.0.0` — first reviewed set: table abbreviations (`atk`, `crit`, `hp`),
 *   `vida` → `pv`, and the fear/intimidation family → `intimidacao`.
 */
export const SYNONYMS_VERSION = "2.0.0"

/**
 * Colloquial token → canonical token(s) that exist in the database.
 *
 * Keys and values are **normalized** (lowercase, accents stripped, `normalize`
 * output). A value may list more than one canonical token when the base uses
 * two spellings for the same idea (that is why the map holds arrays).
 *
 * Every value was checked against `db/tormenta20.sqlite3`:
 *
 * | key | value | justification |
 * |---|---|---|
 * | `atk` | `ataque` | 10 entity names contain `ataque` and every attack power describes one; `atk` occurs in no table. |
 * | `atkcrit` | `critico` | `regras.critico` ("Acerto Crítico") and `critical_improvement`; `atkcrit` occurs in no table. |
 * | `crit` | `critico` | same target; `crit` occurs in no table. |
 * | `hp` | `pv` | `magias.effects[].attribute` uses `pv`; `hp` occurs in no table. |
 * | `vida` | `pv` | `pv` is the stored spelling (`attribute: "pv"`, `PV_improvement`); `vida` appears only in prose. |
 * | `pv` | `pv` | already canonical — listed so the canonical choice is auditable. |
 * | `assustar` | `intimidacao` | `pericias.id = "intimidacao"`; the verb only appears in prose ("Você pode assustar ou coagir…"). |
 * | `assustador` | `intimidacao` | same target; the adjective occurs in no table. |
 * | `assustadora` | `intimidacao` | same target (feminine form). |
 * | `amedrontar` | `intimidacao` | same target; the verb occurs in no table. |
 * | `intimidar` | `intimidacao` | same target — the SPEC §9 example "como funciona intimidar" must reach `pericia:intimidacao`. |
 * | `curar` | `cura` | `pericias.id = "cura"` and `magias.effects[].type = "cura"`; `curar` is only the verb form ("Curar Ferimentos"). |
 *
 * Multi-word colloquialisms need no entry: `"bônus de ataque"` tokenizes to
 * `bonus` + `ataque` (`de` is a stopword), and `"perícia de furtividade"` to
 * `pericia` + `furtividade` — the discriminating word already survives.
 *
 * The map is frozen; treat it as data, not code.
 */
export const SYNONYMS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  atk: Object.freeze(["ataque"]),
  atkcrit: Object.freeze(["critico"]),
  crit: Object.freeze(["critico"]),
  hp: Object.freeze(["pv"]),
  vida: Object.freeze(["pv"]),
  pv: Object.freeze(["pv"]),
  assustar: Object.freeze(["intimidacao"]),
  assustador: Object.freeze(["intimidacao"]),
  assustadora: Object.freeze(["intimidacao"]),
  amedrontar: Object.freeze(["intimidacao"]),
  intimidar: Object.freeze(["intimidacao"]),
  curar: Object.freeze(["cura"]),
  // ── vocabulário coloquial (2.0.0) ─────────────────────────────────────────
  // Palavra que o jogador usa → palavra que o livro usa. Escrito a partir das
  // perguntas vagas de `eval/cases/nl-vagas.json` (grupo "ajuste"); o grupo
  // "controle" não guiou nenhuma entrada. Formas canônicas ausentes do dado são
  // descartadas na busca (`contentSlots`), mas toda entrada aqui foi conferida.
  morreu: Object.freeze(["morto", "morta", "cadaver"]),
  morrer: Object.freeze(["morte", "morto"]),
  falecido: Object.freeze(["morto", "cadaver"]),
  defunto: Object.freeze(["cadaver", "morto"]),
  ressuscitar: Object.freeze(["ressurreicao", "reviver"]),
  reviver: Object.freeze(["ressuscitar", "ressurreicao"]),
  voltar: Object.freeze(["volta"]),
  mintam: Object.freeze(["mentir", "mentira"]),
  minta: Object.freeze(["mentir", "mentira"]),
  mente: Object.freeze(["mentir", "mentira"]),
  mentiroso: Object.freeze(["mentir", "mentira"]),
  pensando: Object.freeze(["pensamentos", "pensamento"]),
  pensar: Object.freeze(["pensamentos", "pensamento"]),
  pensa: Object.freeze(["pensamentos", "pensamento"]),
  despencar: Object.freeze(["queda", "cair"]),
  despenca: Object.freeze(["queda", "cair"]),
  tombo: Object.freeze(["queda"]),
  mexer: Object.freeze(["mover", "movimento", "imovel"]),
  mexe: Object.freeze(["mover", "movimento", "imovel"]),
  parado: Object.freeze(["imovel"]),
  afogar: Object.freeze(["respirar", "submerso", "agua"]),
  afogado: Object.freeze(["respirar", "submerso", "agua"]),
  mergulhar: Object.freeze(["submerso", "agua"]),
  mar: Object.freeze(["agua"]),
  golpe: Object.freeze(["dano", "ataque"]),
  golpes: Object.freeze(["dano", "ataque"]),
  amigo: Object.freeze(["aliado"]),
  amiga: Object.freeze(["aliado"]),
  amigos: Object.freeze(["aliados", "aliado"]),
  companheiro: Object.freeze(["aliado"]),
  veias: Object.freeze(["sangue"]),
  veia: Object.freeze(["sangue"]),
  estatua: Object.freeze(["petrificado", "petrificar", "pedra"]),
  estatuas: Object.freeze(["petrificado", "petrificar", "pedra"]),
  paralisa: Object.freeze(["paralisado", "paralisia", "paralisar"]),
  paralisar: Object.freeze(["paralisado", "paralisia"]),
  vista: Object.freeze(["visao", "enxergar"]),
  medroso: Object.freeze(["medo"]),
  medrosa: Object.freeze(["medo"]),
  alcoolatra: Object.freeze(["bebida", "alcool"]),
  bebado: Object.freeze(["bebida", "alcool"]),
  bebada: Object.freeze(["bebida", "alcool"]),
  orfao: Object.freeze(["orfaos", "pais"]),
  orfa: Object.freeze(["orfaos", "pais"]),
  roubando: Object.freeze(["roubar", "furtar"]),
  roubar: Object.freeze(["furtar", "furto"]),
  arrombar: Object.freeze(["fechadura", "fechaduras", "abrir"]),
  cadeado: Object.freeze(["fechadura", "fechaduras", "tranca"]),
  cadeados: Object.freeze(["fechaduras", "fechadura", "tranca"]),
  lojas: Object.freeze(["comprar", "compra", "preco", "desconto"]),
  loja: Object.freeze(["comprar", "compra", "preco", "desconto"]),
  barato: Object.freeze(["desconto", "preco"]),
  estimacao: Object.freeze(["mascote", "companheiro", "animal"]),
  pet: Object.freeze(["mascote", "companheiro", "animal"]),
})

/**
 * Canonical token(s) for one colloquial token.
 *
 * Returns an empty array when the token has no entry — which means "this token
 * is already canonical", not "no match".
 *
 * @example
 * ```ts
 * expandToken("atk")   // ["ataque"]
 * expandToken("vida")  // ["pv"]
 * expandToken("dano")  // []
 * ```
 */
export function expandToken(token: string): readonly string[] {
  return SYNONYMS[token] ?? []
}

/**
 * Builds the matching **slots** for a list of query tokens.
 *
 * One slot per distinct token, in first-occurrence order. Each slot lists the
 * **original** token first, followed by its canonical alternatives — so a
 * synonym widens the match without dropping the spelling the user typed. A text
 * satisfies a slot when any of its alternatives is present as a whole token.
 *
 * @example
 * ```ts
 * expandTokens(["atk", "dano"])
 * // [["atk", "ataque"], ["dano"]]
 * ```
 */
export function expandTokens(tokens: readonly string[]): readonly (readonly string[])[] {
  const slots: string[][] = []
  const seen = new Set<string>()
  for (const token of tokens) {
    if (token.length === 0 || seen.has(token)) continue
    seen.add(token)
    const slot = [token]
    for (const canonical of expandToken(token)) {
      if (!slot.includes(canonical)) slot.push(canonical)
    }
    slots.push(slot)
  }
  return slots
}
