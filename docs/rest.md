# Servidor REST — Tormenta20

Servidor HTTP local que expõe a base de Tormenta20 com as mesmas quatro consultas do
servidor MCP. Ele **não chama LLM nenhuma** e não faz rede: devolve dados com livro e
página, e quem consome escolhe como interpretá-los.

- **Mesmo contrato do MCP, sem duplicação.** Toda rota delega a `callTool()` de
  `biblioteca-de-tanna-toh/mcp/tools` — a mesma função que o servidor MCP usa. Nenhuma rota chama
  `Knowledge.*` diretamente, nem reimplementa validação, filtro, ranking ou compactação.
- **O corpo HTTP é o payload da ferramenta, verbatim.** O `content[0].text` do resultado
  MCP (que já é JSON) vira o corpo da resposta. Não existe envelope MCP no REST.
- **Sem o SDK do MCP.** O subpath `biblioteca-de-tanna-toh/rest` importa apenas `node:http`, `node:url`
  e a camada pura de ferramentas. O peer `@modelcontextprotocol/server` não é necessário.
- **Zero dependências novas.** O runtime do pacote continua só com `better-sqlite3`.
- **Somente leitura.** O banco é um artefato gerado (`src/json/**` é a fonte da verdade) e
  o servidor nunca escreve nele. Não há rotas de escrita, SQL livre, nome de tabela nem
  caminho de arquivo controlado pelo cliente.

## Instalação

O binário `tanna-toh-rest` é declarado pelo pacote **`biblioteca-de-tanna-toh`** (`package.json` →
`bin`). Não existe pacote `tanna-toh-rest` na registry; o `npx` só encontra o bin depois
que `biblioteca-de-tanna-toh` está instalado no projeto (ou via `npm exec --package=biblioteca-de-tanna-toh`).

```bash
npm install biblioteca-de-tanna-toh
```

Requisito: **Node.js 20+** (o `fetch` global usado nos testes e a linha de módulos ESM).

## Uso

```bash
npx tanna-toh-rest                       # 127.0.0.1:3000, banco distribuído com o pacote
npx tanna-toh-rest --port 0              # porta efêmera (a escolhida vai para o stderr)
npx tanna-toh-rest --port 8080 --host 127.0.0.1
npx tanna-toh-rest --host 0.0.0.0        # expõe em todas as interfaces (escolha explícita)
npx tanna-toh-rest --db ./minha-base.sqlite3
npx tanna-toh-rest --help
npx tanna-toh-rest --version
```

