# Poções — TypeScript

```ts
import { Pocao } from 'biblioteca-de-tanna-toh'
```

Itens mágicos consumíveis que replicam o efeito de uma magia: poções, óleos e granadas. **38 registros** na base (`pocoes`) — 26 poções, 8 óleos e 4 granadas.

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único |
| `name` | `string` | Nome do item |
| `subtipo` | `string` | `"pocao"` \| `"oleo"` \| `"granada"` |
| `spellId` | `string` | ID da magia replicada |
| `pmCost` | `number` | Custo em PM do efeito replicado |
| `categoria` | `string` | `"menor"` \| `"medio"` \| `"maior"` |
| `preco` | `number` | Preço em tibares (`0` quando ausente) |
| `rollMin` | `number \| null` | Menor rolagem na tabela de tesouro |
| `rollMax` | `number \| null` | Maior rolagem na tabela de tesouro |
| `aprimoramento` | `string \| null` | Identificador do aprimoramento |
| `description` | `string \| null` | Descrição do item |
| `data` | `Record<string, unknown>` | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livroId` | `string` | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Queries

```ts
Pocao.all()
Pocao.pocoes().all()
Pocao.oleos().all()
Pocao.granadas().all()
Pocao.menores().all()
Pocao.medias().all()
Pocao.maiores().all()

// combinando filtros
Pocao.query()
  .where("subtipo = ?", "oleo")
  .where("categoria = ?", "menor")
  .order("name")
  .all()

Pocao.find("arma_magica")
Pocao.count()
```

## Métodos de Instância

```ts
const item = Pocao.find("arma_magica")!

item.subtipo    // => "oleo"
item.spellId    // => "arma_magica"
item.categoria  // => "menor"
item.pmCost     // => 1
item.preco      // Preço em tibares

item.bookReference()
// => { livro: "Tormenta 20 - Edição Jogo do Ano", pagina: 347, formatted: "T20 - EJA, p. 347", … }
```

## Exemplos

```ts
// Tudo que replica uma magia específica
Pocao.all().filter(p => p.spellId === "cura_ferimentos")

// Granada mais barata de cada categoria
Pocao.granadas().all().forEach(g => console.log(`${g.name} — ${g.categoria} — T$ ${g.preco}`))

// Contar por subtipo
Pocao.all().reduce<Record<string, number>>((acc, p) => {
  acc[p.subtipo] = (acc[p.subtipo] ?? 0) + 1
  return acc
}, {})
// => { pocao: 26, oleo: 8, granada: 4 }
```

## Notas

- `spellId` aponta para um `id` de `Magia`, mas **não** há associação automática — resolva com `Magia.find(item.spellId)`.
- O mesmo `id` pode existir em `magias` e em `pocoes` com páginas diferentes; `bookReference()` filtra por tabela para não devolver a página errada (ex.: `arma_magica` é magia e óleo).
