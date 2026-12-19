import { readdir, readFile } from "node:fs/promises";
import { basename, join, relative, resolve, sep } from "node:path";
import { parseNamedShape } from "./parse.ts";
import type { Shape, ShapeFault, ShapeIdConfig } from "./shape.ts";
import { DEFAULT_SHAPE_ID, isValidShapeId, ShapeError } from "./shape.ts";

export interface ShapeEntry {
  readonly file: string;
  readonly name: string;
}

/** One input file as read from disk, before parsing. */
export interface SourceInput {
  readonly file: string;
  readonly name: string;
  readonly xml: string;
}

/** Rewrites a loaded source before it is parsed (the `source:loaded` hook). */
export type SourceTransform = (input: SourceInput) => Promise<string>;

const keepSource: SourceTransform = async ({ xml }) => xml;

export interface LoadedShapes {
  readonly shapes: Shape[];
  readonly excluded: number;
  /** Input files that could not be loaded (invalid XML, bad ids, duplicates). */
  readonly faulty: ShapeFault[];
  /** Shape id to source file, for error messages naming the file. */
  readonly filesById: ReadonlyMap<string, string>;
}

function faultReason(error: unknown): string {
  return error instanceof ShapeError
    ? error.reason
    : error instanceof Error
      ? error.message
      : String(error);
}

function isExcluded(file: string, exclude: readonly string[]): boolean {
  const resolved = resolve(file);
  return exclude.some(
    (root) => resolved === root || resolved.startsWith(root + sep),
  );
}

async function walkSvgFiles(dir: string): Promise<string[]> {
  const found: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await walkSvgFiles(path)));
    } else if (entry.isFile() && entry.name.endsWith(".svg")) {
      found.push(path);
    }
  }
  return found;
}

export async function loadShapesFromEntries(
  entries: readonly ShapeEntry[],
  idConfig: ShapeIdConfig = DEFAULT_SHAPE_ID,
  exclude: readonly string[] = [],
  read: (file: string) => Promise<string> = (file) => readFile(file, "utf8"),
  transformSource: SourceTransform = keepSource,
): Promise<LoadedShapes> {
  if (entries.length === 0) {
    throw new ShapeError("<input>", "no .svg files found");
  }
  const seenFiles = new Set<string>();
  const seenIds = new Map<string, string>();
  const shapes: Shape[] = [];
  const faulty: ShapeFault[] = [];
  let excluded = 0;
  for (const { file, name } of [...entries].sort((a, b) =>
    a.file < b.file ? -1 : a.file > b.file ? 1 : 0,
  )) {
    const resolved = resolve(file);
    if (seenFiles.has(resolved)) {
      continue;
    }
    seenFiles.add(resolved);
    if (!file.endsWith(".svg")) {
      faulty.push({ file, reason: "not an SVG file" });
      continue;
    }
    if (isExcluded(file, exclude)) {
      excluded += 1;
      continue;
    }
    let xml: string;
    try {
      xml = await read(file);
    } catch (error) {
      faulty.push({ file, reason: faultReason(error) });
      continue;
    }
    // Plugin errors abort the run (they are not faulty files); parsing
    // errors stay per-file faults.
    const source = await transformSource({ file, name, xml });
    let shape: Shape;
    try {
      shape = parseNamedShape(file, name, idConfig, source);
    } catch (error) {
      faulty.push({ file, reason: faultReason(error) });
      continue;
    }
    if (!isValidShapeId(shape.id)) {
      faulty.push({ file, reason: `invalid shape id '${shape.id}'` });
      continue;
    }
    const other = seenIds.get(shape.id);
    if (other !== undefined) {
      faulty.push({
        file,
        reason: `duplicate shape id '${shape.id}' (also used by '${other}')`,
      });
      continue;
    }
    seenIds.set(shape.id, file);
    shapes.push(shape);
  }
  if (shapes.length === 0 && faulty.length === 0) {
    throw new ShapeError("<input>", "no .svg files found");
  }
  // Deterministic default order: alphabetical by shape id (custom ordering
  // belongs in a plugin).
  shapes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { shapes, excluded, faulty, filesById: new Map(seenIds) };
}

export async function loadShapesFromFiles(
  files: readonly string[],
  idConfig: ShapeIdConfig = DEFAULT_SHAPE_ID,
  exclude: readonly string[] = [],
  transformSource: SourceTransform = keepSource,
): Promise<LoadedShapes> {
  return loadShapesFromEntries(
    files.map((file) => ({ file, name: basename(file) })),
    idConfig,
    exclude,
    (file) => readFile(file, "utf8"),
    transformSource,
  );
}

export async function loadShapes(
  inputDir: string,
  idConfig: ShapeIdConfig = DEFAULT_SHAPE_ID,
  exclude: readonly string[] = [],
  transformSource: SourceTransform = keepSource,
): Promise<LoadedShapes> {
  const files = await walkSvgFiles(inputDir);
  if (files.length === 0) {
    throw new ShapeError(inputDir, "no .svg files found");
  }
  return loadShapesFromEntries(
    files.map((file) => ({
      file,
      name: relative(inputDir, file).split(sep).join("/"),
    })),
    idConfig,
    exclude,
    (file) => readFile(file, "utf8"),
    transformSource,
  );
}
