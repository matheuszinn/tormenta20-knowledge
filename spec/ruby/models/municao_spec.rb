# frozen_string_literal: true

require_relative "../spec_helper"

RSpec.describe Tormenta20::Models::Municao do
  describe "table" do
    it "uses the municoes table" do
      expect(described_class.table_name).to eq("municoes")
    end
  end

  describe "data integrity" do
    it "loads the nine ammunition packs" do
      expect(described_class.count).to eq(9)
    end

    it "reads the pack of arrows" do
      flechas = described_class.find("flechas")
      expect(flechas.quantidade).to eq(20)
      expect(flechas.armas_compativeis).to include("arco_longo")
      expect(flechas.especial).to eq("recarregar" => "acao_livre")
    end
  end

  describe ".para_arma" do
    it "finds the ammunition a weapon fires" do
      expect(described_class.para_arma("arco_longo").pluck(:id)).to include("flechas")
    end
  end

  describe "#to_h" do
    it "includes the pack fields" do
      expect(described_class.find("flechas").to_h).to include(id: "flechas", preco: 1, quantidade: 20)
    end
  end
end
