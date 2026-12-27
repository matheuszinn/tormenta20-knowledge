# Servidor MCP — Tormenta20

Servidor [Model Context Protocol](https://modelcontextprotocol.io) local que expõe a base de
Tormenta20 como quatro ferramentas de consulta. Ele **não chama LLM nenhuma** e não faz
rede: devolve dados com livro e página, e o host escolhe o modelo que vai interpretá-los.

- **Mesmo núcleo da biblioteca.** As ferramentas chamam as funções públicas de
  `Knowledge.*` (`searchKnowledge`, `getEntity`, `searchEffects`, `searchRules`) — nenhuma
  consulta SQL é reescrita na camada MCP.
- **Somente leitura.** O banco é um artefato gerado (`src/json/**` é a fonte da verdade) e
  o servidor nunca escreve nele.
- **Transporte `stdio`.** Adequado a clientes locais (Claude Desktop, VS Code, Cursor e
  qualquer host que fale MCP).
- **Sem credenciais.** Nenhuma API key, nenhum serviço externo.

## Instalação

O SDK do MCP é uma **peer dependency opcional** do pacote: a biblioteca de dados
(`import { Magia } from "biblioteca-de-tanna-toh"`) continua leve e instala sem ele. Quem quer o
servidor precisa instalar o peer explicitamente:

```bash
npm install biblioteca-de-tanna-toh @modelcontextprotocol/server
```

Se você rodar o binário sem o peer, ele falha com uma mensagem clara e **não** com um
stack trace de resolução de módulo:

```text
tanna-toh-mcp: o pacote "@modelcontextprotocol/server" não está instalado.
Instale-o para usar o servidor MCP: npm i @modelcontextprotocol/server
```

Requisitos: **Node.js 20+** (o SDK MCP exige 20; a linha 18 está EOL).

O binário `tanna-toh-mcp` é declarado pelo pacote **`biblioteca-de-tanna-toh`** (`package.json` →
`bin`), não por um pacote próprio. Não existe pacote `tanna-toh-mcp` na registry, então
`npx -y tanna-toh-mcp` sozinho não instala nada: o `npx` só encontra o bin depois que
`biblioteca-de-tanna-toh` está instalado no projeto (ou via `npm exec --package=biblioteca-de-tanna-toh`).

## Uso

```bash
# com biblioteca-de-tanna-toh + peer instalados no projeto
npx tanna-toh-mcp                      # banco distribuído com o pacote
npx tanna-toh-mcp --db ./minha-base.sqlite3
npx tanna-toh-mcp --help
npx tanna-toh-mcp --version

# sem instalar nada no projeto (npm baixa os dois pacotes num diretório temporário)
npm exec --yes --package=biblioteca-de-tanna-toh --package=@modelcontextprotocol/server -- tanna-toh-mcp
```

### Configuração de cliente

Claude Desktop (`claude_desktop_config.json`), VS Code e a maioria dos clientes usam o
mesmo formato `mcpServers` com `command`/`args`/`env`. Exemplo completo em
[`docs/examples/mcp-client-config.json`](examples/mcp-client-config.json).

Com `biblioteca-de-tanna-toh` e o peer instalados no projeto (o `npx` resolve o bin do próprio pacote):

```json
{
  "mcpServers": {
    "tanna-toh": {
      "command": "npx",
      "args": ["tanna-toh-mcp"]
    }
  }
}
```

Sem instalar nada no projeto (o `npm exec` baixa `biblioteca-de-tanna-toh` + peer num diretório
temporário e executa o bin de lá):

```json
{
  "mcpServers": {
    "tanna-toh": {
      "command": "npx",
      "args": [
        "--yes",
        "--package=biblioteca-de-tanna-toh",
        "--package=@modelcontextprotocol/server",
        "--",
        "tanna-toh-mcp"
      ]
    }
  }
}
```

Variante com caminho absoluto (a mais confiável para clientes desktop — o Claude Desktop
**não** carrega o profile do shell, então `node`/`npx` podem não ser encontrados):

```json
{
  "mcpServers": {
    "tanna-toh": {
      "command": "node",
      "args": ["/caminho/absoluto/node_modules/biblioteca-de-tanna-toh/dist/mcp/cli.js"],
      "env": { "TORMENTA20_DB_MODE": "built_in" }
    }
  }
}
```

Para usar outra cópia do banco:

```json
{
  "mcpServers": {
    "tanna-toh": {
      "command": "node",
      "args": ["/caminho/absoluto/node_modules/biblioteca-de-tanna-toh/dist/mcp/cli.js"],
      "env": {
        "TORMENTA20_DB_MODE": "path",
        "TORMENTA20_DB_PATH": "/caminho/absoluto/db/tormenta20.sqlite3"
      }
    }
  }
}
```

### Variáveis de ambiente

| Variável | Valores | Efeito |
|---|---|---|
| `TORMENTA20_DB_MODE` | `built_in` (padrão), `path` | `built_in` usa o banco distribuído com o pacote; `path` lê `TORMENTA20_DB_PATH` |
| `TORMENTA20_DB_PATH` | caminho absoluto | obrigatório quando o modo é `path` |

`create_on_build` foi **removido no 2.0.0** (abria o banco gravável): o servidor sai com
erro em stderr, com a mesma mensagem da biblioteca. Valores vazios são tratados como ausentes.

### Opção `--db`

`--db <caminho>` valida o arquivo antes de qualquer consulta: precisa existir, ser um
arquivo regular, ser legível e começar com os magic bytes `SQLite format 3\0`. Qualquer
falha gera uma mensagem em PT-BR no stderr e `exit 1` — nunca um stack trace.

```text
tanna-toh-mcp: banco de dados não encontrado: /nope/xyz.db
tanna-toh-mcp: o arquivo não é um banco SQLite válido: /caminho/package.json
```

## Ferramentas

Nomes, schemas e formato das respostas são **contrato congelado** (a Etapa 6 monta o
conjunto de avaliação sobre eles). Todos os resultados trazem `id`, `type`, `name`,
`matchedBy` e `sources` (livro + página). O campo `score` **nunca** aparece: ele é sinal
interno de ordenação, não probabilidade de verdade.

Tipos de entidade aceitos (33; a fonte é o registro `src/schema/tabelas.json`): `arma`, `armadura`, `escudo`, `municao`, `item`, `melhoria`,
`encantamento`, `material_especial`, `pocao`, `acessorio_magico`, `magia`, `poder`,
`classe`, `origem`, `raca`, `divindade`, `condicao`, `regra`, `pericia`, `tabela`,
`criatura`, `distincao`, `classe_variante`, `complicacao`,
`arma_magica_especifica`, `armadura_magica_especifica`, `esoterico_magico`, `item_liturgico`,
`artefato`, `base_tipo`, `comodo`, `mobilia`,
`construcao_dominio`.
`criatura` cobre todas as fichas da tabela `ameacas`, inclusive NPCs; `npc` não existe como
tipo próprio e é recusado.

### `search_knowledge`

Busca por nome, descrição, efeitos estruturados e índice remissivo (lexical, sem acentos e
sem caixa).

```json
{
  "query": "intimidação",
  "types": ["item", "poder", "magia"],
  "limit": 10,
  "bookIds": ["t20_eja"],
  "includeIndex": true,
  "verbose": false
}
```

- `query` (obrigatório, não vazio), `types?`, `limit?` (padrão 10; acima de 50 a
  biblioteca limita em 50), `offset?` (padrão 0), `bookIds?`, `includeIndex?` (padrão `true`), `verbose?`.
- `matchedBy` diz por quais canais o resultado casou: `name`, `description`, `effect`,
  `structured`, `index` (índice remissivo = pista de localização, **não** confirmação).
- Filtros de criatura: `ndMin?`, `ndMax?` (inclusivos), `creatureType?` (`Animal`,
  `Construto`, `Espírito`, `Humanoide`, `Monstro`, `Morto-vivo`) e `movement?`
  (`terrestre`, `voo`, `escalada`, `escavacao`, `natacao`). Qualquer um deles restringe a
  busca a `criatura` e permite `query: ""`, que lista as fichas por ND e nome:

```json
{ "query": "", "ndMin": 5, "bookIds": ["ameacas_de_arton"] }
```

### `get_entity`

Consulta determinística por `id` estável, sem ranking. **Sempre completa** — não há
`verbose`: a descrição inteira e todas as fontes vêm sempre.

```json
{ "id": "adaga", "type": "arma" }
```

- Acerto: `{ "found": true, "entity": { … } }`.
- Ausência: `{ "found": false, "note": "A base não contém a entidade \"xyzzy123\"." }` —
  **não** é erro.

### `search_effects`

Responde "quais entidades concedem ou modificam X?" separando o que está provado no dado do
que é só menção textual.

```json
{
  "target": "Intimidação",
  "operation": "bonus",
  "entityTypes": ["item", "poder", "magia"],
  "minValue": 2,
  "maxValue": 10,
  "character": { "raca": "hynne", "nivel": 5, "classes": [{ "id": "ladino", "nivel": 5 }] },
  "limit": 20,
  "verbose": false
}
```

- `target` é opcional: sem ele a consulta varre modificadores sem alvo.
- `operation`: `bonus` (ajuda), `penalty` (prejudica), `any` (padrão).
- `classId`/`originId` restringem aos poderes daquela classe/origem
  (`poderes.class_id`/`poderes.origin_id`); só `poder` tem essas colunas e os
  dois filtros combinam como AND.
- `minValue`/`maxValue` descartam itens **sem valor comprovado**.
- Cada item de `effectEvidence` traz `classification`:
  - `structured` — alvo e valor demonstráveis pelos campos de dados;
  - `text_match` — o alvo é mencionado (prosa ou chave qualificada), sem vínculo
    estrutural;
  - `unclassified` — relação possível, não classificável (inclui dados negados por
    `não`/`sem`/`exceto`).
- `value` só existe quando o número é extraível de um campo de dado. **Nunca infira `+N` de
  um item sem `value`.** `source` é o caminho do dado (`itens.effects.bonus_intimidacao`).
- `character` (opcional): `{ raca?, divindade?, nivel?, classes?: [{ id, nivel }] }`, com
  ids da base e níveis inteiros de 1 a 20 (`nivel` omitido = soma de `classes`). Campo
  desconhecido, tipo errado ou id inexistente é `INVALID_INPUT`. **Não filtra**: a lista e
  `total` são os mesmos sem ele. Cada resultado passa a trazer:
  - `eligibility` — `cumpre` (o personagem pode pegar), `nao_cumpre` ou `nao_classificado`
    (há requisito que o dado não permite verificar; nunca trate como `cumpre`);
  - `unmetRequirements` — lista de `{ estado, motivo }` (vazia quando `cumpre`); com
    `verbose: true` cada item traz também `requisito`, como está no dado.
- Todo resultado traz `situational`: `true` = bônus condicional (ver `condition`),
  `false` = fixo, `null` = ainda não revisado.
- `grantedBy` (`[{ raca, forma }]`) aparece nas habilidades raciais; `forma` é `fixa`,
  `escolha` ou `troca`.
- Quando `target` é uma perícia, o envelope traz `keyAttribute` (`{ target, name }`), o
  atributo-chave dela.
- Tipos com payload de efeito (22): `arma`, `armadura`, `escudo`, `item`, `melhoria`,
  `encantamento`, `material_especial`, `acessorio_magico`, `magia`, `poder`, `raca`,
  `condicao`, `complicacao`, `arma_magica_especifica`, `armadura_magica_especifica`,
  `esoterico_magico`, `item_liturgico`, `artefato`, `base_tipo`, `comodo`, `mobilia`,
  `construcao_dominio`. A fonte é `colunasDeEfeito` no registro `src/schema/tabelas.json` (`EFFECT_ENTITY_TYPES` em `src/ts/registro.ts`);
  as descrições da tool são geradas dela, então o texto que o cliente recebe está
  sempre certo — esta lista é uma cópia para leitura.

### `search_rules`

Regras, tabelas de referência e perícias, com o índice remissivo como fonte de localização.

```json
{ "query": "intimidacao", "types": ["regra", "pericia"], "limit": 10, "verbose": false }
```

- `matchKind` é obrigatório na leitura: `content` = o conteúdo da entidade casou;
  `index` = **só** o índice remissivo casou, ou seja, uma pista de **onde** o assunto
  aparece — não uma confirmação de que a regra diz aquilo. Resultado `index` não carrega
  `evidence`.
- `indexOccurrences` lista todas as ocorrências que casaram (inclusive as sem entidade
  associada); `indexOccurrencesTruncated: true` avisa quando a lista foi cortada.

## Formato das respostas

### Envelope compacto (padrão)

```json
{
  "query": "intimidação",
  "total": 21,
  "returned": 10,
  "results": [
    {
      "id": "macabra",
      "type": "melhoria",
      "name": "Macabra",
      "description": "≤ 200 caracteres, omitida quando ausente",
      "sources": [{ "bookId": "ameacas_de_arton", "page": 401, "formatted": "T20 - Ameaças, p. 401" }],
      "matchedBy": ["description", "effect"],
      "effectEvidence": [
        {
          "classification": "structured",
          "text": "intimidacao_bonus: 2",
          "source": "melhorias.efeito.intimidacao_bonus",
          "value": 2,
          "operation": "bonus",
          "target": "intimidacao"
        }
      ]
    }
  ]
}
```

- `total` é o número de resultados **antes** de `limit`; `returned` é quantos vieram. Se
  `total > returned`, há mais — não diga "são todos esses". As três buscas aceitam
  `offset` (padrão 0): a próxima página é `offset` + `limit` (0, 50, 100…).
- `search_rules` acrescenta `matchKind`, `indexTerms`, `indexOccurrences` e
  `indexOccurrencesTruncated`.
- Resultado vazio: `{ "total": 0, "returned": 0, "results": [], "note": "Nenhum resultado na base para esta consulta." }`.
  Isso é **dado** (a base não registra o termo), não erro.

### `verbose: true`

Descrição inteira, todas as fontes (`bookName`/`bookAbbreviation` incluídos), até 10 itens
de `effectEvidence` e até 50 termos/ocorrências de índice. `get_entity` não tem essa opção:
ele é sempre completo.

### Cortes anunciados

Quando um cap corta algo, a resposta **diz isso** em vez de silenciar: `sourcesTruncated`,
`effectEvidenceTruncated`, `indexTermsTruncated`, `indexOccurrencesTruncated`. Silenciar o
corte seria mentir sobre completude.

| Campo | Compacto | Verbose |
|---|---|---|
| `description` | 200 caracteres | inteira |
| `sources` | 3 | todas |
| `effectEvidence` | 5 | 10 |
| `indexTerms` | 10 | 50 |
| `indexOccurrences` | 10 | 50 |

## Semântica de falha

| Situação | Resposta |
|---|---|
| Conjunto vazio | `total: 0`, `results: []`, `note` em PT-BR — **sucesso** |
| Entidade inexistente | `{ "found": false, "note": … }` — **sucesso** |
| Entrada inválida (query vazia, `limit` negativo, `minValue > maxValue`, tipo desconhecido) | `isError: true` com corpo JSON `{ "error", "message", "hint" }` em PT-BR |
| Erro interno | `isError: true` com mensagem genérica; o detalhe vai **só** para o stderr |

Os erros nunca carregam stack trace: o cliente (uma IA) recebe um código, uma frase e uma
dica acionável. Parte da validação de entrada acontece no schema JSON publicado e é
recusada pelo SDK antes do handler — a mensagem nesse caso vem do validador do SDK
(em inglês, sem stack trace); a validação semântica (tipo, faixa, combinação de limites)
é sempre nossa, em PT-BR.

## Segurança

- O cliente **não** passa SQL, nome de tabela nem caminho de arquivo: os filtros aceitam
  apenas valores de `EntityType` e ids de livro, e a query vai por binding parametrizado
  (nenhuma interpolação em SQL).
- O caminho do banco só vem do CLI (`--db`) ou do ambiente do host — nunca de um argumento
  de ferramenta.
- O servidor não escreve no banco: a conexão é sempre somente leitura, e o modo removido
  `create_on_build` é recusado na inicialização.
- stdout é exclusivamente protocolo JSON-RPC; qualquer log vai para stderr.

## Logs

Duas linhas na inicialização, em stderr — a segunda é a atribuição do conteúdo:

```text
[tanna-toh-mcp] biblioteca-de-tanna-toh 2.0.0 | banco: /…/db/tormenta20.sqlite3 (modo: built_in)
[tanna-toh-mcp] Projeto de fã não oficial, sem afiliação com a Jambô Editora. Tormenta20, Arton e o conteúdo dos livros são da Jambô Editora e de seus autores, todos os direitos reservados; a licença MIT cobre só o código. Os dados são referência e não substituem os livros: compre-os em https://jamboeditora.com.br.
```

O mesmo texto vai nas `instructions` da resposta de `initialize` (metadado do servidor; o
payload das tools não muda). Veja [`AVISO_LEGAL.md`](../AVISO_LEGAL.md).

Se o arquivo do banco for mais antigo que o pacote, um aviso é impresso. Isso importa porque
o banco é **gerado**: `src/json/**` é a fonte da verdade e o `.sqlite3` é artefato. Um host
MCP mantém o processo vivo, então dados antigos continuam servindo até o cliente reiniciar
o servidor — não há hot-swap.

## Limitações conhecidas

- **O pacote é ESM-only.** `require("biblioteca-de-tanna-toh")` em CommonJS lança
  `ERR_PACKAGE_PATH_NOT_EXPORTED`: o mapa `exports` do `package.json` só declara a condição
  `import` (nenhum subpath tem `require`). Use `import` — ou `await import("biblioteca-de-tanna-toh")`
  dentro de um arquivo CommonJS. O binário `tanna-toh-mcp` não é afetado: ele é executado
  pelo Node, não importado pelo seu código.
- **O servidor não chama LLM.** Ele entrega dados e ferramentas; o host escolhe o modelo.
  Isso o mantém agnóstico de provedor.
- **O banco é um artefato distribuído com o pacote.** Atualizar o pacote traz um banco novo;
  um processo já em execução continua com o antigo (ver Logs).
- **Sem escrita.** Não há ferramentas de criação/edição; a base é somente leitura.
- **`get_entity` devolve o contrato de `SearchResult`** (id, tipo, nome, descrição completa,
  fontes). Colunas mecânicas cruas (dano de arma, preço, espaços) não fazem parte deste
  contrato — a descrição costuma trazê-las em texto.
- **Páginas do livro básico são páginas de PDF, não do fólio impresso.** Em `t20_eja`, o
  número em `sources[].page` (o mesmo que `bookReference()` devolve) é a página do PDF,
  **6 acima** da página impressa no livro: `get_entity { "id": "adaga", "type": "arma" }`
  devolve p. 152, e a adaga está na página 146 do impresso. O índice remissivo e o JSON de
  origem carregam o mesmo número, então o desvio atinge os dois de uma vez.
  `ameacas_de_arton` já usa o fólio impresso. Os PDFs de origem estão em `books/`, então a
  conversão é verificável — mas ela **não** foi aplicada: converter em massa os 1.130 JSONs
  que têm `page` exige revisar caso a caso, porque parte dos arquivos pode já estar no fólio
  impresso. É tarefa separada e revisada.
- **Fonte sem página.** Heróis, Deuses e Atlas de Arton ainda não têm índice remissivo, e o
  mesmo vale para as criaturas: a fonte traz o livro (`bookId`, `bookName`) e omite `page`.
  A página nunca é estimada.
- **Busca é lexical, não vetorial.** Sem acentos/caixa é resolvido por normalização; não há
  embeddings nem sinônimos por dicionário.
- **`classification` não é confiança.** `structured` significa "alvo e valor demonstráveis
  pelos campos de dados"; `text_match` significa "menção em prosa". Nenhum dos dois é uma
  probabilidade.

## Reuso

### Embutir o servidor num host maior

```ts
import { createMcpServer } from "biblioteca-de-tanna-toh/mcp"

const server = createMcpServer()      // McpServer com as 4 tools, sem transporte
await server.connect(transport)       // você escolhe o transporte
```

### Usar o contrato sem MCP (agente in-process)

`biblioteca-de-tanna-toh/mcp/tools` é a camada pura: validação de argumentos + serialização do envelope,
**sem** importar o SDK. Não precisa do peer instalado.

```ts
import { callTool, TOOL_DEFINITIONS } from "biblioteca-de-tanna-toh/mcp/tools"

const result = await callTool("search_effects", { target: "Intimidação", limit: 5 })
const payload = JSON.parse(result.content[0].text)
```

É essa a superfície usada pelo conjunto de avaliação da Etapa 6: fixture → chamada de tool
→ payload esperado, sem transporte MCP.

### Usar a biblioteca direto

Para um agente que já roda em processo Node, nem isso é necessário — `Knowledge.*` é a mesma
resposta, sem envelope:

```ts
import { Knowledge } from "biblioteca-de-tanna-toh"

Knowledge.searchKnowledge({ query: "intimidação" })
Knowledge.searchEffects({ target: "Intimidação", operation: "bonus" })
```

## Veja também

- [`docs/knowledge-query.md`](knowledge-query.md) — auditoria, contrato do Knowledge Engine
  e decisões por Etapa.
- [`docs/examples/mcp-client-config.json`](examples/mcp-client-config.json) — configuração
  pronta para colar.
- `SPEC-tormenta20-knowledge-ai.md` §7 — requisitos do servidor MCP.
