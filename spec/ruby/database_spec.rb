# frozen_string_literal: true

require_relative "spec_helper"
require "open3"
require "tmpdir"

RSpec.describe Tormenta20::Database do
  # Roda num processo à parte: o módulo guarda modo, caminho e conexão, e
  # `require "tormenta20"` já chama `setup`.
  def run_with_missing_db(script, mode: "path")
    Dir.mktmpdir do |dir|
      missing = File.join(dir, "nao_existe.sqlite3")
      env = { "TORMENTA20_DB_MODE" => mode, "TORMENTA20_DB_PATH" => missing }
      lib = File.expand_path("../../src/ruby", __dir__)
      _out, err, status = Open3.capture3(env, RbConfig.ruby, "-I", lib, "-e", script)
      yield err, status, missing
    end
  end

  describe "connection" do
    it "can execute queries" do
      result = Tormenta20::Models::Base.connection.execute("SELECT 1")
      expect(result).not_to be_nil
    end
  end

  describe ".db_path" do
    it "returns the database path" do
      expect(described_class.db_path).to be_a(String)
      expect(described_class.db_path).to end_with("tormenta20.sqlite3")
    end
  end

  describe ".default_db_path" do
    it "returns the default database path" do
      expect(described_class.default_db_path).to be_a(String)
      expect(described_class.default_db_path).to end_with("db/tormenta20.sqlite3")
    end
  end

  describe ".schema_path" do
    it "returns the schema file path" do
      expect(described_class.schema_path).to be_a(String)
      expect(described_class.schema_path).to end_with("db/schema.sql")
    end
  end

  describe "banco ausente" do
    it "levanta DatabaseMissingError com o caminho e o comando de build" do
      run_with_missing_db('require "tormenta20"; Tormenta20.origens.count') do |err, status, missing|
        expect(status).not_to be_success
        expect(err).to include("Tormenta20::DatabaseMissingError")
        expect(err).to include("banco não encontrado em #{missing}; rode `bundle exec rake build_db`")
      end
    end

    it "não cria o arquivo ausente" do
      run_with_missing_db('require "tormenta20" rescue nil') do |_err, _status, missing|
        expect(File).not_to exist(missing)
      end
    end
  end

  describe "modo create_on_build" do
    it "foi removido: levanta ArgumentError que diz o que usar" do
      run_with_missing_db('require "tormenta20"', mode: "create_on_build") do |err, status, missing|
        expect(status).not_to be_success
        expect(err).to include("ArgumentError")
        expect(err).to include('TORMENTA20_DB_MODE="create_on_build" foi removido no 2.0.0')
        expect(err).to include("bundle exec rake build_db")
        expect(File).not_to exist(missing)
      end
    end
  end

  it "não tem mais .reset" do
    expect(described_class).not_to respond_to(:reset)
  end

  describe "database content" do
    it "has all required tables" do
      tables = Tormenta20::Models::Base.connection.tables
      expected_tables = %w[origens poderes divindades classes magias escudos materiais_especiais regras]
      expected_tables.each do |table|
        expect(tables).to include(table), "Expected table '#{table}' to exist"
      end
    end
  end

  describe "data counts" do
    it "has origens loaded" do
      expect(Tormenta20::Models::Origem.count).to be_positive
    end

    it "has poderes loaded" do
      expect(Tormenta20::Models::Poder.count).to be_positive
    end

    it "has divindades loaded" do
      expect(Tormenta20::Models::Divindade.count).to be_positive
    end

    it "has classes loaded" do
      expect(Tormenta20::Models::Classe.count).to be_positive
    end

    it "has magias loaded" do
      expect(Tormenta20::Models::Magia.count).to be_positive
    end

    it "has escudos loaded" do
      expect(Tormenta20::Models::Escudo.count).to be_positive
    end

    it "has materiais_especiais loaded" do
      expect(Tormenta20::Models::MaterialEspecial.count).to be_positive
    end

    it "has regras loaded" do
      expect(Tormenta20::Models::Regra.count).to be_positive
    end
  end
end
