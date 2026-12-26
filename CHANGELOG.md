# Changelog

Todas as mudanças relevantes deste projeto são registradas aqui.
O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e o
versionamento é semântico.

> **Como publicar:** o nome do GitHub Release **precisa** ser semver
> (`X.Y.Z`, opcionalmente com `v` na frente) — é ele, e não a tag, que o CI
> converte em versão (`npm version`/`GEM_VERSION`). Tags no formato de data
> (`v20261020-071700`) **não são publicáveis**: o npm aborta e o gem geraria
> `20261020.pre.071700`. O procedimento completo está em
> [docs/release.md](docs/release.md).

## [Não publicado]

### Adicionado

- `search_effects` (biblioteca, MCP e REST) aceita `character` (raça,
  divindade, nível, classes) e anota cada fonte com `eligibility`
  (`cumpre`, `nao_cumpre`, `nao_classificado`) e `unmetRequirements`. Anota, não
  filtra: a lista é a mesma com e sem personagem. Magias saem sempre
  `nao_classificado`; `character.nivel` menor que a soma das classes é recusado.
- Cada resultado traz `situational` (`null` = não revisado), `condition` e, nas
  habilidades raciais, `grantedBy`; para perícia, a resposta traz
  `keyAttribute`.
- Tabela `revisao_bonus` e modelo `RevisaoBonus`: fixo ou situacional por alvo.
- Scripts `lista-revisao-bonus.ts` (lista de trabalho por lote) e
  `validate-fontes-etapa1.ts`.

### Alterado

- O tipo TypeScript exportado `EffectSearchResult` ganhou o campo obrigatório
  `situational`: código que monta esse tipo à mão precisa informá-lo.
- Os tipos de pré-requisito de `poderes` saem normalizados no banco
  (`fearute_actived` → `feature_actived`, `character_level` → `character_lvl`
  etc.), e nível de classe escrito em nota vira `class_lvl`.

## [2.0.0] - 2026-12-26

> **Nome novo.** A partir desta versão o pacote se chama
> **`biblioteca-de-tanna-toh`** no npm e no RubyGems. O nome `tormenta20`
> pertence ao mantenedor do upstream, que segue publicando a linha 1.x. A
> migração está em **Breaking**.

### Adicionado

- **Conteúdo do upstream até `0123a64f`**: 2.875 registros novos, com Heróis,
  Deuses e Atlas de Arton. São 13 tabelas novas: `ameacas` (564 criaturas e
  NPCs), `distincoes`, `complicacoes`, `classes_variantes`, `artefatos`,
  `armas_magicas_especificas`, `armaduras_magicas_especificas`,
  `esotericos_magicos`, `itens_liturgicos`, `bases_tipos`, `comodos`,
  `mobilias` e `construcoes_dominio`, com modelos em Ruby e TypeScript.
- **Livro "Ameaças de Arton"** registrado como fonte, com raças, magias,
  acessórios, regras adicionais e índice remissivo. As fichas de criaturas do
  livro entram pela tabela `ameacas` (acima).
- **Munições viram tabela** (`municoes`, tipo `municao`): os 9 pacotes de
  `equipamentos/municoes/` (balas, flechas, virotes, pedras…), que nenhum
  seeder lia, agora chegam ao banco, com modelos `Municao` em Ruby e
  TypeScript e busca pelo Knowledge Engine, MCP e REST. `armas.ammunition`
  aponta para elas.
- **Quatro magias de Deuses de Arton que faltavam** (p. 65): Toque de
  Megalokk, Traição da Lâmina, Traição Mágica e Voz da Razão. Voz da Razão e
  Toque de Megalokk dão +5 em Intimidação.
- **`regra/penalidade_de_armadura`**: texto do livro (p. 153), tabela de
  armaduras leves/pesadas e escudos, e as observações correlatas. Era a única
  pergunta de referência sem resposta na base.
- **Registro de tabelas** (`src/schema/tabelas.json`): uma entrada por tabela
  de entidade, lida pelos dois seeders, pelo Knowledge Engine e pelo MCP/REST.
  As listas de tabelas e tipos saem dele; o pacote npm passa a incluir o
  arquivo. Passo a passo para tabela nova em `AGENTS.md` ("Adding a table").
- **`npm run sync:upstream`**: mescla de três vias, por campo, entre este
  projeto e o upstream. Mantém o que foi corrigido aqui e lista as divergências
  em `upstream/DIVERGENCIAS.md`. Procedimento em
  [upstream/README.md](upstream/README.md).
