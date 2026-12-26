# frozen_string_literal: true

require_relative "../spec_helper"

RSpec.describe Tormenta20::Models::RevisaoBonus do
  it "for_alvo devolve as revisões do alvo, com situacional booleano" do
    expect(Tormenta20.revisao_bonus.for_alvo("enganacao").map(&:to_h)).to include(
      { alvo: "enganacao", tabela: "magias", registro_id: "disfarce_ilusorio", situacional: true, condicao: "para disfarce" }
    )
  end

  it "for_alvo de um alvo sem revisão é vazio" do
    expect(described_class.for_alvo("alvo_inexistente")).to be_empty
  end

  it "é somente leitura" do
    expect(described_class.for_alvo("enganacao").first).to be_readonly
  end
end