| Opção | Padrão | Efeito |
|---|---|---|
| `-p, --port <porta>` | `3000` | Porta HTTP; `0` pede uma porta livre ao sistema |
| `--host <host>` | `127.0.0.1` | Endereço de escuta. O padrão é loopback; `0.0.0.0` só quando você escolher |
| `-d, --db <caminho>` | banco do pacote | Outro arquivo SQLite, validado antes da primeira consulta |
| `-h, --help` | — | Ajuda |
| `-V, --version` | — | Versão do pacote |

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
tanna-toh-rest: banco de dados não encontrado: /nope/xyz.db
tanna-toh-rest: o arquivo não é um banco SQLite válido: /caminho/package.json
```

## Rotas

| Método | Rota | Ferramenta (`callTool`) | Entrada |
|---|---|---|---|
| `GET` | `/health` | — | — |
| `GET` | `/v1/search` | `search_knowledge` | query string: `q`, `type`, `limit`, `offset`, `bookIds`, `includeIndex`, `verbose`, `ndMin`, `ndMax`, `creatureType`, `movement` (com um filtro de criatura, `q` é opcional) |
| `GET` | `/v1/entities/:type/:id` | `get_entity` | segmentos de caminho `type` e `id` |
| `POST` | `/v1/effects/search` | `search_effects` | corpo JSON = argumentos da ferramenta |
| `POST` | `/v1/rules/search` | `search_rules` | corpo JSON = argumentos da ferramenta |

### `GET /health`

Documento de status com a versão do pacote, o banco resolvido e a **versão dos dados** (a
data de modificação do arquivo `.sqlite3`, em ISO 8601). `status` vira `"degraded"` se o
arquivo não puder ser lido — a consulta em si só falha na primeira requisição.

```bash
curl http://127.0.0.1:3000/health
```

```json
{
  "status": "ok",
  "version": "0.0.0",
  "database": {
    "path": "/caminho/absoluto/node_modules/biblioteca-de-tanna-toh/db/tormenta20.sqlite3",
    "mode": "built_in"
  },
  "dataVersion": "2026-10-29T21:46:13.345Z"
}
```

### `GET /v1/search` — `search_knowledge`

Busca por nome, descrição, efeitos estruturados e índice remissivo (lexical, sem acentos e
sem caixa). `type` pode ser repetido (`type=arma&type=item`) ou separado por vírgula
(`type=arma,item`); `bookIds` segue a mesma regra.

```bash
curl 'http://127.0.0.1:3000/v1/search?q=Intimida%C3%A7%C3%A3o&type=item&limit=2'
```

```json
{
  "query": "Intimidação",
  "total": 1,
  "returned": 1,
  "results": [
    {
      "id": "bandana",
      "type": "item",
      "name": "Bandana",
      "description": "Um lenço tipicamente usado por bandidos e piratas. Fornece +1 em Intimidação.",
      "sources": [{ "bookId": "t20_eja", "page": 165, "formatted": "T20 - EJA, p. 165" }],
      "matchedBy": ["description", "effect"]
    }
  ]
}
```

- `q` é obrigatório e não vazio; a resposta traz o valor original em `query`.
- `limit` é inteiro ≥ 0 (padrão 10; acima de 50 a biblioteca limita em 50).
- `offset` é inteiro ≥ 0 (padrão 0): quantos resultados pular. Vale também no corpo de
  `/v1/effects/search` e `/v1/rules/search`.
- `includeIndex` (padrão `true`) e `verbose` (padrão `false`) aceitam `true`/`false`.
- `matchedBy` diz por quais canais o resultado casou: `name`, `description`, `effect`,
  `structured`, `index` (índice remissivo = pista de localização, **não** confirmação).

### `GET /v1/entities/:type/:id` — `get_entity`

Consulta determinística por `id` estável, sem ranking. **Sempre completa** — não há
`verbose`. O `:type` precisa ser um dos 32 tipos aceitos (a lista está em
`docs/mcp.md`); `npc` é recusado com `400` (a ferramenta valida e devolve o erro canônico).

```bash
curl http://127.0.0.1:3000/v1/entities/arma/adaga
```

```json
{
  "found": true,
  "entity": {
    "id": "adaga",
    "type": "arma",
    "name": "Adaga",
    "description": "Esta faca afiada é usada por muitos habitantes adultos do Reinado, embora seja favorita de ladrões e assassinos, por ser facilmente escondida (fornece +5 em testes de Ladinagem para ocultá-la). Quando ataca com uma adaga, você pode usar sua Destreza em vez de Força nos testes de ataque. Uma adaga pode ser arremessada.",
    "sources": [
      {
        "bookId": "t20_eja",
        "bookName": "Tormenta 20 - Edição Jogo do Ano",
        "bookAbbreviation": "T20 - EJA",
        "page": 152,
        "formatted": "T20 - EJA, p. 152"
      }
    ],
    "matchedBy": []
  }
}
```

Ausência é dado, não erro — `200`:

```json
{ "found": false, "note": "A base não contém a entidade \"xyzzy123\"." }
```

### `POST /v1/effects/search` — `search_effects`

Responde "quais entidades concedem ou modificam X?" separando o que está provado no dado
do que é só menção textual. O corpo JSON é exatamente o objeto de argumentos da ferramenta.

```bash
curl -X POST http://127.0.0.1:3000/v1/effects/search \
  -H 'Content-Type: application/json' \
  -d '{"target":"Intimidação","operation":"bonus","entityTypes":["item"],"limit":1}'
