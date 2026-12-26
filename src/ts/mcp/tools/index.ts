/**
 * The MCP tool contract — **without** the MCP SDK.
 *
 * Everything an AI host can observe about the tools lives here: the names, the
 * PT-BR descriptions (which carry the interpretation rules, read once per
 * session) and the JSON Schemas. `server.ts` is the only module that touches
 * `@modelcontextprotocol/server`; it registers {@link TOOL_DEFINITIONS} and
 * delegates every call to {@link callTool}.
 *
 * That split is what makes the contract testable and reusable without the
 * optional peer:
 *
 * - the Etapa 6 evaluation harness calls {@link callTool} directly (fixture →
 *   tool call → expected payload), no transport involved;
 * - an embedded host can import `biblioteca-de-tanna-toh/mcp/tools` and skip the SDK.
 *
 * Each handler validates its own arguments (PT-BR errors), calls exactly one
 * `Knowledge.*` function and shapes the envelope through `../format.js`.
 */

import { internalError, toolError, type ToolResult } from "../format.js"
import { InvalidInputError, USABLE_ENTITY_TYPES } from "../validate.js"
import { EFFECT_ENTITY_TYPES } from "../../registro.js"
import { CREATURE_MOVEMENTS, CREATURE_TYPES } from "../../knowledge/creature.js"
import { handleSearchKnowledge } from "./search-knowledge.js"
import { handleGetEntity } from "./get-entity.js"
import { handleSearchEffects } from "./search-effects.js"
import { handleSearchRules } from "./search-rules.js"

export type { ToolResult } from "../format.js"
export {
  COMPACT_DESCRIPTION_MAX,
  COMPACT_EFFECT_EVIDENCE_MAX,
  COMPACT_INDEX_MAX,
  COMPACT_SOURCES_MAX,
  VERBOSE_EFFECT_EVIDENCE_MAX,
  VERBOSE_INDEX_MAX,
} from "../format.js"
export { USABLE_ENTITY_TYPES, RULE_ENTITY_TYPES, EFFECT_OPERATIONS } from "../validate.js"

/** The four tool names, in registration order (SPEC §7 — frozen). */
export const TOOL_NAMES = Object.freeze([
  "search_knowledge",
  "get_entity",
  "search_effects",
  "search_rules",
] as const)

/** A tool name, as a union. */
export type ToolName = (typeof TOOL_NAMES)[number]

/** A JSON Schema object, as published to clients. */
export type JsonSchemaObject = Record<string, unknown>

/** One tool as published by `tools/list`. */
export interface ToolDefinition {
  name: ToolName
  title: string
  description: string
  inputSchema: JsonSchemaObject
}

/** The usable `EntityType` values (one per registry table), comma separated, for the descriptions. */
const TYPE_LIST = USABLE_ENTITY_TYPES.join(", ")

/** The entity types with an effect payload, comma separated, for `search_effects`. */
const EFFECT_TYPE_LIST = EFFECT_ENTITY_TYPES.join(", ")

const ENTITY_TYPE_ENUM: JsonSchemaObject = {
  type: "string",
  enum: [...USABLE_ENTITY_TYPES],
}

const RULE_TYPE_ENUM: JsonSchemaObject = {
  type: "string",
  enum: ["regra", "tabela", "pericia"],
}

const LIMIT_SCHEMA: JsonSchemaObject = {
  type: "integer",
  minimum: 0,
  default: 10,
  description: "Máximo de resultados (padrão 10). Acima de 50 a biblioteca limita em 50.",
}

const OFFSET_SCHEMA: JsonSchemaObject = {
  type: "integer",
  minimum: 0,
  default: 0,
  description:
    "Quantos resultados pular, para paginar (padrão 0). Quando `total` passa de `returned`, peça a próxima página com `offset` = offset anterior + `limit` (0, 50, 100…).",
}

const BOOK_IDS_SCHEMA: JsonSchemaObject = {
  type: "array",
  minItems: 1,
  uniqueItems: true,
  items: { type: "string", minLength: 1 },
  description: 'Filtra por livro: "t20_eja" (Edição Jogo do Ano), "ameacas_de_arton", "atlas_de_arton", "deuses_de_arton" ou "herois_de_arton".',
}

const VERBOSE_SCHEMA: JsonSchemaObject = {
  type: "boolean",
  default: false,
  description:
    "false (padrão) = envelope compacto (descrição ≤ 200 caracteres, ≤ 3 fontes, ≤ 5 evidências de efeito, ≤ 10 termos de índice). true = payload completo (descrição inteira, todas as fontes, ≤ 10 evidências, ≤ 50 termos de índice).",
}

