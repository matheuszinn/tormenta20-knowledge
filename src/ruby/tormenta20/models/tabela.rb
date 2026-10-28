# frozen_string_literal: true

require "active_record"
require "json"

module Tormenta20
  module Models
    # Model representing a Tabela (reference table) in Tormenta20.
    #
    # Tables store structured tabular data from T20 sourcebooks —
    # random loot tables, encounter tables, progression charts, etc.
    #
    # @example
    #   t = Tabela.find_by(id: "jogatina_resultados")
    #   t.headers   # => ["Teste", "Ganho"]
    #   t.rows      # => [{ "Teste" => "9 ou menos", "Ganho" => "Nenhum" }, ...]
    #
    # @!attribute [rw] id
    #   @return [String] Unique identifier
    # @!attribute [rw] name
    #   @return [String] Table name
    # @!attribute [rw] description
    #   @return [String, nil] Description of the table's purpose
    # @!attribute [rw] headers
    #   @return [Array<String>] Column header labels
    # @!attribute [rw] rows
    #   @return [Array<Hash>] One hash per row, keyed by the header labels
    #     (e.g. +{ "Teste" => "9 ou menos", "Ganho" => "Nenhum" }+)
    class Tabela < Base
      self.table_name = "tabelas"

      validates :id, presence: true, uniqueness: true
      validates :name, presence: true

      def to_h
        {
          id: id,
          name: name,
          description: description,
          headers: headers || [],
          rows: rows || []
        }.compact
      end
    end
  end
end
