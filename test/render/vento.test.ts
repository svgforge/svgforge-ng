import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { env } from "../../src/render/vento.ts";
import { makeTempDir, removeDir } from "../helpers.ts";

describe("vento env", () => {
  it("renders templates with data", async () => {
    const dir = await makeTempDir("svgforge-vento-");
    try {
      const file = join(dir, "t.vto");
      await writeFile(file, "{{ title }}");
      const { content } = await env.run(resolve(file), { title: "hi" });
      assert.equal(content, "hi");
    } finally {
      await removeDir(dir);
    }
  });

  it("resolves ./ includes relative to the including template", async () => {
    const dir = await makeTempDir("svgforge-vento-");
    try {
      await mkdir(join(dir, "partials"));
      await writeFile(join(dir, "partials", "card.vto"), "[{{ title }}]");
      const file = join(dir, "shell.vto");
      await writeFile(file, '{{ include "./partials/card.vto" { title } }}');
      const { content } = await env.run(resolve(file), { title: "card" });
      assert.equal(content, "[card]");
    } finally {
      await removeDir(dir);
    }
  });

  it("resolves bare includes against the working directory", async () => {
    const dir = await makeTempDir("svgforge-vento-");
    const cwd = process.cwd();
    try {
      await writeFile(join(dir, "partial.vto"), "bare {{ title }}");
      const file = join(dir, "shell.vto");
      await writeFile(file, '{{ include "partial.vto" { title } }}');
      process.chdir(dir);
      const { content } = await env.run(resolve(file), { title: "include" });
      assert.equal(content, "bare include");
    } finally {
      process.chdir(cwd);
      await removeDir(dir);
    }
  });
});
