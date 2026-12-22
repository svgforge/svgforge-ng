import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { errorMessage } from "../internal/errors.ts";
import { isRecord } from "../internal/guards.ts";
import { stripJsonc } from "../internal/jsonc.ts";

const JS_EXTENSIONS = new Set([".js", ".mjs", ".cjs"]);

/** Reject JavaScript config files with a hint to use JSON. */
export function checkConfigExtension(path: string): void {
  if (JS_EXTENSIONS.has(extname(path).toLowerCase())) {
    throw new Error(
      `JavaScript config files are not supported (got "${path}"); use JSON instead`,
    );
  }
}

/**
 * Load a JSON/JSONC config file. The `$schema` key (editor autocomplete) is
 * tolerated and stripped; every other unknown key is rejected by the strict
 * config schema at validation time.
 */
export async function loadConfigFile(
  path: string,
): Promise<Record<string, unknown>> {
  checkConfigExtension(path);
  const raw = await readFile(path, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonc(raw));
  } catch (error) {
    throw new Error(
      `cannot parse config file "${path}" as JSON (${errorMessage(error)})`,
    );
  }
  if (!isRecord(parsed)) {
    throw new Error(`config file "${path}" must contain a JSON object`);
  }
  return parsed;
}
