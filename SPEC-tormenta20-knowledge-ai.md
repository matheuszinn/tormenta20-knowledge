# Spec de implementação — Knowledge Query e integração com IA

**Projeto:** `tormenta20-knowledge`  
**Status:** proposta de implementação editável  
**Objetivo:** tornar os dados da biblioteca consultáveis por linguagem natural e por ferramentas de IA, sem acoplar o núcleo a um fornecedor/modelo de IA.

> **Estado em 2026-12-26 (milestone 2.0, §16).** A base tem 5 livros (Livro
> Básico, Heróis, Deuses, Ameaças e Atlas de Arton), 34 tabelas e 32 tipos de
> entidade na busca, depois da mescla com o upstream. **Criaturas estão no
> escopo.** O próximo release sai com nome novo, `biblioteca-de-tanna-toh`.
> As seções históricas abaixo mantêm os números da época em que foram escritas
> (19 tipos, 21 tabelas); o estado atual está em `docs/knowledge-query.md` §20
> e no registro `src/schema/tabelas.json`.

---

## 1. Objetivo e visão

Evoluir a biblioteca existente para que seja, no mesmo repositório, uma base consultável de conhecimento de Tormenta20, com interfaces para aplicações e agentes de IA.

Exemplo de pergunta:

> Quais itens dão bônus em Intimidação?

Resposta esperada: resultados encontrados nos dados da biblioteca, com descrição do efeito e referências bibliográficas precisas (livro e página). A aplicação não deve inventar nomes, valores, regras ou fontes.

### Princípios

1. **A base de dados é a fonte da verdade.** O modelo de IA interpreta e apresenta; não substitui os dados.
2. **AI-provider agnostic.** O núcleo não importa SDKs da OpenAI, Anthropic, Google ou outros provedores.
3. **Começar sem embeddings.** Primeiro explorar SQLite, campos estruturados, referências e busca textual. Adicionar busca vetorial apenas se testes demonstrarem uma lacuna real.
4. **Proveniência obrigatória.** Todo resultado deve manter sua entidade de origem e, quando disponível, livro, página e trecho de evidência.
5. **Não confundir encontrado com inferido.** Uma entidade cuja descrição menciona Intimidação não deve ser apresentada automaticamente como fornecendo um bônus numérico.
6. **Compatibilidade.** Evitar mudanças incompatíveis nas APIs Ruby, TypeScript e Python já existentes.
7. **Uma implementação, várias interfaces.** Biblioteca de consulta, CLI, MCP e eventual REST devem chamar o mesmo núcleo.

## 2. Escopo

### MVP — incluído

- **Criaturas, monstros e NPCs** com atributos, habilidades, estatísticas e referências bibliográficas. **No escopo desde 2026-12-26.** As fichas chegaram pela mescla com o upstream: tabela `ameacas` (564 registros, de Ameaças de Arton, Deuses de Arton e Livro Básico), buscável como `criatura`. A Etapa 0.5 continua cancelada como plano próprio (vide §11); o que falta, como página das fichas e filtros por ND, tipo e deslocamento, está no milestone 2.0 (§16).
- **Conteúdo mecânico de Heróis, Deuses e Atlas de Arton**, também vindo do upstream, com as 13 tabelas novas (`distincoes`, `complicacoes`, `classes_variantes`, `artefatos`, `itens_liturgicos`, `construcoes_dominio` e outras) cobertas pela busca.
- Auditar e normalizar as referências a livro/página já adicionadas ao repositório. ✓ Etapa 0 + Round 1 + Round 2 de drift cleanup (ver `docs/knowledge-query.md` §0.1).
- API TypeScript de consulta local ao SQLite distribuído com a biblioteca.
- Busca por nome, texto, categoria/tipo e filtros simples.
- Resultados com identificador, tipo, descrição, relevância e fontes.
- Busca de regras e entidades usando o índice remissivo como pista complementar.
- Consulta focada em efeitos/modificadores com distinção entre dados estruturados e possíveis correspondências textuais.
- Servidor MCP no próprio repositório, expondo ferramentas de consulta seguras e documentadas.
- Testes automatizados e documentação de uso.

### Fora do MVP

- Treinar ou fazer fine-tuning de modelos.
- Criar um grafo de conhecimento/instalar Neo4j.
- Exigir PostgreSQL, serviço remoto ou API key para consultas locais.
- Implementar um motor completo de cálculo de personagem/combate.
- Fazer extração automática de novos PDFs como requisito para uso da biblioteca.
- Colocar um fornecedor de LLM como dependência obrigatória.
- Embeddings e vector database antes de medir a qualidade da busca lexical/estruturada. Reavaliado em 2026-12-26: seguem fora; voltam a ser considerados só se houver uma tela em que o jogador digita direto na busca, sem IA no meio.
- Lore do Atlas de Arton (história, regiões, organizações). Só o conteúdo mecânico entra.
- Versionar os PDFs dos livros. A pasta `books/` fica fora do git (`.gitignore`): os PDFs servem só para conferir dados e páginas localmente.

## 3. Arquitetura proposta

```text
Aplicação / Agente de IA
        │
        ├── MCP (primeira interface de IA)
        ├── API TypeScript (uso programático local)
        └── REST HTTP (opcional, fase posterior)
                 │
                 ▼
          Query / Knowledge Engine
          ├── validação de entrada
          ├── busca estruturada
          ├── busca textual
          ├── índice remissivo
          ├── fusão/ranking de resultados
          └── resolução de fontes e páginas
                 │
                 ▼
           SQLite existente
          ├── entidades T20
          ├── descrições e efeitos
          ├── livros/referências
          └── índice remissivo
```

### Escolha tecnológica

Usar **TypeScript/Node.js** para o núcleo novo e o MCP, acompanhando o ecossistema que o repositório já usa (`type: module`, TypeScript, `better-sqlite3` e Vitest). O acesso ao SQLite deve seguir os padrões de conexão e distribuição da biblioteca já existentes.

