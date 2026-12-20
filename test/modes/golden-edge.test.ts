import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { run } from "../../src/pipeline/run.ts";
import { makeTempDir, removeDir, repoRoot } from "../helpers.ts";

/**
 * Edge-case corpus: source-root presentation attributes, a display size
 * that differs from the viewBox, and a non-zero viewBox origin. The normal
 * golden fixtures never exercise these, so they are kept separate.
 */
describe("golden files (edge cases)", () => {
  it("renders byte-identical sprites without svgo", async () => {
    const out = await makeTempDir("svgforge-golden-edge-");
    try {
      await run({
        inputDir: join(repoRoot(), "fixtures", "edge"),
        dest: out,
        mode: { defs: {}, stack: {}, symbol: {}, view: {} },
        svgo: false,
      });
      const goldenDir = join(repoRoot(), "test", "modes", "golden-edge");
      const files = (await readdir(goldenDir)).sort();
      assert.ok(files.length > 0);
      const normalizeDate = (text: string): string =>
        text.replace(/Generated at [^<]+ by/, "Generated at <date> by");
      for (const file of files) {
        const [actual, expected] = await Promise.all([
          readFile(join(out, file), "utf8"),
          readFile(join(goldenDir, file), "utf8"),
        ]);
        assert.equal(
          normalizeDate(actual),
          normalizeDate(expected),
          `golden mismatch: ${file}`,
        );
      }
    } finally {
      await removeDir(out);
    }
  });
});