```

```json
{
  "query": "Intimidação",
  "total": 1,
  "returned": 1,
  "keyAttribute": { "target": "carisma", "name": "Carisma" },
  "results": [
    {
      "id": "bandana",
      "type": "item",
      "name": "Bandana",
      "description": "Um lenço tipicamente usado por bandidos e piratas. Fornece +1 em Intimidação.",
      "sources": [{ "bookId": "t20_eja", "page": 165, "formatted": "T20 - EJA, p. 165" }],
      "matchedBy": ["effect"],
      "evidence": ["bonus_intimidacao: 1"],
      "effectEvidence": [
        {
          "classification": "structured",
          "text": "bonus_intimidacao: 1",
          "source": "itens.effects.bonus_intimidacao",
          "value": 1,
          "operation": "bonus",
          "target": "intimidacao"
        }
      ],
      "situational": null
    }
  ]
}
```

`classification` é `structured` (alvo e valor demonstráveis pelos campos de dados),
`text_match` (menção em prosa) ou `unclassified` (relação possível, não classificável).
`value` só existe quando o número é extraível de um campo de dado — **nunca** infira `+N`
de um item sem `value`.

O argumento opcional `character` (`{ raca?, divindade?, nivel?, classes?: [{ id, nivel }] }`,
ids da base, níveis inteiros de 1 a 20) anota cada resultado sem filtrar — a lista e `total`
são os mesmos sem ele:

```bash
curl -X POST http://127.0.0.1:3000/v1/effects/search \
  -H 'Content-Type: application/json' \
  -d '{"target":"Enganação","character":{"raca":"hynne","classes":[{"id":"ladino","nivel":5}]}}'
```

- `eligibility`: `cumpre`, `nao_cumpre` ou `nao_classificado` (há requisito que o dado não
  permite verificar; nunca trate como `cumpre`).
- `unmetRequirements`: lista de `{ estado, motivo }`; com `verbose: true`, também `requisito`.

Com ou sem `character`, todo resultado traz `situational` (`true` = condicional, ver
`condition`; `false` = fixo; `null` = não revisado), e as habilidades raciais trazem
`grantedBy`. Quando `target` é uma perícia, o envelope traz `keyAttribute`. Um `character`
malformado ou com id desconhecido responde `400` `INVALID_INPUT`.

### `POST /v1/rules/search` — `search_rules`

Regras, tabelas de referência e perícias, com o índice remissivo como fonte de localização.

```bash
curl -X POST http://127.0.0.1:3000/v1/rules/search \
  -H 'Content-Type: application/json' \
  -d '{"query":"iniciativa","limit":1}'