const CHARACTER_LEVEL_SCHEMA: JsonSchemaObject = { type: "integer", minimum: 1, maximum: 20 }

const CHARACTER_SCHEMA: JsonSchemaObject = {
  type: "object",
  description:
    'Personagem para anotar `eligibility` (não filtra). Ids da base, ex.: {"raca": "hynne", "classes": [{"id": "ladino", "nivel": 5}]}. Todos os campos são opcionais.',
  properties: {
    raca: { type: "string", minLength: 1, description: 'Id da raça, ex.: "hynne".' },
    divindade: { type: "string", minLength: 1, description: 'Id da divindade, ex.: "khalmyr".' },
    nivel: {
      ...CHARACTER_LEVEL_SCHEMA,
      description: "Nível de personagem; omitido = soma dos níveis de `classes`.",
    },
    classes: {
      type: "array",
      description: "Classes (ou classes variantes) e o nível em cada uma.",
      items: {
        type: "object",
        properties: { id: { type: "string", minLength: 1 }, nivel: CHARACTER_LEVEL_SCHEMA },
        required: ["id", "nivel"],
        additionalProperties: false,
      },
    },
  },
  additionalProperties: false,
}

const COMMON_NOTES = [
  "Todo resultado traz `id`, `type`, `name`, `matchedBy` e `sources` (livro + página).",
  "`score` nunca é devolvido: não existe probabilidade de verdade neste contrato.",
  "`total` é o número de resultados antes de `limit`; `returned` é quantos vieram. Se `total` for maior, pagine com `offset`.",
  "Conjunto vazio significa que a base não registra o termo — é dado, não erro.",
]

