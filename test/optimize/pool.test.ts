import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  optimizeShapesParallel,
  optimizeShapesStream,
  shouldParallelize,
} from "../../src/optimize/parallel.ts";
import {
  isSerializable,
  prewarmPool,
  resolveWorkerCount,
  terminatePool,
} from "../../src/optimize/pool.ts";
import { optimizeShapes } from "../../src/optimize/svgo.ts";
import type { Shape } from "../../src/shapes/shape.ts";

function shape(id: string, inner = "<circle/>"): Shape {
  return { id, viewBox: "0 0 8 8", width: 8, height: 8, innerSvg: inner };
}

after(async () => {
  await terminatePool();
});

describe("resolveWorkerCount", () => {
  it("honors SVGFORGE_SVGO_WORKERS", () => {
    assert.equal(resolveWorkerCount({ SVGFORGE_SVGO_WORKERS: "2" }), 2);
  });

  it("treats an explicit 0 as no workers", () => {
    assert.equal(resolveWorkerCount({ SVGFORGE_SVGO_WORKERS: "0" }), 0);
  });

  it("rejects negative, fractional and non-numeric overrides", () => {
    for (const value of ["-1", "2.5", "abc", ""]) {
      assert.equal(
        resolveWorkerCount({ SVGFORGE_SVGO_WORKERS: value }),
        resolveWorkerCount({}),
      );
    }
  });
});

describe("isSerializable", () => {
  it("accepts plain data", () => {
    assert.equal(isSerializable({ plugins: [{ name: "x" }] }), true);
  });

  it("rejects functions", () => {
    assert.equal(isSerializable({ run: () => {} }), false);
    assert.equal(isSerializable([1, () => {}]), false);
  });

  it("accepts primitives and null", () => {
    assert.equal(isSerializable(null), true);
    assert.equal(isSerializable(undefined), true);
    assert.equal(isSerializable(1), true);
    assert.equal(isSerializable("x"), true);
    assert.equal(isSerializable(true), true);
  });

  it("rejects symbols and exotic objects", () => {
    assert.equal(isSerializable(Symbol("x")), false);
    assert.equal(isSerializable(new Date()), false);
    assert.equal(isSerializable(new Map()), false);
    assert.equal(isSerializable({ nested: { run: () => {} } }), false);
  });

  it("accepts cyclic plain data (structured clone handles cycles)", () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    assert.equal(isSerializable(cyclic), true);
  });
});

describe("optimizeShapesParallel", () => {
  it("optimizes in parallel above the size threshold and keeps order", async () => {
    const big = (id: string): Shape => ({
      id,
      viewBox: "0 0 8 8",
      width: 8,
      height: 8,
      innerSvg: `<circle/>${" ".repeat(60_000)}`,
    });
    const seen: number[] = [];
    const result = await optimizeShapesParallel(
      [big("b"), big("a"), big("c"), big("d")],
      undefined,
      {
        onProgress: (done) => {
          seen.push(done);
        },
      },
    );
    assert.deepEqual(
      result.shapes.map((entry) => entry.id),
      ["b", "a", "c", "d"],
    );
    assert.equal(result.parallel, true);
    assert.ok(result.workers >= 1);
    assert.deepEqual(
      seen.sort((a, b) => a - b),
      [1, 2, 3, 4],
    );
  });

  it("stays in-process below the size threshold", async () => {
    const result = await optimizeShapesParallel([shape("a"), shape("b")]);
    assert.equal(result.parallel, false);
    assert.equal(result.workers, 1);
  });

  it("falls back to serial for a single shape", async () => {
    const result = await optimizeShapesParallel([shape("a")]);
    assert.equal(result.parallel, false);
    assert.equal(result.workers, 1);
    assert.equal(result.shapes[0]?.id, "a");
  });

  it("falls back to serial for non-transferable options", async () => {
    const result = await optimizeShapesParallel([shape("a"), shape("b")], {
      run: () => {},
    });
    assert.equal(result.parallel, false);
    assert.deepEqual(
      result.shapes.map((entry) => entry.id),
      ["a", "b"],
    );
  });

  it("reuses prewarmed workers", async () => {
    prewarmPool(2);
    const big: Shape = {
      ...shape("a"),
      innerSvg: `<circle/>${" ".repeat(150_000)}`,
    };
    const other: Shape = {
      ...shape("b"),
      innerSvg: `<circle/>${" ".repeat(150_000)}`,
    };
    const result = await optimizeShapesParallel([big, other], undefined, {
      poolSize: 2,
    });
    assert.equal(result.parallel, true);
    assert.equal(result.workers, 2);
  });

  it("applies custom SVGO options in workers", async () => {
    const big: Shape = {
      ...shape("a"),
      innerSvg: `<rect fill="red"/>${" ".repeat(150_000)}`,
    };
    const other: Shape = {
      ...shape("b"),
      innerSvg: `<circle/>${" ".repeat(150_000)}`,
    };
    const result = await optimizeShapesParallel([big, other], {
      plugins: [{ name: "removeAttrs", params: { attrs: "fill" } }],
    });
    assert.equal(result.parallel, true);
    assert.doesNotMatch(result.shapes[0]?.innerSvg ?? "", /fill=/);
  });

  it("propagates worker optimization errors", async () => {
    const bad: Shape = {
      ...shape("bad"),
      innerSvg: `<circle${" ".repeat(150_000)}`,
    };
    const good: Shape = {
      ...shape("good"),
      innerSvg: `<circle/>${" ".repeat(150_000)}`,
    };
    await assert.rejects(
      optimizeShapesParallel([bad, good]),
      (error: unknown) => error instanceof Error && error.message.length > 0,
    );
  });

  it("produces identical output in serial and parallel paths", async () => {
    const inputs: Shape[] = [
      {
        ...shape("a"),
        innerSvg: `<title>a</title><rect fill="red"/>${" ".repeat(150_000)}`,
      },
      {
        ...shape("b"),
        innerSvg: `<title>b</title><circle/>${" ".repeat(150_000)}`,
      },
    ];
    const serial = optimizeShapes(inputs);
    const parallel = await optimizeShapesParallel(inputs);
    assert.equal(parallel.parallel, true);
    assert.deepEqual(
      parallel.shapes.map((entry) => entry.innerSvg),
      serial.map((entry) => entry.innerSvg),
    );
    for (const entry of parallel.shapes) {
      assert.doesNotMatch(entry.innerSvg, /<title/);
    }
  });
});

