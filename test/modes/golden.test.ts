import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { run } from "../../src/pipeline/run.ts";
import { fixtureDir, makeTempDir, removeDir, repoRoot } from "../helpers.ts";

describe("golden files", () => {
  it("renders byte-identical sprites without svgo", async () => {
    const out = await makeTempDir("svgforge-golden-");
    try {
      await run({
        inputDir: fixtureDir(),
        dest: out,
        mode: { defs: {}, stack: {}, symbol: {}, view: {} },
        svgo: false,
      });
      const goldenDir = join(repoRoot(), "test", "modes", "golden");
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
