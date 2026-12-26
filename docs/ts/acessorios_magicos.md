# Acessórios Mágicos — TypeScript

```ts
import { AcessorioMagico } from 'biblioteca-de-tanna-toh'
```

Anéis, amuletos, capas e outros acessórios mágicos com efeitos passivos ou ativos. **137 registros** na base (`acessorios_magicos`): 44 menores, 54 médios e 39 maiores.

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único |
| `name` | `string` | Nome do acessório |
| `categoria` | `string` | Categoria de poder: `"menor"` \| `"medio"` \| `"maior"` |
| `preco` | `number` | Preço em tibares (`0` quando ausente) |
| `rollMin` | `number \| null` | Menor rolagem na tabela de tesouro |
| `rollMax` | `number \| null` | Maior rolagem na tabela de tesouro |
| `description` | `string \| null` | Descrição do item |
| `efeito` | `Record<string, unknown>` | Efeitos mecânicos estruturados |
| `data` | `Record<string, unknown>` | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livroId` | `string` | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Queries

```ts
AcessorioMagico.all()
AcessorioMagico.menores().all()
AcessorioMagico.medios().all()
AcessorioMagico.maiores().all()


AcessorioMagico.find("anel_da_protecao")
AcessorioMagico.count()
```

## Métodos de Instância

```ts
const anel = AcessorioMagico.find("anel_da_protecao")!

anel.categoria  // => "menor"
anel.preco      // => 9000
anel.efeito     // => { bonus_defesa: 2 }

anel.bookReference()
// => { livro: "Tormenta 20 - Edição Jogo do Ano", pagina: 348, formatted: "T20 - EJA, p. 348", … }
```

## Exemplos

```ts
// Acessórios que dão bônus de defesa
AcessorioMagico.all()
  .filter(a => a.efeito.bonus_defesa !== undefined)
  .forEach(a => console.log(`${a.name}: +${a.efeito.bonus_defesa}`))

// Mais caros de cada categoria
AcessorioMagico.maiores().all()
  .sort((a, b) => b.preco - a.preco)
  .slice(0, 5)
  .forEach(a => console.log(`${a.name} — T$ ${a.preco}`))
```

## Notas

- `categoria` é a **faixa de poder** do acessório (menor/médio/maior), não o tipo físico do objeto. O tipo (anel, amuleto, capa) não é uma coluna — está no nome.
- `efeito` é JSON livre por item (`{ "bonus_defesa": 2 }`, `{ "bonus_atributo": { "constituicao": 2 } }`) — não há schema fixo.

## `efeito` e `effects`

São duas colunas, e uma nunca é copiada para a outra:

- `efeito`: objeto com chaves em português, a forma deste projeto.
- `effects`: lista tipada (`[{ "type": "bonus_defesa", "value": 2 }]`), a forma do upstream.

Um registro pode trazer só uma delas. A busca usa `efeito` e recorre a `effects` quando ele está vazio.
