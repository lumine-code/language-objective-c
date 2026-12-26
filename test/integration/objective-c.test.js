const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Point } = require("lumine");

const OBJC_HIGHLIGHTS_PATH = path.join(__dirname, "../..", "grammars", "objc-highlights.scm");
const OBJCPP_HIGHLIGHTS_PATH = path.join(__dirname, "../..", "grammars", "objcpp-highlights.scm");

describe("Objective-C Tree-sitter grammars", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-c");
    await lumine.packages.activatePackage("language-objective-c");
  });

  async function openFixture(name) {
    const editor = await lumine.workspace.open(path.join(__dirname, "../../spec/fixtures", name));
    await editor.getBuffer().getLanguageMode().ready;
    return editor;
  }

  it("parses Objective-C++ and scopes Objective-C declarations", async () => {
    const editor = await openFixture("sample.mm");
    const languageMode = editor.getBuffer().getLanguageMode();

    assert.equal(editor.getGrammar().scopeName, "source.objcpp");
    assert.equal(languageMode.tree.rootNode.hasError, false);

    const scopes = editor.scopeDescriptorForBufferPosition([7, 11]).getScopesArray();
    assert.ok(scopes.includes("entity.name.type.class.objcpp"));
  });

  it("parses Strings files and distinguishes keys from values", async () => {
    const editor = await openFixture("sample.strings");
    const languageMode = editor.getBuffer().getLanguageMode();

    assert.equal(editor.getGrammar().scopeName, "source.strings");
    assert.equal(languageMode.tree.rootNode.hasError, false);
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([1, 2])
        .getScopesArray()
        .includes("constant.other.key.strings"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([1, 19])
        .getScopesArray()
        .includes("string.quoted.double.strings"),
    );
  });

  it("keeps protocol references local inside a 6000-protocol list", async () => {
    for (const queryPath of [OBJC_HIGHLIGHTS_PATH, OBJCPP_HIGHLIGHTS_PATH]) {
      const query = fs.readFileSync(queryPath, "utf8");
      assert.doesNotMatch(query, /\(protocol_reference_list\s+\(identifier\)/);
      assert.ok(query.includes("(#is? test.childOfType protocol_reference_list)"));
    }

    const editor = await lumine.workspace.open("protocol-locality.m");
    const lines = [
      "@protocol Formatter <NSObject,",
      ...Array.from(
        { length: 6000 },
        (_, index) => `  Protocol${index}${index === 5999 ? "" : ","}`,
      ),
      ">",
      "@end",
    ];
    editor.setText(lines.join("\r\n"));
    const languageMode = editor.getBuffer().getLanguageMode();
    await languageMode.ready;
    await languageMode.atTransactionEnd();
    assert.equal(languageMode.tree.rootNode.hasError, false);
    const protocolColumn = editor.lineTextForBufferRow(1).indexOf("Protocol0");
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([1, protocolColumn])
        .getScopesArray()
        .includes("support.type.objc"),
    );

    const startRow = 2998;
    const endRow = startRow + 6;
    const query = languageMode.rootLanguageLayer.queries.highlightsQuery;
    const captures = query.captures(languageMode.tree.rootNode, {
      startPosition: new Point(startRow, 0),
      endPosition: new Point(endRow, 0),
    });
    assert.ok(captures.length <= 48);
    assert.equal(
      captures
        .filter(({ name }) => name === "support.type.objc")
        .every(({ node }) => node.startPosition.row >= startRow && node.startPosition.row < endRow),
      true,
    );
  });
});
