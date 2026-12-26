import { describe, it, expect } from "vitest"
import Database from "better-sqlite3"
import { readdirSync, readFileSync, statSync } from "fs"
import { dirname, join, relative } from "path"
import { fileURLToPath } from "url"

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

const IGNORA_TYPE_CONSTANTE = { type: "constante da pasta; a tabela já diz o tipo" }

const FONTES: Fonte[] = [
  { pasta: "racas", recursiva: false, tabela: "racas" },
  { pasta: "origens", recursiva: false, tabela: "origens" },
  { pasta: "deuses", recursiva: false, tabela: "divindades" },
  { pasta: "classes", recursiva: false, tabela: "classes" },
  { pasta: "poderes", recursiva: true, tabela: "poderes", sobrasEmData: true },
  {
    pasta: "magias", recursiva: false, tabela: "magias",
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
  {
    pasta: "equipamentos/armas", recursiva: true, tabela: "armas",
    transformadas: {
      proficiencia: "category (ARMA_CATEGORY_MAP)",
      preco: "price", dano: "damage", tipo_dano: "damage_type", critico: "critical",
      alcance: "range", proposito: "purpose", empunhadura: "grip", espacos: "weight",
      habilidades: "properties", especial: "properties",
    },
    ignoradas: IGNORA_TYPE_CONSTANTE,
  },
  {
    pasta: "equipamentos/armaduras", recursiva: true, tabela: "armaduras",
    transformadas: {
      categoria: "category", preco: "price", bonus_defesa: "defense_bonus",
      penalidade_armadura: "armor_penalty", espacos: "weight", especial: "properties",
    },
    ignoradas: IGNORA_TYPE_CONSTANTE,
  },
  {
    pasta: "equipamentos/escudos", recursiva: false, tabela: "escudos",
    transformadas: {
      preco: "price", bonus_defesa: "defense_bonus", penalidade_armadura: "armor_penalty",
      espacos: "weight", especial: "properties",
    },
    ignoradas: IGNORA_TYPE_CONSTANTE,
  },
  { pasta: "equipamentos/itens", recursiva: true, tabela: "itens", sobrasEmData: true },
  {
    pasta: "itens_superiores/materiais_especiais", recursiva: false, tabela: "materiais_especiais",
    transformadas: { precos_adicionais: "price_modifier", efeitos: "effects", effects: "typed_effects" },
    ignoradas: { type: "constante \"material_especial\" em todos os arquivos" },
  },
  {
    pasta: "itens_superiores/melhorias", recursiva: true, tabela: "melhorias",
    transformadas: { categoria: "applicable_to" },
    ignoradas: { type: "constante \"melhoria\" em todos os arquivos" },
  },
  {
    pasta: "itens_superiores/encantamentos", recursiva: true, tabela: "encantamentos",
    ignoradas: { type: "constante \"encantamento\" em todos os arquivos" },
  },
  { pasta: "itens_magicos/pocoes", recursiva: false, tabela: "pocoes" },
  { pasta: "itens_magicos/acessorios", recursiva: false, tabela: "acessorios_magicos" },
  { pasta: "classes_variantes", recursiva: false, tabela: "classes_variantes" },
  { pasta: "distincoes", recursiva: false, tabela: "distincoes" },
  { pasta: "complicacoes", recursiva: false, tabela: "complicacoes" },
  { pasta: "bases_tipos", recursiva: false, tabela: "bases_tipos" },
  { pasta: "comodos", recursiva: false, tabela: "comodos" },
  { pasta: "mobilias", recursiva: false, tabela: "mobilias" },
  { pasta: "construcoes_dominio", recursiva: false, tabela: "construcoes_dominio" },
  { pasta: "itens_magicos/esotericos", recursiva: false, tabela: "esotericos_magicos" },
  { pasta: "itens_magicos/armas_especificas", recursiva: false, tabela: "armas_magicas_especificas" },
  { pasta: "itens_magicos/armaduras_especificas", recursiva: false, tabela: "armaduras_magicas_especificas" },
  { pasta: "itens_magicos/itens_liturgicos", recursiva: false, tabela: "itens_liturgicos" },
  { pasta: "itens_magicos/artefatos", recursiva: false, tabela: "artefatos" },
  {
    pasta: "ameacas", recursiva: true, tabela: "ameacas",
    transformadas: { atributos: "for / des / con / int / sab / car" },
  },
  { pasta: "regras", recursiva: false, tabela: "regras", sobrasEmData: true },
  { pasta: "condicoes", recursiva: false, tabela: "condicoes" },
  { pasta: "pericias", recursiva: false, tabela: "pericias" },
  { pasta: "tabelas", recursiva: false, tabela: "tabelas" },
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
