import { glob, stat } from "node:fs/promises";
import { basename, join } from "node:path";

/** One resolved input file with the name its shape id is derived from. */
export interface InputEntry {
  readonly file: string;
  readonly name: string;
}

/** Whether a positional contains glob magic. */
function hasMagic(entry: string): boolean {
  return /[*?[\]{}!]/.test(entry);
}

/**
 * Number of leading path segments before the last "./" marker in a glob
 * pattern. The marker sets the base for shape names (kept from svg-sprite):
 * "assets/./*.svg" strips "assets/", without a marker nothing is stripped.
 * The marker must be a whole path segment: a leading "./" (cwd anchor) adds
 * no segment, and the "./" inside "../" is not a marker.
 */
function baseDepth(pattern: string): number {
  let marker = -1;
  for (const match of pattern.matchAll(/(?=(?:^|\/)\.\/)/g)) {
    marker = match.index;
  }
  if (marker === -1) {
    return 0;
  }
  return pattern
    .slice(0, marker)
    .split("/")
    .filter((segment) => segment !== "" && segment !== ".").length;
}

/** Drop the first `depth` path segments. */
function stripBase(path: string, depth: number): string {
  return path.split("/").filter(Boolean).slice(depth).join("/");
}

/** Expand one glob, keeping the "./" marker base for the names. */
async function expandPattern(pattern: string): Promise<InputEntry[]> {
  const matches: string[] = [];
  for await (const match of glob(pattern)) {
    if (match.endsWith(".svg")) {
      matches.push(match);
    }
  }
  if (matches.length === 0) {
    throw new Error(`pattern matched no files: ${pattern}`);
  }
  const depth = baseDepth(pattern);
  return matches.sort().map((file) => ({ file, name: stripBase(file, depth) }));
}

/** Expand a directory into its .svg files, recursively. */
async function expandDirectory(dir: string): Promise<InputEntry[]> {
  const matches: string[] = [];
  for await (const match of glob("**/*.svg", { cwd: dir })) {
    matches.push(match);
  }
  return matches.sort().map((name) => ({ file: join(dir, name), name }));
}

/** `stat` that returns undefined instead of throwing. */
async function statSafe(path: string) {
  try {
    return await stat(path);
  } catch {
    return undefined;
  }
}

/**
 * Resolve CLI positionals into shape entries. Each positional is a glob
 * pattern, a directory (expanded recursively), or a single file. Non-SVG
 * files are reported as a warning and skipped.
 */
export async function resolveInputs(
  positionals: string[],
): Promise<{ entries: InputEntry[]; warnings: string[] }> {
  if (positionals.length === 0) {
    throw new Error(
      'expected input files, directories or glob patterns (or "inputDir" in the config file)',
    );
  }
  const entries: InputEntry[] = [];
  const nonSvg: string[] = [];
  for (const entry of positionals) {
    if (hasMagic(entry)) {
      entries.push(...(await expandPattern(entry)));
      continue;
    }
    const stats = await statSafe(entry);
    if (stats?.isDirectory() === true) {
      entries.push(...(await expandDirectory(entry)));
    } else if (stats?.isFile() === true) {
      if (entry.endsWith(".svg")) {
        entries.push({ file: entry, name: basename(entry) });
      } else {
        nonSvg.push(entry);
      }
    } else {
      throw new Error(`input not found: ${entry}`);
    }
  }
  const warnings: string[] = [];
  if (nonSvg.length > 0) {
    warnings.push(`ignoring non-SVG inputs (${nonSvg.join(", ")})`);
  }
  if (entries.length === 0) {
    throw new Error("no .svg files found");
  }
  return { entries, warnings };
}
