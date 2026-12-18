import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildHelp, buildParseOptions, FLAGS } from "../../src/cli/flags.ts";

describe("buildParseOptions", () => {
  it("maps every flag to its parse type", () => {
    const options = buildParseOptions();
    assert.deepEqual(options.mode, {
      type: "string",
      multiple: true,
      short: "m",
    });
    assert.deepEqual(options.dest, { type: "string", short: "D" });
    assert.equal(options.quiet?.type, "boolean");
  });

  it("covers exactly the declared flags", () => {
    assert.deepEqual(
      Object.keys(buildParseOptions()).sort(),
      FLAGS.map((flag) => flag.name).sort(),
    );
  });
});

describe("buildHelp", () => {
  const help = buildHelp();

  it("starts with usage and the glob-marker explanation", () => {
    const lines = help.split("\n");
    assert.equal(lines[0], "Usage: svgforge-ng [options] <inputs...>");
    assert.ok(
      help.includes('The "./" marker in a glob sets the base for shape names'),
    );
    assert.ok(help.includes("Options:"));
  });

  it("lists every flag with its description", () => {
    for (const flag of FLAGS) {
      assert.ok(help.includes(`--${flag.name}`), `missing --${flag.name}`);
      assert.ok(help.includes(flag.desc), `missing desc of ${flag.name}`);
    }
  });

  it("shows value placeholders and short aliases", () => {
    assert.ok(help.includes("--mode=VALUE, -m VALUE"));
    assert.ok(help.includes("--dest=VALUE, -D VALUE"));
    assert.ok(help.includes("--help, -h"));
    assert.ok(!help.includes("--quiet=VALUE"));
  });

  it("aligns the descriptions in one column", () => {
    const optionLines = help
      .split("\n")
      .filter((line) => line.startsWith("  --"));
    const descriptionStarts = new Set(
      optionLines.map((line) => {
        const match = / {2}\S/.exec(line.slice(2));
        return match === null ? -1 : match.index + 4;
      }),
    );
    assert.equal(descriptionStarts.size, 1);
  });
});
