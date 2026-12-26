# Perícias

Acesso: `Tormenta20.pericias`

Perícias do sistema: atributo governante, exigência de treinamento, penalidade de armadura e usos descritos. **29 registros** na base (`pericias`).

## Atributos

| Atributo | Tipo | Descrição |
|----------|------|-----------|
| `id` | String | Identificador único (ex: `"diplomacia"`) |
| `name` | String | Nome da perícia |
| `atributo` | String | Atributo governante (ver `ATRIBUTOS`) |
| `trained_only` | Integer | 1 se só pode ser usada treinada |
| `armor_penalty` | Integer | 1 se sofre penalidade de armadura |
| `resistance_skill` | Integer | 1 se é usada como teste de resistência |
| `description` | String / nil | Descrição da perícia |
| `uses` | Array | Usos, cada um com `name`, `cd`, `trained_only` e `description` |
| `data` | Hash | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livro_id` | String | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Atributos Válidos

```ruby
Tormenta20::Models::Pericia::ATRIBUTOS
# => ["FOR", "DES", "CON", "INT", "SAB", "CAR"]
```

## Scopes (Filtros)

```ruby
Tormenta20.pericias.by_atributo("CAR")   # Perícias de Carisma
Tormenta20.pericias.trained_only         # Exigem treinamento
Tormenta20.pericias.with_armor_penalty   # Sofrem penalidade de armadura
Tormenta20.pericias.resistance_skills    # Usadas como resistência
```

Combinando filtros:

```ruby
Tormenta20.pericias.by_atributo("DES").trained_only
Tormenta20.pericias.by_atributo("FOR").with_armor_penalty
```

## Métodos de Instância

```ruby
pericia = Tormenta20.pericias.find("diplomacia")

pericia.atributo          # => "CAR"
pericia.uses              # => [{ "name" => "Barganha", "cd" => nil, "trained_only" => false, "description" => "…" }, …]
pericia.description       # Texto completo

pericia.book_reference    # => "T20 - EJA, p. 124"   (nil se não indexado)
pericia.page              # => 124
pericia.book              # => "T20 - EJA"

pericia.to_h              # Hash completo (trained_only/armor_penalty/resistance_skill como booleanos)
```

## Exemplos

```ruby
# Perícias de Carisma
Tormenta20.pericias.by_atributo("CAR").each do |p|
  puts p.name
end

# Quais perícias um personagem sem treinamento não pode usar
Tormenta20.pericias.trained_only.each { |p| puts p.name }

# Usos de uma perícia
Tormenta20.pericias.find("ladinagem").uses.each do |uso|
  puts "#{uso['name']}: CD #{uso['cd'] || 'oposta'}"
end

# Contar perícias por atributo
Tormenta20.pericias.group(:atributo).count
# => { "CAR" => 6, "CON" => 1, "DES" => 8, "FOR" => 2, "INT" => 6, "SAB" => 6 }
```

## Notas

- `uses` é uma lista de objetos, não de strings — cada uso tem `name`, `cd` (pode ser `nil`), `trained_only` e `description`.
- Os scopes operam nas colunas `INTEGER` (0/1); `to_h` devolve booleanos.
