# frozen_string_literal: true

require "active_record"

module Tormenta20
  module Models
    # A Munição (ammunition pack) in Tormenta20.
    #
    # Each record is a pack (e.g. 20 arrows) with its price and the weapons that
    # fire it. A weapon points back to its ammunition through +Arma#ammunition+.
    #
    # @example
    #   Tormenta20.municoes.find("flechas")
    #   Tormenta20.municoes.para_arma("arco_longo")
    #
    # @!attribute [rw] preco
    #   @return [Float, nil] Price of the pack in tibares
    # @!attribute [rw] quantidade
    #   @return [Integer, nil] Units per pack
    # @!attribute [rw] espacos
    #   @return [Float, nil] Weight in spaces
    # @!attribute [rw] armas_compativeis
    #   @return [Array<String>] Ids of the weapons that use this ammunition
    # @!attribute [rw] especial
    #   @return [Hash] Special rules, such as the reload action
    class Municao < Base
      self.table_name = "municoes"

      validates :id, presence: true, uniqueness: true
      validates :name, presence: true

      scope :para_arma, lambda { |arma_id|
        where("EXISTS (SELECT 1 FROM json_each(armas_compativeis) WHERE value = ?)", arma_id)
      }

      def to_h
        {
          id: id,
          name: name,
          preco: preco,
          quantidade: quantidade,
          espacos: espacos,
          armas_compativeis: armas_compativeis || [],
          especial: especial || {},
          description: description,
          data: data
        }.compact
      end
    end
  end
end
