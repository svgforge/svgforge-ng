import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  availableMemoryBytes,
  coreCount,
  defaultWorkerCount,
  svgoWorkerCount,
} from "../../src/internal/parallelism.ts";

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

describe("coreCount", () => {
  it("floors fractional core counts", () => {
    assert.equal(coreCount(4.7), 4);
  });

  it("never reports fewer than one core", () => {
    assert.equal(coreCount(0), 1);
    assert.equal(coreCount(-2), 1);
  });

  it("defaults to the available parallelism", () => {
    assert.ok(coreCount() >= 1);
  });
});

describe("svgoWorkerCount", () => {
  it("leaves one core for the main thread", () => {
    assert.equal(svgoWorkerCount(4), 3);
    assert.equal(svgoWorkerCount(8), 7);
  });

  it("never drops below one worker", () => {
    assert.equal(svgoWorkerCount(1), 1);
    assert.equal(svgoWorkerCount(2), 1);
  });
});

describe("defaultWorkerCount", () => {
  it("uses cores minus one when memory is plentiful", () => {
    assert.equal(defaultWorkerCount({ cores: 4, memBytes: 14 * GB }), 3);
    assert.equal(defaultWorkerCount({ cores: 8, memBytes: 16 * GB }), 7);
    assert.equal(defaultWorkerCount({ cores: 1, memBytes: 16 * GB }), 1);
  });

  it("caps workers by available memory", () => {
    assert.equal(defaultWorkerCount({ cores: 4, memBytes: 512 * MB }), 2);
    assert.equal(defaultWorkerCount({ cores: 64, memBytes: 4 * GB }), 30);
  });

  it("degrades to serial on tiny memory instead of OOMing", () => {
    assert.equal(defaultWorkerCount({ cores: 4, memBytes: 256 * MB }), 0);
    assert.equal(defaultWorkerCount({ cores: 4, memBytes: 200 * MB }), 0);
    assert.equal(defaultWorkerCount({ cores: 8, memBytes: 0 }), 0);
  });
});

describe("availableMemoryBytes", () => {
  it("reports a positive byte count", () => {
    assert.ok(availableMemoryBytes() > 0);
  });

  it("prefers a real cgroup limit over total memory", () => {
    assert.equal(availableMemoryBytes(512 * MB, 16 * GB), 512 * MB);
  });

  it("ignores unconstrained readings and missing limits", () => {
    assert.equal(availableMemoryBytes(2 ** 64, 16 * GB), 16 * GB);
    assert.equal(availableMemoryBytes(undefined, 8 * GB), 8 * GB);
  });
});
