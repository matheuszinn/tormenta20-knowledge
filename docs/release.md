# Release — procedimento, política de versão e o que é publicado

Documento operacional para cortar uma versão do **Tormenta20** (pacote npm
`tormenta20` + gem `tormenta20`). Números medidos em 2026-10-28, commit
`464fe92` (main).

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

### Próxima versão: **2.0.0**

**Atenção — o registry já tem versões publicadas.** Estado real em 2026-10-29:

```
npm:       0.2.23, 0.2.24, 0.3.0, 1.0.0, 1.0.1   (última: 2026-10-20)
rubygems:  24 versões, última 1.0.1
```

- **`1.0.0` já existe e não pode ser republicado.** O `publish-npm.yml`
  trata `EPUBLISHCONFLICT` como "skip" e o `publish-gem.yml` ignora "Repushing
  of gem versions is not allowed" — cortar "1.0.0" seria um **no-op
  silencioso**: o workflow "passaria" e o registry não mudaria. Despublicar o
  `1.0.1` também não é opção (o npm só permite unpublish em até 72h; ele tem 9
  dias).
- **`2.0.0`** é a versão correta: é maior que a última publicada, e a mudança
  é **quebrante** — os ids de 33 poderes duplicados passam a ser únicos por
  poder (`devoto` → `devoto_clerigo` / `devoto_druida`, `mordida` →
  `mordida_gnoll` / `mordida_trog`), o que quebra `Poder.find("devoto")` e
  afins.
- O `1.0.0`/`1.0.1` publicado veio de `de94594`, que **não é ancestral do
  `main` atual** (merge-base `ec28f3b`, 2026-06-05): o que está no registry
  **não tem** Knowledge Engine, servidor MCP, bin, `exports` novos nem
  `engines`. O `2.0.0` é, na prática, o primeiro release deste produto.
- O `package.json` continua com `"version": "0.0.0"` — é o CI que substitui no
  momento da publicação.

---

## 2. Checklist de release

Antes de criar o GitHub Release:

- [ ] `main` está verde: os três jobs de `.github/workflows/main.yml`
      (`test-ruby`, `jsonlint`, `test-ts`) passaram na branch que será publicada.
- [ ] O CHANGELOG tem a seção da versão com data e as mudanças reais.
- [ ] `npx tsx scripts/validate-etapa2.ts` … `scripts/validate-etapa5.ts`
      passam (as 5 camadas de validação end-to-end contra o banco real).
- [ ] `npx tsx scripts/eval-knowledge.ts` sai com exit 0 — **e com os casos
      revisados por humano**: o conjunto de avaliação só vira gate de release
      depois que o maintainer marca `reviewed: true` em
      `eval/cases/knowledge-eval.json`.
- [ ] `npm test` e `bundle exec rake` verdes.
- [ ] O banco local foi regerado (`npm run seed`) e está em modo
      `delete` (`sqlite3 db/tormenta20.sqlite3 "PRAGMA journal_mode;"` →
      `delete`), sem arquivos `-wal`/`-shm` ao lado.

Ao criar o Release:

- [ ] Nome do release = `X.Y.Z` (semver, opcionalmente com `v`).
- [ ] Tag com a mesma string.
- [ ] Anotar a data no CHANGELOG.

Pós-release:

- [ ] Verificar `npm view tormenta20 versions` e `gem list -r tormenta20`
      receberam a versão.
- [ ] Instalar o pacote publicado em um diretório limpo e rodar
      `npx tormenta20-mcp --help` (com o peer instalado) e um
      `node -e "import('tormenta20')"` para confirmar que a lib de dados
      instala **sem** o SDK do MCP.

---

## 3. O que é publicado
### npm — `tormenta20`

`files: ["dist", "db/tormenta20.sqlite3"]` (mais `README.md`, `LICENSE.txt` e
`package.json`, incluídos automaticamente pelo npm).

| item | tamanho |
|---|---|
| tarball | **0,59 MiB** (622 KB) |
| descompactado | **2,30 MiB** (151 arquivos) |
| `db/tormenta20.sqlite3` | 1,91 MiB |
| `dist/**` | 147 arquivos, 389 KB |
| `dist/mcp/cli.js` | 11 KB, modo 0755, com shebang `#!/usr/bin/env node` |

Entry points expostos: `.` (raiz), `./knowledge`, `./mcp`, `./mcp/tools`,
`./rest` e `./package.json`; bins `tormenta20-mcp` → `./dist/mcp/cli.js` e
`tormenta20-rest` → `./dist/rest/cli.js`.

Nem o servidor REST nem a camada de tools do MCP exigem o SDK do MCP
instalado — só o bin `tormenta20-mcp` importa o SDK (e o faz com import
dinâmico, com mensagem clara se o peer opcional faltar).

**Não** são publicados: `src/json/**` (a fonte da verdade dos dados), `db/schema.sql`
e `CHANGELOG.md` (o gem publica o CHANGELOG).

### gem — `tormenta20`

50 arquivos, 2,05 MiB descompactado. `spec.files` **não** inclui `exe/**`, logo
`spec.executables` fica vazio e o executável `tormenta20` **não vai no gem** —
pre-existing, fora do escopo do Knowledge Engine.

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
npm install tormenta20 @modelcontextprotocol/server
```

### Compatibilidade

| | requisito | origem |
|---|---|---|
| Node.js | **>= 20** | `engines` do pacote; o SDK MCP v2 exige 20+; Node 18 está EOL desde abril/2025 |
| Node no CI | 22 (testes), 24 (publicação) | `.github/workflows/` |
| Ruby | **>= 3.2 na prática** | `activerecord 8` e `sqlite3 2.9` exigem 3.2; o gemspec declara `>= 3.0.0` (desalinhado) |
| SQLite | formato 3, libsqlite 3.53.1 | o mesmo arquivo serve o Ruby (`sqlite3` gem) e o Node (`better-sqlite3`) |
| Módulos | **ESM-only** | `exports` só tem `import`/`types`; `require("tormenta20")` lança `ERR_PACKAGE_PATH_NOT_EXPORTED` |

---

## 4. O processo de publicação

`publish-npm.yml` (disparado por `release: published` ou manual):

1. `npm ci` → 2. define a versão a partir do **nome** do release →
3. `npm run seed` (rebuild do banco a partir de `src/json/**`) →
4. `npm run build` → 5. `npm publish --access public --provenance`.

O passo 3–4 roda **duas vezes**, porque `prepublishOnly` é `npm run seed &&
npm run build` — é redundante, mas não é um bug (o segundo build sobrescreve o
primeiro com o mesmo conteúdo).

> **Atenção:** o workflow de publicação **não roda testes**. A confirmação de
> verde é o `main.yml` na branch de origem — por isso o checklist acima inclui
> os três jobs como pré-condição.

`publish-gem.yml`: `bundle exec rake build_db` → `gem build` → `gem push`.

O sqlite3 é gitignored e **gerado**; nenhum workflow pode publicar banco
velho — os dois o reconstroem antes de empacotar.

---

## 5. O conjunto de avaliação como gate de release

`eval/cases/knowledge-eval.json` é um artefato versionado (campo `version`)
com 22 casos de referência derivados das fixtures do SPEC §9. Cada caso é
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
