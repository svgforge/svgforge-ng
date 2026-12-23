import assert from "node:assert/strict";
import process from "node:process";
import { describe, it } from "node:test";
import { createProgressBar } from "../../src/cli/progress.ts";

interface FakeStream {
  stream: NodeJS.WriteStream;
  chunks: string[];
  setColumns(columns: number): void;
}

function fakeStream(options: { isTTY?: boolean; columns?: number } = {}): FakeStream {
  const chunks: string[] = [];
  const state = {
    isTTY: options.isTTY ?? false,
    columns: options.columns,
    write(chunk: string): boolean {
      chunks.push(chunk);
      return true;
    },
  };
  return {
    stream: state as unknown as NodeJS.WriteStream,
    chunks,
    setColumns(columns: number): void {
      state.columns = columns;
    },
  };
}

function withoutCi<T>(run: () => T): T {
  const previous = process.env.CI;
  delete process.env.CI;
  try {
    return run();
  } finally {
    if (previous === undefined) {
      delete process.env.CI;
    } else {
      process.env.CI = previous;
    }
  }
}

describe("createProgressBar", () => {
  it("stays silent while running without a TTY and prints one summary line", () => {
    const { stream, chunks } = fakeStream();
    const bar = createProgressBar(false, stream);
    bar.setTotal(4);
    for (let done = 1; done <= 4; done++) {
      bar.update(done);
    }
    assert.equal(chunks.length, 0);
    bar.finish();
    assert.equal(chunks.length, 1);
    assert.match(chunks[0] as string, /^\[.*\] 4\/4 \(100\.0%\)\n$/);
    assert.doesNotMatch(chunks[0] as string, /\r/);
  });

  it("writes nothing for a zero total", () => {
    const { stream, chunks } = fakeStream();
    const bar = createProgressBar(false, stream);
    bar.setTotal(0);
    bar.update(0);
    bar.finish();
    assert.equal(chunks.length, 0);
  });

  it("suppresses all output when quiet", () => {
    const { stream, chunks } = fakeStream({ isTTY: true, columns: 80 });
    withoutCi(() => {
      const bar = createProgressBar(true, stream);
      bar.setTotal(4);
      bar.update(4);
      bar.finish();
    });
    assert.equal(chunks.length, 0);
  });

  it("redraws in place on a TTY and ends with a newline", () => {
    const { stream, chunks } = fakeStream({ isTTY: true, columns: 80 });
    withoutCi(() => {
      const bar = createProgressBar(false, stream);
      bar.setTotal(4);
      bar.update(1);
      bar.update(4);
      bar.finish();
    });
    assert.ok(chunks.length >= 2);
    assert.match(chunks[0] as string, /^\r\[.*\] 1\/4/);
    assert.match((chunks[1] as string).trimEnd(), /^\r\[.*\] 4\/4 \(100\.0%\)$/);
    assert.equal(chunks.at(-1), "\n");
  });

  it("keeps the bar width stable while the counter grows", () => {
    const { stream, chunks } = fakeStream({ isTTY: true, columns: 80 });
    withoutCi(() => {
      const bar = createProgressBar(false, stream);
      bar.setTotal(1000);
      bar.update(1);
      bar.update(1000);
    });
    const barWidth = (line: string): number => line.indexOf("]") - line.indexOf("[");
    assert.equal(chunks.length, 2);
    assert.equal(barWidth(chunks[0] as string), barWidth(chunks[1] as string));
  });

  it("treats CI as non-interactive even on a TTY", () => {
    const { stream, chunks } = fakeStream({ isTTY: true, columns: 80 });
    const previous = process.env.CI;
    process.env.CI = "1";
    try {
      const bar = createProgressBar(false, stream);
      bar.setTotal(4);
      bar.update(1);
      bar.update(4);
      assert.equal(chunks.length, 0);
      bar.finish();
      assert.equal(chunks.length, 1);
      assert.doesNotMatch(chunks[0] as string, /\r/);
      assert.match(chunks[0] as string, /4\/4 \(100\.0%\)\n$/);
    } finally {
      if (previous === undefined) {
        delete process.env.CI;
      } else {
        process.env.CI = previous;
      }
    }
  });

  it("caps the line at 80 columns on wide terminals", () => {
    const { stream, chunks } = fakeStream({ columns: 200 });
    const bar = createProgressBar(false, stream);
    bar.setTotal(4);
    bar.update(4);
    bar.finish();
    assert.ok((chunks[0] as string).trimEnd().length <= 80);
  });

  it("shrinks the bar to narrow terminals", () => {
    const { stream, chunks } = fakeStream({ columns: 40 });
    const bar = createProgressBar(false, stream);
    bar.setTotal(4);
    bar.update(4);
    bar.finish();
    assert.ok((chunks[0] as string).trimEnd().length <= 40);
  });

  it("adapts to terminal resizes between redraws", () => {
    const { stream, chunks, setColumns } = fakeStream({
      isTTY: true,
      columns: 120,
    });
    withoutCi(() => {
      const bar = createProgressBar(false, stream);
      bar.setTotal(4);
      bar.update(1);
      setColumns(30);
      bar.update(4);
      bar.finish();
    });
    assert.ok((chunks[0] as string).replace(/^\r/, "").trimEnd().length <= 80);
    assert.ok((chunks[1] as string).replace(/^\r/, "").trimEnd().length <= 30);
  });

  it("prints a single bounded line for large runs without a TTY", () => {
    const { stream, chunks } = fakeStream();
    const bar = createProgressBar(false, stream);
    bar.setTotal(61);
    for (let done = 1; done <= 61; done++) {
      bar.update(done);
    }
    bar.finish();
    assert.equal(chunks.length, 1);
    assert.ok((chunks[0] as string).trimEnd().length <= 80);
    assert.match(chunks[0] as string, /61\/61 \(100\.0%\)/);
  });
});