/** The frozen tool catalogue published by `tools/list`. */
export const TOOL_DEFINITIONS: readonly ToolDefinition[] = Object.freeze([
  {
    name: "search_knowledge",
    title: "Buscar entidades na base de Tormenta20",
    description: [
      "Busca entidades por nome, descrição, efeitos estruturados e índice remissivo (busca lexical, sem acentos e sem caixa).",
      `Tipos aceitos em \`types\` (${USABLE_ENTITY_TYPES.length}): ${TYPE_LIST}.`,
      "`criatura` cobre todas as fichas de ameaças, inclusive NPCs; `npc` não existe como tipo e é recusado.",
      "`verbose: false` (padrão) devolve o envelope compacto com a descrição cortada em 200 caracteres e no máximo 3 fontes por resultado — `sourcesTruncated: true` aparece quando o corte acontece; `verbose: true` devolve a descrição inteira e todas as fontes.",
      "`matchedBy` diz por quais canais o resultado casou: `name`, `description`, `effect`, `structured`, `index` (índice remissivo = pista de localização, não confirmação).",
      "Filtros de criatura (`ndMin`, `ndMax`, `creatureType`, `movement`) leem a ficha e restringem a busca a `criatura`; com eles, `query` pode ser vazio (`\"\"`) e a resposta lista as fichas por ND e nome.",
      ...COMMON_NOTES,
    ].join(" "),
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            'Termo de busca em texto livre (não vazio, exceto com filtro de criatura). Ex.: "intimidação", "bola de fogo", "adaga".',
        },
        types: {
          type: "array",
          minItems: 1,
          uniqueItems: true,
          items: ENTITY_TYPE_ENUM,
          description: `Restringe a estes tipos: ${TYPE_LIST}.`,
        },
        limit: LIMIT_SCHEMA,
        offset: OFFSET_SCHEMA,
        bookIds: BOOK_IDS_SCHEMA,
        includeIndex: {
          type: "boolean",
          default: true,
          description: "Inclui o índice remissivo como fonte de descoberta (padrão true).",
        },
        verbose: VERBOSE_SCHEMA,
        ndMin: {
          type: "number",
          minimum: 0,
          description: "ND mínimo (inclusivo). Qualquer filtro de criatura restringe a busca a `criatura` e torna `query` opcional.",
        },
        ndMax: { type: "number", minimum: 0, description: "ND máximo (inclusivo)." },
        creatureType: {
          type: "string",
          enum: [...CREATURE_TYPES],
          description: "Tipo da ficha da criatura.",
        },
        movement: {
          type: "string",
          enum: [...CREATURE_MOVEMENTS],
          description: "Modo de deslocamento que a criatura tem (ex.: `voo`).",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "get_entity",
    title: "Obter uma entidade pelo identificador",
    description: [
      "Busca determinística por `id` estável (não passa por ranking): devolve a entidade completa, sem truncar descrição nem fontes.",
      `Tipos aceitos em \`type\` (${USABLE_ENTITY_TYPES.length}): ${TYPE_LIST}.`,
      "Use depois de uma busca compacta, para pagar o detalhe só na entidade que importa.",
      "`found: true` traz `entity` com `id`, `type`, `name`, `description` inteira, `sources` completas (livro, abreviação, página e rótulo formatado) e `matchedBy` (vazio: uma consulta por id não é um casamento de busca).",
      "`found: false` significa que a base não contém a entidade — é dado, não erro. Nesse caso a resposta traz uma `note` em PT-BR.",
    ].join(" "),
    inputSchema: {
      type: "object",
      properties: {
        id: {
          type: "string",
          minLength: 1,
          description: 'Identificador estável, ex.: "adaga", "bola_de_fogo", "macabra".',
        },
        type: {
          ...ENTITY_TYPE_ENUM,
          description: `Restringe a busca a este tipo (opcional). Valores: ${TYPE_LIST}.`,
        },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "search_effects",
    title: "Buscar efeitos e modificadores (bônus, penalidades)",
    description: [
      'Responde "quais entidades concedem ou modificam X?" distinguindo o que está provado no dado do que é só menção textual.',
      `Cada item de \`effectEvidence\` traz \`classification\`: "structured" = alvo e valor demonstráveis pelos campos de dados; "text_match" = o alvo é mencionado (prosa ou chave qualificada), sem vínculo estrutural; "unclassified" = relação possível, não classificável (inclui dados negados por \`não\`/\`sem\`/\`exceto\`).`,
      "`value` só existe quando o número é extraível de um campo de dado; nunca infira `+N` de um resultado sem `value`. `operation` é a polaridade para o personagem: `bonus`, `penalty` ou `neutral`. `target` é o slug do alvo resolvido (ex.: `intimidacao`).",
      `Tipos com payload de efeito (${EFFECT_ENTITY_TYPES.length}) em \`entityTypes\`: ${EFFECT_TYPE_LIST}. Os demais tipos de entidade são aceitos pelo schema mas não têm payload de efeito (resultado vazio).`,
      "`operation: \"bonus\"|\"penalty\"` descarta itens sem polaridade resolvida. `minValue`/`maxValue` descartam itens sem número comprovado.",
      "`classId` restringe aos poderes daquela classe (`poderes.class_id`), o filtro que separa homônimos como Valentão (guerreiro) e Valentão (lutador). `originId` é o irmão dele (`poderes.origin_id`): restringe aos poderes concedidos por aquela origem. Sem eles o resultado é o de sempre.",
      '"character" anota cada resultado com "eligibility": "cumpre" (o personagem pode pegar), "nao_cumpre" (motivo em "unmetRequirements") ou "nao_classificado" (há requisito que o dado não permite verificar; nunca trate como "cumpre"). "character" não filtra: a lista e "total" são os mesmos sem ele. "situational": true = bônus condicional (ver "condition"); false = fixo; null = ainda não revisado.',
      "`verbose: false` (padrão) corta a descrição em 200 caracteres e mostra até 5 evidências — `effectEvidenceTruncated: true` quando houver mais; `verbose: true` mostra a descrição inteira e até 10 evidências.",
      ...COMMON_NOTES,
    ].join(" "),
    inputSchema: {
      type: "object",
      properties: {
        target: {
          type: "string",
          minLength: 1,
          description:
            'Alvo do efeito, ex.: "Intimidação", "Percepção", "Destreza", "pv", "def". Omitido = varredura de modificadores sem alvo.',
        },
        operation: {
          type: "string",
          enum: ["bonus", "penalty", "any"],
          default: "any",
          description: "Polaridade: bonus (ajuda), penalty (prejudica), any (padrão, não filtra).",
        },
        entityTypes: {
          type: "array",
          minItems: 1,
          uniqueItems: true,
          items: ENTITY_TYPE_ENUM,
          description:
            `Restringe a estes tipos. Com payload de efeito: ${EFFECT_TYPE_LIST}.`,
        },
        classId: {
          type: "string",
          minLength: 1,
          description:
            'Restringe aos poderes cuja coluna `class_id` é este id (ex.: "guerreiro", "barbaro"). Só `poder`: as demais tabelas não têm a coluna, então com `classId` elas saem do resultado. Use junto de `entityTypes: ["poder"]` para separar poderes homônimos de classes diferentes.',
        },
        originId: {
          type: "string",
          minLength: 1,
          description:
            'Restringe aos poderes cuja coluna `origin_id` é este id (ex.: "batedor", "capanga") — a origem que concede o poder. Só `poder`: as demais tabelas não têm a coluna, então com `originId` elas saem do resultado. Combina com `classId` (AND).',
        },
        minValue: {
          type: "number",
          description: "Só evidências com valor comprovado ≥ minValue (itens sem valor saem).",
        },
        maxValue: {
          type: "number",
          description: "Só evidências com valor comprovado ≤ maxValue (itens sem valor saem).",
        },
        character: CHARACTER_SCHEMA,
        limit: LIMIT_SCHEMA,
        offset: OFFSET_SCHEMA,
        bookIds: BOOK_IDS_SCHEMA,
        verbose: VERBOSE_SCHEMA,
      },
      additionalProperties: false,
      required: [],
    },
  },
  {
    name: "search_rules",
    title: "Buscar regras, tabelas e perícias",
    description: [
      "Busca especializada em regras, tabelas de referência e perícias, usando também o índice remissivo como fonte de localização.",
      "`matchKind` é obrigatório na leitura: \"content\" = o conteúdo da entidade casou; \"index\" = só o índice remissivo casou — isso é uma pista de ONDE o assunto aparece, não uma confirmação de que a regra diz aquilo.",
      "`indexOccurrences` lista todas as ocorrências de índice que casaram com a consulta (inclusive as sem entidade associada); `indexOccurrencesTruncated: true` avisa quando a lista foi cortada (10 no compacto, 50 no verbose).",
      `Tipos aceitos em \`types\` (3): regra, tabela, pericia.`,
      "`verbose: false` (padrão) corta a descrição em 200 caracteres, mostra até 3 fontes, até 10 termos de índice por resultado e até 10 ocorrências; `verbose: true` devolve descrição inteira, todas as fontes e até 50 termos/ocorrências.",
      ...COMMON_NOTES,
    ].join(" "),
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          minLength: 1,
          description:
            'Termo de busca em texto livre (não vazio). Ex.: "intimidação", "iniciativa", "condição".',
        },
        types: {
          type: "array",
          minItems: 1,
          uniqueItems: true,
          items: RULE_TYPE_ENUM,
          description: "Restringe a estes tipos: regra, tabela, pericia.",
        },
        limit: LIMIT_SCHEMA,
        offset: OFFSET_SCHEMA,
        bookIds: BOOK_IDS_SCHEMA,
        includeIndex: {
          type: "boolean",
          default: true,
          description:
            "Inclui o índice remissivo (padrão true). Com false, só o conteúdo das entidades é considerado.",
        },
        verbose: VERBOSE_SCHEMA,
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
])

/** The definition of one tool, or `undefined` for an unknown name. */
export function toolDefinition(name: string): ToolDefinition | undefined {
  return TOOL_DEFINITIONS.find((tool) => tool.name === name)
}

/** Sanitises a client-supplied tool name before echoing it back. */
function printableToolName(name: string): string {
  const cleaned = name.replace(/[^\w.:-]/g, "").slice(0, 64)
  return cleaned.length > 0 ? cleaned : "(vazio)"
}

/**
 * Dispatches a tool call by name — the SDK-free entry point of the contract.
 *
 * @param name - Tool name (`search_knowledge`, `get_entity`, `search_effects`,
 *   `search_rules`). Unknown names produce an `UNKNOWN_TOOL` result.
 * @param args - Raw arguments, exactly as they arrived. Each handler validates
 *   its own input, so this is safe to call without a transport.
 * @returns A `ToolResult`: a JSON document in `content[0].text`, with
 *   `isError: true` only for invalid input, unknown tools and internal errors.
 */
export async function callTool(name: string, args: unknown): Promise<ToolResult> {
  try {
    switch (name) {
      case "search_knowledge":
        return handleSearchKnowledge(args)
      case "get_entity":
        return handleGetEntity(args)
      case "search_effects":
        return handleSearchEffects(args)
      case "search_rules":
        return handleSearchRules(args)
      default:
        return toolError(
          "UNKNOWN_TOOL",
          `Ferramenta desconhecida: "${printableToolName(name)}".`,
          `Ferramentas disponíveis: ${TOOL_NAMES.join(", ")}.`
        )
    }
  } catch (error) {
    if (error instanceof InvalidInputError) {
      return toolError("INVALID_INPUT", error.message, error.hint)
    }
    return internalError(error, printableToolName(name))
  }
}