- **Nenhum campo do JSON se perde mais no seed.** Toda tabela do registro tem
  a coluna `data` (JSON): chave sem coluna vai para lá sem transformação.
  `poderes`, `itens` e `regras` seguem montando o próprio `data`;
  `materiais_especiais.typed_effects` guarda a lista tipada do upstream. O spec
  de cobertura de chaves falha em qualquer chave nova sem destino.
- **Colunas novas** para campos que antes se perdiam: `armas.ammunition` e
  `ranged_subtype`; `armaduras.don_time` e `sleep_fatigued`;
  `escudos.category`, `attack` e `don_time`; `materiais_especiais.appearance`
  e `origin`; `melhorias.prerequisites` (as duas grafias do JSON, sempre
  lista), `incompatible_with` e `restriction`; `encantamentos.aplica_se_a`.
- **Verificação de referências cruzadas**: arma → munição, munição → arma e
  habilidade de raça → raça (`spec/ts/referencias_cruzadas.test.ts`).
- **Knowledge Engine** (`import { Knowledge } from "biblioteca-de-tanna-toh"`,
  também em `biblioteca-de-tanna-toh/knowledge`): API pública de consulta à
  base, 100% lexical e determinística, sem credenciais de IA e sem rede.
  - `searchKnowledge`: busca geral nas tabelas de entidades (33 tipos), com
    filtros por tipo/livro e normalização de acentos e caixa.
  - `getEntity`: lookup por ID (e opcionalmente por tipo), sem ranking.
  - `searchRules`: regras, tabelas de referência e perícias, com o índice
    remissivo como fonte de descoberta. Separa **ocorrência** de
    **confirmação**: `matchKind: "content" | "index"`.
  - `searchEffects`: busca por modificador em 22 tipos, com classificação de
    evidência (`structured` / `text_match` / `unclassified`), `offset`, busca
    pelo `name` da entidade e tradução dos `type` em inglês
    (`attack_improvement` → ataque). Um `+N` só é reportado quando o número é
    extraível de um campo de dado; o `type` do item decide se o número é
    modificador ou total. `classId` e `originId` restringem aos poderes
    daquela classe ou origem (`poderes.class_id` / `poderes.origin_id`).
  - **Fonte sem página**: registro sem índice remissivo devolve o livro de
    `livro_id` e omite `page`.
  - **Paginação nas três buscas**: `searchKnowledge`, `searchRules` e
    `searchEffects` aceitam `offset`, e o mesmo vale para `search_knowledge`,
    `search_rules` e `search_effects` no MCP e no REST; sem ele, só os
    primeiros `limit` resultados (até 50) ficavam ao alcance da IA.
- **Busca em linguagem natural.** A consulta é casada por token (a frase exata
  continua sendo o tier mais forte), com lista explícita de stopwords PT-BR e
  um **dicionário de sinônimos versionado** (2.0.0). Medido: as 15 perguntas
  de referência passaram de **1/15 para 13/15** quando enviadas como o usuário
  escreveria.
- **Busca mais tolerante, sem embeddings.** Depois de id, nome exato e nome
  com todas as palavras, a ordem é por relevância (idf × peso do campo), com
  desempate por nome (começa com o termo, depois o mais curto). Plural/singular
  regular e erro de digitação de uma letra, só com formas que existem no dado.
  Filtros de criatura `ndMin`, `ndMax`, `creatureType` e `movement` no
  `search_knowledge` (biblioteca, MCP e REST); com filtro, `query: ""` lista as
  fichas por ND.
- **Interpretador determinístico** (`Knowledge.interpretQuestion`, 1.1.0):
  roteia "bônus de X" → `search_effects`, "como funciona X" → `search_rules`,
  "o que <classe> ganha por nível" → `get_entity`, perguntas de criatura → tipo
  + filtros, e assim por diante. Versionado e sem LLM.
- **Campos estruturados no payload** (`SearchResult.fields`) para 18 tipos de
  entidade, curados e limitados, com `fields.truncated` anunciando todo corte.
  Sem eles, 6 das 15 perguntas de referência não tinham resposta: o dado
  estava no banco, mas não no payload.
- **Servidor MCP** (`npx tanna-toh-mcp`, sobre stdio): expõe
  `search_knowledge`, `get_entity`, `search_effects` e `search_rules` para
  qualquer cliente MCP, sem API key de LLM. O SDK do MCP é **peer dependency
  opcional**: a biblioteca de dados continua instalando sem ele. Documentação
  em [docs/mcp.md](docs/mcp.md) e exemplo de configuração em
  `docs/examples/mcp-client-config.json`.
