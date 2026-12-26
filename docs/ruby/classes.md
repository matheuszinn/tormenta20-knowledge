# Classes

Acesso: `Tormenta20.classes`

## Atributos

| Atributo | Tipo | Descricao |
|----------|------|-----------|
| `id` | String | Identificador unico |
| `name` | String | Nome da classe |
| `hit_points` | Hash | Pontos de vida (initial, per_level) |
| `mana_points` | Hash | Pontos de mana (per_level) |
| `skills` | Hash | Pericias (mandatory, choose_amount, choose_from) |
| `proficiencies` | Hash | Proficiencias (weapons, armors, shields) |
| `abilities` | Array | Habilidades da classe |
| `powers` | Array | Poderes disponiveis |
| `progression` | Hash | Progressao por nivel |
| `spellcasting` | Hash | Informacoes de conjuracao (se aplicavel) |
| `data` | Hash | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livro_id` | String | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Scopes (Filtros)

```ruby
# Classes que podem conjurar magias
# (hoje vazio — `spellcasting` é NULL nas 16 classes; ver a nota de lacuna)
Tormenta20.classes.conjuradores
```

## Metodos de Instancia

### Pontos de Vida e Mana

```ruby
classe = Tormenta20.classes.find("guerreiro")

classe.initial_hp      # PV inicial (ex: 20)
classe.hp_per_level    # PV por nivel (ex: 5)
classe.mp_per_level    # PM por nivel (ex: 3)
```

### Pericias

```ruby
classe.mandatory_skills     # Perícias obrigatórias (ou grupos "escolha uma")
# => [{ "choose_one" => [{ "name" => "Luta", "attribute" => "For" },
#                        { "name" => "Pontaria", "attribute" => "Des" }] },
#     { "name" => "Fortitude", "attribute" => "Con" }]

classe.choose_skills_amount # Quantidade de perícias a escolher
# => 2

classe.available_skills     # Perícias disponíveis para escolha
# => [{ "name" => "Adestramento", "attribute" => "Car" },
#     { "name" => "Atletismo", "attribute" => "For" }, ...]
```

### Proficiencias

```ruby
classe.weapon_proficiencies  # Proficiencias em armas
# => ["marciais"]

classe.armor_proficiencies   # Proficiencias em armaduras
# => ["pesadas"]

classe.shield_proficiency?   # Proficiencia em escudos
# => true
```

### Conjuracao

```ruby
classe.conjurador?  # Verifica se a classe conjura magias
# => false (para Guerreiro)
# => true (para Arcanista)
```

### Conversao

```ruby
classe.to_h  # Converte para Hash completo
```

## Exemplos

```ruby
# Listar todas as classes
Tormenta20.classes.all.each do |c|
  puts "#{c.name}: #{c.initial_hp} PV inicial, +#{c.hp_per_level}/nivel"
end

# Classes conjuradoras
# (hoje vazio — `spellcasting` é NULL nas 16 classes; ver a nota de lacuna)
Tormenta20.classes.conjuradores.each do |c|
  puts "#{c.name} - PM/nivel: #{c.mp_per_level}"
end

# Buscar classe especifica
arcanista = Tormenta20.classes.find("arcanista")
puts arcanista.name                  # => "Arcanista"
puts arcanista.conjurador?           # => true
puts arcanista.available_skills      # Lista de pericias

# Classes com mais PV inicial
Tormenta20.classes.all.sort_by { |c| -c.initial_hp }.each do |c|
  puts "#{c.name}: #{c.initial_hp} PV"
end

# Classes com proficiencia em armaduras pesadas
Tormenta20.classes.select { |c| c.armor_proficiencies.include?("pesadas") }
```
