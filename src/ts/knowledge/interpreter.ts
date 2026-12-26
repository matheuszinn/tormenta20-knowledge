/**
 * Interpretador determinístico de perguntas — a camada NL→tool do Knowledge
 * Engine, em PT-BR, **sem LLM, sem rede e sem embeddings**.
 *
 * ## Por que existe
 *
 * A medição de `docs/knowledge-query.md` §18.4 mostrou que o gargalo das
 * perguntas naturais não é o retrieval: a mesma pergunta crua acerta 12/15,
 * mas a chamada **roteada** (a ferramenta certa com o argumento canônico)
 * acerta 15/15. Este módulo faz esse roteamento. Ele traduz a pergunta para
 * uma das quatro ferramentas públicas e devolve o argumento decisivo
 * (`query`, `target` ou `id`) já canônico — nunca um argumento que a camada de
 * ferramentas não aceite (ver `USABLE_ENTITY_TYPES` em `mcp/validate.ts`) e
 * nunca um `EntityType` inventado.
 *
 * O golden é `eval/cases/nl-eval.json`: cada caso traz a pergunta crua e o
 * `expectedCall` que a responde. O spec `spec/ts/knowledge/interpreter.test.ts`
 * compara ferramenta + argumento decisivo contra esse arquivo.
 *
 * ## Contrato
 *
 * - {@link interpretQuestion} é **pura** em relação ao mundo externo: mesma
 *   entrada ⇒ mesma saída (sem `Date`, sem `Math.random`, sem
 *   `localeCompare`; toda ordenação é comparação de string crua ou ordem do
 *   banco).
 * - Devolve `null` quando a pergunta não tem conteúdo (vazia, só espaços ou só
 *   pontuação) — o chamador decide o que fazer.
 * - Quando nenhuma regra casa, devolve o **baseline**:
 *   `search_knowledge({ query: <pergunta original> })`.
 * - O texto devolvido como `query` preserva a **grafia do usuário** quando vem
 *   da pergunta (inclusive acentos: `"explosão"`) e é a forma canônica do dado
 *   quando vem de uma tabela (`"curar ferimentos"`, `"Intimidação"`).
 *
 * ## Regras (primeira que casa vence)
 *
 * | # | padrão (pergunta normalizada) | ferramenta | argumentos |
 * |---|---|---|---|
 * | R1 | `o que acontece (quando\|se) … <condição>`, `o que a condição …`, `efeito da condição …` | `get_entity` | `id` = condição resolvida em `condicoes` |
 * | R2 | `<classe>` presente **e** palavra de intenção de classe (`ganha`, `nível`, `perícias`, `vida`/`pv`, `proficiências`, `habilidades`, `progressão`, `classe`) | `get_entity` | `id` = classe resolvida em `classes` |
 * | R3 | `como funciona X`, `qual a regra de X`, `o que significa X` | `search_rules` | `query` = X (sem artigo inicial) |
 * | R4 | `<magia\|poção>` + (`qual`/`que`/`tem`/`existe`/verbo de conjuração) + conceito | `search_knowledge` | `query` = conceito; `types` = `["magia"]` ou `["pocao"]` |
 * | R5 | `bônus (de\|em) X`, `X bônus`, `mais X`, `<verbo de modificador> … X` | `search_effects` | `target` = X canônico; `entityTypes`/`classId` quando a pergunta os nomeia |
 * | R6 | `<tipo> de <termo>` (pergunta de termo, 1–3 palavras, sem marcador interrogativo) | `search_knowledge` | `query` = termo; `types` = `[tipo]` |
 * | R7 | qualquer outra coisa | `search_knowledge` | `query` = pergunta original |
 *
 * ## Canonicalização do alvo de efeito (R5)
 *
 * A ordem é fixa e auditável: (1) **perícia** de `pericias` — o `name` impresso
 * (`"assustador"` → sinônimo `intimidacao` → `"Intimidação"`); (2) **atributo**
 * — nome completo capitalizado (`"destreza"` → `"Destreza"`); (3) **termo de
 * efeito** que existe nos payloads (`"atk"` → `"ataque"`). Nada é inventado:
 * uma palavra que não resolve em nenhum dos três não vira `target` e a pergunta
 * cai para a próxima regra.
 *
 * ## Regra R4: por que poção resolve para a magia e magia não
 *
 * Uma **poção** não tem payload de efeito próprio: o dado diz qual magia ela
 * armazena (`pocoes.spell_id`) e é essa magia que descreve o efeito. Por isso o
 * conceito da pergunta é casado com os nomes das magias **armazenadas em
 * poções** (com sinônimo: `cura` ⇄ `curar`), e a consulta vira o nome dessa
 * magia (`"cura mais de 20 de vida"` → `"curar ferimentos"`).
 *
 * Já a pergunta de magia **descreve um efeito**, não escolhe uma magia: o dado
 * tem duas magias com "Explosão" no nome (`explosao_de_chamas`,
 * `explosao_caleidoscopica`) e a resposta certa é `bola_de_fogo`, cuja descrição
 * diz "cria uma poderosa explosão". Decidir *qual* magia é papel do ranking, não
 * do interpretador — então aqui a consulta é o **núcleo nominal** da pergunta
 * ("explosão"), na grafia do usuário.
 *
 * ## Versionamento
 *
 * {@link INTERPRETER_VERSION} é incrementado a cada mudança de regra, como
 * `SYNONYMS_VERSION`: as regras são um contrato revisado, não um detalhe de
 * implementação. Adição de padrão ⇒ minor; remoção/retarget ⇒ major (uma regra
 * removida muda silenciosamente o roteamento e precisa aparecer no diff).
 */

