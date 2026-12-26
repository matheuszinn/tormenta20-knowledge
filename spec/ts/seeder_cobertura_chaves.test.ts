import { describe, it, expect } from "vitest"
import Database from "better-sqlite3"
import { readdirSync, readFileSync, statSync } from "fs"
import { dirname, join, relative } from "path"
import { fileURLToPath } from "url"
import { REGISTRO } from "../../src/ts/registro.js"

/**
 * Trava da Etapa A: nenhuma chave de JSON some em silêncio no seed.
 *
 * Para cada pasta lida por um seeder, toda chave de primeiro nível dos arquivos
 * tem de cair num destes casos:
 *   1. é o nome de uma coluna da tabela (lido do banco gerado, via PRAGMA);
 *   2. tem uma transformação conhecida no seeder (`transformadas`);
 *   3. a tabela guarda as sobras numa coluna `data` (`sobrasEmData`);
 *   4. é ignorada de propósito, com o motivo escrito (`ignoradas`);
 *   5. é uma perda conhecida ainda sem destino (`PERDAS_CONHECIDAS_A_DECIDIR`).
 * Qualquer outra chave — uma chave nova do upstream, por exemplo — falha.
 *
 * O teste não verifica que o seeder de fato lê uma chave com nome de coluna; só
 * que ela tem para onde ir. `page`/`pagina` valem para todas as pastas: os dois
 * seeders as levam ao `indice_remissivo` (`registerIndiceRemissivo`).
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, "../../src/json")
const DB_PATH = process.env.TORMENTA20_DB_PATH ?? join(__dirname, "../../db/tormenta20.sqlite3")

/** Chaves que valem para qualquer pasta. */
const TRANSFORMADAS_EM_TODAS: Record<string, string> = {
  page: "vai para indice_remissivo.pagina (registerIndiceRemissivo)",
  pagina: "vai para indice_remissivo.pagina (registerIndiceRemissivo)",
}

interface Fonte {
  /** Pasta sob src/json. */
  pasta: string
  /** O seeder desce nas subpastas. */
  recursiva: boolean
  tabela: string
  /** O seeder guarda toda chave sem coluna em `<tabela>.data` (função `leftovers`). */
  sobrasEmData?: boolean
  /** Chave → para onde o seeder a leva. */
  transformadas?: Record<string, string>
  /** Chave → por que ela não é guardada. */
  ignoradas?: Record<string, string>
}

type Extras = Omit<Fonte, "pasta" | "recursiva" | "tabela">

const IGNORA_TYPE_CONSTANTE = { type: "constante da pasta; a tabela já diz o tipo" }

/**
 * O que só este teste sabe de cada tabela. Pasta, recursão e tabela vêm do
 * registro (`src/schema/tabelas.json`); uma tabela nova do registro entra aqui
 * sem extras e passa a ser conferida sozinha.
 */
