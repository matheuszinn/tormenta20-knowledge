# Release — procedimento, política de versão e o que é publicado

Documento operacional para cortar uma versão da **Biblioteca de Tanna-Toh**
(pacote npm `biblioteca-de-tanna-toh` + gem `biblioteca-de-tanna-toh`). Estado
do registry conferido em 2026-12-26; tamanhos de pacote medidos em 2026-10-28
(commit `464fe92`) e revistos no 2.0.0 onde indicado.

> Este documento descreve o processo, não o produto. O que o produto faz está
> em [`docs/mcp.md`](mcp.md) e no
> [`docs/knowledge-query.md`](knowledge-query.md) (registro de design por
> etapa).

---

## 1. Política de versão

- O `package.json` deste repositório **não** guarda a versão real: ela fica em
  `"version": "0.0.0"` e é substituída no momento da publicação.
- Quem define a versão é o **nome do GitHub Release** (não a tag):
  - `publish-npm.yml`: `VERSION="${RELEASE_NAME#v}"` e exige o formato
    `X.Y.Z` — `npm version` aborta em qualquer outra coisa.
  - `publish-gem.yml`: `GEM_VERSION` → `src/ruby/tormenta20/version.rb`, que
    só remove o prefixo `v` e **não valida** semver. Um nome de release em
    formato de data viraria `20261020.pre.071700` no gem.
- **A convenção de tag deste repositório (`v20261020-071700`) não é
  publicável.** Para publicar, o GitHub Release precisa se chamar `X.Y.Z`
  (ou `vX.Y.Z`) e a tag deve ser a mesma string.

### Próxima versão: **2.0.0**, com nome novo

O nome `tormenta20` pertence ao mantenedor do upstream, que segue publicando a
linha 1.x (estado em 2026-12-26):

```
npm  tormenta20:               … 1.0.0, 1.0.1, 1.0.2   (1.0.2 em 2026-12-10)
gem  tormenta20:               última 1.0.2
npm  biblioteca-de-tanna-toh:  não existe (404)
gem  biblioteca-de-tanna-toh:  não existe (404)
```

- Este projeto publica como **`biblioteca-de-tanna-toh`** no npm e no
  RubyGems, com os comandos `tanna-toh-mcp` e `tanna-toh-rest` (SPEC §16,
  entregável 7). A migração para quem usava `tormenta20` está no CHANGELOG,
  seção 2.0.0, em **Breaking**.
- **`2.0.0`** é a versão: o projeto continua a linha que chegou à `1.0.1` sob o
  nome antigo, e a mudança é **quebrante** — além do nome, os 33 ids de poder
  que eram compartilhados por vários arquivos passaram a ser únicos por poder
  (`devoto` → `devoto_clerigo` / `devoto_druida`, `mordida` →
  `mordida_gnoll` / `mordida_trog`), o que quebra `Poder.find("devoto")` e
  afins. Hoje nenhum id de poder se repete em `src/json/poderes/`.
- Como o nome é novo, não há versão anterior com que colidir: o "skip" dos
  workflows para versão já publicada (abaixo) só passa a importar a partir do
  segundo release.
- O `package.json` continua com `"version": "0.0.0"` — é o CI que substitui no
  momento da publicação.

---

## 2. Checklist de release

Antes de criar o GitHub Release:

- [ ] Os segredos do repositório estão cadastrados (seção 4): `NPM_TOKEN` (ou
      o trusted publishing configurado no npm) e `RUBYGEMS_API_KEY`.
- [ ] A licença permite publicar os dados (decisão do mantenedor). Decidido
      em 2026-12-26: publicar como projeto de fã com aviso legal (seção 7).
      Conferir que `AVISO_LEGAL.md` entra nos dois pacotes.
- [ ] `main` está verde: os jobs de `.github/workflows/main.yml` passaram na
      branch que será publicada.
- [ ] O CHANGELOG tem a seção da versão com as mudanças reais; troque o
      `AAAA-MM-DD` pela data da tag.
- [ ] `npx tsx scripts/validate-etapa2.ts` … `scripts/validate-etapa5.ts`
      passam (as camadas de validação end-to-end contra o banco real).
- [ ] `npx tsx scripts/eval-knowledge.ts` e `npx tsx scripts/eval-nl.ts` saem
      com exit 0 — **e com os casos revisados por humano**: o conjunto de
      avaliação só vira gate de release depois que o maintainer marca
      `reviewed: true` em `eval/cases/knowledge-eval.json`.