import { Classe } from "../models/classe.js"
import { Condicao } from "../models/condicao.js"
import { Magia } from "../models/magia.js"
import { Pericia } from "../models/pericia.js"
import { Pocao } from "../models/pocao.js"
import { normalize, tokenizeQuery } from "./normalize.js"
import { expandToken } from "./synonyms.js"
import type { EntityType } from "./types.js"
import { ALIAS_PARA_TIPO } from "../registro.js"

/**
 * Versão das regras de {@link interpretQuestion}. Bump a cada edição (ver o
 * cabeçalho do módulo).
 *
 * - `1.0.0` — primeiro conjunto revisado contra `eval/cases/nl-eval.json`
 *   (15/15): condição, classe, regra, escopo magia/poção, modificador,
 *   termo prefixado por tipo e o baseline.
 */
export const INTERPRETER_VERSION = "1.1.0"

/** As quatro ferramentas públicas que o interpretador pode devolver. */
export type InterpretedTool = "search_knowledge" | "get_entity" | "search_effects" | "search_rules"

/**
 * Uma chamada de ferramenta interpretada.
 *
 * `args` carrega sempre o **argumento decisivo** (`query`, `target` ou `id`)
 * mais os filtros que a própria pergunta nomeia (`types`, `entityTypes`,
 * `classId`, `type`). Nunca traz `limit`: o limite é política do host.
 */
export interface InterpretedCall {
  tool: InterpretedTool
  /** O argumento decisivo: `query`, `target` ou `id`. */
  args: Record<string, unknown>
}

// ── Palavras ─────────────────────────────────────────────────────────────────

/** Uma palavra da pergunta: a grafia original e a forma normalizada. */
interface Word {
  readonly raw: string
  readonly norm: string
}

/** Pontuação nas bordas (`"armadura?"` → `"armadura"`), preservando o miolo. */
const EDGE_PUNCTUATION = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu

function trimPunctuation(raw: string): string {
  return raw.replace(EDGE_PUNCTUATION, "")
}

/**
 * Divide a pergunta em palavras preservando a grafia de cada uma.
 *
 * `norm` é `""` para uma palavra que é só pontuação; essas palavras nunca são
 * conteúdo nem stopword — apenas ruído que a montagem da frase descarta.
 */
function wordsOf(question: string): Word[] {
  return question
    .split(/\s+/)
    .filter((raw) => raw.length > 0)
    .map((raw) => ({ raw, norm: normalize(raw) }))
}

/** Artigo/possessivo inicial que a frase canônica não carrega. */
const ARTICLES: ReadonlySet<string> = new Set([
  "o",
  "a",
  "os",
  "as",
  "um",
  "uma",
  "uns",
  "umas",
  "meu",
  "minha",
  "meus",
  "minhas",
])

/** Contrações/preposições que abrem um complemento nominal. */
const CONNECTORS: ReadonlySet<string> = new Set(["de", "do", "da", "dos", "das"])

/** Preposições que encerram o núcleo nominal de um conceito. */
const COMPLEMENTS: ReadonlySet<string> = new Set([
  "de",
  "do",
  "da",
  "dos",
  "das",
  "em",
  "no",
  "na",
  "com",
  "para",
  "por",
  "que",
])

/**
 * `true` para o que `tokenizeQuery` descartaria: pontuação e palavras
 * funcionais. É a mesma lista revisada de `./normalize.ts` — o interpretador
 * não mantém a sua.
 */
function isStopword(word: Word): boolean {
  return word.norm.length === 0 || tokenizeQuery(word.norm).length === 0
}

/** Junta as palavras na grafia original, sem pontuação de borda. */
function phraseOf(words: readonly Word[]): string {
  const parts: string[] = []
  for (const word of words) {
    const cleaned = trimPunctuation(word.raw)
    if (cleaned.length > 0) parts.push(cleaned)
  }
  return parts.join(" ")
}