const EXTRAS: Record<string, Extras> = {
  poderes: { sobrasEmData: true },
  magias: {
    transformadas: {
      target: "target_amount / target_up_to / target_type",
      resistance: "resistance_effect / resistance_skill",
      effect_details: "effect_shape / effect_dimension / effect_size / effect_other_details",
      extra_costs: "extra_costs_material_component / _material_cost / _pm_debuff / _pm_sacrifice",
    },
    ignoradas: {
      // Só palavra_primordial.json, com valor null: nada se perde. A grafia certa é `counterspell`.
      counterspel: "grafia errada de counterspell, sempre null",
    },
  },
  armas: {
    transformadas: {
      proficiencia: "category (ARMA_CATEGORY_MAP)",
      preco: "price", dano: "damage", tipo_dano: "damage_type", critico: "critical",
      alcance: "range", proposito: "purpose", empunhadura: "grip", espacos: "weight",
      habilidades: "properties", especial: "properties",
    },
    ignoradas: IGNORA_TYPE_CONSTANTE,
  },
  armaduras: {
    transformadas: {
      categoria: "category", preco: "price", bonus_defesa: "defense_bonus",
      penalidade_armadura: "armor_penalty", espacos: "weight", especial: "properties",
    },
    ignoradas: IGNORA_TYPE_CONSTANTE,
  },
  escudos: {
    transformadas: {
      preco: "price", bonus_defesa: "defense_bonus", penalidade_armadura: "armor_penalty",
      espacos: "weight", especial: "properties",
    },
    ignoradas: IGNORA_TYPE_CONSTANTE,
  },
  itens: { sobrasEmData: true },
  materiais_especiais: {
    transformadas: { precos_adicionais: "price_modifier", efeitos: "effects", effects: "typed_effects" },
    ignoradas: { type: "constante \"material_especial\" em todos os arquivos" },
  },
  melhorias: {
    transformadas: { categoria: "applicable_to" },
    ignoradas: { type: "constante \"melhoria\" em todos os arquivos" },
  },
  encantamentos: { ignoradas: { type: "constante \"encantamento\" em todos os arquivos" } },
  ameacas: { transformadas: { atributos: "for / des / con / int / sab / car" } },
  regras: { sobrasEmData: true },
}

/** livros é metadado (fora do registro), mas um seeder o lê de src/json/livros. */
const FONTES: Fonte[] = [
  ...REGISTRO.map((e) => ({ pasta: e.pasta, recursiva: e.recursiva, tabela: e.tabela, ...EXTRAS[e.tabela] })),
  { pasta: "livros", recursiva: false, tabela: "livros" },
]

/**
 * Chaves que existem no JSON e hoje não chegam ao banco. O destino delas
 * (coluna nova, `data`, ou descartar de vez) ainda não foi decidido; ficam aqui
 * para o teste passar hoje e falhar com qualquer chave nova. Ao decidir uma,
 * tire-a daqui — o teste avisa quando uma entrada fica velha.
 */
const PERDAS_CONHECIDAS_A_DECIDIR: Record<string, string[]> = {
  deuses: ["preferred_weapon_note", "devotees_note"],
  magias: [
    "area", "condition", "extra_details",
    // conjurar_mortos_vivos.json; grafia errada de "statistic_details".
    "statistc_details",
  ],
  "equipamentos/armas": ["municao", "subtipo_distancia"],
  "equipamentos/armaduras": ["vestir_remover", "dormir_fatigado"],
  "equipamentos/escudos": ["categoria", "ataque", "vestir_remover"],
  "itens_superiores/materiais_especiais": [
    "aparencia", "origem", "bonus_geral", "penalidade_geral", "imunes_efeito_chance_falha", "restricoes",
  ],
  "itens_superiores/melhorias": [
    // A tabela melhorias não tem coluna de pré-requisito; os arquivos usam as duas grafias.
    "prerequisitos", "prerequisites",
    "aviso", "escolha_na_aplicacao", "incompativel_com", "preco_adicional", "restricao", "ritual_mudanca",
  ],
  "itens_superiores/encantamentos": ["aplica_se_a"],
  complicacoes: ["poder_concedido"],
  "itens_magicos/armas_especificas": ["efeito", "categoria"],
  "itens_magicos/armaduras_especificas": ["efeito", "categoria"],
  "itens_magicos/artefatos": ["efeito", "categoria", "preco"],
  ameacas: ["resistencia_a_veneno", "reducoes", "resistencia_a_magia_divina", "variantes_ezzayn_especiais"],
}

function arquivosJson(dir: string, recursiva: boolean): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (recursiva) out.push(...arquivosJson(full, true))
    } else if (entry.endsWith(".json")) out.push(full)
  }
  return out
}

