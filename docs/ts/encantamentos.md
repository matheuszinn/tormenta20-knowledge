# Encantamentos — TypeScript

```ts
import { Encantamento, type EncantamentoCategoria } from 'biblioteca-de-tanna-toh'
```

Encantamentos mágicos aplicáveis a armas, armaduras e escudos, esotéricos e acessórios. Diferente de `Melhoria`, que é para itens superiores. **161 registros** na base (`encantamentos`): 65 de arma, 62 de armadura/escudo, 26 de esotérico e 8 de acessório; 32 são maldições.

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único |
| `name` | `string` | Nome do encantamento |
| `description` | `string \| null` | Descrição completa |
| `categoria` | `EncantamentoCategoria` | `"arma"` \| `"armadura"` \| `"esoterico"` \| `"acessorio"` |
| `escudoOnly` | `boolean` | `true` se só se aplica a escudos |
| `contaComoDois` | `boolean` | `true` se ocupa dois slots de encantamento |
| `prerequisitos` | `unknown[]` | IDs de encantamentos exigidos |
| `efeito` | `Record<string, unknown>` | Efeitos mecânicos estruturados |
| `maldicao` | `boolean` | É maldição |
| `aplicaSeA` | string \| null | Tipo de item quando não é arma nem armadura (ex.: `vestuário`) |
| `data` | `Record<string, unknown>` | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livroId` | `string` | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Queries

```ts
Encantamento.all()
Encantamento.armas().all()
Encantamento.armadurasEscudos().all()
Encantamento.escudoOnly().all()

Encantamento.find("flamejante")
Encantamento.count()
```

## Métodos de Instância

```ts
const enc = Encantamento.find("flamejante")!

enc.categoria        // => "arma"
enc.escudoOnly       // => false
enc.contaComoDois    // => false
enc.efeito
// => { dano_extra: "1d6", tipo_dano_extra: "fogo", descricao_curta: "+1d6 de dano de fogo; …" }

enc.bookReference()
// => { livro: "Tormenta 20 - Edição Jogo do Ano", pagina: 341, formatted: "T20 - EJA, p. 341", … }
```

## Exemplos

```ts
// Encantamentos de arma que adicionam dano extra
Encantamento.armas().all()
  .filter(e => e.efeito.dano_extra !== undefined)
  .forEach(e => console.log(`${e.name}: +${e.efeito.dano_extra} (${e.efeito.tipo_dano_extra})`))

// Encantamentos que exigem outro encantamento como pré-requisito
Encantamento.all()
  .filter(e => e.prerequisitos.length > 0)
  .forEach(e => console.log(`${e.name} exige ${e.prerequisitos.join(", ")}`))

// Os que só valem para escudo
Encantamento.escudoOnly().all().forEach(e => console.log(e.name))
```

## Notas

- `categoria` é `"armadura"` tanto para armaduras quanto para escudos; `escudoOnly` separa os exclusivos de escudo (2 registros).
- `prerequisitos` é uma lista de `id`s de outros encantamentos (ex.: `guardiao` exige `defensor`), não de objetos.
- `efeito` é JSON livre — as chaves variam por encantamento (`dano_extra`, `descricao_curta`, …).

## `efeito` e `effects`

São duas colunas, e uma nunca é copiada para a outra:

- `efeito`: objeto com chaves em português, a forma deste projeto.
- `effects`: lista tipada (`[{ "type": "bonus_defesa", "value": 2 }]`), a forma do upstream.

Um registro pode trazer só uma delas. A busca usa `efeito` e recorre a `effects` quando ele está vazio.