```

```json
{
  "query": "iniciativa",
  "total": 5,
  "returned": 1,
  "results": [
    {
      "id": "iniciativa",
      "type": "pericia",
      "name": "Iniciativa",
      "description": "Esta perícia determina sua velocidade de reação em situações de perigo. Quando uma cena de ação começa, cada personagem envolvido faz um teste de Iniciativa. Eles então agem em ordem decrescente dos…",
      "sources": [{ "bookId": "t20_eja", "page": 125, "formatted": "T20 - EJA, p. 125" }],
      "matchedBy": ["name", "description", "structured", "index"],
      "evidence": ["\"Iniciativa\"", "\"… cada personagem envolvido faz um teste de Iniciativa …\"", "T20 - EJA, p. 125 — Iniciativa"],
      "matchKind": "content",
      "indexTerms": [
        {
          "term": "Iniciativa",
          "page": 125,
          "bookId": "t20_eja",
          "formatted": "T20 - EJA, p. 125",
          "entityType": "pericia",
          "recordId": "iniciativa"
        }
      ]
    }
  ],
  "indexOccurrences": [
    { "term": "Iniciativa", "page": 119, "bookId": "t20_eja", "formatted": "T20 - EJA, p. 119" },
    {
      "term": "Iniciativa",
      "page": 125,
      "bookId": "t20_eja",
      "formatted": "T20 - EJA, p. 125",
      "entityType": "pericia",
      "recordId": "iniciativa"
    }
  ],
  "indexOccurrencesTruncated": false
}
```

`matchKind` é obrigatório na leitura: `content` = o conteúdo da entidade casou; `index` =
**só** o índice remissivo casou, ou seja, uma pista de **onde** o assunto aparece — não
uma confirmação de que a regra diz aquilo.

## Formato das respostas

O REST não reescreve nada: o corpo é o JSON que a ferramenta colocaria em
`content[0].text`. Por isso valem integralmente os formatos de `docs/mcp.md`:

- envelope das buscas: `{ query, total, returned, results, note? }`;
- `search_rules` acrescenta `matchKind`, `indexTerms`, `indexOccurrences` e
  `indexOccurrencesTruncated`;
- `verbose` alterna entre o envelope compacto (descrição ≤ 200 caracteres, ≤ 3 fontes,
  ≤ 5 evidências, ≤ 10 termos de índice) e o completo (descrição inteira, todas as fontes,
  ≤ 10 evidências, ≤ 50 termos);
- cortes são anunciados (`sourcesTruncated`, `effectEvidenceTruncated`,
  `indexTermsTruncated`, `indexOccurrencesTruncated`);
- `total` é o número de resultados **antes** de `limit`; `returned` é quantos vieram.

## Códigos de status

| Situação | Status | Corpo |
|---|---|---|
| Sucesso (inclusive conjunto vazio e `found: false`) | `200` | Payload da ferramenta |
| Entrada inválida (`q` vazio, `limit` negativo, tipo desconhecido, `minValue > maxValue`) | `400` | `{ "error": "INVALID_INPUT", "message": "…", "hint": "…" }` |
| Corpo JSON malformado | `400` | `{ "error": "INVALID_INPUT", "message": "…", "hint": "…" }` |
| Corpo JSON que não é objeto (`[]`, `null`, `1`) | `400` | `{ "error": "INVALID_INPUT", "message": "…", "hint": "…" }` |
| Corpo maior que 1 MiB | `413` | `{ "error": "INVALID_INPUT", "message": "…", "hint": "…" }` |
| Rota desconhecida | `404` | `{ "error": "NOT_FOUND", "message": "…", "hint": "…" }` |
| Método errado no caminho certo | `405` | `{ "error": "METHOD_NOT_ALLOWED", … }` + cabeçalho `Allow` |
| Erro interno inesperado | `500` | Mensagem genérica e curta; detalhe **só** no stderr |

Conjunto vazio **não** é erro: é `200` com `total: 0`, `results: []` e uma `note` em
PT-BR. Entidade inexistente também é `200` (`found: false`). Isso preserva a regra do
contrato: ausência é dado.

Mapeamento interno: `callTool` devolve `{ content, isError? }`. Se `isError` está ausente,
a resposta é `200`. Se está presente, o código do corpo decide o status — `INTERNAL_ERROR`
vira `500`; qualquer outro (`INVALID_INPUT`, `UNKNOWN_TOOL`) vira `400`. O corpo é sempre
o `content[0].text` sem alteração, então REST e MCP mostram exatamente a mesma mensagem.

## Relação com o servidor MCP

| | MCP (`tanna-toh-mcp`) | REST (`tanna-toh-rest`) |
|---|---|---|
| Transporte | stdio (JSON-RPC) | HTTP |
| Contrato | `TOOL_DEFINITIONS` + `callTool` | as mesmas funções |
| Validação | `callTool` | `callTool` |
| Compactação/ranking | `format.ts` / `Knowledge.*` | os mesmos |
| SDK do MCP | peer opcional obrigatório em runtime | **não usado** |
| Payload | `content[0].text` | corpo HTTP (o mesmo texto) |

O REST existe para consumidores que não falam MCP (outra linguagem, outro processo, outro
host). Ele não é uma segunda implementação: é um adaptador de transporte. A prova está na
suíte `spec/ts/rest/rest-server.test.ts`, que compara, por igualdade profunda, o payload
HTTP com o retorno de `callTool` para `search_knowledge`, `get_entity`, `search_effects` e
`search_rules`.

### Reuso programático

```ts
import { createRestServer } from "biblioteca-de-tanna-toh/rest"

const rest = createRestServer({ host: "127.0.0.1", port: 0 })
const { url, port } = await rest.listen()

const response = await fetch(`${url}/v1/search?q=adaga&limit=3`)
const payload = await response.json()