O MCP é uma interface útil para clientes compatíveis, mas não deve ser o único contrato. Qualquer aplicativo pode consumir a API TypeScript diretamente; um REST simples pode ser adicionado depois para clientes que não suportam MCP. O núcleo não deve conhecer MCP nem HTTP.

### Dependências novas

- MCP SDK oficial para TypeScript, como dependência isolada do módulo MCP.
- Nenhuma dependência de provedor de LLM no MVP.
- Nenhum banco externo adicional no MVP.

Confirmar a versão corrente do SDK MCP e sua compatibilidade com a versão de Node já declarada no projeto antes de adicionar a dependência.

## 4. Fase 0 — auditoria e inventário (pré-requisito)

Antes de alterar o schema, inspecionar a implementação atual e registrar o resultado em `docs/knowledge-query.md`.

### Verificações

- [ ] Listar as tabelas e views presentes no SQLite gerado.
- [ ] Identificar como cada tipo de entidade associa livro e página: coluna, JSON, método derivado ou tabela de relacionamento.
- [ ] Confirmar se a referência suporta uma ou várias fontes por entidade.
- [ ] Confirmar como páginas são representadas quando a entidade aparece em mais de uma página.
- [ ] Confirmar como o índice remissivo associa `livro`, `termo`, `página` e entidade.
- [ ] Identificar quais descrições e efeitos estão em texto livre e quais já são dados estruturados.
- [ ] Verificar diferenças entre o JSON de origem, `schema.sql`, banco gerado e os modelos públicos.
- [ ] Confirmar estratégia de build/seed e se a geração do banco é determinística.
- [ ] Criar fixtures e exemplos reais para pelo menos armas, itens, poderes, magias e regras.

### Regra importante

Não criar uma segunda representação manual de páginas se o dado já existe. Criar adaptadores ou views sobre a fonte atual. Se a auditoria encontrar lacunas, documentar explicitamente quais registros não possuem fonte conhecida.

## 5. Contratos e modelos públicos

Os nomes abaixo são uma proposta inicial. Ajustar ao estilo já adotado no pacote antes de publicar a API.

### 5.1 Tipos básicos

```ts
export type EntityType =
  | 'arma'
  | 'armadura'
  | 'escudo'
  | 'item'
  | 'melhoria'
  | 'encantamento'
  | 'material_especial'
  | 'pocao'
  | 'acessorio_magico'  // acessórios mágicos (itens_magicos/acessorios/) — distinct from pocao
  | 'magia'
  | 'poder'
  | 'classe'
  | 'origem'
  | 'raca'
  | 'divindade'
  | 'condicao'
  | 'regra'
  | 'pericia'           // perícias (pericias/) — added post-SPEC §5.1
  | 'tabela'            // tabelas genéricas (tabelas/) — added post-SPEC §5.1
  | 'criatura'          // tabela `ameacas`: criaturas e NPCs (desde a mescla com o upstream, 2026-12)
  | 'npc';              // reservado, sem tabela; recusado no MCP/REST — fichas de NPC são `criatura`
// Lista completa hoje: 32 tipos, derivados de src/schema/tabelas.json.

export interface SourceReference {
  bookId?: string;
  bookName?: string;
  bookAbbreviation?: string;
  page?: number;
  formatted?: string;
  url?: string;
}

export interface SearchResult {
  id: string;
  type: EntityType;
  name: string;
  description?: string;
  sources: SourceReference[];
  matchedBy: Array<'name' | 'description' | 'effect' | 'index' | 'structured'>;
  score?: number;
  evidence?: string[];
}
```

Os campos opcionais só devem ser incluídos se realmente existirem. Não inventar páginas, nomes de livro nem valores ausentes. `score` é sinal interno de ordenação e não deve ser descrito ao usuário como probabilidade de verdade.

### 5.2 Busca geral

```ts
export interface SearchOptions {
  query: string;
  types?: EntityType[];
  limit?: number;       // default 10; validar faixa máxima
  bookIds?: string[];
  includeIndex?: boolean;
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
  total?: number;       // quando calcular o total for viável
}

export function searchKnowledge(options: SearchOptions): SearchResponse;
```

Requisitos:

- Rejeitar consulta vazia ou maior que o limite documentado.
- Validar `limit` e limitar o máximo (sugestão inicial: 50).
- Fazer binding de parâmetros SQL; nunca interpolar query diretamente em SQL.
- Normalizar acentos e caixa para comparar termos em português, preservando o nome original no resultado.
- Não retornar todas as colunas internas do banco por padrão.

### 5.3 Busca de entidade por ID

```ts
export interface GetEntityOptions {
  id: string;
  type?: EntityType;
}

export function getEntity(options: GetEntityOptions): SearchResult | null;
```

Deve retornar a entidade completa de acordo com o contrato público apropriado, mais as fontes resolvidas. Uma busca por ID precisa ser determinística e não passar por ranking semântico.

### 5.4 Busca de modificadores/efeitos

```ts
export interface EffectSearchOptions {
  target?: string;        // exemplo: "Intimidação"
  operation?: 'bonus' | 'penalty' | 'any';
  entityTypes?: EntityType[];
  minValue?: number;
  maxValue?: number;
  limit?: number;
}

export interface EffectSearchResult extends SearchResult {
  effectEvidence: Array<{
    text: string;
    value?: number;
    operation?: string;
    target?: string;
    classification: 'structured' | 'text_match' | 'unclassified';
  }>;
}

export function searchEffects(options: EffectSearchOptions): EffectSearchResult[];
```

O resultado deve distinguir:

- `structured`: alvo e modificador podem ser demonstrados pelos campos de dados;
- `text_match`: a descrição menciona termos relevantes, mas o modificador não foi normalizado;
- `unclassified`: possível relação encontrada, ainda sem classificação confiável.

No MVP, a API não deve declarar que um resultado fornece `+N` se esse valor não puder ser extraído de um campo estruturado ou de evidência textual inequívoca validada. Preferir retornar a evidência para revisão a inferir uma regra.

## 6. Estratégia de busca

Implementar incrementalmente, na seguinte ordem.

### 6.1 Busca estruturada

