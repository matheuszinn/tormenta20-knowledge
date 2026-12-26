# frozen_string_literal: true

require "open3"
require "rbconfig"

RSpec.describe "nome da gem" do
  let(:lib) { File.expand_path("../../src/ruby", __dir__) }

  it "carrega com require \"biblioteca-de-tanna-toh\"" do
    script = 'require "biblioteca-de-tanna-toh"; print Tormenta20.origens.count.positive?'
    out, err, status = Open3.capture3(RbConfig.ruby, "-I", lib, "-e", script)
    expect(status).to be_success, err
    expect(out).to eq("true")
  end

  it "o gemspec publica o nome novo" do
    spec = Gem::Specification.load(File.expand_path("../../biblioteca-de-tanna-toh.gemspec", __dir__))
    expect(spec.name).to eq("biblioteca-de-tanna-toh")
    expect(spec.files).to include("src/ruby/biblioteca-de-tanna-toh.rb")
  end
end
