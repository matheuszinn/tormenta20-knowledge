# Melhorias — TypeScript

Melhorias de itens superiores.

```ts
import { Melhoria } from 'biblioteca-de-tanna-toh'
```

## Propriedades

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único |
| `name` | `string` | Nome |
| `description` | `string \| null` | Descrição |
| `applicableTo` | `unknown[]` | Tipos de item aplicáveis |
| `price` | `number` | Preço (0 quando ausente) |
| `efeito` | `Record<string, unknown>` | Efeitos em objeto (forma deste projeto) |
| `effects` | `unknown[]` | Efeitos mecânicos |
| `prerequisites` | string[] | Melhorias exigidas antes desta (ids, ou um texto) |
| `incompatibleWith` | string[] | Melhorias que não podem estar no mesmo item |
| `restriction` | object \| null | Restrição de item (ex.: `{ tipo: "armadura_pesada" }`) |
| `data` | `Record<string, unknown>` | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livroId` | `string` | Livro de origem (`t20_eja`, `herois_de_arton`, …) |

## Queries

| Método estático | Descrição |
|-----------------|-----------|
| `all()` | Todos os registros |
| `find(id)` | Registro pelo id, ou `null` |
| `first() / last()` | Primeiro / último registro |
| `count()` | Total de registros |
| `query()` | `Query` encadeável (`where`, `order`, `limit`, `all`, `first`, `count`, `exists`) |

Para filtrar por livro: `Melhoria.query().where("livro_id = ?", "herois_de_arton")`.

## Métodos de instância

| Método | Descrição |
|--------|-----------|
| `toH()` | Objeto simples com os campos (snake_case) |

## Exemplos

```ts
Melhoria.find("inscrito")?.applicableTo
Melhoria.all().filter((m) => m.applicableTo.includes("arma"))
```

## `efeito` e `effects`

São duas colunas, e uma nunca é copiada para a outra:

- `efeito`: objeto com chaves em português, a forma deste projeto.
- `effects`: lista tipada (`[{ "type": "bonus_defesa", "value": 2 }]`), a forma do upstream.

Um registro pode trazer só uma delas. A busca usa `efeito` e recorre a `effects` quando ele está vazio.