Usar consultas SQL para IDs, tipo, categoria, atributos, requisitos e outros campos que já existem no schema. Para perguntas com filtro explícito, essa deve ser a fonte prioritária.

### 6.2 Busca textual

Criar uma camada de busca sobre nome, descrição, efeitos e campos de texto relevantes. Avaliar SQLite FTS5 após validar se o SQLite embarcado e o processo de build o suportam nos ambientes-alvo. Se não, iniciar com busca lexical normalizada e índices adequados.

Requisitos da normalização:

- caixa indiferente;
- comparação sem acentos;
- tratamento de espaços e pontuação;
- preservar a grafia original de apresentação;
- tratar aliases/sinônimos por dicionário extensível e revisado (por exemplo, nome oficial da perícia e formas usuais de escrita).

Não remover palavras importantes como `não`, `exceto`, `apenas`, `uma vez` ou `enquanto`; elas podem inverter o significado de regras.

### 6.3 Índice remissivo

Usar o índice remissivo como uma fonte de descoberta e de localização de conteúdo, não como prova de que um item concede determinado efeito. Um termo pode apontar para várias páginas e entidades.

### 6.4 Ranking

Ordenação inicial recomendada:

1. correspondência exata de ID/nome;
2. correspondência de nome normalizado;
3. correspondência estruturada nos filtros;
4. correspondência de frase/termos na descrição e efeitos;
5. correspondência no índice remissivo.

Deduplicar resultados pela chave estável da entidade. Preservar todas as fontes relevantes encontradas. Não usar vetor/LLM para ordenar consultas simples se uma regra determinística resolve o caso.

### 6.5 Embeddings (fase futura)

Só adicionar depois de montar um conjunto de consultas avaliadas e demonstrar que a busca lexical/estruturada falha em perguntas semânticas. Se adicionados, embeddings devem ser um índice derivado e reconstruível; não são a fonte canônica. O provedor de embeddings deve ser plugável e a ausência de credenciais deve continuar permitindo o uso básico da biblioteca.

## 7. MCP server

Adicionar um servidor MCP no mesmo repositório, usando as funções públicas do Knowledge Engine. Não duplicar lógica SQL nos handlers MCP.

### Ferramentas do MVP

#### `search_knowledge`

Entrada:

```json
{
  "query": "intimidação",
  "types": ["item", "poder", "magia"],
  "limit": 10,
  "includeIndex": true
}
```

Uso: busca geral por nome e texto, com filtros opcionais.

#### `get_entity`

Entrada:

```json
{
  "id": "identificador-estavel",
  "type": "item"
}
```

Uso: obter a entidade, descrição, efeitos disponíveis e fontes.

#### `search_effects`

Entrada:

```json
{
  "target": "Intimidação",
  "operation": "bonus",
  "entityTypes": ["item", "poder", "magia"],
  "limit": 20
}
```

Uso: pesquisar efeitos e modificadores. A resposta deve explicitar se cada correspondência é estruturada ou apenas textual.

#### `search_rules`

Entrada:

```json
{
  "query": "como funciona intimidar",
  "limit": 10
}
```

Uso: busca especializada em regras, descrições, índice remissivo e fontes relacionadas.

### Requisitos do MCP

- Usar transporte `stdio` inicialmente, adequado a clientes locais.
- Escrever logs em `stderr`, nunca em `stdout`, para não corromper o protocolo.
- Respostas estruturadas e concisas, contendo IDs e fontes.
- Não permitir que o cliente forneça SQL, nomes arbitrários de tabela ou caminhos de arquivos.
- Tratar entradas inválidas com erro claro e sem stack trace em conteúdo destinado ao modelo.
- Permitir configuração do caminho do SQLite somente através de opção documentada e validada; por padrão usar o banco distribuído pela biblioteca.
- Encerrar conexões/recursos corretamente.
- Testar inicialização, chamadas de ferramenta, erros de validação e execução por stdin/stdout.

O servidor MCP não deve chamar uma LLM. Ele entrega dados e ferramentas; o cliente/host escolhe o modelo. Isso mantém o servidor agnóstico de IA.

## 8. API HTTP/REST (opcional, após MVP)

Se houver necessidade de consumo remoto, acrescentar um pequeno servidor HTTP, ainda no mesmo repositório, que delega às mesmas funções.

Rotas sugeridas:

```text
GET  /health
GET  /v1/search?q=...&type=item
GET  /v1/entities/:type/:id
POST /v1/effects/search
POST /v1/rules/search
```

Não adicionar REST no primeiro incremento se o objetivo é usar a biblioteca dentro de processos locais e via MCP. Uma API REST pressupõe deployment, política de CORS, limites, autenticação e versionamento; não deve aumentar o escopo sem um consumidor concreto.

## 9. Interpretação de linguagem natural

A busca inicial deve aceitar texto livre, mas não depender de uma LLM. Para consultas conhecidas, implementar parsers pequenos e determinísticos, por exemplo:

- "itens que dão bônus em Intimidação" → `searchEffects({ target: "Intimidação", operation: "bonus", entityTypes: ["item"] })`;
- "magias de 3º círculo" → busca estruturada por tipo e círculo;
- "onde aparece X?" → entidade e índice remissivo/fontes;
- "o que é X?" → entidade por nome e, se necessário, busca textual.

Não tentar criar um parser completo de português no MVP. Quando não for possível mapear a pergunta com segurança, executar busca geral e retornar resultados com evidência; não converter silenciosamente a pergunta numa afirmação factual.

### Integração opcional com LLM

Uma camada `QueryInterpreter` pode ser introduzida futuramente:

```ts
export interface QueryPlan {
  intent: 'search' | 'get_entity' | 'search_effects' | 'search_rules';
  args: Record<string, unknown>;
}

export interface QueryInterpreter {
  interpret(question: string): Promise<QueryPlan>;
}
```

A implementação determinística é o fallback obrigatório. Um adaptador de LLM, caso seja criado, deve devolver um plano sujeito a schema validation; depois disso, somente funções de consulta permitidas podem ser chamadas. A LLM não monta SQL e não altera dados.

