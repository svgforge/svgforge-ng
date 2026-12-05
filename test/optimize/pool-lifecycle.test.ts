import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { optimizeShapesParallel } from "../../src/optimize/parallel.ts";
import {
  optimizeInWorker,
  prewarmPool,
  terminatePool,
} from "../../src/optimize/pool.ts";
import type { Shape } from "../../src/shapes/shape.ts";

const runNode = promisify(execFile);

function shape(id: string, inner = "<circle/>"): Shape {
  return { id, viewBox: "0 0 8 8", width: 8, height: 8, innerSvg: inner };
}

after(async () => {
  await terminatePool();
});

describe("worker pool lifecycle", () => {
  const big = (id: string): Shape => ({
    ...shape(id),
    innerSvg: `<circle/>${" ".repeat(150_000)}`,
  });

  it("rejects running and queued tasks when the pool terminates", async () => {
    await terminatePool();
    const settle = (index: number) =>
      optimizeInWorker(
        { index, shape: big(`t${index}`), config: null, namespace: false },
        1,
      ).then(
        () => undefined,
        (error: unknown) => error as Error,
      );
    const settled = [settle(0), settle(1), settle(2)];
    await terminatePool();
    for (const error of await Promise.all(settled)) {
      assert.match(error?.message ?? "", /terminated/);
    }
  });

  it("rejects a task whose payload cannot be cloned", async () => {
    await assert.rejects(
      optimizeInWorker(
        {
          index: 0,
          shape: shape("a"),
          config: { plugin: () => {} },
          namespace: false,
        },
        1,
      ),
      /could not be cloned/,
    );
  });

  it("spawns workers when the process runs from node -e", async () => {
    const poolUrl = pathToFileURL(
      join(import.meta.dirname, "../../src/optimize/pool.ts"),
    ).href;
    const script = `
      const { optimizeInWorker, terminatePool } = await import(${JSON.stringify(poolUrl)});
      const shape = { id: "a", viewBox: "0 0 8 8", width: 8, height: 8, innerSvg: "<circle/>" };
      const result = await optimizeInWorker({ index: 0, shape, config: null, namespace: false }, 1);
      await terminatePool();
      if (result.shape.id !== "a") throw new Error("unexpected worker result");
    `;
    const { stdout, stderr } = await runNode(process.execPath, [
      "--experimental-strip-types",
      "--input-type=module",
      "-e",
      script,
    ]);
    assert.equal(stderr, "");
    assert.equal(stdout, "");
  });

  it("prewarms workers up to the target size", async () => {
    await terminatePool();
    prewarmPool(2);
    const result = await optimizeShapesParallel(
      [big("a"), big("b")],
      undefined,
      {
        poolSize: 2,
      },
    );
    assert.equal(result.parallel, true);
    assert.equal(result.workers, 2);
  });

  it("ignores prewarm sizes below one", async () => {
    prewarmPool(0);
    prewarmPool(-3);
    const result = await optimizeShapesParallel([shape("a")]);
    assert.equal(result.shapes.length, 1);
  });
});