- **Servidor REST** (`npx tanna-toh-rest`): rotas `/health`, `/v1/search`,
  `/v1/entities/:type/:id`, `/v1/effects/search`, `/v1/rules/search` sobre
  **HTTP nativo** (`node:http`), **sem dependência nova** e sem o SDK do MCP.
  Toda rota delega ao mesmo contrato interno do servidor MCP, então REST e
  MCP devolvem payload idêntico (há teste de paridade deep-equal). Documentação
  em [docs/rest.md](docs/rest.md).
- **Conjunto de avaliação versionado**: `eval/cases/knowledge-eval.json` (33
  casos derivados das fixtures do SPEC §9, executados pelo mesmo contrato que
  um agente usa, `callTool`, com relatório de precisão e recall em
  `scripts/eval-knowledge.ts` e gate de regressão em CI);
  `eval/cases/nl-eval.json` (20 perguntas cruas, a rota que cada uma deve
  acionar e as entidades que ela precisa devolver); e
  `eval/cases/nl-vagas.json` (perguntas vagas, só medição, com grupo de
  controle; `scripts/eval-nl-vagas.ts`). O resumo da validação das Etapas 6 e 8
  está em `scripts/validate-etapa6-8.ts`, com roteiro em
  [docs/validacao-etapas-6-e-8.md](docs/validacao-etapas-6-e-8.md).
- Referência por modelo para `pericia`, `tabela`, `pocao`, `acessorio_magico` e
  `encantamento` em `docs/ts/` e `docs/ruby/`.
