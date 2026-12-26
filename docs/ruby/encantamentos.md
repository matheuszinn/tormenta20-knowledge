# Encantamentos

Acesso: `Tormenta20.encantamentos`

Encantamentos mágicos aplicáveis a armas, armaduras e escudos, esotéricos e acessórios. Diferente de `Melhoria`, que é para itens superiores. **161 registros** na base (`encantamentos`): 65 de arma, 62 de armadura/escudo, 26 de esotérico e 8 de acessório; 32 são maldições.

## Atributos

| Atributo | Tipo | Descrição |
|----------|------|-----------|
| `id` | String | Identificador único |
| `name` | String | Nome do encantamento |
| `description` | String / nil | Descrição completa |
| `categoria` | String | `"arma"`, `"armadura"`, `"esoterico"` ou `"acessorio"` |
| `escudo_only` | Integer | 1 se só se aplica a escudos |
| `conta_como_dois` | Integer | 1 se ocupa dois slots de encantamento |
| `prerequisitos` | Array | IDs de encantamentos exigidos |
| `efeito` | Hash | Efeitos mecânicos estruturados |
| `maldicao` | Integer | É maldição |
| `aplica_se_a` | String | Tipo de item quando não é arma nem armadura (ex.: `vestuário`) |
| `data` | Hash | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livro_id` | String | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Scopes (Filtros)

```ruby
Tormenta20.encantamentos.armas               # Encantamentos de arma
Tormenta20.encantamentos.armaduras_escudos   # Armaduras e escudos
Tormenta20.encantamentos.escudo_only         # Só escudos
```

Combinando filtros:

```ruby
# Encantamentos de armadura que também valem para escudo
Tormenta20.encantamentos.armaduras_escudos.where(escudo_only: false)
```

## Métodos de Instância

```ruby
enc = Tormenta20.encantamentos.find("flamejante")

enc.categoria        # => "arma"
enc.escudo_only      # => 0
enc.conta_como_dois  # => 0
enc.prerequisitos    # => []
enc.efeito           # => { "dano_extra" => "1d6", "tipo_dano_extra" => "fogo", … }

enc.book_reference   # => "T20 - EJA, p. 341"   (nil se não indexado)
enc.page             # => 341

enc.to_h             # Hash completo (escudo_only/conta_como_dois como booleanos)
```

## Exemplos

```ruby
# Encantamentos de arma que adicionam dano extra
Tormenta20.encantamentos.armas.each do |e|
  next unless e.efeito["dano_extra"]

  puts "#{e.name}: +#{e.efeito['dano_extra']} (#{e.efeito['tipo_dano_extra']})"
end

# Encantamentos que exigem outro encantamento como pré-requisito
Tormenta20.encantamentos.all.reject { |e| e.prerequisitos.empty? }.each do |e|
  puts "#{e.name} exige #{e.prerequisitos.join(', ')}"
end

# Contar por categoria
Tormenta20.encantamentos.group(:categoria).count
# => { "acessorio" => 8, "arma" => 65, "armadura" => 62, "esoterico" => 26 }
```

## Notas

- `categoria` é `"armadura"` tanto para armaduras quanto para escudos; `escudo_only` separa os exclusivos de escudo (2 registros).
- `prerequisitos` é uma lista de `id`s de outros encantamentos (ex.: `guardiao` exige `defensor`), não de objetos.
- `efeito` é JSON livre — as chaves variam por encantamento (`dano_extra`, `descricao_curta`, …).

## `efeito` e `effects`

São duas colunas, e uma nunca é copiada para a outra:

- `efeito`: objeto com chaves em português, a forma deste projeto.
- `effects`: lista tipada (`[{ "type": "bonus_defesa", "value": 2 }]`), a forma do upstream.

Um registro pode trazer só uma delas. A busca usa `efeito` e recorre a `effects` quando ele está vazio.
