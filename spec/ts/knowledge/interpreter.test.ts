/**
 * Interpretador determinístico — a camada NL→tool.
 *
 * Dois níveis de prova:
 *
 * 1. **golden** — as perguntas de `eval/cases/nl-eval.json` (a medição de
 *    `docs/knowledge-query.md` §18.4) passam por {@link interpretQuestion} e a
 *    ferramenta + o argumento decisivo (`query`/`target`/`id`) precisam ser os
 *    do `expectedCall`. Os filtros opcionais (`limit`, `entityTypes`) NÃO são
 *    comparados: o golden é a rota que um host bem informado faria e o
 *    interpretador não pode adivinhar tudo (a pergunta "destreza bonus" não diz
 *    "raça").
 * 2. **unidade** — uma spec por regra, com variação de caixa/acento, typo
 *    coberto pelo dicionário de sinônimos, pergunta vazia, pergunta sem regra
 *    (baseline) e determinismo.
 *
 * Nada aqui chama LLM, rede ou SQL: só a função e o arquivo do golden.
 */

import { describe, expect, it } from "vitest"

import { interpretQuestion, INTERPRETER_VERSION } from "../../../src/ts/knowledge/interpreter.js"
import { USABLE_ENTITY_TYPES } from "../../../src/ts/mcp/validate.js"
import { TOOL_NAMES } from "../../../src/ts/mcp/tools/index.js"
import { loadNlEvalSet } from "../../../scripts/eval-nl.js"

// ── Golden ───────────────────────────────────────────────────────────────────

/** O argumento que decide a rota de cada ferramenta. */
const CREATURE_FILTERS = ["creatureType", "movement", "ndMin", "ndMax"] as const

const DECISIVE_ARGUMENT: Readonly<Record<string, string>> = Object.freeze({
  search_knowledge: "query",
  search_rules: "query",
  search_effects: "target",
  get_entity: "id",
})

const nlSet = loadNlEvalSet()

