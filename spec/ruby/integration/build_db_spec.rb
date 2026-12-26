# frozen_string_literal: true

require_relative "../spec_helper"

# Verificações do banco gerado pelo `bin/build_db` (`rake build_db` roda antes
# do rspec). Elas vieram de specs que testavam transformações do `db/seeds.rb`
# (removido na Etapa B, era código morto) e do `Tormenta20::Seeder` de runtime
# (removido também): aqui o mesmo fato é conferido no dado que a gem entrega.
RSpec.describe "banco gerado pelo bin/build_db" do
  json_base = File.expand_path("../../../src/json", __dir__)

  define_method(:json_base) { json_base }

  def parse(path)
    JSON.parse(File.read(path))
  end

  def row(table, id)
    Tormenta20::Models::Base.connection.select_one("SELECT * FROM #{table} WHERE id = ?", nil, [id]) ||
      raise("#{table}.#{id} não está no banco")
  end

  def json_column(table, id, column)
    JSON.parse(row(table, id)[column])
  end

  before { Tormenta20::Database.ensure_connected }

  describe "livros" do
    it "tem uma linha completa para cada arquivo de livros/" do
      Dir.glob(File.join(json_base, "livros", "*.json")).each do |file|
        data = parse(file)
        expect(row("livros", data["id"])).to include("nome" => data["nome"], "nome_curto" => data["nome_curto"])
      end
    end

    it "grava o livro básico" do
      expect(row("livros", "t20_eja")).to include("nome" => "Tormenta 20 - Edição Jogo do Ano", "nome_curto" => "T20 - EJA")
    end
  end

  describe "pré-requisitos de poderes" do
    let(:requisitos) do
      Tormenta20::Models::Base.connection.select_values("SELECT prerequisites FROM poderes")
                              .flat_map { |json| Array(JSON.parse(json)) }.grep(Hash)
    end

    it "não deixa nenhum tipo listado em aliases" do
      aliases = parse(File.join(json_base, "../schema/prerequisitos.json"))["aliases"]
      expect(requisitos.map { |r| r["type"] } & aliases.keys).to be_empty
    end

    it "transforma a nota de nível de classe em class_lvl" do
      lista = json_column("poderes", "acelerar_sacrario", "prerequisites")
      expect(lista).to include({ "type" => "class_lvl", "sub_type" => "hard", "class" => "frade", "value" => 5 })
      expect(lista.map { |r| r["type"] }).not_to include("character_lvl")
    end
  end

  # Vinha de spec/ruby/rules/seeder_armas_spec.rb (Tormenta20::Seeder#seed_armas).
  describe "armas" do
    let(:files) { Dir.glob(File.join(json_base, "equipamentos/armas", "**", "*.json")) }

    it "importa todas as armas" do
      expect(files).not_to be_empty
      expect(Tormenta20::Models::Arma.count).to eq(files.size)
    end

    it "grava propósito e empunhadura de toda arma como no JSON" do
      files.each do |file|
        data = parse(file)
        expect(row("armas", data["id"])).to include("purpose" => data["proposito"], "grip" => data["empunhadura"])
      end
    end

    it "grava categoria, propósito e empunhadura de armas conhecidas" do
      expect(row("armas", "adaga")).to include("purpose" => "corpo_a_corpo", "grip" => "leve", "category" => "simples")
      expect(row("armas", "arco_longo")).to include("purpose" => "distancia", "grip" => "duas_maos")
    end
  end

  it "pocoes: grava as colunas da poção" do
    expect(row("pocoes", "abençoar_alimentos")).to include("subtipo" => "oleo", "pm_cost" => 1, "categoria" => "menor")
  end

  it "acessorios_magicos: guarda o efeito estruturado" do
    expect(json_column("acessorios_magicos", "amuleto_da_robustez", "efeito")).to eq("bonus_atributo" => { "constituicao" => 2 })
  end

  describe "encantamentos" do
    it "guarda categoria e efeito de um encantamento de arma" do
      expect(row("encantamentos", "ameacadora")["categoria"]).to eq("arma")
      expect(json_column("encantamentos", "ameacadora", "efeito")).to eq("descricao_curta" => "Margem de ameaça duplica")
    end

    it "grava as flags como 0/1" do
      flags = Tormenta20::Models::Base.connection.select_rows(
        "SELECT DISTINCT escudo_only, conta_como_dois, maldicao FROM encantamentos"
      ).flatten.uniq
      expect(flags - [0, 1]).to be_empty
    end
  end

  it "pericias: Fortitude é perícia de resistência, sem treino obrigatório" do
    expect(row("pericias", "fortitude")).to include("atributo" => "CON", "resistance_skill" => 1, "trained_only" => 0)
  end

  it "regras: as chaves livres vão para data" do
    data = json_column("regras", "alcances", "data")
    expect(data).to include("categorias", "regras", "page")
    expect(data["categorias"].first["id"]).to eq("curto")
    expect(data["regras"]["dentro_alcance"]).to eq("sem penalidade")
  end

  describe "poderes" do
    it "habilidades de classe: class_id vem da pasta e o tipo é poder_classe" do
      files = Dir.glob(File.join(json_base, "poderes/habilidades_de_classe", "*", "*.json"))
      expect(files).not_to be_empty
      files.each do |path|
        expect(row("poderes", parse(path)["id"])).to include(
          "class_id" => File.basename(File.dirname(path)), "type" => "poder_classe"
        )
      end
    end

    it "habilidades de classe: requirements vira prerequisites" do
      id = parse(File.join(json_base, "poderes/habilidades_de_classe/arcanista/fluxo_de_mana.json"))["id"]
      expect(json_column("poderes", id, "prerequisites")).to eq([{ "type" => "character_lvl", "sub_type" => "hard", "value" => 10 }])
    end

    it "habilidades de raça: tipo habilidade_de_raca, sem class_id" do
      Dir.glob(File.join(json_base, "poderes/habilidades_de_raca", "**", "*.json")).each do |path|
        expect(row("poderes", parse(path)["id"])).to include("type" => "habilidade_de_raca", "class_id" => nil)
      end
    end

    it "poder de origem é do mesmo livro que a origem que o concede" do
      wrong = Tormenta20::Models::Base.connection.select_values(<<~SQL)
        SELECT p.id FROM poderes p JOIN origens o ON p.origin_id = o.id
        WHERE COALESCE(p.livro_id, 't20_eja') <> COALESCE(o.livro_id, 't20_eja')
      SQL
      expect(wrong).to eq([])
    end

    it "habilidades de raça: guarda os efeitos estruturados" do
      id = parse(File.join(json_base, "poderes/habilidades_de_raca/silfide/asas_de_borboleta.json"))["id"]
      expect(json_column("poderes", id, "effects")).to include("size" => "minúsculo", "hover_movement" => 9)
    end
  end

  it "indice_remissivo: toda entrada com termo e página está no banco, com o livro do nome do arquivo" do
    Dir.glob(File.join(json_base, "indice_remissivo", "*.json")).each do |file|
      livro_id = File.basename(file, ".json")
      parse(file).each do |entry|
        next unless entry["termo"] && entry["pagina"]

        found = Tormenta20::Models::Base.connection.select_value(
          "SELECT COUNT(*) FROM indice_remissivo WHERE livro_id = ? AND termo = ? AND pagina = ?",
          nil, [livro_id, entry["termo"], entry["pagina"].to_i]
        )
        expect(found).to eq(1), "#{livro_id}: #{entry["termo"]} p#{entry["pagina"]}"
      end
    end
  end
end
