import type { Config as SvgoConfig } from "svgo";
import { loadConfig } from "svgo";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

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

async function loadFileConfig(cwd: string): Promise<SvgoConfig | null> {
  try {
    return await loadConfig(null, cwd);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Cannot load SVGO config: ${reason}`, { cause: error });
  }
}