// ── Vocabulário de tipo ──────────────────────────────────────────────────────

/**
 * Palavra da pergunta (normalizada) → `EntityType` real. Vem de `aliases` no
 * registro de tabelas (`src/schema/tabelas.json`).
 *
 * Só valores que existem em `EntityType` e em `USABLE_ENTITY_TYPES` estão aqui:
 * o interpretador nunca publica um tipo que a camada de ferramentas recusaria.
 * Plurais e femininos são entradas separadas porque a comparação é por token
 * exato (`"armadura"` nunca casa com `"arma"`).
 */
const TYPE_WORDS: Readonly<Record<string, EntityType>> = ALIAS_PARA_TIPO

/** Tipos que uma pergunta de magia/poção restringe (R4). */
const SCOPE_WORDS: Readonly<Record<string, EntityType>> = Object.freeze({
  magia: "magia",
  magias: "magia",
  pocao: "pocao",
  pocoes: "pocao",
})

/**
 * Nomes impressos dos atributos, indexados pela forma normalizada (nome
 * completo **e** abreviação usada por `magias.effects[].attribute`). É o alvo
 * canônico que `searchEffects` reconhece (ver `ATTRIBUTE_ALIAS_GROUPS` em
 * `./effects.ts`).
 */
const ATTRIBUTE_NAMES: Readonly<Record<string, string>> = Object.freeze({
  forca: "Força",
  for: "Força",
  destreza: "Destreza",
  des: "Destreza",
  constituicao: "Constituição",
  con: "Constituição",
  inteligencia: "Inteligência",
  int: "Inteligência",
  sabedoria: "Sabedoria",
  sab: "Sabedoria",
  carisma: "Carisma",
  car: "Carisma",
})

/**
 * Termos que existem como alvo nos payloads de efeito (`EFFECT_TYPE_TERMS` em
 * `./effects.ts` traduz os `type` em inglês para exatamente estes tokens):
 * `attack_improvement` → `ataque`, `damage_improvement` → `dano`, etc.
 */
const EFFECT_TARGET_TERMS: ReadonlySet<string> = new Set([
  "ataque",
  "dano",
  "defesa",
  "pericia",
  "critico",
  "pv",
  "pm",
  "cd",
  "custo",
  "manobra",
  "alcance",
  "deslocamento",
  "cura",
  "resistencia",
  "todos_os_testes",
])

// ── Vocabulário de nome (classes, condições, perícias) ───────────────────────

interface NamedRow {
  readonly id: string
  readonly name: string
}

function classeRows(): NamedRow[] {
  return Classe.all().map((classe) => ({ id: classe.id, name: classe.name }))
}

function condicaoRows(): NamedRow[] {
  return Condicao.all().map((condicao) => ({ id: condicao.id, name: condicao.name }))
}

/**
 * Resolve a entidade nomeada na pergunta: `id` da linha cujo `name` ou `id`
 * aparece como **sequência de tokens inteira** no texto normalizado.
 *
 * Determinístico: vence o nome com mais tokens (o mais específico) e, no
 * empate, o menor `id` (comparação crua). Nada de `localeCompare`.
 */
function matchNamed(rows: readonly NamedRow[], normalizedQuestion: string): string | null {
  const haystack = ` ${normalizedQuestion} `
  let bestId: string | null = null
  let bestTokens = 0

  for (const row of rows) {
    for (const label of [row.name, row.id]) {
      const needle = normalize(label)
      if (needle.length === 0) continue
      if (!haystack.includes(` ${needle} `)) continue
      const tokens = needle.split(" ").length
      if (tokens > bestTokens || (tokens === bestTokens && bestId !== null && row.id < bestId)) {
        bestId = row.id
        bestTokens = tokens
      }
    }
  }

  return bestId
}

/** `id`/`name` normalizados de `pericias` → nome impresso (`"Intimidação"`). */
function skillNames(): Map<string, string> {
  const names = new Map<string, string>()
  for (const pericia of Pericia.all()) {
    for (const label of [pericia.id, pericia.name]) {
      const key = normalize(label)
      if (key.length > 0 && !names.has(key)) names.set(key, pericia.name)
    }
  }
  return names
}

/** Alternativas de um token: ele mesmo + os sinônimos revisados. */
function alternativesOf(token: string): string[] {
  const alternatives = [token]
  for (const alternative of expandToken(token)) {
    if (!alternatives.includes(alternative)) alternatives.push(alternative)
  }
  return alternatives
}

/**
 * Alvo canônico de um efeito, ou `null` quando a palavra não é um alvo.
 *
 * Ordem fixa: perícia impressa → atributo impresso → termo de efeito.
 */