- [ ] `npm test` e `bundle exec rake` verdes;
      `npx tsx scripts/check-seeder-parity.ts` sem divergências.
- [ ] O banco local foi regerado (`npm run seed`) e está em modo
      `delete` (`sqlite3 db/tormenta20.sqlite3 "PRAGMA journal_mode;"` →
      `delete`), sem arquivos `-wal`/`-shm` ao lado.
- [ ] `npm pack --dry-run` lista `biblioteca-de-tanna-toh@0.0.0` com `dist/`,
      `db/tormenta20.sqlite3` e `src/schema/tabelas.json`; `gem build
      biblioteca-de-tanna-toh.gemspec` gera `biblioteca-de-tanna-toh-*.gem`.

Ao criar o Release:

- [ ] Nome do release = `X.Y.Z` (semver, opcionalmente com `v`).
- [ ] Tag com a mesma string.

Pós-release:

- [ ] Verificar `npm view biblioteca-de-tanna-toh versions` e
      `gem list -r ^biblioteca-de-tanna-toh$` receberam a versão.
- [ ] Instalar o pacote publicado em um diretório limpo e rodar
      `npx tanna-toh-mcp --help` (com o peer instalado) e um
      `node -e "import('biblioteca-de-tanna-toh')"` para confirmar que a lib
      de dados instala **sem** o SDK do MCP.
- [ ] `gem install biblioteca-de-tanna-toh` e
      `ruby -e 'require "biblioteca-de-tanna-toh"; p Tormenta20.origens.count'`.
- [ ] Depois do primeiro publish no npm, configurar o trusted publishing do
      pacote (seção 4) e, se quiser, revogar o `NPM_TOKEN`.

---

## 3. O que é publicado
### npm — `biblioteca-de-tanna-toh`

`files: ["dist", "db/tormenta20.sqlite3", "src/schema/tabelas.json",
"AVISO_LEGAL.md"]` (mais `README.md`, `LICENSE.txt` e `package.json`,
incluídos automaticamente pelo npm).

Medido em 2026-12-26 (`npm pack --dry-run`, branch `release/2.0.0-nome`):

| item | tamanho |
|---|---|
| tarball | **1,79 MiB** (1,88 MB) |
| descompactado | **6,93 MiB** (224 arquivos) |
| `db/tormenta20.sqlite3` | 6,18 MiB |
| `dist/**` | 219 arquivos, 762 KB |
| `src/schema/tabelas.json` | 14 KB |
| `dist/mcp/cli.js` | 11 KB, modo 0755, com shebang `#!/usr/bin/env node` |

Entry points expostos: `.` (raiz), `./knowledge`, `./mcp`, `./mcp/tools`,
`./rest` e `./package.json`; bins `tanna-toh-mcp` → `./dist/mcp/cli.js` e
`tanna-toh-rest` → `./dist/rest/cli.js`.

Nem o servidor REST nem a camada de tools do MCP exigem o SDK do MCP
instalado — só o bin `tanna-toh-mcp` importa o SDK (e o faz com import
dinâmico, com mensagem clara se o peer opcional faltar).

**Não** são publicados: `src/json/**` (a fonte da verdade dos dados), `db/schema.sql`
e `CHANGELOG.md` (o gem publica o CHANGELOG).

### gem — `biblioteca-de-tanna-toh`

O gemspec é `biblioteca-de-tanna-toh.gemspec` (gem de 1,65 MiB, 86 arquivos,
6,42 MiB descompactado, medido em 2026-12-26). O gem leva `src/ruby/**` (com
`src/ruby/biblioteca-de-tanna-toh.rb`, que só carrega `tormenta20.rb`),
`db/schema.sql`, `docs/ruby/**`, `README.md`, `CHANGELOG.md`, `LICENSE.txt`,
`AVISO_LEGAL.md` e o banco. `require "biblioteca-de-tanna-toh"` e `require "tormenta20"` funcionam;
o módulo continua `Tormenta20`. O gem não tem executável: o CLI de
desenvolvimento `exe/tormenta20` foi removido no 2.0.0 (o banco é gerado por
`bundle exec rake build_db`).

### Dependências

| | pacotes | descompactado |
|---|---|---|
| runtime da lib (`better-sqlite3` + transitivas) | 38 | ~10,6 MiB |
| peer opcional do MCP (`server` + `core` + `zod`) | 3 | ~13,9 MiB |
| instalação do consumidor, **sem** MCP | — | ~12,9 MiB |
| instalação do consumidor, **com** MCP | — | ~26,8 MiB |

