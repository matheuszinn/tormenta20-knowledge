# Munições — TypeScript

Pacotes de munição (flechas, virotes, balas…). Cada registro é um pacote, com o preço, a quantidade e as armas que o disparam. A arma aponta de volta pela coluna `ammunition` (`Arma#ammunition`).

```ts
import { Municao } from 'biblioteca-de-tanna-toh'
```

## Propriedades

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único |
| `name` | `string` | Nome |
| `preco` | `number \| null` | Preço do pacote em T$ |
| `quantidade` | `number \| null` | Unidades por pacote |
| `espacos` | `number \| null` | Espaços |
| `armasCompativeis` | `string[]` | Ids em `armas` |
| `especial` | `Record<string, unknown>` | Regras especiais (ex.: `{ recarregar: "acao_livre" }`) |
| `description` | `string \| null` | Descrição |
| `data` | `Record<string, unknown>` | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livroId` | `string` | Livro de origem (`t20_eja`, `herois_de_arton`, …) |

## Queries

| Método estático | Descrição |
|-----------------|-----------|
| `all()` | Todos os registros |
| `find(id)` | Registro pelo id, ou `null` |
| `first() / last()` | Primeiro / último registro |
| `count()` | Total de registros |
| `paraArma(armaId)` | Munições que a arma dispara |
| `query()` | `Query` encadeável (`where`, `order`, `limit`, `all`, `first`, `count`, `exists`) |

## Métodos de instância

| Método | Descrição |
|--------|-----------|
| `bookReference()` | `{ livro, pagina, formatted }` ou `null` |
| `toH()` | Objeto simples com os campos (snake_case) |

## Exemplos

```ts
Municao.paraArma("arco_longo").all().map((m) => m.id)  // ["flechas", "flechas_assobiadoras", "flechas_de_caca", "flechas_pesadas"]
Municao.find(Arma.find("besta_leve")!.ammunition!)?.quantidade  // 20
```
