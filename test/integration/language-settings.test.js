const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("objective-c editing settings", () => {
  let editor;
  beforeEach(async () => {
    editor = null;
    await lumine.packages.activatePackage("language-objective-c");
    await lumine.packages.activatePackage("language-c");
  });
  afterEach(() => editor?.destroy());
  async function start(scope, text = "value") {
    editor ??= await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
    editor.setText(text);
    assert.equal(await editor.whenGrammarSettled(), true);
    editor.update({ autoIndent: false });
  }
  for (const [scope, line, block] of [
    ["source.objc", "//", ["/*", "*/"]],
    ["source.objcpp", "//", ["/*", "*/"]],
    ["source.strings", "//", ["/*", "*/"]],
  ]) {
    it("exposes line and block comment metadata in " + scope, async () => {
      await start(scope);
      assert.deepEqual(await editor.getCommentDelimitersForBufferPosition([0, 0]), { line, block });
      await editor.toggleLineCommentsForBufferRows(0, 0);
      assert.equal(editor.getText(), line + " value");
      await editor.toggleLineCommentsForBufferRows(0, 0);
      assert.equal(editor.getText(), "value");
    });
    it("round trips block comments using the advertised delimiters in " + scope, async () => {
      await start(scope);
      const { block } = await editor.getCommentDelimitersForBufferPosition([0, 0]);
      const options = {
        commentStrings: { commentStartString: block[0], commentEndString: block[1] },
      };
      await editor.toggleLineCommentsForBufferRows(0, 0, options);
      assert.equal(editor.getText(), block[0] + " value " + block[1]);
      await editor.toggleLineCommentsForBufferRows(0, 0, options);
      assert.equal(editor.getText(), "value");
    });
  }
  it("uses explicit Objective-C markers to select ambiguous headers", () => {
    for (const text of ["#include <stdint.h>\nint value;", "# include <stdint.h>\nint value;"])
      assert.equal(lumine.grammars.selectGrammar("header.h", text).scopeName, "source.c");
    for (const text of [
      "#import <Foundation/Foundation.h>\n",
      "// Header\n@interface Test\n@end",
      "#include <stdint.h>\n@class Test;",
      "#pragma once\n/* Header */\n#include <stdint.h>\n@class Test;",
      "/* Header */\n# include <stdint.h>\n// Comment\n@interface Test\n@end",
    ])
      assert.equal(lumine.grammars.selectGrammar("header.h", text).scopeName, "source.objc");
    assert.equal(
      lumine.grammars.selectGrammar("header.h", "#include <vector>\nnamespace example {}\n")
        .scopeName,
      "source.cpp",
    );
  });

  it("does not select Objective-C from markers in comments or quoted header text", () => {
    for (const text of [
      "/**\n@class Example\n*/\nint value;",
      "/*\n#import <Foundation/Foundation.h>\n*/\nint value;",
      'const char *doc = R"doc(\n@interface Example\n)doc";\nint value;',
      "/*" + "*".repeat(20000) + "\n@interface Example",
      "#pragma once\n/* unfinished\n@class Example",
    ]) {
      assert.notEqual(
        lumine.grammars.selectGrammar("header.h", text).scopeName,
        "source.objc",
        text.slice(0, 100),
      );
    }
  });

  it("honors user header associations ahead of content hints", () => {
    try {
      lumine.config.set("core.customFileTypes", { "source.c": ["h"] });
      assert.equal(
        lumine.grammars.selectGrammar("header.h", "@interface Example\n@end").scopeName,
        "source.c",
      );
    } finally {
      lumine.config.unset("core.customFileTypes");
    }
  });
});
