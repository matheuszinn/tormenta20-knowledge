# Biblioteca de Tanna-Toh

[![Ruby](https://img.shields.io/gem/v/biblioteca-de-tanna-toh)](https://rubygems.org/gems/biblioteca-de-tanna-toh)
[![npm](https://img.shields.io/npm/v/biblioteca-de-tanna-toh)](https://www.npmjs.com/package/biblioteca-de-tanna-toh)
[![CI](https://github.com/matheuszinn/tormenta20-knowledge/actions/workflows/main.yml/badge.svg)](https://github.com/matheuszinn/tormenta20-knowledge/actions/workflows/main.yml)
[![Coverage](https://codecov.io/gh/matheuszinn/tormenta20-knowledge/graph/badge.svg)](https://codecov.io/gh/matheuszinn/tormenta20-knowledge)
[![Ruby Docs](https://img.shields.io/badge/docs-rubydoc.info-red)](https://rubydoc.info/gems/biblioteca-de-tanna-toh)
[![Docs](https://img.shields.io/badge/docs-online-blue)](https://matheuszinn.github.io/tormenta20-knowledge/)
[![License](https://img.shields.io/badge/c%C3%B3digo-MIT-blue)](LICENSE.txt) [![Conteúdo](https://img.shields.io/badge/conte%C3%BAdo-%C2%A9%20Jamb%C3%B4%20Editora-orange)](AVISO_LEGAL.md)

> [!IMPORTANT]
> **Projeto de fã, não oficial.** Tormenta20, Arton e todo o conteúdo dos livros pertencem à **Jambô Editora** e a seus autores — todos os direitos reservados a eles. A licença MIT cobre só o código, não o conteúdo de jogo. Estes dados são uma referência e não substituem os livros: **[compre os livros oficiais na loja da Jambô](https://jamboeditora.com.br)**. Detalhes e pedido de remoção em [AVISO_LEGAL.md](AVISO_LEGAL.md).

Uma biblioteca Ruby e TypeScript com dados do RPG de mesa brasileiro Tormenta20.

> A partir da 2.0.0 o pacote se chama **`biblioteca-de-tanna-toh`** no npm e no RubyGems. O nome `tormenta20` pertence ao projeto de origem; para migrar, veja o [CHANGELOG](CHANGELOG.md) (seção 2.0.0).

Inclui um banco de dados SQLite pré-populado com o conteúdo mecânico do livro básico e de quatro suplementos: raças, classes, origens, poderes, magias, divindades, equipamentos, itens mágicos, bases e domínios, bestiário, condições, regras e tabelas.

## Livros

| `livro_id` | Livro | Conteúdo |
|------------|-------|----------|
| `t20_eja` | Tormenta20 — Edição Jogo do Ano | Livro básico |
| `herois_de_arton` | Heróis de Arton | Raças, Treinador, classes variantes, origens, distinções, complicações, poderes, equipamentos, itens mágicos, bases e domínios |
| `deuses_de_arton` | Deuses de Arton | Deuses menores, Frade, poderes concedidos, distinções, itens litúrgicos, artefatos, magias |
| `ameacas_de_arton` | Ameaças de Arton | Bestiário, raças jogáveis, montarias, mascotes e familiares, equipamentos, regras de ameaças, tabelas de encontros |
| `atlas_de_arton` | Atlas de Arton | 66 origens regionais (o restante do livro é ambientação e não está incluído) |

Todo registro tem `livro_id`. No Ruby, qualquer modelo aceita o scope `do_livro`; no TypeScript, use `query().where("livro_id = ?", ...)`.

Referências de página (`book_reference` / `bookReference()`) vêm do índice remissivo do livro básico, que hoje liga raças, classes, origens, divindades, condições, armas, armaduras e materiais especiais. Nos demais casos, elas retornam `nil`/`null`.

Além dos models, o pacote traz um **Knowledge Engine** (busca lexical com livro e página em cada resultado) e um **servidor MCP** pronto para uso por agentes de IA.

## Dependências do Sistema

A biblioteca usa SQLite3. Em ambientes Linux (incluindo Docker):

```bash
# Debian/Ubuntu
apt-get install libsqlite3-0

# Alpine
apk add sqlite-libs
```

No Dockerfile da sua aplicação:

```dockerfile
RUN apt-get install --no-install-recommends -y libsqlite3-0
```

## Instalação

**Ruby (Bundler):**

```ruby
# Gemfile
gem 'biblioteca-de-tanna-toh'
```

```bash
bundle install
```

**Node.js / TypeScript:**

```bash
npm install biblioteca-de-tanna-toh
```

Requer **Node.js >= 20**.

O pacote é **ESM-only**: `require("biblioteca-de-tanna-toh")` lança `ERR_PACKAGE_PATH_NOT_EXPORTED`, porque o mapa `exports` não tem condição `require`. Use `import` em ESM/TypeScript — ou `await import("biblioteca-de-tanna-toh")` a partir de CommonJS.

## Uso Rápido

**Ruby:**

```ruby
require "biblioteca-de-tanna-toh"  # `require "tormenta20"` também funciona

Tormenta20.magias.arcanas.by_circle("3")
Tormenta20.classes.find('arcanista').mp_per_level  # => 6
Tormenta20.poderes.poderes_concedidos.all
Tormenta20.racas.find('anao').book_reference  # => "T20 - EJA, p. 26"
Tormenta20.ameacas.up_to_nd(2).by_grupo("ermos")
Tormenta20.origens.do_livro("atlas_de_arton").count  # => 66
```

**TypeScript / JavaScript:**

```ts
import { Magia, Classe, Poder, Ameaca, Origem, Raca } from 'biblioteca-de-tanna-toh'

Magia.arcanas().all()
Classe.find('arcanista')?.mpPerLevel  // => 6
Poder.poderesConcedidos().all()
Raca.find('anao')?.bookReference()  // => { formatted: "T20 - EJA, p. 26", ... }
Ameaca.upToNd(2).where("grupo = ?", "ermos").all()
Origem.query().where("livro_id = ?", "atlas_de_arton").count()  // 66
```

> **Lacuna de dados:** `classes.spellcasting` é `NULL` nas 16 classes, porque os JSONs em `src/json/classes/` não têm a chave `spellcasting` (as chaves existentes são `id`, `name`, `hit_points`, `mana_points`, `skills`, `proficiencies`, `abilities`, `powers`, `progression`, `page`). Por isso `Classe.conjuradores()` / `Tormenta20.classes.conjuradores` **não retorna nenhuma linha** — é falta de dado na fonte, não bug de código. A correção é acrescentar a chave aos JSONs e re-gerar o banco; `mana_points` não serve de substituto, porque toda classe ganha PM por nível.

## Conteúdo que vem do upstream

Este projeto acompanha o repositório de origem sem deixar de ser um projeto próprio. `npm run sync:upstream` compara as duas bases campo a campo e traz o que é novo sem sobrescrever o que foi corrigido aqui. Procedimento em [upstream/README.md](upstream/README.md).

## Knowledge Engine (busca)

Sobre a mesma base, sem LLM e sem embeddings: busca lexical (ignora acentos e caixa), consulta por `id` e busca por efeito estruturado. Tudo no namespace `Knowledge`:

```ts
import { Knowledge } from 'biblioteca-de-tanna-toh'

Knowledge.searchKnowledge({ query: 'intimidação', types: ['item', 'poder'], limit: 5 })
Knowledge.getEntity({ id: 'adaga', type: 'arma' })
Knowledge.searchRules({ query: 'intimidação', types: ['pericia'], limit: 5 })
Knowledge.searchEffects({ target: 'Intimidação', operation: 'bonus', minValue: 2 })
```

Cada resultado traz `id`, `type`, `name`, `matchedBy` e `sources` (livro + página). Conjunto vazio vem com `total: 0` e uma `note` em PT-BR — vazio é **dado**, não erro. `searchEffects` separa o que está comprovado nos campos (`structured`) do que é só menção textual (`text_match`), e nunca infere um `+N` que o dado não carrega.

| Subpath | Conteúdo |
|---|---|
| `biblioteca-de-tanna-toh` | models + `Knowledge` |
| `biblioteca-de-tanna-toh/knowledge` | só a API de busca (tipos, adaptadores, `searchKnowledge`, `getEntity`, `searchRules`, `searchEffects`) |
| `biblioteca-de-tanna-toh/mcp` | `createMcpServer()` — exige a peer `@modelcontextprotocol/server` |
| `biblioteca-de-tanna-toh/mcp/tools` | contrato puro (`callTool`, `TOOL_DEFINITIONS`), sem SDK |

Contrato completo, decisões e limitações: [docs/knowledge-query.md](docs/knowledge-query.md).

## Servidor MCP

O pacote traz um servidor [MCP](https://modelcontextprotocol.io) pronto para uso — as ferramentas `search_knowledge`, `get_entity`, `search_effects` e `search_rules` sobre a mesma base SQLite, com livro e página em cada resultado. Nenhuma API key de LLM é necessária.

```bash
# com o pacote instalado no projeto
npm install biblioteca-de-tanna-toh @modelcontextprotocol/server
npx tanna-toh-mcp

# sem instalar nada (o npm baixa os dois num diretório temporário)
npm exec --yes --package=biblioteca-de-tanna-toh --package=@modelcontextprotocol/server -- tanna-toh-mcp
```

O binário `tanna-toh-mcp` pertence ao pacote **`biblioteca-de-tanna-toh`**, não a um pacote próprio — por isso `npx -y tanna-toh-mcp` isolado não resolve nada na registry.

O SDK do MCP é uma **peer dependency opcional**: `biblioteca-de-tanna-toh` (a biblioteca de dados) instala e funciona sem ele; só o servidor MCP precisa do pacote extra. Configuração de cliente, contrato das ferramentas, formato das respostas e limitações: [docs/mcp.md](docs/mcp.md). Exemplo pronto: [docs/examples/mcp-client-config.json](docs/examples/mcp-client-config.json).

## Servidor REST

Para consumo remoto (outro processo, outra máquina, outra linguagem), o pacote
também traz um servidor HTTP fino — **sem dependência nova** e **sem o SDK do
MCP**: as duas camadas (MCP e REST) delegam ao mesmo contrato interno, então
devolvem exatamente o mesmo payload.

```bash
npm install biblioteca-de-tanna-toh
npx tanna-toh-rest --port 3000
curl "http://127.0.0.1:3000/v1/search?q=Intimidação&limit=3"
curl "http://127.0.0.1:3000/v1/entities/arma/adaga"
```

Rotas, semântica de status e limitações: [docs/rest.md](docs/rest.md).

## Modelos

### Personagem

| Modelo | Ruby | TypeScript | Qtd |
|--------|------|------------|-----|
| Raças | [`Tormenta20.racas`](docs/ruby/racas.md) | [`Raca`](docs/ts/racas.md) | 52 |
| Classes | [`Tormenta20.classes`](docs/ruby/classes.md) | [`Classe`](docs/ts/classes.md) | 16 |
| Classes Variantes | [`Tormenta20.classes_variantes`](docs/ruby/classes_variantes.md) | [`ClasseVariante`](docs/ts/classes_variantes.md) | 14 |
| Origens | [`Tormenta20.origens`](docs/ruby/origens.md) | [`Origem`](docs/ts/origens.md) | 131 |
| Perícias | [`Tormenta20.pericias`](docs/ruby/pericias.md) | [`Pericia`](docs/ts/pericias.md) | 29 |
| Poderes | [`Tormenta20.poderes`](docs/ruby/poderes.md) | [`Poder`](docs/ts/poderes.md) | 1912 |
| Distinções | [`Tormenta20.distincoes`](docs/ruby/distincoes.md) | [`Distincao`](docs/ts/distincoes.md) | 59 |
| Complicações | [`Tormenta20.complicacoes`](docs/ruby/complicacoes.md) | [`Complicacao`](docs/ts/complicacoes.md) | 54 |
| Divindades | [`Tormenta20.divindades`](docs/ruby/divindades.md) | [`Divindade`](docs/ts/divindades.md) | 24 |

### Magia

| Modelo | Ruby | TypeScript | Qtd |
|--------|------|------------|-----|
| Magias | [`Tormenta20.magias`](docs/ruby/magias.md) | [`Magia`](docs/ts/magias.md) | 252 |

### Equipamento

| Modelo | Ruby | TypeScript | Qtd |
|--------|------|------------|-----|
| Armas | [`Tormenta20.armas`](docs/ruby/armas.md) | [`Arma`](docs/ts/armas.md) | 96 |
| Armaduras | [`Tormenta20.armaduras`](docs/ruby/armaduras.md) | [`Armadura`](docs/ts/armaduras.md) | 23 |
| Escudos | [`Tormenta20.escudos`](docs/ruby/escudos.md) | [`Escudo`](docs/ts/escudos.md) | 7 |
| Munições | [`Tormenta20.municoes`](docs/ruby/municoes.md) | [`Municao`](docs/ts/municoes.md) | 9 |
| Itens | [`Tormenta20.itens`](docs/ruby/itens.md) | [`Item`](docs/ts/itens.md) | 393 |
| Materiais Especiais | [`Tormenta20.materiais_especiais`](docs/ruby/materiais_especiais.md) | [`MaterialEspecial`](docs/ts/materiais_especiais.md) | 28 |
| Melhorias | [`Tormenta20.melhorias`](docs/ruby/melhorias.md) | [`Melhoria`](docs/ts/melhorias.md) | 54 |
| Encantamentos | [`Tormenta20.encantamentos`](docs/ruby/encantamentos.md) | [`Encantamento`](docs/ts/encantamentos.md) | 161 |

### Itens mágicos

| Modelo | Ruby | TypeScript | Qtd |
|--------|------|------------|-----|
| Poções | [`Tormenta20.pocoes`](docs/ruby/pocoes.md) | [`Pocao`](docs/ts/pocoes.md) | 38 |
| Acessórios Mágicos | [`Tormenta20.acessorios`](docs/ruby/acessorios_magicos.md) | [`AcessorioMagico`](docs/ts/acessorios_magicos.md) | 137 |
| Esotéricos Mágicos | [`Tormenta20.esotericos`](docs/ruby/esotericos_magicos.md) | [`EsotericoMagico`](docs/ts/esotericos_magicos.md) | 4 |
| Armas Mágicas Específicas | [`Tormenta20.armas_magicas`](docs/ruby/armas_magicas.md) | [`ArmaMagicaEspecifica`](docs/ts/armas_magicas.md) | 38 |
| Armaduras Mágicas Específicas | [`Tormenta20.armaduras_magicas`](docs/ruby/armaduras_magicas.md) | [`ArmaduraMagicaEspecifica`](docs/ts/armaduras_magicas.md) | 25 |
| Itens Litúrgicos | [`Tormenta20.itens_liturgicos`](docs/ruby/itens_liturgicos.md) | [`ItemLiturgico`](docs/ts/itens_liturgicos.md) | 35 |
| Artefatos | [`Tormenta20.artefatos`](docs/ruby/artefatos.md) | [`Artefato`](docs/ts/artefatos.md) | 32 |

### Bases e domínios

| Modelo | Ruby | TypeScript | Qtd |
|--------|------|------------|-----|
| Tipos de Base | [`Tormenta20.bases_tipos`](docs/ruby/bases_tipos.md) | [`BaseTipo`](docs/ts/bases_tipos.md) | 6 |
| Cômodos | [`Tormenta20.comodos`](docs/ruby/comodos.md) | [`Comodo`](docs/ts/comodos.md) | 41 |
| Mobílias | [`Tormenta20.mobilias`](docs/ruby/mobilias.md) | [`Mobilia`](docs/ts/mobilias.md) | 25 |
| Construções de Domínio | [`Tormenta20.construcoes_dominio`](docs/ruby/construcoes_dominio.md) | [`ConstrucaoDominio`](docs/ts/construcoes_dominio.md) | 80 |

### Bestiário

| Modelo | Ruby | TypeScript | Qtd |
|--------|------|------------|-----|
| Ameaças | [`Tormenta20.ameacas`](docs/ruby/ameacas.md) | [`Ameaca`](docs/ts/ameacas.md) | 564 |

### Regras e referência

| Modelo | Ruby | TypeScript | Qtd |
|--------|------|------------|-----|
| Condições | [`Tormenta20.condicoes`](docs/ruby/condicoes.md) | [`Condicao`](docs/ts/condicoes.md) | 35 |
| Regras | [`Tormenta20.regras`](docs/ruby/regras.md) | [`Regra`](docs/ts/regras.md) | 87 |
| Revisão de Bônus | [`Tormenta20.revisao_bonus`](docs/ruby/revisao_bonus.md) | [`RevisaoBonus`](docs/ts/revisao_bonus.md) | 1 |
| Tabelas | [`Tormenta20.tabelas`](docs/ruby/tabelas.md) | [`Tabela`](docs/ts/tabelas.md) | 51 |
| Livros | [`Tormenta20.livros`](docs/ruby/livros.md) | [`Livro`](docs/ts/livros.md) | 5 |
| Índice Remissivo | [`Tormenta20.indice_remissivo`](docs/ruby/indice_remissivo.md) | [`IndiceRemissivo`](docs/ts/indice_remissivo.md) | 2094 |

Contagens medidas no banco gerado (`db/tormenta20.sqlite3`, `select count(*)` por tabela).

## Development

### Pré-requisitos

- Ruby >= 3.0.0
- Node.js >= 20
- Bundler

### Setup

```bash
git clone https://github.com/matheuszinn/tormenta20-knowledge.git
cd tormenta20-knowledge
bundle install
npm install
```

### Construir o Banco de Dados

O arquivo `db/tormenta20.sqlite3` é **gerado** a partir dos JSONs em `src/json/`. Há dois geradores equivalentes, um por linguagem, e os dois devem produzir o mesmo banco:

```bash
# Ruby (bin/build_db)
rake build_db

# TypeScript (src/ts/seeder.ts)
npm run seed

# Build completo da gem (inclui build_db)
rake build

# TypeScript: gera o banco a partir dos JSONs
npm run seed

# TypeScript: compila dist/ (apenas tsc)
npm run build

# Documentação TypeDoc (separada do build)
npm run docs
```

Ao mudar o formato de um JSON ou o schema, atualize `bin/build_db` e `src/ts/seeder.ts` juntos.

### Estrutura do Projeto

```
tormenta20-knowledge/
├── src/
│   ├── json/          # Dados fonte em JSON (um arquivo por registro; `livro` indica o suplemento)
│   ├── ruby/          # Código Ruby (ActiveRecord models)
│   └── ts/            # Código TypeScript
├── docs/
│   ├── ruby/          # Referência da API Ruby
│   ├── ts/            # Referência da API TypeScript
│   ├── mcp.md         # Servidor MCP: instalação, ferramentas, limitações
│   └── knowledge-query.md  # Contrato e auditoria do Knowledge Engine
├── db/
│   ├── schema.sql
│   └── tormenta20.sqlite3   # Gerado por rake build_db
└── dist/              # Build TypeScript compilado
```

### Testes

```bash
# Ruby
bin/test

# TypeScript
npm test
```

## Contributing

Bug reports e pull requests são bem-vindos em https://github.com/matheuszinn/tormenta20-knowledge.

## License

O **código** está disponível como open source sob os termos da [MIT License](https://opensource.org/licenses/MIT). O conteúdo de jogo (dados de `src/json/**` e o banco gerado) **não** está sob a MIT: pertence à Jambô Editora (veja abaixo).

## Aviso Legal

Tormenta20 é uma marca registrada da Jambô Editora. Esta biblioteca é um projeto de fã não oficial e não é afiliada, endossada ou patrocinada pela Jambô Editora.

Tormenta20, Arton e todo o conteúdo dos livros (regras, textos, nomes e cenário) são propriedade da Jambô Editora e de seus autores, com todos os direitos reservados a eles. Os dados servem como referência e não substituem os livros — compre-os em <https://jamboeditora.com.br>. Se a Jambô pedir, o conteúdo será removido; o contato é pelas [issues](https://github.com/matheuszinn/tormenta20-knowledge/issues). O texto completo está em [AVISO_LEGAL.md](AVISO_LEGAL.md).
