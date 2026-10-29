# Tormenta20

[![Ruby](https://img.shields.io/gem/v/tormenta20)](https://rubygems.org/gems/tormenta20)
[![npm](https://img.shields.io/npm/v/tormenta20)](https://www.npmjs.com/package/tormenta20)
[![CI](https://github.com/YggdrasilGeekNetwork/tormenta20/actions/workflows/main.yml/badge.svg)](https://github.com/YggdrasilGeekNetwork/tormenta20/actions/workflows/main.yml)
[![Coverage](https://codecov.io/gh/YggdrasilGeekNetwork/tormenta20/graph/badge.svg?token=XB8BTBS6PJ)](https://codecov.io/gh/YggdrasilGeekNetwork/tormenta20)
[![Ruby Docs](https://img.shields.io/badge/docs-rubydoc.info-red)](https://rubydoc.info/gems/tormenta20)
[![Docs](https://img.shields.io/badge/docs-online-blue)](https://yggdrasilgeeknetwork.github.io/tormenta20/)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE.txt)

Uma biblioteca Ruby, TypeScript e Python com dados do RPG de mesa brasileiro Tormenta20.

Inclui um banco de dados SQLite pré-populado com magias, classes, origens, divindades, poderes, equipamentos, raças e condições do sistema T20. Todos os registros expõem referências de livro e página via `bookReference()` / `book_reference`.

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
gem 'tormenta20'
```

```bash
bundle install
```

**Node.js / TypeScript:**

```bash
npm install tormenta20
```

Requer **Node.js >= 20**.

O pacote é **ESM-only**: `require("tormenta20")` lança `ERR_PACKAGE_PATH_NOT_EXPORTED`, porque o mapa `exports` não tem condição `require`. Use `import` em ESM/TypeScript — ou `await import("tormenta20")` a partir de CommonJS.

## Uso Rápido

**Ruby:**

```ruby
require 'tormenta20'

Tormenta20.magias.arcanas.by_circle("3")
Tormenta20.classes.find('arcanista').mp_per_level  # => 6
Tormenta20.poderes.poderes_concedidos.all
Tormenta20.racas.find('anao').book_reference  # => "T20 - EJA, p. 26"
```

**TypeScript / JavaScript:**

```ts
import { Magia, Classe, Poder, Raca } from 'tormenta20'

Magia.arcanas().all()
Classe.find('arcanista')?.mpPerLevel  // => 6
Poder.poderesConcedidos().all()
Raca.find('anao')?.bookReference()  // => { formatted: "T20 - EJA, p. 26", ... }
```

> **Lacuna de dados:** `classes.spellcasting` é `NULL` nas 14 classes, porque os JSONs em `src/json/classes/` não têm a chave `spellcasting` (as chaves existentes são `id`, `name`, `hit_points`, `mana_points`, `skills`, `proficiencies`, `abilities`, `powers`, `progression`, `page`). Por isso `Classe.conjuradores()` / `Tormenta20.classes.conjuradores` **não retorna nenhuma linha** — é falta de dado na fonte, não bug de código. A correção é acrescentar a chave aos JSONs e re-gerar o banco; `mana_points` não serve de substituto, porque toda classe ganha PM por nível.

## Knowledge Engine (busca)

Sobre a mesma base, sem LLM e sem embeddings: busca lexical (ignora acentos e caixa), consulta por `id` e busca por efeito estruturado. Tudo no namespace `Knowledge`:

```ts
import { Knowledge } from 'tormenta20'

Knowledge.searchKnowledge({ query: 'intimidação', types: ['item', 'poder'], limit: 5 })
Knowledge.getEntity({ id: 'adaga', type: 'arma' })
Knowledge.searchRules({ query: 'intimidação', types: ['pericia'], limit: 5 })
Knowledge.searchEffects({ target: 'Intimidação', operation: 'bonus', minValue: 2 })
```

Cada resultado traz `id`, `type`, `name`, `matchedBy` e `sources` (livro + página). Conjunto vazio vem com `total: 0` e uma `note` em PT-BR — vazio é **dado**, não erro. `searchEffects` separa o que está comprovado nos campos (`structured`) do que é só menção textual (`text_match`), e nunca infere um `+N` que o dado não carrega.

| Subpath | Conteúdo |
|---|---|
| `tormenta20` | models + `Knowledge` |
| `tormenta20/knowledge` | só a API de busca (tipos, adaptadores, `searchKnowledge`, `getEntity`, `searchRules`, `searchEffects`) |
| `tormenta20/mcp` | `createMcpServer()` — exige a peer `@modelcontextprotocol/server` |
| `tormenta20/mcp/tools` | contrato puro (`callTool`, `TOOL_DEFINITIONS`), sem SDK |

Contrato completo, decisões e limitações: [docs/knowledge-query.md](docs/knowledge-query.md).

## Servidor MCP

O pacote traz um servidor [MCP](https://modelcontextprotocol.io) pronto para uso — as ferramentas `search_knowledge`, `get_entity`, `search_effects` e `search_rules` sobre a mesma base SQLite, com livro e página em cada resultado. Nenhuma API key de LLM é necessária.

```bash
# com o pacote instalado no projeto
npm install tormenta20 @modelcontextprotocol/server
npx tormenta20-mcp

# sem instalar nada (o npm baixa os dois num diretório temporário)
npm exec --yes --package=tormenta20 --package=@modelcontextprotocol/server -- tormenta20-mcp
```

O binário `tormenta20-mcp` pertence ao pacote **`tormenta20`**, não a um pacote próprio — por isso `npx -y tormenta20-mcp` isolado não resolve nada na registry.

O SDK do MCP é uma **peer dependency opcional**: `tormenta20` (a biblioteca de dados) instala e funciona sem ele; só o servidor MCP precisa do pacote extra. Configuração de cliente, contrato das ferramentas, formato das respostas e limitações: [docs/mcp.md](docs/mcp.md). Exemplo pronto: [docs/examples/mcp-client-config.json](docs/examples/mcp-client-config.json).

## Servidor REST

Para consumo remoto (outro processo, outra máquina, outra linguagem), o pacote
também traz um servidor HTTP fino — **sem dependência nova** e **sem o SDK do
MCP**: as duas camadas (MCP e REST) delegam ao mesmo contrato interno, então
devolvem exatamente o mesmo payload.

```bash
npm install tormenta20
npx tormenta20-rest --port 3000
curl "http://127.0.0.1:3000/v1/search?q=Intimidação&limit=3"
curl "http://127.0.0.1:3000/v1/entities/arma/adaga"
```

Rotas, semântica de status e limitações: [docs/rest.md](docs/rest.md).

## Modelos


| Model | Descrição | Qtd | Ruby | TypeScript |
|-------|-----------|-----|------|------------|
| `Magia` | Magias arcanas, divinas e universais | 205 | [docs/ruby/magias.md](docs/ruby/magias.md) | [docs/ts/magias.md](docs/ts/magias.md) |
| `Classe` | Classes de personagem | 14 | [docs/ruby/classes.md](docs/ruby/classes.md) | [docs/ts/classes.md](docs/ts/classes.md) |
| `Origem` | Origens de personagem | 35 | [docs/ruby/origens.md](docs/ruby/origens.md) | [docs/ts/origens.md](docs/ts/origens.md) |
| `Divindade` | Deuses do Panteão | 21 | [docs/ruby/divindades.md](docs/ruby/divindades.md) | [docs/ts/divindades.md](docs/ts/divindades.md) |
| `Poder` | Poderes (origem, concedido, tormenta, classe, raça) | 752 | [docs/ruby/poderes.md](docs/ruby/poderes.md) | [docs/ts/poderes.md](docs/ts/poderes.md) |
| `Raca` | Raças jogáveis | 47 | [docs/ruby/racas.md](docs/ruby/racas.md) | [docs/ts/racas.md](docs/ts/racas.md) |
| `Condicao` | Condições de status | 35 | [docs/ruby/condicoes.md](docs/ruby/condicoes.md) | [docs/ts/condicoes.md](docs/ts/condicoes.md) |
| `Pericia` | Perícias e seus usos | 29 | [docs/ruby/pericias.md](docs/ruby/pericias.md) | [docs/ts/pericias.md](docs/ts/pericias.md) |
| `Arma` | Armas | 56 | [docs/ruby/armas.md](docs/ruby/armas.md) | [docs/ts/armas.md](docs/ts/armas.md) |
| `Armadura` | Armaduras | 13 | [docs/ruby/armaduras.md](docs/ruby/armaduras.md) | [docs/ts/armaduras.md](docs/ts/armaduras.md) |
| `Escudo` | Escudos | 3 | [docs/ruby/escudos.md](docs/ruby/escudos.md) | [docs/ts/escudos.md](docs/ts/escudos.md) |
| `Item` | Itens gerais | 165 | [docs/ruby/itens.md](docs/ruby/itens.md) | [docs/ts/itens.md](docs/ts/itens.md) |
| `MaterialEspecial` | Materiais especiais | 28 | [docs/ruby/materiais_especiais.md](docs/ruby/materiais_especiais.md) | [docs/ts/materiais_especiais.md](docs/ts/materiais_especiais.md) |
| `Melhoria` | Melhorias de itens superiores | 37 | [docs/ruby/melhorias.md](docs/ruby/melhorias.md) | [docs/ts/melhorias.md](docs/ts/melhorias.md) |
| `Encantamento` | Encantamentos de armas e armaduras | 53 | [docs/ruby/encantamentos.md](docs/ruby/encantamentos.md) | [docs/ts/encantamentos.md](docs/ts/encantamentos.md) |
| `Pocao` | Poções, óleos e granadas | 38 | [docs/ruby/pocoes.md](docs/ruby/pocoes.md) | [docs/ts/pocoes.md](docs/ts/pocoes.md) |
| `AcessorioMagico` | Acessórios mágicos | 73 | [docs/ruby/acessorios_magicos.md](docs/ruby/acessorios_magicos.md) | [docs/ts/acessorios_magicos.md](docs/ts/acessorios_magicos.md) |
| `Regra` | Regras e dados de referência | 27 | [docs/ruby/regras.md](docs/ruby/regras.md) | [docs/ts/regras.md](docs/ts/regras.md) |
| `Tabela` | Tabelas de referência | 1 | [docs/ruby/tabelas.md](docs/ruby/tabelas.md) | [docs/ts/tabelas.md](docs/ts/tabelas.md) |
| `Livro` | Livros indexados | 2 | [docs/ruby/livros.md](docs/ruby/livros.md) | [docs/ts/livros.md](docs/ts/livros.md) |
| `IndiceRemissivo` | Entradas do índice remissivo | 2085 | [docs/ruby/indice_remissivo.md](docs/ruby/indice_remissivo.md) | [docs/ts/indice_remissivo.md](docs/ts/indice_remissivo.md) |

Contagens medidas no banco gerado (`db/tormenta20.sqlite3`, `select count(*)` por tabela).

## Development

### Pré-requisitos

- Ruby >= 3.0.0
- Node.js >= 20
- Bundler

### Setup

```bash
git clone https://github.com/YggdrasilGeekNetwork/tormenta20.git
cd tormenta20
bundle install
npm install
```

### Construir o Banco de Dados

O arquivo `db/tormenta20.sqlite3` é **gerado** a partir dos JSONs em `src/json/`:

```bash
# Ruby
rake build_db

# Build completo (inclui build_db)
rake build

# TypeScript: gera o banco a partir dos JSONs
npm run seed

# TypeScript: compila dist/ (apenas tsc)
npm run build

# Documentação TypeDoc (separada do build)
npm run docs
```

### Estrutura do Projeto

```
tormenta20/
├── src/
│   ├── json/          # Dados fonte em JSON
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

Bug reports e pull requests são bem-vindos em https://github.com/YggdrasilGeekNetwork/tormenta20.

## License

Disponível como open source sob os termos da [MIT License](https://opensource.org/licenses/MIT).

## Aviso Legal

Tormenta20 é uma marca registrada da Jambô Editora. Esta biblioteca é um projeto de fã não oficial e não é afiliada, endossada ou patrocinada pela Jambô Editora.