A geração de resposta em linguagem natural fica fora do núcleo nesta fase. Um consumidor pode enviar os resultados e as fontes para qualquer LLM que escolher.

## 10. Organização de código sugerida

Ajustar a estrutura à organização existente, evitando mover módulos de domínio já publicados.

```text
src/ts/
  knowledge/
    index.ts
    types.ts
    search.ts
    entity.ts
    effects.ts
    rules.ts
    normalize.ts
    ranking.ts
    sources.ts
    db.ts                 # reutilizar o acesso já existente se possível
  mcp/
    server.ts
    tools/
      search-knowledge.ts
      get-entity.ts
      search-effects.ts
      search-rules.ts
  cli/
    query.ts              # opcional para depuração local

spec/ ou src/ts/**/*.test.ts
  knowledge-search.test.ts
  get-entity.test.ts
  effect-search.test.ts
  source-references.test.ts
  mcp-server.test.ts

docs/
  knowledge-query.md
  mcp.md
  examples/
```

A biblioteca deve exportar funções e tipos públicos de um ponto de entrada estável, por exemplo `Knowledge`, `searchKnowledge`, `getEntity` e `searchEffects`, seguindo as convenções públicas que já existem no pacote.

## 11. Plano de implementação por PRs/etapas

### Etapa 0 — audit e baseline — ✓ CONCLUÍDA

- Inspecionar os métodos atuais de acesso ao banco e de referências bibliográficas. ✓
- Adicionar fixtures de consultas reais e documentar lacunas. ✓ (ver `docs/knowledge-query.md` §9)
- Confirmar testes e builds atuais sem modificações. ✓ (320 Ruby + 171 TS)
- **Gap identificado:** o `seeds.rb` não importa registros da tabela `livros`, embora o schema a defina. Corrigir para que o seed popule os livros a partir de `src/json/livros/`. ✓ (`db/seeds.rb:46-80`, `db/seeds.rb:381`, `db/seeds.rb:412`)

**Bônus pós-Etapa 0 (não estava no SPEC, veio da auditoria):**
- Round 1 de drift cleanup: TS↔Ruby em `armas.properties`/`itens.effects`/`melhorias.effects`; `bookReference` por `tabela`; FK em `racas.livro_id`; cobertura de 9 modelos TS. +50 Ruby / +22 TS.
- Round 2 de drift cleanup: `db/seeds.rb` cobre todas 21 tabelas; TS auto-registra `page` em `indice_remissivo`; 4 scope drifts alinhados. +38 Ruby / +13 TS.
- Round 3 de últimos detritos: typo `dimention` → `dimension` em 6 camadas atômicas; comentário stale em `db/schema.sql:316`; helper `getBookReferencesFor` (TS) e `book_references` (Ruby) para multi-fonte explícita. +4 Ruby / +7 TS.

**Saída:** documento de auditoria (`docs/knowledge-query.md`) e baseline verde (324 Ruby + 178 TS = 502 tests).

### Etapa 0.5 — adição do livro Ameaças de Arton — ✗ CANCELADA

> **Nota (2026-12-26):** a etapa segue cancelada como plano próprio, mas as
> fichas chegaram pela mescla com o upstream: tabela `ameacas` (564 registros),
> publicada na busca como `criatura`. O mantenedor aceitou as criaturas no
> escopo em 2026-12-26 (`docs/knowledge-query.md` §20). A decisão abaixo fica
> como histórico.

> **Decisão registrada (superada em 2026-12-26)**: esta etapa está fora do escopo. Não serão
> criadas `criaturas` no JSON, no schema, nos modelos nem nos seeders.
> A busca operará sobre a base atual (Livro Básico + Ameaças como
> livro registrado/índice remissivo/racas/magias/acessorios/regras
> adicionais). As perguntas 11–14 do conjunto de avaliação (§12) ficam
> fora do escopo da API.

A etapa permanece documentada abaixo para referência, mas as tarefas
estão marcadas como **não-aplicáveis**. Se for revivida no futuro,
será necessário reabrir a Etapa 0.5 como um capítulo independente.

#### Pré-requisitos (cancelados)

- ✅ Etapa 0 concluída (auditoria e baseline verde).
- ~~Acesso ao conteúdo do livro "Ameaças de Arton" para extração dos dados.~~

#### Tarefas (todas canceladas)

- ~~Registrar o livro na base: criar `src/json/livros/ameacas_de_arton.json` com `id`, `nome`, `nome_curto`.~~ ✓ Já existe.
- ~~Corrigir o seed para importar todos os livros de `src/json/livros/` na tabela `livros`.~~ ✓ Já existe.
- ~~Criar a tabela `criaturas` no schema SQL.~~ **Não-aplicável**.
- ~~Extrair todas as criaturas/monstros/NPCs do livro.~~ **Não-aplicável**.
- ~~Criar o seed de importação para criaturas.~~ **Não-aplicável**.
- ~~Criar o índice remissivo do livro.~~ ✓ Já existe (268 entries).
- ~~Adicionar o modelo Ruby/TypeScript correspondente.~~ **Não-aplicável**.
- ~~Atualizar `EntityType` com `'criatura'` e `'npc'`.~~ **Não-aplicável**.

### Etapa 1 — modelo de resultado e resolução de fontes — ✓ CONCLUÍDA (foundation)

> **Trabalho já feito em Round 3** (não-Etapa 1): existe um helper de
> resolução de fonte multi-página exposto por modelo:
> - TS: `getBookReferenceFor(registroId, tabela)` (primeira) e
>   `getBookReferencesFor(registroId, tabela): BookReference[]` (todas),
>   em `src/ts/models/concerns/book_referenceable.ts`. 19 modelos
>   expõem `bookReference()` (singular) e `bookReferences()` (plural).
> - Ruby: `BookReferenceable#book_reference` (string `"T20 - EJA, p. 56"`)
>   e `#book_references` (array de hashes), em
>   `src/ruby/tormenta20/concerns/book_referenceable.rb`.