function canonicalEffectTarget(token: string): string | null {
  const alternatives = alternativesOf(token)
  const skills = skillNames()
  for (const alternative of alternatives) {
    const skill = skills.get(alternative)
    if (skill !== undefined) return skill
    const attribute = ATTRIBUTE_NAMES[alternative]
    if (attribute !== undefined) return attribute
  }
  for (const alternative of alternatives) {
    if (EFFECT_TARGET_TERMS.has(alternative)) return alternative
  }
  return null
}

// ── R1 — condição ────────────────────────────────────────────────────────────

/** Como uma pergunta pergunta sobre uma condição. */
const CONDITION_INTENTS: readonly string[] = [
  "o que acontece",
  "acontece quando",
  "acontece se",
  "o que a condicao",
  "efeito da condicao",
  "efeitos da condicao",
  "o que e a condicao",
]

function interpretCondition(normalized: string): InterpretedCall | null {
  if (!CONDITION_INTENTS.some((intent) => normalized.includes(intent))) return null
  const id = matchNamed(condicaoRows(), normalized)
  if (id === null) return null
  return { tool: "get_entity", args: { id, type: "condicao" } }
}

// ── R2 — classe ──────────────────────────────────────────────────────────────

/**
 * Palavras que transformam um nome de classe em pergunta **sobre a classe**.
 * Sem uma delas, "qual poder de guerreiro aumenta ataque?" fica com a regra de
 * efeito, que é a rota correta.
 */
const CLASS_INTENTS: ReadonlySet<string> = new Set([
  "ganha",
  "ganham",
  "nivel",
  "niveis",
  "pericia",
  "pericias",
  "vida",
  "pv",
  "pontos",
  "proficiencia",
  "proficiencias",
  "habilidade",
  "habilidades",
  "progressao",
  "classe",
  "classes",
])

function interpretClasse(normalized: string): InterpretedCall | null {
  const tokens = normalized.split(" ")
  if (!tokens.some((token) => CLASS_INTENTS.has(token))) return null
  const id = matchNamed(classeRows(), normalized)
  if (id === null) return null
  return { tool: "get_entity", args: { id, type: "classe" } }
}

// ── R3 — regra ───────────────────────────────────────────────────────────────

/**
 * Extrai o objeto de uma pergunta de regra (`"como funciona X"`,
 * `"qual a regra de X"`, `"o que significa X"`) na grafia original.
 */
function rulePhrase(words: readonly Word[]): string | null {
  const norm = words.map((word) => word.norm)
  let start = -1

  if (norm[0] === "como" && (norm[1] === "funciona" || norm[1] === "funcionam")) {
    start = 2
  } else if (norm[0] === "o" && norm[1] === "que" && norm[2] === "significa") {
    start = 3
  } else if (norm[0] === "qual" && (norm[1] === "a" || norm[1] === "e") && norm[2] === "regra") {
    start = CONNECTORS.has(norm[3] ?? "") ? 4 : 3
  }

  if (start < 0) return null

  let index = start
  while (index < words.length && ARTICLES.has(norm[index] ?? "")) index += 1
  const remainder = words.slice(index)
  if (!remainder.some((word) => !isStopword(word))) return null
  const query = phraseOf(remainder)
  return query.length > 0 ? query : null
}

function interpretRule(words: readonly Word[]): InterpretedCall | null {
  const query = rulePhrase(words)
  if (query === null) return null
  return { tool: "search_rules", args: { query } }
}

// ── R4 — magia / poção ───────────────────────────────────────────────────────

/** Verbos que introduzem o conceito de uma pergunta de magia. */
const CASTING_VERBS: ReadonlySet<string> = new Set([
  "faz",
  "fazem",
  "produz",
  "produzem",
  "cria",
  "criam",
  "conjura",
  "conjuram",
])

/** Marcadores interrogativos/existenciais de uma pergunta de escopo. */
const SCOPE_MARKERS: ReadonlySet<string> = new Set([
  "qual",
  "quais",
  "que",
  "algum",
  "alguma",
  "tem",
  "existe",
  "existem",
])

/** `true` quando `token` casa com o vocabulário, direto ou por sinônimo. */
function matchesVocabulary(token: string, vocabulary: ReadonlySet<string>): boolean {
  if (vocabulary.has(token)) return true
  return expandToken(token).some((alternative) => vocabulary.has(alternative))
}

/**
 * Nome normalizado da magia que as **poções** armazenam e cujo nome cobre o
 * núcleo do conceito; `null` quando nenhuma cobre.
 *
 * A resolução existe porque `pocoes` não tem payload de efeito: o efeito está
 * na magia (`pocoes.spell_id`). O casamento é por token, ampliado pelos
 * sinônimos revisados (`cura` ⇄ `curar`), e exige que o **primeiro** token do
 * conceito case — sem isso, qualquer conceito traria uma magia qualquer.
 */
