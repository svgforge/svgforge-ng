import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatSummary, printSummary } from "../../src/cli/report.ts";

const base = {
  processed: 213,
  files: 3,
  dest: "./src/tango",
  elapsedMs: 3780,
};

describe("formatSummary", () => {
  it("renders the run summary", () => {
    assert.deepEqual(
      formatSummary({
        ...base,
        modes: [{ mode: "symbol", example: true }],
        cliVersion: "0.1.0",
        concurrency: 3,
      }),
      [
        "shapes    213 processed",
        "modes     symbol (example: yes)",
        "output    3 files → ./src/tango",
        "elapsed   3.78s (concurrency 3)",
        "version   svgforge-ng 0.1.0",
      ],
    );
  });

  it("marks excluded inputs", () => {
    const [line] = formatSummary({ ...base, skipped: 2 });
    assert.equal(line, "shapes    213 processed (2 excluded)");
  });

  it("lists every mode on its own row", () => {
    const lines = formatSummary({
      ...base,
      modes: [
        { mode: "view", example: true },
        { mode: "defs", example: false },
      ],
    });
    assert.equal(lines[1], "modes     view (example: yes)");
    assert.equal(lines[2], "          defs (example: no)");
    assert.equal(lines[3], "output    3 files → ./src/tango");
  });

  it("reports no modes and zero elapsed time", () => {
    const lines = formatSummary({ ...base, elapsedMs: 0 });
    assert.equal(lines[1], "modes     none");
    assert.equal(lines[3], "elapsed   0.00s");
  });

  it("uses the singular for a single output file", () => {
    const lines = formatSummary({ ...base, files: 1 });
    assert.equal(lines[2], "output    1 file → ./src/tango");
  });

  it("truncates overlong lines with an ellipsis at 80 columns", () => {
    const lines = formatSummary({
      ...base,
      dest: `dist/${"x".repeat(200)}`,
    });
    const output = lines[2] as string;
    assert.equal(output.length, 80);
    assert.ok(output.endsWith("…"));
    for (const line of lines) {
      assert.ok(line.length <= 80);
    }
  });

  it("lists the active plugins after the modes", () => {
    const lines = formatSummary({
      ...base,
      modes: [{ mode: "symbol", example: true }],
      plugins: ["aria", "sort", "resvg"],
    });
    assert.equal(lines[2], "plugins   aria, sort, resvg");
    assert.equal(lines[3], "output    3 files → ./src/tango");
  });

  it("omits the plugin row without plugins", () => {
    assert.ok(formatSummary(base).every((line) => !line.startsWith("plugins")));
  });

  it("omits the version row without a cli version", () => {
    const lines = formatSummary(base);
    assert.equal(lines.length, 4);
    assert.ok(lines.every((line) => !line.startsWith("version")));
  });

  it("reports the log file with its faulty count", () => {
    const lines = formatSummary({
      ...base,
      log: "out/faulty.log",
      faulty: 2,
    });
    assert.equal(lines[3], "log       out/faulty.log (2 faulty)");
    assert.equal(lines[2], "output    3 files → ./src/tango");
  });

  it("reports the log file without a faulty count", () => {
    const lines = formatSummary({ ...base, log: "out/faulty.log" });
    assert.equal(lines[3], "log       out/faulty.log");
  });
});

describe("printSummary", () => {
  it("writes every formatted line to the stream", () => {
    const written: string[] = [];
    const stream = {
      write: (chunk: string) => {
        written.push(chunk);
        return true;
      },
    } as unknown as NodeJS.WriteStream;
    printSummary({ ...base, log: "f.log", faulty: 1 }, stream);
    assert.equal(
      written.length,
      formatSummary({ ...base, log: "f.log", faulty: 1 }).length,
    );
    assert.ok(written.every((line) => line.endsWith("\n")));
    assert.ok(written.some((line) => line.startsWith("log")));
  });
});