**Implementado nesta Etapa 1:**
- `src/ts/knowledge/types.ts` — tipos `EntityType` (21 valores, incluindo `pericia`/`tabela`/`acessorio_magico` que faltavam no SPEC §5.1), `SourceReference`, `SearchResult`, `SearchOptions`, `SearchResponse`, `GetEntityOptions`, `MatchChannel`.
- `src/ts/knowledge/sources.ts` — adapter `toSourceReference(ref)` mapeando `BookReference` interno (Português: `livro`/`pagina`/`formatted`) para o `SourceReference` público (Inglês: `bookId`/`bookName`/`bookAbbreviation`/`page`/`formatted`).
- `src/ts/knowledge/entity.ts` — adapter `toSearchResult(model, tableName)` com `TABLE_TO_ENTITY_TYPE` (19 tabelas); recusa mapear `indice_remissivo` e `livros` (metadata; não-definition).
- `src/ts/index.ts` — `export * as Knowledge from "./knowledge/index.js"` (namespace para evitar colisões no root).
- `src/ts/models/concerns/book_referenceable.ts` — `BookReference` estendido com `bookId`/`bookAbbreviation` (aditivo, não quebra callers).
- Specs: `spec/ts/knowledge/{types,sources,entity}.test.ts` — 27 testes cobrindo a `adaga` (armas p152), `allihanna` (divindades p103), `espinhosa` (melhorias p401 + p171 — multi-fonte explícita), `bola_de_fogo` (magias p188 vs pocoes p347 — tabela scoping), `amuleto_da_robustez` (acessorios_magicos).

- Criar tipos `SearchResult` e `SourceReference` compatíveis com o modelo atual. ✓
- Empacotar o resultado de `bookReferences()` em `SearchResult.sources`. ✓
- Centralizar a resolução de livros/páginas num único módulo de domínio (`src/ts/knowledge/`). ✓
- Preservar múltiplas referências e ausências de referência. ✓ (`sources: []` quando sem index; helper plural quando multi-página).
- Garantir que entidades de ambos os livros (`t20_eja`, `ameacas_de_arton`) são corretamente resolvidas com `bookId`, `bookName` e `page`. ✓

**Saída:** uma função de entidade consegue retornar os dados e suas fontes consistentemente, incluindo entidades de múltiplos livros. ✓

### Etapa 2 — API de busca programática — ✓ CONCLUÍDA

- Implementar normalização de texto em português. ✓
- Implementar `searchKnowledge` com filtros por tipo e limites. ✓
- Implementar `getEntity` por ID/tipo. ✓
- Adicionar testes de SQL injection, entrada inválida, resultados vazios, acentos e duplicatas. ✓

**Saída:** aplicações TypeScript conseguem consultar a biblioteca sem IA. ✓

> **Gate do humano fechado em 2026-10-28:** `scripts/validate-etapa2.ts` executado
> pelo maintainer (OK, 9 fixtures da §9, exit 0). Specs da etapa verificados
> verdes pelo orquestrador — `npx vitest run spec/ts/knowledge/` → 67 passed.
> Contrato público, decisões e pendências em `docs/knowledge-query.md` §13.

### Etapa 3 — busca de regras e índice remissivo — ✓ CONCLUÍDA

- Implementar `searchRules` sobre tabelas textuais e índice remissivo. ✓
- Retornar páginas e termos associados, sem confundir ocorrência com confirmação semântica. ✓ (`matchKind: "content" | "index"`; match só-índice nunca carrega `evidence`)
- Testar entidades com mais de uma fonte/página. ✓ (parcial: nenhuma regra/perícia/tabela tem >1 linha no índice — limitação de dados verificada por SQL, registrada em `docs/knowledge-query.md` §14.6)

**Saída:** busca rastreável de regras e localização bibliográfica. ✓

> **Gate do humano fechado em 2026-10-28:** `scripts/validate-etapa3.ts`
> executado pelo maintainer (39 checks ✓, 0 ✗, exit 0) e
> `npx vitest run spec/ts/knowledge/` → 102 passed (67 da Etapa 2 + 35 da
> Etapa 3). Contrato, decisões e limitações de dados em
> `docs/knowledge-query.md` §14.

### Etapa 4 — busca de efeitos — ✓ CONCLUÍDA

- Inventariar a estrutura atual de `effects`, `benefits`, melhorias, encantamentos e descrições. ✓ (12 tabelas / 15 colunas; payload polimórfico: objeto, array ou texto)
- Consultar campos estruturados antes do texto livre. ✓ (alvo por regra estrutural exata; `structured` exige alvo exato **e** valor numérico)
- Implementar `searchEffects` e classificação de evidência. ✓ (`structured` / `text_match` / `unclassified`)
- Adicionar testes para bônus, penalidades, condições, requisitos e negações quando presentes nos dados. ✓ (62 specs; hedge `não`/`sem`/`exceto`/`apenas`/`menos`/`uma vez`; `enquanto`/`durante` são condição de duração, não hedge)

**Saída:** o sistema diferencia bônus comprovados de possíveis correspondências. ✓

> **Gate do humano fechado em 2026-10-28:** `scripts/validate-etapa4.ts`
> executado pelo maintainer (71 checks ✓, 0 ✗, exit 0) e
> `npx vitest run spec/ts/knowledge/` → 164 passed (102 das Etapas 2–3
> intactas + 62 da Etapa 4). Contrato, 26 decisões e limitações em
> `docs/knowledge-query.md` §15.
>
> **Correção registrada na entrega:** o portão de tipo eliminou alegações
> `+N` falsas (`set_carisma: 20` define o atributo, `cura: 200` é total,
> `outro`/CD 10 é dificuldade) — a fixture #5 sem escopo caiu de 364 para
> **309** entidades e o recorte de equipamento ficou em **83**.

### Etapa 5 — MCP — ✓ CONCLUÍDA