function resolvePotionSpell(contentTokens: readonly string[]): string | null {
  const head = contentTokens[0]
  if (head === undefined) return null

  const spells = new Map<string, string>()
  for (const potion of Pocao.all()) {
    const spellId = potion.spellId
    if (!spellId || spells.has(spellId)) continue
    const spell = Magia.find(spellId)
    if (spell === null) continue
    spells.set(spellId, normalize(spell.name))
  }

  const ids = [...spells.keys()].sort()
  let best: string | null = null
  let bestScore = 0

  for (const id of ids) {
    const name = spells.get(id) ?? ""
    const vocabulary = new Set(name.split(" ").filter((token) => token.length > 0))
    for (const token of [...vocabulary]) {
      for (const alternative of expandToken(token)) vocabulary.add(alternative)
    }
    if (!matchesVocabulary(head, vocabulary)) continue
    let score = 0
    for (const token of contentTokens) {
      if (matchesVocabulary(token, vocabulary)) score += 1
    }
    if (score > bestScore) {
      best = name
      bestScore = score
    }
  }

  return best
}

/**
 * R4 — pergunta com escopo explícito (`magia`, `poção`).
 *
 * O conceito é o trecho depois do verbo de conjuração ou do `que`, sem artigo
 * inicial e **até a primeira preposição de complemento**: é o núcleo nominal
 * (`"uma explosão de fogo"` → `"explosão"`). As palavras do núcleo são filtradas
 * por `isStopword`, o que remove o preenchimento conversacional da pergunta
 * (`"cura mais de 20"` → `"cura"`).
 */
function interpretScopedSearch(words: readonly Word[]): InterpretedCall | null {
  const norm = words.map((word) => word.norm)

  let scopeIndex = -1
  let scopeType: EntityType | null = null
  for (let index = 0; index < norm.length; index += 1) {
    const type = SCOPE_WORDS[norm[index] ?? ""]
    if (type !== undefined) {
      scopeIndex = index
      scopeType = type
      break
    }
  }
  if (scopeType === null) return null
  if (!norm.some((token) => SCOPE_MARKERS.has(token) || CASTING_VERBS.has(token))) return null

  let start = -1
  for (let index = scopeIndex + 1; index < norm.length; index += 1) {
    const token = norm[index] ?? ""
    if (CASTING_VERBS.has(token) || token === "que") {
      start = index + 1
      break
    }
  }
  if (start < 0) start = scopeIndex + 1

  let index = start
  while (index < words.length) {
    const token = norm[index] ?? ""
    if (ARTICLES.has(token) || CASTING_VERBS.has(token)) {
      index += 1
      continue
    }
    break
  }

  let end = words.length
  let seenContent = false
  for (let cursor = index; cursor < words.length; cursor += 1) {
    const token = norm[cursor] ?? ""
    if (COMPLEMENTS.has(token) && seenContent) {
      end = cursor
      break
    }
    if (!isStopword(words[cursor]!)) seenContent = true
  }

  const contentWords = words.slice(index, end).filter((word) => !isStopword(word))
  if (contentWords.length === 0) return null

  const contentTokens = contentWords.map((word) => word.norm)
  if (scopeType === "pocao") {
    const spell = resolvePotionSpell(contentTokens)
    if (spell !== null) {
      return { tool: "search_knowledge", args: { query: spell, types: [scopeType] } }
    }
  }

  return { tool: "search_knowledge", args: { query: phraseOf(contentWords), types: [scopeType] } }
}

// ── R5 — modificador (bônus, penalidade, "mais X") ───────────────────────────

/** Verbos que dizem "esta entidade melhora alguma coisa". */
const MODIFIER_VERBS: ReadonlySet<string> = new Set([
  "deixa",
  "deixam",
  "torna",
  "tornam",
  "melhora",
  "melhoram",
  "aumenta",
  "aumentam",
  "concede",
  "concedem",
  "ganha",
  "ganham",
])

/** Quantas palavras de conteúdo são tentadas ao procurar o alvo. */
const TARGET_PROBES = 3

function targetAfter(words: readonly Word[], start: number): string | null {
  let probed = 0
  for (let index = start; index < words.length && probed < TARGET_PROBES; index += 1) {
    const word = words[index]!
    if (isStopword(word)) continue
    probed += 1
    const target = canonicalEffectTarget(word.norm)
    if (target !== null) return target
  }
  return null
}

