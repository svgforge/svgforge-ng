/**
 * Index of the next significant character after `from`, skipping whitespace
 * and comments. Used to look past a trailing comma's comment before deciding
 * whether the comma can be dropped.
 */
function skipTrivia(raw: string, from: number): number {
  let index = from;
  while (index < raw.length) {
    const char = raw[index] as string;
    if (/\s/.test(char)) {
      index += 1;
    } else if (char === "/" && raw[index + 1] === "/") {
      while (index < raw.length && raw[index] !== "\n") {
        index += 1;
      }
    } else if (char === "/" && raw[index + 1] === "*") {
      index += 2;
      while (index < raw.length && !(raw[index] === "*" && raw[index + 1] === "/")) {
        index += 1;
      }
      index += 2;
    } else {
      break;
    }
  }
  return index;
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
      const next = raw[skipTrivia(raw, index + 1)];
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