- Adicionar SDK MCP e entry point executável/documentado. ✓ (`@modelcontextprotocol/server` v2 como peer opcional; bin `tormenta20-mcp`; `docs/mcp.md` + `docs/examples/`)
- Expor `search_knowledge`, `get_entity`, `search_effects` e `search_rules`. ✓ (nomes congelados; camada de tools sem SDK, via `tormenta20/mcp/tools`)
- Testar input schema, ferramentas, saída JSON, erros e protocolo stdio. ✓ (47 specs, incluindo processo filho real via stdio)
- Documentar exemplos de configuração em um cliente MCP compatível. ✓

**Saída:** um cliente MCP consegue consultar a biblioteca sem uma API key de LLM. ✓

> **Gate do humano fechado em 2026-10-28:** `scripts/validate-etapa5.ts`
> executado pelo maintainer (76 checks ✓, 0 ✗, exit 0) e
> `npx vitest run spec/ts/mcp/` → 47 passed. Contrato, 24 decisões e
> limitações em `docs/knowledge-query.md` §16.
>
> **Desvios registrados:** o SDK é a linha v2 (`@modelcontextprotocol/server`),
> não o `@modelcontextprotocol/sdk` v1 (legado, 17 deps) — a v1 não suporta
> a spec MCP 2026-07-28; e o piso de Node subiu para 20+ (a 18 está EOL).

### Etapa 6 — qualidade, avaliação e release ✓

> **Implementada em 2026-10-29; aguardando validação do maintainer.** Os itens
> abaixo estão entregues e verdes (conjunto de avaliação versionado com 22
> casos, avaliação de precisão/recall, revisão de documentação/compatibilidade/
> dependência/publicação, changelog e procedimento de release). O gate foi
> **adiado** pelo maintainer — por isso a Etapa **não** está marcada como ✓.
> Detalhes, decisões e números em `docs/knowledge-query.md` §17.
>
> **Achados que consumiram a etapa:** (1) os dois seeders divergiam e o
> artefato npm era publicado com dado mais pobre que o do gem — corrigido e
> travado por um verificador de paridade no CI; (2) o banco publicado em modo
> WAL não abria em diretório somente-leitura; (3) 33 ids de poder eram
> duplicados entre classes/raças, o que fazia **51 poderes sumirem** da base
> e citarem páginas de outro poder de mesmo nome — resolvido com ids únicos
> por poder.
>
> **Decisão de versão: o próximo release é 2.0.0.** O registry já tem
> `1.0.0` e `1.0.1` publicados (npm e gem) — publicar `1.0.0` seria um no-op
> silencioso — e a mudança de id é quebra de compatibilidade.

- Criar um conjunto versionado de perguntas e resultados esperados. ✓ (`eval/`, 22 casos, `version: 3`)
- Avaliar precisão e recall qualitativamente nas consultas de referência. ✓ (recall 1.000; precisão 1.000 nos casos exaustivos)
- Revisar documentação, compatibilidade, tamanho da dependência e processo de publicação. ✓ (`docs/release.md`, `CHANGELOG.md`)
- Atualizar changelog e versão conforme as políticas do projeto. ✓ (`CHANGELOG.md`; versão 2.0.0)

**Saída:** release documentada e reproduzível.

> **2026-12-26:** a validação continua em aberto no milestone 2.0 (§16), com
> foco em simplificar o uso. O release 2.0 muda de nome: `tormenta20` no npm
> pertence ao mantenedor do upstream (que publicou a 1.0.2 em 2026-12-10), então
> o pacote sai como `biblioteca-de-tanna-toh` no npm e no RubyGems.
>
> **Gate do humano fechado em 2026-12-26:** o maintainer revisou o conjunto
> ampliado e marcou os 33 casos como `reviewed: true`. Números do fechamento
> (`scripts/validate-etapa6-8.ts`): 33/33 casos passam, recall médio 1.000,
> precisão 1.000 nos 12 casos exaustivos; `npm test` 998 passed e
> `bundle exec rspec` 506 examples, 0 failures. A dívida técnica que sobrou
> (índice de páginas das criaturas, página impressa da adaga, –5 do Covarde
> como número) fica em `docs/knowledge-query.md` §21.4 e não bloqueia o release.

### Etapa 7 — REST, embeddings e interpretação com LLM (somente mediante necessidade)

Implementar separadamente, com decisão de escopo baseada no uso real. Manter o mesmo contrato de domínio e de resultados.