function targetBefore(words: readonly Word[], start: number): string | null {
  let probed = 0
  for (let index = start; index >= 0 && probed < TARGET_PROBES; index -= 1) {
    const word = words[index]!
    if (isStopword(word)) continue
    probed += 1
    const target = canonicalEffectTarget(word.norm)
    if (target !== null) return target
  }
  return null
}

/**
 * R5 — pergunta de modificador.
 *
 * Precedência do alvo, do mais explícito ao mais solto:
 *
 * 1. `bônus` — o complemento (`"bônus de X"`) ou, quando não há complemento, a
 *    palavra imediatamente antes (`"X bônus"`);
 * 2. `mais` — a palavra seguinte (`"deixa … mais X"`, `"tem … e mais X"`);
 * 3. verbo de modificador — a palavra seguinte (`"aumenta atk e dano"`).
 *
 * `entityTypes` é preenchido quando a pergunta nomeia um tipo (ver
 * {@link TYPE_WORDS}); `classId` quando ela nomeia uma classe — é o filtro que
 * separa `valentao_guerreiro` de `valentao_lutador`.
 */
function interpretEffects(words: readonly Word[], normalized: string): InterpretedCall | null {
  const norm = words.map((word) => word.norm)
  let target: string | null = null

  const bonusIndex = norm.indexOf("bonus")
  if (bonusIndex >= 0) {
    target = targetAfter(words, bonusIndex + 1) ?? targetBefore(words, bonusIndex - 1)
  } else {
    const maisIndex = norm.indexOf("mais")
    if (maisIndex >= 0) target = targetAfter(words, maisIndex + 1)
    if (target === null) {
      const verbIndex = norm.findIndex((token) => MODIFIER_VERBS.has(token))
      if (verbIndex >= 0) target = targetAfter(words, verbIndex + 1)
    }
  }

  if (target === null) return null

  const args: Record<string, unknown> = { target }
  const types: EntityType[] = []
  for (const token of norm) {
    const type = TYPE_WORDS[token]
    if (type !== undefined && !types.includes(type)) types.push(type)
  }
  if (types.length > 0) args["entityTypes"] = types
  const classId = matchNamed(classeRows(), normalized)
  if (classId !== null) args["classId"] = classId
  return { tool: "search_effects", args }
}

// ── R6 — termo prefixado pelo tipo ("perícia de furtividade") ────────────────

/** Máximo de palavras de conteúdo depois de `<tipo> de`. */
const TYPED_TERM_MAX = 3

/** Marcadores que fazem da pergunta uma pergunta, não um termo digitado. */
const INTERROGATIVES: ReadonlySet<string> = new Set([
  "que",
  "qual",
  "quais",
  "quem",
  "onde",
  "quando",
  "como",
  "quanto",
  "quanta",
  "quantos",
  "quantas",
])

/**
 * R6 — o usuário digita um termo com o tipo na frente (`"perícia de
 * furtividade"`). A resposta certa é a busca livre pelo termo, restrita ao
 * tipo nomeado; manter o prefixo só atrapalharia o ranking.
 *
 * Só dispara para um **termo**, não para uma pergunta: um marcador
 * interrogativo em qualquer posição devolve a pergunta ao baseline, porque
 * aí o prefixo é parte do assunto e não scaffolding.
 */
function interpretTypedTerm(words: readonly Word[]): InterpretedCall | null {
  const norm = words.map((word) => word.norm)
  if (norm.some((token) => INTERROGATIVES.has(token))) return null

  let index = 0
  while (index < norm.length && ARTICLES.has(norm[index] ?? "")) index += 1

  const type = TYPE_WORDS[norm[index] ?? ""]
  if (type === undefined) return null
  if (!CONNECTORS.has(norm[index + 1] ?? "")) return null

  const remainder = words.slice(index + 2).filter((word) => !isStopword(word))
  if (remainder.length === 0 || remainder.length > TYPED_TERM_MAX) return null
  return { tool: "search_knowledge", args: { query: phraseOf(remainder), types: [type] } }
}

// ── R6b — criaturas: tipo, ND e deslocamento da ficha ────────────────────────

/** Palavras que põem a pergunta no escopo de criaturas, além dos aliases do registro. */
const CREATURE_WORDS: ReadonlySet<string> = new Set([
  ...Object.entries(TYPE_WORDS)
    .filter(([, type]) => type === "criatura")
    .map(([word]) => word),
  "bicho",
  "bichos",
  "fera",
  "feras",
])

