# Encantamentos

Acesso: `Tormenta20.encantamentos`

Encantamentos mágicos aplicáveis a armas ou a armaduras e escudos. Diferente de `Melhoria`, que é para itens superiores. **53 registros** na base (`encantamentos`): 28 de arma e 25 de armadura/escudo.

## Atributos

| Atributo | Tipo | Descrição |
|----------|------|-----------|
| `id` | String | Identificador único |
| `name` | String | Nome do encantamento |
| `description` | String / nil | Descrição completa |
| `categoria` | String | `"arma"` ou `"armadura"` |
| `escudo_only` | Integer | 1 se só se aplica a escudos |
| `conta_como_dois` | Integer | 1 se ocupa dois slots de encantamento |
| `prerequisitos` | Array | IDs de encantamentos exigidos |
| `efeito` | Hash | Efeitos mecânicos estruturados |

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
# => { "arma" => 28, "armadura" => 25 }
```

## Notas

- `categoria` é `"armadura"` tanto para armaduras quanto para escudos; `escudo_only` separa os exclusivos de escudo (2 registros).
- `prerequisitos` é uma lista de `id`s de outros encantamentos (ex.: `guardiao` exige `defensor`), não de objetos.
- `efeito` é JSON livre — as chaves variam por encantamento (`dano_extra`, `descricao_curta`, …).