O peer é `optional`, então **não** é instalado por quem usa só a biblioteca de
dados. Quem quiser o servidor MCP instala explicitamente:

```bash
npm install biblioteca-de-tanna-toh @modelcontextprotocol/server
```

### Compatibilidade

| | requisito | origem |
|---|---|---|
| Node.js | **>= 20** | `engines` do pacote; o SDK MCP v2 exige 20+; Node 18 está EOL desde abril/2025 |
| Node no CI | 22 (testes), 24 (publicação) | `.github/workflows/` |
| Ruby | **>= 3.2 na prática** | `activerecord 8` e `sqlite3 2.9` exigem 3.2; o gemspec declara `>= 3.0.0` (desalinhado) |
| SQLite | formato 3, libsqlite 3.53.1 | o mesmo arquivo serve o Ruby (`sqlite3` gem) e o Node (`better-sqlite3`) |
| Módulos | **ESM-only** | `exports` só tem `import`/`types`; `require("biblioteca-de-tanna-toh")` lança `ERR_PACKAGE_PATH_NOT_EXPORTED` |

---

## 4. O processo de publicação

`publish-npm.yml` (disparado por `release: published` ou manual):

1. `npm ci` → 2. define a versão a partir do **nome** do release →
3. `npm run seed` (rebuild do banco a partir de `src/json/**`) →
4. `npm run build` → 5. `npm publish --access public --provenance`.

O passo 3–4 roda **duas vezes**, porque `prepublishOnly` é `npm run seed &&
npm run build` — é redundante, mas não é um bug (o segundo build sobrescreve o
primeiro com o mesmo conteúdo).

**Autenticação no npm.** O job tem `id-token: write` (provenance e trusted
publishing) e passa `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`:

- **Primeiro publish:** o trusted publishing só pode ser configurado num pacote
  que já existe no npm, então a 2.0.0 precisa do segredo `NPM_TOKEN` (token
  granular com permissão de publicar, cadastrado em *Settings → Secrets and
  variables → Actions* do repositório `matheuszinn/tormenta20-knowledge`).
- **Depois:** em npmjs.com → pacote → *Settings → Trusted publishing*, cadastre
  o repositório `matheuszinn/tormenta20-knowledge` e o workflow
  `publish-npm.yml`. Com isso o npm usa o OIDC do job e o `NPM_TOKEN` pode ser
  revogado.

`publish-gem.yml`: grava `secrets.RUBYGEMS_API_KEY` em `~/.gem/credentials` →
`bundle exec rake build_db` → `gem build biblioteca-de-tanna-toh.gemspec` →
`gem push biblioteca-de-tanna-toh-*.gem`. A chave precisa do escopo *Push
rubygem*; o primeiro push cria o gem na conta dona da chave.

Os dois workflows tratam versão já publicada como "skip" (`EPUBLISHCONFLICT`
no npm, "Repushing of gem versions is not allowed" no RubyGems): republicar
uma versão existente é um **no-op silencioso**, não um erro.

> **Atenção:** os workflows de publicação **não rodam testes**. A confirmação
> de verde é o `main.yml` na branch de origem — por isso o checklist acima
> inclui os jobs como pré-condição.

O sqlite3 é gitignored e **gerado**; nenhum workflow pode publicar banco
velho — os dois o reconstroem antes de empacotar.

---

## 5. O conjunto de avaliação como gate de release

`eval/cases/knowledge-eval.json` é um artefato versionado (campo `version`)
com 33 casos de referência derivados das fixtures do SPEC §9. Cada caso é
executado pelo **mesmo contrato que um agente usa** (`callTool` do servidor
MCP), e cada um tem:

- `mustInclude` / `mustExclude` — o resultado que precisa (e o que não pode)
  aparecer;
- `exhaustive` — marca os casos cujo conjunto esperado é fechado e completo;
  **só esses produzem número de precisão** (nos demais, o runner reporta os
  "extras" para revisão humana, porque uma lista não-exaustiva não sustenta
  uma precisão);
- `reviewed` — **inicia em `false`**. Um caso só vira gate de release depois
  do aval do maintainer; o runner informa quantos ainda estão pendentes.

Comandos:

```bash
npx tsx scripts/eval-knowledge.ts              # relatório, exit 1 se algo falha
npx tsx scripts/eval-knowledge.ts --json       # relatório legível por máquina
npx tsx scripts/eval-knowledge.ts --only-pending
npx vitest run spec/ts/eval/                   # gate de regressão em CI
```