- **Aviso legal** ([AVISO_LEGAL.md](AVISO_LEGAL.md)): projeto de fã não
  oficial, sem afiliação com a Jambô Editora; Tormenta20, Arton e o conteúdo
  dos livros são da Jambô e de seus autores, com todos os direitos reservados;
  a licença MIT cobre só o código; os dados não substituem os livros (compre-os
  em <https://jamboeditora.com.br>); pedido de remoção pelas issues. O arquivo
  vai no pacote npm e no gem, a `description` dos dois menciona a atribuição,
  o README ganhou um bloco no topo, e o servidor MCP (`instructions` do
  `initialize`) e os CLIs `tanna-toh-mcp`/`tanna-toh-rest` (log de
  inicialização e `--help`) repetem a atribuição. O payload das tools e o
  `/health` não mudaram. A decisão está em `docs/release.md` §7.

### Alterado

- **Criaturas no escopo.** O SPEC deixou de tratar criaturas, monstros e NPCs
  como fora do escopo (Etapa 0.5): a tabela `ameacas` é parte da base, e as
  perguntas 11–14 do conjunto de avaliação voltaram. O SPEC ganhou a §16, com o
  milestone 2.0.
- **O banco distribuído agora é publicado em modo rollback-journal.** O
  artefato npm antes saía em modo WAL, o que impedia a abertura em diretórios
  somente-leitura (`attempt to write a readonly database`). O caminho do gem já
  era rollback; os dois agora coincidem.
- **`SearchResponse.total` passou a ser obrigatório**, alinhando-se com
  `RuleSearchResponse.total` e `EffectSearchResponse.total`. A assimetria
  existia desde a Etapa 2 e estava registrada como pendência da Etapa 6.
- **Piso de Node.js 20** (`engines.node: ">=20"`). A linha 18 está EOL desde
  abril de 2025 e o SDK MCP v2 exige 20+.
- **Modelos TS**: getters e colunas alinhados com o JSON e o schema
  (drift cleanup em 3 rounds: `propriedades`→`properties`, `efeito`→`effects`,
  `bookReference` por tabela, FK `racas.livro_id`). Quem usava os modelos
  diretamente deve revisar a seção "Modelos" do README.
- `matchKind` passou a ser `"content" | "index"` (antes `"text"`), e o envelope
  das tools MCP ganhou flags de truncamento (`sourcesTruncated`,
  `effectEvidenceTruncated`, `indexOccurrencesTruncated`).

### Removido

- **Seeder de runtime do gem (`Tormenta20::Seeder`) e `db/seeds.rb`.** Havia
  quatro caminhos que escreviam o banco; agora há exatamente dois,
  `bin/build_db` e `src/ts/seeder.ts`, ambos cobertos pela checagem de
  paridade. `db/seeds.rb` era código morto; o `Seeder` só rodava quando o
  `.sqlite3` faltava e não passava pela paridade.
- **CLI `exe/tormenta20`.** Não ia no gem (o `spec.files` não incluía `exe/`),
  não era documentado e dependia do `Seeder`; `seed` e `import` já não
  funcionavam com o banco só leitura. O banco é gerado por
  `bundle exec rake build_db` (ou `npm run seed`).
- **`seed` saiu da exportação pública do pacote.** Ele resolve `src/json/**` e
  `db/schema.sql`, que não são publicados, logo era inútil (e quebrado) para
  quem instalou o pacote. Continua disponível como ferramenta de build via
  `npm run seed`.

### Breaking

- **O pacote mudou de nome: `biblioteca-de-tanna-toh`.** Vale para o npm, o
  RubyGems e os comandos. **Migração:**
  - npm: `npm uninstall tormenta20 && npm install biblioteca-de-tanna-toh`, e
    troque os imports: `from "tormenta20"` → `from "biblioteca-de-tanna-toh"`
    (os subpaths seguem iguais: `/knowledge`, `/mcp`, `/mcp/tools`, `/rest`).
  - Comandos: `tormenta20-mcp` → `tanna-toh-mcp` e `tormenta20-rest` →
    `tanna-toh-rest`. Na configuração do cliente MCP, use
    `npm exec --yes --package=biblioteca-de-tanna-toh --package=@modelcontextprotocol/server -- tanna-toh-mcp`.
    O servidor MCP se anuncia como `biblioteca-de-tanna-toh` no `initialize`.
  - Gem: `gem "tormenta20"` → `gem "biblioteca-de-tanna-toh"` no Gemfile. O
    módulo continua `Tormenta20`, e tanto `require "biblioteca-de-tanna-toh"`
    quanto `require "tormenta20"` funcionam.
  - As variáveis de ambiente (`TORMENTA20_DB_MODE`, `TORMENTA20_DB_PATH`) e o
    arquivo do banco (`db/tormenta20.sqlite3`) não mudaram.
- **Os ids de poder passaram a ser únicos por poder.** 33 ids eram usados por
  2–14 arquivos cada (o mesmo nome de poder em classes/raças diferentes:
  `devoto` em clérigo e druida, `mordida` em gnoll e trog,
  `aumento_de_atributo` em 14 classes). O banco guarda uma linha por id, então
  **51 poderes sumiam** da base e alguns citavam a página de outro poder de
  mesmo nome. Agora o id carrega o discriminador, e nenhum id de poder se
  repete:
  - `devoto` → `devoto_clerigo`, `devoto_druida`
  - `mordida` → `mordida_gnoll`, `mordida_trog`
  - `empunhadura_poderosa` → `empunhadura_poderosa` (o geral, mantém o id),
    `empunhadura_poderosa_bugbear`, `empunhadura_poderosa_nezumi`
  - `aumento_de_atributo` → `aumento_de_atributo_<classe>` (14 variantes)

  **Migração:** `Poder.find("devoto")` → `Poder.find("devoto_clerigo")`. Para
  listar todos os poderes de uma classe ou raça, filtre por `class_id` /
  `origin_id`, ou pelo sufixo do id. As referências internas em
  `classes.powers` e `racas.racial_abilities` foram atualizadas junto.
- **Gem: banco ausente é erro.** Sem o `.sqlite3`, `require "tormenta20"`
  levanta `Tormenta20::DatabaseMissingError` ("banco não encontrado em
  <caminho>; rode `bundle exec rake build_db`") em qualquer modo, em vez de
  recriar o banco em runtime.
- **`TORMENTA20_DB_MODE=create_on_build` foi removido (gem e npm).** No gem
  levanta `ArgumentError`; no npm, `database.mode`/`database.db` lançam
  `Error`. A mensagem diz para usar `built_in` (padrão) ou `path` com
  `TORMENTA20_DB_PATH`. No npm a conexão passa a ser sempre somente leitura
  (o modo abria o banco gravável, em WAL) e `database.schemaPath` saiu. Os
  CLIs MCP e REST, que já recusavam o modo, usam a mesma mensagem.
- **Gem: `Tormenta20::Database.reset` foi removido.** Ele apagava o banco e o
  recriava pelo seeder de runtime, que não existe mais.
- **`Melhoria.effects` mudou de forma.** O objeto que ele devolvia está em
  `Melhoria.efeito`; `effects` agora é a lista tipada do upstream. O mesmo vale
  para `fields.efeito` e para as evidências (`melhorias.efeito.*`) na busca.
- **`criatura` virou tipo aceito** no MCP e no REST (antes era recusado). `npc`
  continua recusado: fichas de NPC são `criatura`.
- **Cinco itens mágicos mudaram de tabela**, de `acessorios_magicos` para
  `armas_magicas_especificas`, `armaduras_magicas_especificas` e `artefatos`.

### Corrigido

- **`search_effects` lê bônus de perícia em lista e escritos como objeto.**
  `{"skill": ["diplomacia", "intimidacao"], "value": 2}` e
  `"skill_improvement": {"skill": "intimidacao", "value": 2}` eram só menção no
  texto; agora são `structured`. Voz Poderosa, Autoridade Eclesiástica, Integrante
  de Guilda e Pequeno, Mas Não Metade passam a aparecer no filtro de bônus de
  Intimidação.
- **Livro dos poderes de origem de Heróis de Arton.** 29 poderes concedidos por
  origens de Heróis de Arton (Disciplina Carcerária, Onde Mais Dói, Advocacia…)
  não tinham `livro_id` e apareciam como do livro básico.
- **13 habilidades de raça dos kobolds** apontavam para uma raça inexistente;
  voltaram a apontar para `kobolds`.
- **O banco do pacote npm passou a ter o mesmo conteúdo do gem.** Os dois
  seeders divergiam: o artefato npm era construído lendo chaves que o JSON
  não tem (`category` em vez de `categoria`, `penalidade` em vez de
  `penalidade_armadura`), e saía **mais pobre** que o banco do gem: sem
  categoria dos itens, sem penalidade e propriedades de armadura, sem campos
  de efeito de magia, com `applicable_to` vazio em melhorias e `devotos` `[]`
  em raças. Corrigido item a item (o seeder Ruby é a referência) e **trancado
  por um verificador de paridade no CI**, que compara todas as linhas de todas
  as tabelas dos dois bancos.
- **`bin/build_db` lê o schema e o JSON como UTF-8**, independente do locale.
  Com `LC_ALL=C` o build falhava nos arquivos com acento.
- **Alvos de atributo passaram a ser simétricos.** O dado grava atributos em
  duas formas (nome completo: `carisma`; abreviatura: `car`), mas a comparação
  era estrita: `target: "Carisma"` não encontrava os itens com `attribute:
  "car"`. Agora as duas grafias funcionam, e nenhum outro par se confunde.
- **Preço, custo e duração não aparecem mais como modificador.**
  `custo_adaptacao: 200` (preço de adaptação em T$) e `duracao_rodadas: 3`
  (duração) eram reportados com valor; agora são descartados como campos de
  contabilidade, como os demais preços e custos. O texto cru continua na
  evidência: some o número, não a informação.

### Limitações conhecidas

- `matchKind: "index"` é **inalcançável com os dados atuais**: nenhuma das
  43 entradas de índice ligadas a `regras`/`pericias`/`tabelas` tem termo
  diferente do nome do registro (verificado por SQL). O caminho está
  implementado e testado; o caso alcançável é a ocorrência órfã, que aparece
  em `indexOccurrences` sem fabricar entidade.
- `sources.length > 1` é **inalcançável para `regras`/`pericias`/`tabelas`**
  (nenhum registro dessas tabelas tem mais de uma linha no índice remissivo).
- `get_entity` devolve o contrato `SearchResult` (id, tipo, nome, descrição,
  fontes, `fields` curados). Colunas mecânicas fora dos campos curados não são
  expostas: isso exige uma nova função pública.
- O pacote é **ESM-only**: `require("biblioteca-de-tanna-toh")` lança
  `ERR_PACKAGE_PATH_NOT_EXPORTED`.
- 918 das 2.085 entradas do índice remissivo (44%) são **órfãs** (sem registro
  vinculado): são elas que `search_rules` expõe como `indexOccurrences`.
- **Duas munições citadas por armas ainda não têm arquivo**: `dardos`
  (zarabatana; o pacote está só na descrição da arma: 20 dardos, T$ 2,
  0,5 espaço) e `acido` (recarga do sifão cáustico). `armas.ammunition`
  guarda o id, mas `getEntity("municao", …)` não acha nada. Estão listadas em
  `MUNICOES_SEM_ARQUIVO` (`spec/ts/referencias_cruzadas.test.ts`).
- A base é um **artefato gerado** (`src/json/**` é a verdade): um host MCP que
  mantém o processo vivo continua servindo a base antiga até reiniciar. O
  servidor avisa isso no log de startup.

### Notas de processo

- **Primeira publicação com o nome novo.** `biblioteca-de-tanna-toh` não tem
  versão anterior no npm nem no RubyGems. A versão é **2.0.0** e não 1.0.0
  porque este projeto continua a linha que, sob o nome `tormenta20`, chegou à
  `1.0.1` (publicada de um commit que não é ancestral do `main`, sem o
  Knowledge Engine, o servidor MCP nem os novos `exports`), e porque os ids de
  poder únicos quebram compatibilidade.
- O SDK do MCP adotado é a **linha v2** (`@modelcontextprotocol/server`), não o
  `@modelcontextprotocol/sdk` v1: a v1 virou linha de manutenção, tem 17
  dependências de runtime e não suporta a spec MCP 2026-07-28. A v2 traz 2
  dependências e serve também os clientes 2025.

## [1.0.1] e anteriores

Não há registro detalhado das versões publicadas entre `0.1.0` e `1.0.1`
(npm: `0.2.22`–`1.0.1`; gem: `0.2.1`–`1.0.1`; 20 tags de data no git): elas
publicaram atualizações de dados e correções pontuais, e o changelog não era
mantido. A partir desta versão o changelog volta a ser alimentado.

### Adicionado

- Suporte a vários livros: tabela `livros`, coluna `livro_id` em todos os registros, scope `do_livro` e associação `livro` em todos os modelos Ruby, `livroId` nos modelos TypeScript.
- Conteúdo de **Heróis de Arton**: raças, Treinador, classes variantes, origens, distinções, complicações, poderes de raça e de grupo, equipamentos, encantamentos, esotéricos, itens mágicos, tipos de base, cômodos, mobílias e construções de domínio.
- Conteúdo de **Deuses de Arton**: deuses menores, Frade, poderes concedidos, distinções, itens litúrgicos, artefatos e magias.
- Conteúdo de **Ameaças de Arton**: bestiário por grupo, raças jogáveis, montarias, mascotes e familiares, equipamentos, materiais especiais, regras de ameaças e tabelas de encontros aleatórios.
- Conteúdo do **Atlas de Arton**: 66 origens regionais.
- Bestiário do livro básico e modelos novos: `Ameaca`, `ClasseVariante`, `Distincao`, `Complicacao`, `BaseTipo`, `Comodo`, `Mobilia`, `ConstrucaoDominio`, `EsotericoMagico`, `ArmaMagicaEspecifica`, `ArmaduraMagicaEspecifica`, `ItemLiturgico`, `Artefato`, `Tabela#dice`/`roll`.
- Ruby: `Tormenta20.classes_variantes`; scopes `Poder.by_class`, `habilidades_de_raca`, `poderes_combate`, `poderes_destino`, `poderes_magia`, `poderes_de_raca`, `poderes_de_grupo`; `Ameaca.up_to_nd`.
- TypeScript: `ClasseVariante` exportado; tipos `ConstrucaoDominioCategoria` e `ItemLiturgicoSubtipo` exportados.
- Documentação de todos os 34 modelos em `docs/ruby` e `docs/ts`.

### Corrigido

- Seeder TypeScript equivalente ao `bin/build_db`: colunas com chave errada (`efeito`, `penalidade`, `category`, `habilidades`), `livro_id` ausente, tabelas que não eram populadas e valores JSON que eram gravados como texto cru (`cura_acelerada`, `reducao_de_dano`, `familiar`, efeitos `"ver_texto"`).
- `bin/build_db` descartava `costs` dos poderes, `precos_adicionais` dos materiais especiais, as propriedades dos escudos e o Broquel inteiro.
- `Melhoria#applicable_to` vinha como lista dentro de lista.
- `Pocao.medias()` (TypeScript) filtrava `"media"` em vez de `"medio"` e sempre retornava vazio.
- `Pericia#trained_only?`, `#armor_penalty?` e `#resistance_skill?` eram privados.

### Problemas conhecidos

- Nenhum JSON de classe tem `spellcasting`: `Classe.conjuradores` retorna vazio.
- O poder `esgrimista` existe em `guerreiro` e `bucaneiro` com o mesmo id; só um deles fica no banco.
- O índice remissivo cobre apenas parte do livro básico; `book_reference` é `nil` para o restante.

## [0.2.1] - 2024-12-06

- Corrige a busca do caminho do banco de dados.

## [0.2.0] - 2024-12-06

- Adiciona magias ao módulo Ruby.

## [0.1.0] - 2024-12-05

- Initial release
