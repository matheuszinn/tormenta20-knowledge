# Encantamentos — TypeScript

```ts
import { Encantamento, type EncantamentoCategoria } from 'tormenta20'
```

Encantamentos mágicos aplicáveis a armas ou a armaduras e escudos. Diferente de `Melhoria`, que é para itens superiores. **53 registros** na base (`encantamentos`): 28 de arma e 25 de armadura/escudo.

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único |
| `name` | `string` | Nome do encantamento |
| `description` | `string \| null` | Descrição completa |
| `categoria` | `EncantamentoCategoria` | `"arma"` \| `"armadura"` |
| `escudoOnly` | `boolean` | `true` se só se aplica a escudos |
| `contaComoDois` | `boolean` | `true` se ocupa dois slots de encantamento |
| `prerequisitos` | `unknown[]` | IDs de encantamentos exigidos |
| `efeito` | `Record<string, unknown>` | Efeitos mecânicos estruturados |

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