describe("knowledge/interpretQuestion — golden NL→tool", () => {
  it("declara uma versão semântica das regras", () => {
    expect(INTERPRETER_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
  })

  it("só devolve ferramentas que a camada de tools publica", () => {
    for (const nlCase of nlSet.cases) {
      const call = interpretQuestion(nlCase.question)
      expect(call, nlCase.id).not.toBeNull()
      expect(TOOL_NAMES as readonly string[]).toContain(call!.tool)
    }
  })

  for (const nlCase of nlSet.cases) {
    it(`${nlCase.id}: roteia para ${nlCase.expectedCall.tool}`, () => {
      const call = interpretQuestion(nlCase.question)
      expect(call, `${nlCase.id}: sem interpretação`).not.toBeNull()

      const key = DECISIVE_ARGUMENT[nlCase.expectedCall.tool]
      expect(key, `${nlCase.id}: ferramenta sem argumento decisivo mapeado`).toBeDefined()

      expect(call!.tool).toBe(nlCase.expectedCall.tool)

      const actual = call!.args[key!]
      const expected = nlCase.expectedCall.args[key!]
      expect(actual, `${nlCase.id}: ${key} ausente`).toBeTypeOf("string")
      // Uma rota só de filtro de criatura não tem texto: o filtro é o argumento decisivo.
      const filters = CREATURE_FILTERS.filter((filter) => filter in nlCase.expectedCall.args)
      for (const filter of filters) {
        expect(call!.args[filter], `${nlCase.id}: ${filter} não é o do golden`).toEqual(
          nlCase.expectedCall.args[filter]
        )
      }
      if (filters.length === 0) {
        expect((actual as string).trim().length, `${nlCase.id}: ${key} vazio`).toBeGreaterThan(0)
      }
      expect(actual, `${nlCase.id}: ${key} não é o canônico do golden`).toBe(expected)
    })
  }

  it("não publica tipo de entidade fora de USABLE_ENTITY_TYPES", () => {
    const usable = new Set<string>(USABLE_ENTITY_TYPES)
    for (const nlCase of nlSet.cases) {
      const args = interpretQuestion(nlCase.question)!.args
      for (const key of ["type", "types", "entityTypes"]) {
        const value = args[key]
        if (value === undefined) continue
        const values = Array.isArray(value) ? value : [value]
        for (const entry of values) {
          expect(usable.has(String(entry)), `${nlCase.id}: tipo inválido ${String(entry)}`).toBe(true)
        }
      }
    }
  })
})

// ── R1: condição ─────────────────────────────────────────────────────────────

describe("R1 — 'o que acontece quando fico <condição>'", () => {
  it("resolve a condição em `condicoes` e usa get_entity", () => {
    expect(interpretQuestion("o que acontece quando fico abalado?")).toEqual({
      tool: "get_entity",
      args: { id: "abalado", type: "condicao" },
    })
  })

  it("aceita caixa alta e acento", () => {
    expect(interpretQuestion("O QUE ACONTECE SE EU FICAR CAÍDO?")).toEqual({
      tool: "get_entity",
      args: { id: "caido", type: "condicao" },
    })
  })

  it("sem intenção de condição, não dispara (vira baseline)", () => {
    const call = interpretQuestion("abalado")
    expect(call!.tool).toBe("search_knowledge")
  })
})

// ── R2: classe ───────────────────────────────────────────────────────────────

describe("R2 — perguntas sobre uma classe", () => {
  it("'o que <classe> ganha por nível' vira get_entity", () => {
    expect(interpretQuestion("o que o bárbaro ganha por nível?")).toEqual({
      tool: "get_entity",
      args: { id: "barbaro", type: "classe" },
    })
  })

  it("'perícias da <classe>' (sem 'de') também vira get_entity", () => {
    expect(interpretQuestion("perícias da druida")).toEqual({
      tool: "get_entity",
      args: { id: "druida", type: "classe" },
    })
  })

  it("'quanto de vida <classe>' vira get_entity", () => {
    expect(interpretQuestion("quanto de vida o bárbaro tem no nível 1?")).toEqual({
      tool: "get_entity",
      args: { id: "barbaro", type: "classe" },
    })
  })

  it("nome de classe sem intenção de classe não vira get_entity", () => {
    // A rota certa é o efeito do poder, não a ficha da classe.
    expect(interpretQuestion("qual poder de guerreiro aumenta atk e dano?")!.tool).toBe(
      "search_effects"
    )
  })
})

// ── R3: regra ────────────────────────────────────────────────────────────────

describe("R3 — perguntas de regra", () => {
  it("'como funciona X' vira search_rules com o objeto (sem artigo)", () => {
    expect(interpretQuestion("como funciona a penalidade de armadura?")).toEqual({
      tool: "search_rules",
      args: { query: "penalidade de armadura" },
    })
  })

  it("'qual a regra de X' vira search_rules", () => {
    expect(interpretQuestion("qual a regra de acerto crítico?")).toEqual({
      tool: "search_rules",
      args: { query: "acerto crítico" },
    })
  })

  it("'o que significa X' vira search_rules", () => {
    expect(interpretQuestion("o que significa iniciativa?")).toEqual({
      tool: "search_rules",
      args: { query: "iniciativa" },
    })
  })

  it("'como funciona' sem objeto não dispara", () => {
    expect(interpretQuestion("como funciona?")!.tool).toBe("search_knowledge")
  })

  it("'como faço …' não é confundido com 'como funciona'", () => {
    expect(interpretQuestion("como faço para atacar?")!.tool).toBe("search_knowledge")
  })
})

// ── R4: escopo magia/poção ───────────────────────────────────────────────────

describe("R4 — 'qual magia faz X' / 'tem alguma poção que X'", () => {
  it("magia: a consulta é o núcleo nominal, na grafia do usuário", () => {
    expect(interpretQuestion("qual magia faz uma explosão de fogo?")).toEqual({
      tool: "search_knowledge",
      args: { query: "explosão", types: ["magia"] },
    })
  })

  it("poção: resolve para a magia que a poção armazena", () => {
    expect(interpretQuestion("tem alguma poção que cura mais de 20 de vida de uma vez?")).toEqual({
      tool: "search_knowledge",
      args: { query: "curar ferimentos", types: ["pocao"] },
    })
  })

  it("variação de caixa no escopo continua funcionando", () => {
    expect(interpretQuestion("Qual Magia faz uma Explosão?")).toEqual({
      tool: "search_knowledge",
      args: { query: "Explosão", types: ["magia"] },
    })
  })

  it("usa o marcador que vem depois do escopo, não um 'que' anterior", () => {
    // O "que" de "o que seria" é scaffolding da pergunta, não o início do
    // conceito: o conceito vem depois de "magia".
    expect(interpretQuestion("o que seria uma magia que cura?")).toEqual({
      tool: "search_knowledge",
      args: { query: "cura", types: ["magia"] },
    })
  })
})

// ── R5: modificadores ────────────────────────────────────────────────────────

describe("R5 — perguntas de modificador", () => {
  it("'bônus de X' canôniza a perícia", () => {
    expect(interpretQuestion("bônus de intimidação")).toEqual({
      tool: "search_effects",
      args: { target: "Intimidação" },
    })
  })

  it("'bônus de X' aceita sinônimo e acento ('assustador')", () => {
    expect(interpretQuestion("bônus de assustador")).toEqual({
      tool: "search_effects",
      args: { target: "Intimidação" },
    })
  })

  it("'<tipo> bônus' usa a palavra anterior", () => {
    expect(interpretQuestion("destreza bonus")).toEqual({
      tool: "search_effects",
      args: { target: "Destreza" },
    })
  })

  it("'bônus em X' com tipo nomeado preenche entityTypes", () => {
    expect(interpretQuestion("quais itens dão bônus em Percepção?")).toEqual({
      tool: "search_effects",
      args: { target: "Percepção", entityTypes: ["item"] },
    })
  })

  it("'deixa … mais X' usa a palavra depois de 'mais'", () => {
    expect(interpretQuestion("qual armadura deixa o personagem mais assustador?")).toEqual({
      tool: "search_effects",
      args: { target: "Intimidação", entityTypes: ["armadura"] },
    })
  })

  it("'atk' é canônizado por sinônimo e a classe vira classId", () => {
    expect(interpretQuestion("qual poder de guerreiro aumenta atk e dano?")).toEqual({
      tool: "search_effects",
      args: { target: "ataque", entityTypes: ["poder"], classId: "guerreiro" },
    })
  })

  it("palavra que não é alvo de efeito não vira chamada de efeito", () => {
    expect(interpretQuestion("qual a magia mais forte?")!.tool).toBe("search_knowledge")
  })
})

// ── R6: termo prefixado pelo tipo ────────────────────────────────────────────

describe("R6 — '<tipo> de <termo>'", () => {
  it("remove o prefixo coloquial e restringe ao tipo", () => {
    expect(interpretQuestion("pericia de furtividade")).toEqual({
      tool: "search_knowledge",
      args: { query: "furtividade", types: ["pericia"] },
    })
  })

  it("aceita acento, artigo inicial e caixa alta", () => {
    expect(interpretQuestion("A Perícia de Furtividade")).toEqual({
      tool: "search_knowledge",
      args: { query: "Furtividade", types: ["pericia"] },
    })
  })

  it("não reescreve uma pergunta que apenas começa com um tipo", () => {
    // "arma de fogo como funciona …" é uma pergunta sobre a arma, não o termo
    // "fogo": o marcador interrogativo devolve a pergunta ao baseline.
    expect(interpretQuestion("arma de fogo como funciona o recuo?")).toEqual({
      tool: "search_knowledge",
      args: { query: "arma de fogo como funciona o recuo?" },
    })
  })

  it("exige o conector 'de' — 'item mágico' é baseline", () => {
    expect(interpretQuestion("item mágico")!.tool).toBe("search_knowledge")
  })
})

// ── Baseline, vazio e determinismo ───────────────────────────────────────────

describe("baseline e casos de borda", () => {
  it("pergunta vazia, só espaços ou só pontuação → null", () => {
    expect(interpretQuestion("")).toBeNull()
    expect(interpretQuestion("   ")).toBeNull()
    expect(interpretQuestion("\n\t ")).toBeNull()
    expect(interpretQuestion("???")).toBeNull()
  })

  it("pergunta sem regra → search_knowledge com a pergunta original", () => {
    expect(interpretQuestion("como faço minha personagem assustar alguém?")).toEqual({
      tool: "search_knowledge",
      args: { query: "como faço minha personagem assustar alguém?" },
    })
  })

  it("um termo digitado como o usuário digitaria → search_knowledge cru", () => {
    expect(interpretQuestion("intimidacao")).toEqual({
      tool: "search_knowledge",
      args: { query: "intimidacao" },
    })
  })

  it("o baseline preserva a grafia do usuário (só trim)", () => {
    expect(interpretQuestion("  Bola de Fogo  ")).toEqual({
      tool: "search_knowledge",
      args: { query: "Bola de Fogo" },
    })
  })

  it("duas chamadas devolvem o mesmo resultado (determinismo)", () => {
    for (const question of [
      "qual armadura deixa o personagem mais assustador?",
      "tem alguma poção que cura mais de 20 de vida de uma vez?",
      "qual poder de guerreiro aumenta atk e dano?",
      "como funciona a penalidade de armadura?",
      "pericia de furtividade",
    ]) {
      expect(interpretQuestion(question)).toEqual(interpretQuestion(question))
    }
  })
})