await rest.close()
```

`createRestServer` não abre conexão com o banco: ela é lazy, na primeira consulta. Em um
processo embutido, feche também a conexão ao encerrar:

```ts
import { database } from "biblioteca-de-tanna-toh"
database.disconnect()
```

O binário já faz isso ao receber `SIGINT`/`SIGTERM`.

## Segurança

- O cliente **não** passa SQL, nome de tabela nem caminho de arquivo: os argumentos são
  apenas `query`, `target`, `types`/`entityTypes`, `limit`, `bookIds`, `verbose` etc., e a
  query vai por binding parametrizado (nenhuma interpolação em SQL).
- O caminho do banco só vem do CLI (`--db`) ou do ambiente — nunca de uma requisição.
- O servidor não escreve no banco: a conexão é sempre somente leitura, e o modo removido
  `create_on_build` é recusado na inicialização.
- O bind padrão é **loopback** (`127.0.0.1`). Expor na rede é uma decisão explícita
  (`--host 0.0.0.0`) e deve vir acompanhada de autenticação/proxy — veja as limitações.
- Nenhum stack trace chega ao cliente. Erros inesperados viram `500` genérico; o detalhe
  vai para stderr.

## Logs

Duas linhas na inicialização, em **stderr** — a segunda é a atribuição do conteúdo:

```text
[tanna-toh-rest] escutando em http://127.0.0.1:3000 | porta: 3000 | banco: /…/db/tormenta20.sqlite3 (modo: built_in)
[tanna-toh-rest] Projeto de fã não oficial, sem afiliação com a Jambô Editora. Tormenta20, Arton e o conteúdo dos livros são da Jambô Editora e de seus autores, todos os direitos reservados; a licença MIT cobre só o código. Os dados são referência e não substituem os livros: compre-os em https://jamboeditora.com.br.
```

O `--help` também traz a atribuição. O `/health` **não** mudou (as chaves dele são contrato
testado); veja [`AVISO_LEGAL.md`](../AVISO_LEGAL.md).

`stdout` fica vazio enquanto o servidor roda (só `--help`/`--version` escrevem nele). Ao
receber `SIGINT` ou `SIGTERM`, uma linha `encerrando (SIGINT)` é impressa, o servidor
fecha e a conexão com o banco é encerrada.

## Limitações conhecidas

- **Sem autenticação.** Qualquer cliente que alcance a porta consulta a base. Por isso o
  padrão é loopback; para expor, coloque um proxy com auth/limites na frente.
- **Sem rate limit e sem CORS.** Não há cabeçalhos CORS nem cotas por cliente. Se o
  navegador precisar consumir a API, um proxy resolve os dois.
- **Paginação só por `offset`.** Cada página tem no máximo 50 resultados; `total` diz
  quantos existem e `offset` anda por eles. Não há cursor: entre duas chamadas o banco
  não muda, então `offset` é estável.
- **Sem streaming.** Toda resposta é um JSON único; não há SSE nem chunked progressivo.
- **HTTP puro.** Não há TLS embutido; use um proxy (nginx, Caddy) para HTTPS.
- **Banco somente leitura e por processo.** Não há hot-swap: um processo em execução
  continua servindo o arquivo que abriu. Atualizar o pacote traz um banco novo no próximo
  processo.
- **Páginas do livro básico são páginas de PDF, não do fólio impresso.** Em `t20_eja` o
  número em `sources[].page` é a página do PDF, **6 acima** da impressa — a mesma ressalva
  de `docs/mcp.md`.
- **`npc` não existe como tipo**: fichas de NPC são `criatura`. O tipo `npc` retorna `400`.
- **Fonte sem página**: registros sem índice remissivo trazem o livro e omitem `page`.
- **O servidor não chama LLM.** Ele entrega dados; quem consome escolhe o modelo.
- **O `--host` não valida DNS.** O valor é passado ao `node:http` como está; endereços
  inválidos falham na inicialização com mensagem em stderr.

## Veja também

- [`docs/mcp.md`](mcp.md) — o servidor MCP, mesmo contrato, transporte stdio.
- [`docs/knowledge-query.md`](knowledge-query.md) — auditoria e decisões do Knowledge
  Engine.
- `SPEC-tormenta20-knowledge-ai.md` §8 — rotas sugeridas da API HTTP.
