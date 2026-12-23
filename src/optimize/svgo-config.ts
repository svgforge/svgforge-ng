import type { Config as SvgoConfig } from "svgo";
import { loadConfig } from "svgo";
import { errorMessage } from "../internal/errors.ts";
import { isRecord } from "../internal/guards.ts";

/**
 * SVGO options for one run. A `svgo.config.{js,mjs,cjs}` file is discovered
 * from `cwd` upward (the same lookup the SVGO CLI uses); explicit
 * `svgoOptions` are shallow-merged over it. A `plugins` array on either side
 * replaces the other wholesale, matching SVGO semantics.
 */
export async function resolveSvgoOptions(
  explicit: unknown,
  cwd: string = process.cwd(),
): Promise<unknown> {
  const fileConfig = await loadFileConfig(cwd);
  if (fileConfig === null) {
    return explicit;
  }
  if (explicit === undefined) {
    return fileConfig;
  }
  if (!isRecord(explicit)) {
    return explicit;
  }
  return { ...fileConfig, ...explicit };
}

/** Discover `svgo.config.{js,mjs,cjs}` upward from `cwd`; null if none. */
async function loadFileConfig(cwd: string): Promise<SvgoConfig | null> {
  try {
    return await loadConfig(null, cwd);
  } catch (error) {
    throw new Error(`Cannot load SVGO config: ${errorMessage(error)}`, {
      cause: error,
    });
  }
}