/** Tipo da ficha nomeado na pergunta (forma normalizada, uma ou duas palavras). */
const CREATURE_TYPE_WORDS: readonly (readonly [readonly string[], string])[] = [
  [["morto", "vivo"], "Morto-vivo"],
  [["mortos", "vivos"], "Morto-vivo"],
  [["construto"], "Construto"],
  [["construtos"], "Construto"],
  [["espirito"], "Espírito"],
  [["espiritos"], "Espírito"],
  [["humanoide"], "Humanoide"],
  [["humanoides"], "Humanoide"],
  [["animal"], "Animal"],
  [["animais"], "Animal"],
]

/** Verbo ou adjetivo de deslocamento → modo da ficha. */
const MOVEMENT_WORDS: Readonly<Record<string, string>> = Object.freeze({
  voa: "voo",
  voam: "voo",
  voar: "voo",
  voando: "voo",
  voo: "voo",
  voador: "voo",
  voadora: "voo",
  voadores: "voo",
  voadoras: "voo",
  nadar: "natacao",
  nadam: "natacao",
  nadador: "natacao",
  nadadora: "natacao",
  escala: "escalada",
  escalam: "escalada",
  escalar: "escalada",
  escava: "escavacao",
  escavam: "escavacao",
  escavar: "escavacao",
})

/** `nd 5`, `nd 5 ou mais`, `nd acima de 5`, `nd até 3`, `nd no máximo 3`. */
function ndRange(norm: readonly string[]): { ndMin?: number; ndMax?: number; used: Set<number> } | null {
  const at = norm.indexOf("nd")
  if (at === -1) return null
  const used = new Set<number>([at])
  let cursor = at + 1
  let direction: "min" | "max" | "eq" = "eq"
  const lead = norm.slice(cursor, cursor + 3)
  const skip = (count: number): void => {
    for (let i = 0; i < count; i += 1) used.add(cursor + i)
    cursor += count
  }
  if (lead[0] === "acima" || lead[0] === "superior" || lead[0] === "maior") {
    direction = "min"
    skip(lead[1] === "de" || lead[1] === "a" || lead[1] === "que" ? 2 : 1)
  } else if (lead[0] === "ate" || lead[0] === "abaixo" || lead[0] === "menor") {
    direction = "max"
    skip(lead[1] === "de" || lead[1] === "que" ? 2 : 1)
  } else if (lead[0] === "no" && lead[1] === "maximo") {
    direction = "max"
    skip(2)
  } else if (lead[0] === "minimo" || (lead[0] === "no" && lead[1] === "minimo")) {
    direction = "min"
    skip(lead[0] === "no" ? 2 : 1)
  }
  const value = Number(norm[cursor])
  if (norm[cursor] === undefined || !/^[0-9]+$/.test(norm[cursor] ?? "") || !Number.isFinite(value)) return null
  used.add(cursor)
  cursor += 1
  if (direction === "eq" && norm[cursor] === "ou") {
    const tail = norm[cursor + 1]
    if (tail === "mais" || tail === "superior" || tail === "maior" || tail === "acima") {
      direction = "min"
      used.add(cursor)
      used.add(cursor + 1)
    } else if (tail === "menos" || tail === "inferior" || tail === "menor" || tail === "abaixo") {
      direction = "max"
      used.add(cursor)
      used.add(cursor + 1)
    }
  }
  if (direction === "min") return { ndMin: value, used }
  if (direction === "max") return { ndMax: value, used }
  return { ndMin: value, ndMax: value, used }
}

/**
 * R6b — pergunta sobre criaturas. Dispara quando a pergunta nomeia uma
 * criatura (`criatura`, `monstro`, `ameaça`, `bicho`, `fera`): o tipo vira
 * `types: ["criatura"]`, e o que a ficha responde melhor que o texto vira
 * filtro — tipo da ficha (`morto-vivo`), ND (`nd 5 ou mais`) e deslocamento
 * (`voa`). O resto da pergunta fica como `query`; sem resto, `query: ""`
 * lista as fichas que passam no filtro.
 */
function interpretCreature(words: readonly Word[]): InterpretedCall | null {
  const norm = words.flatMap((word) => (word.norm.length === 0 ? [] : word.norm.split(" ")))
  // "bicho de estimação" / "animal de estimação" é um companheiro, não uma ficha.
  const isPet = (index: number): boolean => norm[index + 1] === "de" && norm[index + 2] === "estimacao"
  if (!norm.some((token, index) => CREATURE_WORDS.has(token) && !isPet(index))) return null

  const used = new Set<number>()
  norm.forEach((token, index) => {
    if (CREATURE_WORDS.has(token)) used.add(index)
  })
  const args: Record<string, unknown> = { types: ["criatura"] }

  for (const [pattern, type] of CREATURE_TYPE_WORDS) {
    const at = norm.findIndex((_, index) => pattern.every((part, offset) => norm[index + offset] === part))
    if (at === -1) continue
    args["creatureType"] = type
    pattern.forEach((_, offset) => used.add(at + offset))
    break
  }
  norm.forEach((token, index) => {
    const movement = MOVEMENT_WORDS[token]
    if (movement !== undefined && args["movement"] === undefined) {
      args["movement"] = movement
      used.add(index)
    }
  })
  const nd = ndRange(norm)
  if (nd) {
    if (nd.ndMin !== undefined) args["ndMin"] = nd.ndMin
    if (nd.ndMax !== undefined) args["ndMax"] = nd.ndMax
    for (const index of nd.used) used.add(index)
  }

  const rest = norm.filter((token, index) => !used.has(index) && tokenizeQuery(token).length > 0)
  const hasFilter = ["creatureType", "movement", "ndMin", "ndMax"].some((key) => key in args)
  if (rest.length === 0 && !hasFilter) return null
  return { tool: "search_knowledge", args: { query: rest.join(" "), ...args } }
}