---

## 6. Critérios de aceite do MVP (SPEC §13)

Estado em 2026-10-28:

| # | Critério | Estado | Prova |
|---|---|---|---|
| 1 | usable sem credenciais de IA | ✅ | `src/ts/knowledge/**` não importa rede; única dep de runtime é `better-sqlite3`; 164 specs rodam offline |
| 2 | o mesmo núcleo na lib e no MCP | ✅ | as 4 tools importam só `Knowledge.*`; só `server.ts`/`cli.ts` tocam no SDK; spec "mesmo núcleo" compara ids, ordem e `total` |
| 3 | IDs estáveis | ✅ | `getEntity` resolve por id; `get_entity` acha `adaga` |
| 4 | referências retornadas, não reconstruídas | ✅ | `sources.ts` mapeia as linhas do índice; `espinhosa` → Ameaças p401 + T20 EJA p171 |
| 5 | acentos e caixa | ✅ | `normalize.ts`; 13 specs; MCP idem |
| 6 | filtros e limites validados | ✅ | `validation.ts`; `limit` negativo → `RangeError`, `> 50` capado |
| 7 | efeitos distinguem estruturado de textual | ✅ | `classification` em `effects.ts`; 62 specs |
| 8 | SQL parametrizado, sem SQL arbitrário | ✅ | a camada de conhecimento não tem SQL — vai pelo modelo; specs de injeção nas 4 APIs |
| 9 | MCP por stdio, sem log em stdout | ✅ | spec com processo filho real: toda linha de stdout é JSON-RPC, log vai para stderr, exit 0 |
| 10 | testes existentes continuam passando | ✅ | `npm test` verde; novos módulos com spec |
| 11 | documentação com setup, config, exemplos, limitações | ✅ | `docs/mcp.md`, `docs/examples/`, README, `docs/knowledge-query.md` |
| 12 | Ameaças integrado (criaturas fora de escopo) | ✅ | 2 livros, 2.085 entradas de índice, 29 raças com `livro_id` |
| 13 | entidades multi-livro com fontes corretas | ✅ | `espinhosa` (Ameaças p401 + T20 p171) e 2 outras |

> O checkbox 11 foi reclassificado de ◐ para ✅ com a correção da navegação do
> site e das referências por modelo.

---

## 7. Licença dos dados

**Decisão do mantenedor (2026-12-26): publicar como projeto de fã, com aviso
legal, aceitando o risco de um pedido de remoção.** O aviso está em
[`AVISO_LEGAL.md`](../AVISO_LEGAL.md), no topo e no fim do README, na
`description` dos dois pacotes, nas `instructions` do servidor MCP e no log de
inicialização dos dois CLIs.

O que pesou:

- **A licença do upstream é MIT e cobre só o código.** O `LICENSE` do projeto
  de origem (e o [`LICENSE.txt`](../LICENSE.txt) daqui) licencia o software; o
  conteúdo de Tormenta20 nunca foi do upstream para relicenciar.
- **A Licença Aberta da Jambô (v1.0, de 24/06/2026) não cobre este uso.** A
  cláusula 2.2.1 exclui aplicativos, sites e mídias dinâmicas; o conteúdo
  liberado é limitado a 30% de uma obra derivada; nomes e descrições do
  cenário ficam reservados. Uma biblioteca com banco consultável e servidores
  MCP/REST cai na exclusão de 2.2.1, então ela não é a base jurídica do
  projeto.
- **Logo, os dados são publicados sem licença.** Todos os direitos seguem com a
  Jambô Editora e os autores; a MIT não se estende a `src/json/**` nem ao banco.

**Plano B**, se a Jambô pedir ou o mantenedor mudar de ideia: um release sem
o texto de regras (as descrições em prosa e `regras/`), mantendo só os dados
mecânicos de itens, poderes, magias etc. Nada foi removido ainda — a decisão
de remover não foi tomada. Um pedido de remoção chega pelas
[issues](https://github.com/matheuszinn/tormenta20-knowledge/issues) e é
atendido.

Fontes:

- Licença Aberta da Jambô Editora: <https://jamboeditora.com.br/licenca-aberta/>
- `LICENSE` do upstream (MIT, "Copyright (c) 2024 LuanGB"):
  <https://github.com/YggdrasilGeekNetwork/tormenta20> (`LICENSE.txt`),
  mantido aqui sem alterações.
