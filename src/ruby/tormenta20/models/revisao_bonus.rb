# frozen_string_literal: true

require "active_record"

module Tormenta20
  module Models
    # Revisão de um bônus para um alvo (perícia ou atributo): diz se o que um
    # registro dá àquele alvo é fixo ou situacional. É metadado, como o
    # índice remissivo. Sem linha, o bônus ainda não foi revisado.
    #
    # @example
    #   Tormenta20.revisao_bonus.for_alvo("enganacao")
    class RevisaoBonus < Base
      self.table_name = "revisao_bonus"
      self.primary_key = %w[alvo tabela registro_id]

      scope :for_alvo, ->(alvo) { where(alvo: alvo).order(:tabela, :registro_id) }

      # +true+ se o bônus só vale em certa condição (a coluna guarda 0/1).
      def situacional
        self[:situacional] == 1
      end

      def to_h
        {
          alvo: alvo,
          tabela: tabela,
          registro_id: registro_id,
          situacional: situacional,
          condicao: condicao
        }
      end
    end
  end
end