/** Chave → arquivos que a usam, só dos registros que o seeder importa (id não vazio). */
function chavesDaFonte(fonte: Fonte): Map<string, string[]> {
  const chaves = new Map<string, string[]>()
  for (const file of arquivosJson(join(ROOT, fonte.pasta), fonte.recursiva)) {
    const json = JSON.parse(readFileSync(file, "utf-8")) as Record<string, unknown>
    if (typeof json.id !== "string" || json.id === "") continue
    for (const chave of Object.keys(json)) chaves.set(chave, [...(chaves.get(chave) ?? []), relative(ROOT, file)])
  }
  return chaves
}

function colunasPorTabela(): Map<string, Set<string>> {
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true })
  try {
    const out = new Map<string, Set<string>>()
    for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>) {
      const colunas = db.prepare(`PRAGMA table_info(${name})`).all() as Array<{ name: string }>
      out.set(name, new Set(colunas.map((c) => c.name)))
    }
    return out
  } finally {
    db.close()
  }
}

describe("cobertura de chaves pelos seeders", () => {
  const colunas = colunasPorTabela()
  const chaves = new Map(FONTES.map((f) => [f.pasta, chavesDaFonte(f)]))

  /** Chaves sem destino de uma fonte: chave → arquivos (até 3, para a mensagem). */
  const semDestino = (fonte: Fonte): Record<string, string[]> => {
    if (fonte.sobrasEmData) return {}
    const cols = colunas.get(fonte.tabela)!
    const conhecidas = new Set([
      ...cols,
      ...Object.keys(TRANSFORMADAS_EM_TODAS),
      ...Object.keys(fonte.transformadas ?? {}),
      ...Object.keys(fonte.ignoradas ?? {}),
    ])
    return Object.fromEntries(
      [...chaves.get(fonte.pasta)!].filter(([k]) => !conhecidas.has(k)).map(([k, files]) => [k, files.slice(0, 3)]),
    )
  }

  it("os extras só citam tabelas do registro", () => {
    const tabelas = new Set(REGISTRO.map((e) => e.tabela))
    expect(Object.keys(EXTRAS).filter((t) => !tabelas.has(t))).toEqual([])
  })

  it("toda tabela das fontes existe no banco e tem colunas", () => {
    for (const fonte of FONTES) expect(colunas.get(fonte.tabela)?.size, fonte.tabela).toBeGreaterThan(0)
  })

  it("as tabelas com sobras em data têm a coluna data", () => {
    for (const fonte of FONTES.filter((f) => f.sobrasEmData)) expect(colunas.get(fonte.tabela)!.has("data"), fonte.tabela).toBe(true)
  })

  for (const fonte of FONTES) {
    it(`${fonte.pasta} → ${fonte.tabela}: toda chave tem destino`, () => {
      const perdas = new Set(PERDAS_CONHECIDAS_A_DECIDIR[fonte.pasta] ?? [])
      const novas = Object.fromEntries(Object.entries(semDestino(fonte)).filter(([k]) => !perdas.has(k)))
      expect(novas, "chave sem coluna, sem transformação, fora de data e fora das listas").toEqual({})
    })
  }

  it("as perdas conhecidas a decidir continuam sendo perdas", () => {
    for (const [pasta, lista] of Object.entries(PERDAS_CONHECIDAS_A_DECIDIR)) {
      const fonte = FONTES.find((f) => f.pasta === pasta)
      expect(fonte, `${pasta} não está em FONTES`).toBeDefined()
      const atuais = Object.keys(semDestino(fonte!))
      for (const chave of lista) {
        expect(atuais, `${pasta}.${chave} já tem destino ou sumiu do JSON; tire-a da lista`).toContain(chave)
      }
    }
  })

  it("as chaves transformadas e ignoradas ainda aparecem no JSON", () => {
    for (const fonte of FONTES) {
      const presentes = chaves.get(fonte.pasta)!
      for (const chave of [...Object.keys(fonte.transformadas ?? {}), ...Object.keys(fonte.ignoradas ?? {})]) {
        expect(presentes.has(chave), `${fonte.pasta}.${chave} não aparece em nenhum arquivo; tire-a da lista`).toBe(true)
      }
    }
  })
})
