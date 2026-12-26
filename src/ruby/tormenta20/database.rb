# frozen_string_literal: true

require "active_record"
require "sqlite3"

module Tormenta20
  # Raised when the SQLite file is not where the gem expects it. The database is
  # built from `src/json/**` by `bin/build_db` (`bundle exec rake build_db`) and
  # shipped with the gem; it is never built at runtime.
  class DatabaseMissingError < StandardError
    # @param path [String] where the database was looked for
    def initialize(path)
      super("banco não encontrado em #{path}; rode `bundle exec rake build_db`")
    end
  end

  # Database connection and setup management for Tormenta20.
  #
  # Configuration via environment variables:
  # - TORMENTA20_DB_MODE: "built_in" (default), "create_on_build", or "path"
  # - TORMENTA20_DB_PATH: Custom path (required when mode is "path")
  #
  # The database is never created at runtime: when the file is missing every mode
  # raises {Tormenta20::DatabaseMissingError}. `create_on_build` is still accepted
  # and behaves like `built_in` (default path); build the file with
  # `bundle exec rake build_db`.
  #
  # @example Using built-in database (default)
  #   # No configuration needed, uses pre-built database from gem
  #   require 'tormenta20'
  #
  # @example Using custom path
  #   # TORMENTA20_DB_MODE=path
  #   # TORMENTA20_DB_PATH=/my/custom/path.sqlite3
  module Database
    # Valid database modes
    MODES = %w[built_in create_on_build path].freeze

    class << self
      # @return [String] Current database mode
      def mode
        @mode ||= ENV.fetch("TORMENTA20_DB_MODE", "built_in")
      end

      # @return [String] Path to the SQLite database file
      def db_path
        @db_path ||= resolve_db_path
      end

      # Initialize and configure the database connection.
      #
      # @return [void]
      # @raise [DatabaseMissingError] when the SQLite file does not exist
      def setup
        validate_mode!
        raise DatabaseMissingError, db_path unless File.exist?(db_path)

        @setup_done = true
        connect_to_database
      end

      # Ensure database is connected, setting up if needed.
      #
      # @return [void]
      def ensure_connected
        setup unless @setup_done
      end

      # Check if database connection is active.
      #
      # @return [Boolean] true if connected, false otherwise
      def connected?
        @connected == true && Models::Base.connected?
      rescue StandardError
        false
      end

      # Disconnect from the database.
      #
      # @return [void]
      def disconnect
        Models::Base.remove_connection if connected?
        @connected = false
      end

      # The database used to be dropped and rebuilt here by a runtime seeder.
      # It is now built only by `bin/build_db`, so this refuses instead of
      # deleting a file it cannot recreate.
      #
      # @raise [NotImplementedError] always
      def reset
        raise NotImplementedError,
              "o banco não é recriado em runtime; rode `bundle exec rake build_db` (#{db_path})"
      end

      # Get the default database file path.
      #
      # @return [String] Absolute path to the default database file
      def default_db_path
        File.expand_path("../../../db/tormenta20.sqlite3", __dir__)
      end

      # Get the schema SQL file path.
      #
      # @return [String] Absolute path to the schema.sql file
      def schema_path
        File.expand_path("../../../db/schema.sql", __dir__)
      end

      private

      def resolve_db_path
        case mode
        when "path"
          ENV.fetch("TORMENTA20_DB_PATH") do
            raise ArgumentError, "TORMENTA20_DB_PATH is required when TORMENTA20_DB_MODE=path"
          end
        else
          default_db_path
        end
      end

      def validate_mode!
        return if MODES.include?(mode)

        raise ArgumentError, "Invalid TORMENTA20_DB_MODE: #{mode}. Valid: #{MODES.join(", ")}"
      end

      def connect_to_database
        return if connected?

        Models::Base.establish_connection(
          adapter: "sqlite3",
          database: db_path,
          pool: 5,
          timeout: 5000
        )
        Models::Base.logger = nil

        @connected = true
      end
    end
  end
end
