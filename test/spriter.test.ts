import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { definePlugin, Spriter } from "../src/index.ts";
import { fixtureDir, makeTempDir, removeDir } from "./helpers.ts";

const circle =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg>';

describe("Spriter", () => {
  it("builds a sprite from added shapes", async () => {
    const dir = await makeTempDir("svgforge-spriter-");
    try {
      const spriter = new Spriter({
        dest: dir,
        mode: { symbol: {} },
      });
      const svg = await readFile(join(fixtureDir(), "circle.svg"), "utf8");
      spriter.add(join(fixtureDir(), "circle.svg"), "circle.svg", svg);
      const result = await spriter.compile();
      assert.equal(result.processed, 1);
      const sprite = await readFile(join(dir, "sprite.symbol.svg"), "utf8");
      assert.match(sprite, /id="circle"/);
    } finally {
      await removeDir(dir);
    }
  });

  it("accepts string and Buffer contents with chaining", async () => {
    const dir = await makeTempDir("svgforge-spriter-chain-");
    try {
      const spriter = new Spriter({
        dest: dir,
        mode: { symbol: {} },
      });
      const same = await spriter
        .add("a.svg", "a.svg", circle)
        .add("b.svg", "b.svg", Buffer.from(circle));
      assert.equal(same, spriter);
      const shapes = await spriter.shapes();
      assert.deepEqual(
        shapes.map((shape) => shape.id),
        ["a", "b"],
      );
      const result = await spriter.compile();
      assert.equal(result.processed, 2);
    } finally {
      await removeDir(dir);
    }
  });

  it("uses custom shape id options", async () => {
    const spriter = new Spriter({
      dest: "out",
      shape: { id: { separator: ":", whitespace: "-", generator: "icon-%s" } },
    });
    spriter.add("icons/arrow up.svg", "icons/arrow up.svg", circle);
    const [shape] = await spriter.shapes();
    assert.equal(shape?.id, "icon-icons:arrow-up");
  });

  it("does not inject titles into inspected shapes", async () => {
    const spriter = new Spriter({ dest: "out" });
    spriter.add(
      "titled.svg",
      "titled.svg",
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg>',
    );
    const [shape] = await spriter.shapes();
    assert.equal(shape?.id, "titled");
    assert.doesNotMatch(shape?.innerSvg ?? "", /<title/);
  });

  it("applies source:loaded plugins to inspected shapes", async () => {
    const inject = definePlugin({
      name: "inject-size",
      hooks: {
        "source:loaded": (state) => ({
          input: {
            ...state.input,
            xml: state.input.xml.replace("<svg ", '<svg width="4" height="4" '),
          },
        }),
      },
    });
    const spriter = new Spriter({ dest: "out" }, [inject]);
    spriter.add(
      "sized.svg",
      "sized.svg",
      '<svg xmlns="http://www.w3.org/2000/svg"><circle r="2"/></svg>',
    );
    const [shape] = await spriter.shapes();
    assert.equal(shape?.width, 4);
    assert.equal(shape?.height, 4);
  });

  it("validates add() arguments eagerly", () => {
    const spriter = new Spriter({ dest: "out" });
    assert.throws(() => spriter.add("", "a.svg", circle), /non-empty path/);
    assert.throws(() => spriter.add("a.svg", "", circle), /non-empty string/);
    assert.throws(
      () => spriter.add("a.svg", "a.svg", 42 as never),
      /string or Buffer/,
    );
  });

  it("fails at compile time naming the file", async () => {
    const spriter = new Spriter({ dest: "out" });
    spriter.add("bad.svg", "bad.svg", "<not svg");
    await assert.rejects(spriter.compile(), (error: unknown) => {
      assert.match((error as Error).message, /bad\.svg/);
      return true;
    });
  });

  it("fails on duplicate shape ids naming both files", async () => {
    const spriter = new Spriter({ dest: "out", svgo: false });
    spriter.add("one.svg", "same.svg", circle);
    spriter.add("two.svg", "same.svg", circle);
    await assert.rejects(spriter.compile(), /duplicate shape id 'same'/);
  });

  it("applies constructor and use() plugins", async () => {
    const dir = await makeTempDir("svgforge-spriter-plugin-");
    try {
      const tag = (name: string) =>
        definePlugin({
          name,
          hooks: {
            "shape:loaded": (state) => ({
              ...state,
              shapes: state.shapes.map((shape) => ({
                ...shape,
                id: `${name}-${shape.id}`,
              })),
            }),
          },
        });
      const spriter = new Spriter({ dest: dir, mode: { symbol: {} } }, [
        tag("first"),
      ]);
      const same = spriter.use(tag("second"));
      assert.equal(same, spriter);
      spriter.add("a.svg", "a.svg", circle);
      const shapes = await spriter.shapes();
      assert.deepEqual(
        shapes.map((shape) => shape.id),
        ["a"],
      );
      const result = await spriter.compile();
      assert.equal(result.processed, 1);
      const sprite = await readFile(join(dir, "sprite.symbol.svg"), "utf8");
      assert.match(sprite, /id="second-first-a"/);
    } finally {
      await removeDir(dir);
    }
  });
});