// ── R7 — busca livre, com o tipo quando a pergunta o nomeia ──────────────────

/** Palavras de tipo coloquiais, além dos aliases do registro. */
const EXTRA_TYPE_WORDS: Readonly<Record<string, EntityType>> = Object.freeze({
  feitico: "magia",
  feiticos: "magia",
  ferramenta: "item",
  ferramentas: "item",
})

/**
 * R7 — nenhuma regra específica casou. Se a pergunta nomeia um tipo em
 * qualquer posição (`"poder para…"`, `"magia que…"`), a busca fica restrita a
 * ele e a palavra do tipo sai da consulta; senão, a pergunta vai inteira.
 */
function interpretFreeSearch(words: readonly Word[], raw: string): InterpretedCall {
  // A palavra de tipo seguida de "de" é substantivo composto ("arma de fogo"),
  // não o escopo da pergunta. Com mais de uma, vale a última ("item
  // litúrgico": o adjetivo especifica o tipo).
  const isType = (word: Word | undefined): boolean =>
    word !== undefined && (TYPE_WORDS[word.norm] !== undefined || EXTRA_TYPE_WORDS[word.norm] !== undefined)
  let index = -1
  words.forEach((word, position) => {
    if (!isType(word)) return
    const specializes = isType(words[position - 1])
    if (specializes || !CONNECTORS.has(words[position + 1]?.norm ?? "")) index = position
  })
  if (index === -1) return { tool: "search_knowledge", args: { query: raw } }
  const word = words[index] as Word
  const type = (TYPE_WORDS[word.norm] ?? EXTRA_TYPE_WORDS[word.norm]) as EntityType
  // "item litúrgico": a palavra genérica antes do tipo específico também sai.
  const rest = words.filter((_, position) => position !== index && !(position === index - 1 && isType(words[position])))
  if (!rest.some((other) => !isStopword(other))) return { tool: "search_knowledge", args: { query: raw } }
  return { tool: "search_knowledge", args: { query: phraseOf(rest), types: [type] } }
}

// ── API pública ──────────────────────────────────────────────────────────────

/**
 * Traduz uma pergunta em PT-BR para a chamada de ferramenta que a responde.
 *
 * Determinístico e local: nenhum LLM, nenhuma rede, nenhum acesso além das
 * tabelas de referência (`classes`, `condicoes`, `pericias`, `pocoes`,
 * `magias`), lidas para resolver nomes. A tabela de regras e a ordem de
 * precedência estão documentadas no cabeçalho do módulo.
 *
 * @param question - A pergunta exatamente como o usuário digitou.
 * @returns A chamada interpretada, ou `null` quando a pergunta não tem conteúdo
 *   (vazia, só espaços ou só pontuação).
 *
 * @example
 * ```ts
 * interpretQuestion("como funciona a penalidade de armadura?")
 * // { tool: "search_rules", args: { query: "penalidade de armadura" } }
 *
 * interpretQuestion("destreza bonus")
 * // { tool: "search_effects", args: { target: "Destreza" } }
 *
 * interpretQuestion("qual magia faz uma explosão de fogo?")
 * // { tool: "search_knowledge", args: { query: "explosão", types: ["magia"] } }
 * ```
 */
export function interpretQuestion(question: string): InterpretedCall | null {
  if (typeof question !== "string") return null
  const raw = question.trim()
  if (raw.length === 0) return null

  const normalized = normalize(raw)
  if (normalized.length === 0) return null

  const words = wordsOf(raw)
  if (words.length === 0) return null

  return (
    interpretCondition(normalized) ??
    interpretClasse(normalized) ??
    interpretRule(words) ??
    interpretScopedSearch(words) ??
    interpretEffects(words, normalized) ??
    interpretCreature(words) ??
    interpretTypedTerm(words) ??
    interpretFreeSearch(words, raw)
  )
}