> **Escopo decidido pela medição (§18.4 do registro de auditoria).** O REST
> **entra** (consumo remoto da IA de suporte, sem dependência nova, sobre o
> mesmo contrato do MCP). **Embeddings não entram agora**: a medição de 15
> perguntas em linguagem natural mostrou que 11–13 dos 14 misses são falha de
> **tokenização/roteamento/contrato**, não semântica — ou seja, o gate do
> §6.5 ("só adicionar depois de demonstrar que a busca lexical falha em
> perguntas semânticas") **não se satisfaz**, e embeddings otimizariam o
> gargalo errado. **LLM no repositório não entra**: a IA vive no cliente, e o
> §7 proíbe LLM dentro do servidor.

### Etapa 8 — busca em linguagem natural (definida pela medição) ✓

> Etapa nova, proposta a partir da medição da Etapa 7 (não estava no plano
> original). Registrada aqui para que o plano continue explícito.

- **Tokenizar a consulta** (stopwords + casamento por token), mantendo a frase
  exata como tier mais forte. Base medida: 1/15 → ~10/15 em perguntas
  literais.
- **Dicionário de sinônimos versionado** e auditável (SPEC §6.2): `atk` →
  `ataque`, `vida` → `pv` — só para termos que não existem na base.
- **Expor os campos estruturados no payload** (`hit_points`, `skills`,
  `progression`, `attribute_bonuses`, `vision`, `class_id`, `data` da regra),
  curados por tipo e limitados — hoje 6/15 perguntas ficam sem resposta mesmo
  com retrieval perfeito.
- **Interpretador determinístico** (o `QueryInterpreter` que o §9 já prevê):
  `"bônus de X"` → `search_effects(target=X)`, `"como funciona X"` →
  `search_rules(X)`, `"o que <classe> ganha por nível"` → `get_entity(classe)`.
- **`searchEffects`**: pesquisar também o `name`, entender os `type` em
  inglês, filtro por `class_id` e paginação (`offset`) — hoje `target:"ataque"`
  tem 149 candidatos e o alvo fica além do cap de 50.
- **Camada NL→tool no conjunto de avaliação**: os 22 casos atuais passam
  argumentos já interpretados, ou seja, medem "dado um interpretador
  perfeito" — não a experiência do usuário. As 15 perguntas da §18.4 entram
  com a pergunta crua.
- **A regra que falta**: `penalidade_de_armadura` (hoje só existe um booleano
  em 3 perícias; não há texto que responda "como funciona").
- **Embeddings** só se, depois dos itens acima, ainda houver pergunta
  semântica falhando — medindo contra esse novo baseline.

**Saída:** a base responde perguntas em linguagem natural, e o contrato
distingue o que é prova (campo estruturado) do que é menção.

> **Implementada em 2026-10-29; aguardando validação do maintainer.** Medição
> antes/depois: pergunta crua **1/15 → 12/15** (o registro original dizia
> 13/15; remedido em `docs/knowledge-query.md` §19.7); pergunta roteada
> **13/15 → 15/15**; resposta extraível do payload **7/15 → 15/15**. Decisões
> e verificações em `docs/knowledge-query.md` §19.
>
> **Embeddings seguem fora**: o gate do §6.5 continua não satisfeito — o que
> restou são 3 perguntas (1 por dado ausente, 2 por multi-hop/ordenação), e o
> novo baseline para reavaliar é o conjunto NL→tool.
>
> **2026-12-26:** validação em aberto no milestone 2.0 (§16), junto com a
> avaliação ampliada para as tabelas novas.
>
> **Gate do humano fechado em 2026-12-26:** o maintainer decidiu fechar a
> Etapa com a busca como está, porque não há ganho grande à vista sem
> embeddings. Números do fechamento (`scripts/validate-etapa6-8.ts`): golden
> NL→tool R2 20/20 e interpretador 20/20 (gates), R1 17/20; perguntas vagas,
> de ponta a ponta no top 10, **12/21 no grupo de ajuste** e **4/17 no
> controle**. O controle foi escrito antes do ajuste e fica registrado como o
> limite conhecido da busca lexical: pergunta vaga sem tipo e sem palavra do
> dicionário ainda falha. Detalhes em `docs/knowledge-query.md` §22.6.

## 12. Conjunto de avaliação inicial

Criar testes com dados reais do banco e anotar os resultados esperados manualmente. Sugestões:

1. "Quais itens dão bônus em Intimidação?"
2. "Quais poderes melhoram Intimidação?"
3. "Quais magias mencionam a perícia Intimidação?"
4. "Onde a regra de Intimidação é explicada?"
5. "Quais efeitos fornecem bônus de +2 ou mais?"
6. "Encontre a entidade pelo nome exato X."
7. "Onde X aparece nos livros?"
8. "Quais requisitos o poder X possui?"
9. "Quais entidades mencionam um termo sinônimo ou acentuado?"
10. "Busque uma expressão que não exista e retorne lista vazia."
11. "Quais criaturas de ND 5 ou superior existem no livro Ameaças de Arton?"
12. "Quais monstros são mortos-vivos?"
13. "Encontre criaturas que tenham resistência a fogo."
14. "Onde o monstro X aparece no livro Ameaças de Arton?"

> As perguntas 11–14 voltaram ao escopo em 2026-12-26, com a tabela `ameacas`.
> Os casos correspondentes entram na avaliação ampliada do milestone 2.0 (§16).

Para cada caso, verificar:

- se os resultados corretos aparecem;
- se entidades não relacionadas são excluídas;
- se o texto de evidência sustenta a afirmação;
- se livro/página correspondem aos dados;
- se ausência de resultado não vira resposta inventada.

## 13. Critérios de aceite do MVP

- [ ] A API de busca pode ser usada sem credenciais de IA ou serviços externos.
- [ ] O mesmo núcleo é utilizado pela biblioteca e pelo MCP.
- [ ] IDs de entidade são estáveis e resultados não dependem apenas do nome exibido.
- [ ] As referências disponíveis são retornadas sem serem reconstruídas por suposição.
- [ ] A busca aceita acentos e caixa diferentes.
- [ ] Os filtros por tipo e os limites funcionam e são validados.
- [ ] Resultados de efeitos distinguem dado estruturado de correspondência textual.
- [ ] Consultas são parametrizadas e não aceitam SQL arbitrário.
- [ ] O MCP funciona por stdio e não escreve logs em stdout.
- [ ] Testes existentes continuam passando; novos módulos têm testes automatizados.
- [ ] Documentação inclui setup, configuração de cliente MCP, exemplos e limitações conhecidas.
- [ ] O livro "Ameaças de Arton" está integrado: criaturas consultáveis, fontes rastreáveis, índice remissivo presente. **Reaberto em 2026-12-26**: as criaturas estão na tabela `ameacas` e na busca; falta página nas fichas.
- [ ] Buscas retornam entidades de múltiplos livros com as fontes corretas.

## 14. Riscos e decisões a evitar

- **Não migrar todo o banco para PostgreSQL no MVP.** SQLite já é parte do pacote e facilita uso local/offline.
- **Não criar embeddings por padrão.** Primeiro medir busca lexical e estruturada.
- **Não declarar bônus com base apenas em similaridade semântica.** Similaridade é descoberta, não prova.
- **Não acoplar o pacote a um LLM.** Nem SDK de provedor nem API key deve ser exigido para a consulta básica.
- **Não duplicar fontes/páginas.** Centralizar resolução e manter o dado original como autoridade.
- **Não assumir que todas as entidades têm páginas.** Fonte ausente deve ser representada como ausente e coberta por teste.
- **Não implementar regras derivadas silenciosamente.** Diferença entre texto original, extração estruturada e inferência deve permanecer explícita.
- **Não inventar stat blocks de criaturas.** Toda ficha da tabela `ameacas`, e todo dado de Ameaças de Arton em geral, deve ter origem rastreável.
- **Não versionar os PDFs.** Eles ficam em `books/`, fora do git.

## 15. Decisões em aberto para ajustar localmente

- O MCP deve ser publicado como comando executável no pacote ou como subpath export separado?
- O REST faz parte do primeiro release ou fica para uma versão posterior?
- A busca deve retornar entidades inteiras ou um resumo seguro por padrão, com opção para detalhes?
- A normalização de sinônimos será um dicionário manual versionado ou terá também aliases vindos dos dados?
- Quais categorias de efeitos serão suportadas de modo estruturado na primeira versão?
- Qual é a política de versão da API pública e como serão sinalizadas alterações incompatíveis?

**Recomendação padrão:** implementar primeiro as Etapas 0–5; manter REST, embeddings e LLM interpretativa para depois. Isso entrega uma base útil e integrável sem transformar o projeto numa aplicação dependente de fornecedor de IA.

**Respondidas até 2026-12-26:**

- O MCP é comando executável do pacote (`bin`), e a biblioteca segue instalando sem o SDK (peer opcional).
- O REST entrou antes do primeiro release, sobre o mesmo contrato do MCP.
- O nome do pacote muda para `biblioteca-de-tanna-toh` (§16).
- Os três usos são alvo: IA via MCP, o app do mantenedor (que será exposto mais adiante) e uso programático pela API TypeScript.

## 16. Milestone 2.0 — base multi-livro integrada e verificável

Definido em 2026-12-26. Ao fim do milestone, a `main` tem o conteúdo dos 5
livros, buscável pelo mesmo contrato (biblioteca, MCP e REST), com a origem de
cada dado declarada, uma avaliação que cobre o que existe e um release
publicável.

### Entregáveis

1. Mescla do upstream (`0123a64f`) e registro de tabelas na `main`. ✓ (`1a4cb93`)
2. SPEC e CHANGELOG fiéis ao código: criaturas no escopo, tabelas novas, nome novo planejado. ✓ (esta revisão)
3. Avaliação ampliada para criaturas, complicações e distinções, origens regionais e itens litúrgicos, mais as 20 perguntas de `analise-embeddings` como baseline de linguagem natural; validação das Etapas 6 e 8. ✓ (Etapas 6 e 8 fechadas em 2026-12-26.)
4. Dados que não chegam ao banco (como as munições) e triagem de `upstream/DIVERGENCIAS.md` e dos registros listados em `upstream/README.md`.
5. Índice de páginas de Heróis e Deuses de Arton, conferido nos PDFs locais.
6. Busca mais tolerante, sem embeddings: desempate por nome que começa com o termo e nome mais curto, plural e singular, erro de digitação; filtros de criatura por ND, tipo e deslocamento. Aviso visível no sync quando uma tabela nova do upstream não tem schema, seeder, modelo ou busca.
7. Release como `biblioteca-de-tanna-toh` no npm e no RubyGems: `package.json`, gemspec, comandos do MCP e do REST, README e CHANGELOG.

### Depois do 2.0

#### Foco aprovado (2026-12-26)

O mantenedor aprovou dois itens como foco depois do 2.0. Os dois respondem à
pergunta "o que o **meu** personagem pode fazer para ter mais Intimidação?".
Nenhum dos dois começou, e nenhum muda o estado das Etapas do §11.

**A. Todas as fontes de um bônus num lugar só.** Uma consulta por alvo (perícia,
atributo, Defesa, PV…) traz tudo que mexe nele: raças, poderes, itens,
melhorias, encantamentos, magias, condições, cômodos, itens mágicos.

- *Relação com o que existe:* parte de `search_effects` (§5.4), que já cobre as
  22 tabelas com `colunasDeEfeito` no registro, raças e condições incluídas. O
  trabalho é agrupar o resultado por alvo e por fonte, e cobrir as tabelas cujo
  efeito ainda só aparece em prosa, sem promover `text_match` a `structured`
  (§5.4 e AGENTS.md: nunca inferir `+N` sem campo numérico).
- *Pronto quando:* existe um caso de avaliação por alvo (ao menos Intimidação,
  Percepção e Defesa) com as fontes esperadas revisadas por humano, cada fonte
  traz `sources` (livro/página) e a classe de evidência, e o mesmo resultado sai
  pela biblioteca, pelo MCP e pelo REST (payload idêntico, como hoje).

**B. Só o que o personagem pode pegar.** Filtrar o resultado de A (e das buscas
gerais) por raça, classe, nível e divindade do personagem.

- *Relação com o que existe:* depende dos pré-requisitos. Em `poderes`, a coluna
  `prerequisites` está preenchida em 1.187 de 1.912 registros, mas em duas
  formas misturadas: texto livre (`["Tudo que Há de Bom"]`) e lista tipada
  (`{"type":"character_lvl","value":20}`). Antes do filtro, os pré-requisitos
  precisam virar dado estruturado e conferido (raça, classe, nível, divindade,
  outro poder, atributo), com o que não for normalizável marcado como tal, e
  não descartado.
- *Pronto quando:* um filtro de personagem (`raca`, `classe`, `nivel`,
  `divindade`) é aceito pela API, pelo MCP e pelo REST; cada resultado diz se o
  personagem **cumpre**, **não cumpre** ou se o pré-requisito **não foi
  classificado** (nunca esconde o que não deu para verificar); e há casos de
  avaliação com personagens de exemplo revisados por humano.
- *Antes de começar:* conferir se o criador de fichas do Nimb já filtra por
  requisito, para saber se o diferencial se sustenta.

Fica para depois de A e B: **somar o total** (separar o que acumula do que é
situacional). É o mais difícil e depende das regras de acúmulo de bônus.

#### Outros itens

- **Patch:** índice de páginas do Atlas de Arton, quando houver acesso ao livro.
- **Release próprio:** o livro *Guia de Deuses Menores*.
- Reavaliar embeddings contra a avaliação ampliada, se surgir uma tela sem IA.
