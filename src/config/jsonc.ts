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
