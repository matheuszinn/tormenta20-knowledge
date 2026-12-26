# Livros

Acesso: `Tormenta20.livros`

Registra os livros cujos índices remissivos estão disponíveis na gem. Usado internamente pelo concern `BookReferenceable` para resolver referências de página em todos os modelos.

## Atributos

| Atributo | Tipo | Descrição |
|----------|------|-----------|
| `id` | String | Slug do livro (ex: `"t20_eja"`) |
| `nome` | String | Nome completo (ex: `"Tormenta 20 - Edição Jogo do Ano"`) |
| `nome_curto` | String | Abreviação (ex: `"T20 - EJA"`) |

## Associações

```ruby
livro = Tormenta20.livros.find("t20_eja")

livro.indice_remissivo_entries        # Todas as entradas do índice deste livro
livro.indice_remissivo_entries.count  # => 1802
```

## Exemplos

```ruby
# Listar livros disponíveis
Tormenta20.livros.all.each do |l|
  puts "#{l.id}: #{l.nome} (#{l.nome_curto})"
end

# Acessar entradas do índice de um livro
t20 = Tormenta20.livros.find("t20_eja")
t20.indice_remissivo_entries.para_tabela("classes").each do |e|
  puts "#{e.termo}: p. #{e.pagina}"
end
```

## Livros Disponíveis

| ID | Nome | Abreviação | Entradas |
|----|------|------------|----------|
| `ameacas_de_arton` | Tormenta 20 - Ameaças de Arton | T20 - Ameaças | 292 |
| `atlas_de_arton` | Atlas de Arton | T20 - Atlas | 0 |
| `deuses_de_arton` | Deuses de Arton | T20 - Deuses | 0 |
| `herois_de_arton` | Heróis de Arton | T20 - Heróis | 0 |
| `t20_eja` | Tormenta 20 - Edição Jogo do Ano | T20 - EJA | 1802 |

Total: 5 livros e 2094 entradas no `indice_remissivo`.

Heróis, Deuses e Atlas ainda não têm índice remissivo: `book_reference` é vazio nesses registros, e o livro vem de `livro_id`.
