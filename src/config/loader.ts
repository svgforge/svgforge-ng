import { readFile } from "node:fs/promises";
import { extname } from "node:path";

const JS_EXTENSIONS = new Set([".js", ".mjs", ".cjs"]);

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
      `cannot parse config file "${path}" as JSON (${error instanceof Error ? error.message : String(error)})`,
    );
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`config file "${path}" must contain a JSON object`);
  }
  const { $schema: _schema, ...config } = parsed as Record<string, unknown>;
  return config;
}

/**
 * Strip JSONC extras (line/block comments, trailing commas) so config
 * files can be documented. Comment characters become spaces (newlines
 * kept), so `JSON.parse` errors still point at the right line.
 */
export function stripJsonc(raw: string): string {
  const out: string[] = [];
  let inString = false;
  let escaped = false;
  let index = 0;
  while (index < raw.length) {
    const char = raw[index] as string;
    if (inString) {
      out.push(char);
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      index += 1;
      continue;
    }
    if (char === '"') {
      inString = true;
      out.push(char);
      index += 1;
      continue;
    }
    if (char === "/" && raw[index + 1] === "/") {
      while (index < raw.length && raw[index] !== "\n") {
        out.push(" ");
        index += 1;
      }
      continue;
    }
    if (char === "/" && raw[index + 1] === "*") {
      out.push("  ");
      index += 2;
      let closed = false;
      while (index < raw.length) {
        const inner = raw[index] as string;
        if (inner === "*" && raw[index + 1] === "/") {
          out.push("  ");
          index += 2;
          closed = true;
          break;
        }
        out.push(inner === "\n" ? "\n" : " ");
        index += 1;
      }
      if (!closed) {
        throw new Error("unterminated block comment");
      }
      continue;
    }
    if (char === ",") {
      let lookahead = index + 1;
      while (lookahead < raw.length && /\s/.test(raw[lookahead] as string)) {
        lookahead += 1;
      }
      const next = raw[lookahead];
      if (next === "}" || next === "]") {
        out.push(" ");
        index += 1;
        continue;
      }
    }
    out.push(char);
    index += 1;
  }
  return out.join("");
}