describe("shouldParallelize", () => {
  it("decides by count, size and serializability", () => {
    const big = (id: string): Shape => ({
      ...shape(id),
      innerSvg: `<circle/>${" ".repeat(150_000)}`,
    });
    assert.equal(shouldParallelize([shape("a")], undefined), false);
    assert.equal(shouldParallelize([shape("a"), shape("b")], undefined), false);
    assert.equal(shouldParallelize([big("a"), big("b")], undefined), true);
    assert.equal(
      shouldParallelize([big("a"), big("b")], { run: () => {} }),
      false,
    );
  });
});

describe("optimizeShapesStream", () => {
  async function collect(
    shapes: readonly Shape[],
    options?: unknown,
    hooks?: Parameters<typeof optimizeShapesStream>[2],
  ): Promise<{ index: number; shape?: Shape; error?: Error }[]> {
    const items: { index: number; shape?: Shape; error?: Error }[] = [];
    for await (const item of optimizeShapesStream(shapes, options, hooks)) {
      items.push(item);
    }
    return items;
  }

  function big(id: string, inner = "<circle/>"): Shape {
    return { ...shape(id), innerSvg: `${inner}${" ".repeat(150_000)}` };
  }

  it("preserves input order despite completion order", async () => {
    const inputs = [big("a"), big("b"), big("c"), big("d")];
    const items = await collect(inputs);
    assert.deepEqual(
      items.map((item) => item.index).sort((a, b) => a - b),
      [0, 1, 2, 3],
    );
    assert.deepEqual(
      items
        .slice()
        .sort((a, b) => a.index - b.index)
        .map((item) => item.shape?.id),
      ["a", "b", "c", "d"],
    );
  });

  it("fuses namespacing into workers", async () => {
    const inputs = [
      big(
        "badge",
        '<defs><linearGradient id="g"/></defs><circle fill="url(#g)"/>',
      ),
      big("other"),
    ];
    const items = await collect(inputs, undefined, { namespace: true });
    const [first] = items.slice().sort((a, b) => a.index - b.index);
    // SVGO minifies the gradient id first (g → a); namespacing then
    // prefixes it and rewrites the reference consistently.
    assert.match(first?.shape?.innerSvg ?? "", /id="badge--a"/);
    assert.match(first?.shape?.innerSvg ?? "", /fill="url\(#badge--a\)"/);
  });

  it("namespaces in-process on the serial path", async () => {
    const items = await collect(
      [{ ...shape("x"), innerSvg: '<g id="a"><use href="#a"/></g>' }],
      undefined,
      { namespace: true },
    );
    assert.equal(items.length, 1);
    assert.match(items[0]?.shape?.innerSvg ?? "", /id="x--a"/);
  });

  it("collects per-shape errors without aborting siblings", async () => {
    const inputs = [
      big("good-a"),
      { ...shape("bad"), innerSvg: `<circle${" ".repeat(150_000)}` },
      big("good-b"),
    ];
    const items = await collect(inputs, {
      plugins: [{ name: "nonexistent-plugin-xyz" }],
    });
    assert.equal(items.length, 3);
    for (const item of items) {
      assert.ok(item.error instanceof Error);
    }
  });

  it("collects serial errors without aborting siblings", async () => {
    const items = await collect([shape("a"), shape("b")], {
      plugins: [{ name: "nonexistent-plugin-xyz" }],
    });
    assert.equal(items.length, 2);
    assert.ok(items.every((item) => item.error instanceof Error));
  });

  it("runs fully in-process with poolSize 0", async () => {
    const inputs = [
      {
        ...big("a"),
        innerSvg: `<title>a</title><circle/>${" ".repeat(150_000)}`,
      },
      {
        ...big("b"),
        innerSvg: `<title>b</title><circle/>${" ".repeat(150_000)}`,
      },
    ];
    const items: { index: number; shape?: Shape }[] = [];
    for await (const item of optimizeShapesStream(inputs, undefined, {
      poolSize: 0,
    })) {
      items.push(item);
    }
    assert.deepEqual(
      items
        .slice()
        .sort((a, b) => a.index - b.index)
        .map((item) => item.shape?.id),
      ["a", "b"],
    );
    for (const item of items) {
      assert.doesNotMatch(item.shape?.innerSvg ?? "", /<title/);
    }
  });

  it("reports monotonic progress", async () => {
    const seen: number[] = [];
    await collect([big("a"), big("b"), big("c")], undefined, {
      onProgress: (done) => {
        seen.push(done);
      },
    });
    assert.deepEqual(
      seen.sort((a, b) => a - b),
      [1, 2, 3],
    );
  });

  it("skips SVGO but still namespaces when asked", async () => {
    const items = await collect(
      [{ ...shape("x"), innerSvg: '<g id="a"><title>t</title><circle/></g>' }],
      undefined,
      { svgo: false, namespace: true },
    );
    assert.match(items[0]?.shape?.innerSvg ?? "", /id="x--a"/);
    assert.match(items[0]?.shape?.innerSvg ?? "", /<title>t<\/title>/);
  });
});
