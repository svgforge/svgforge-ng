#!/usr/bin/env node
"use strict";

/*
 * check-templates.js — static linter for VentoJS (.vto) templates.
 *
 * Detects the most common mistakes (especially Twig/Jinja/Nunjucks syntax
 * that does not work in Vento) without rendering anything:
 *
 *   [E001] {% ... %} delimiters            -> Vento only has {{ }}
 *   [E002] include/layout with "with {..}"  -> data is appended directly
 *   [E003] macro / endmacro                 -> use {{ function }} … {{ /function }}
 *   [E004] endif / endfor / elif …          -> closers are {{ /if }}, else if
 *   [E005] for x in y                       -> Vento uses {{ for x of y }}
 *   [E006] unbalanced blocks                -> missing / extra closing tags
 *   [E007] default inside a layout block    -> compile error, put it in the layout file
 *   [E008] slot outside a layout            -> slots only exist inside {{ layout }}
 *   [E009] unterminated tag                 -> missing }}
 *   [E010] stray }} in plain text           -> probably an extra closing delimiter
 *   [W101] single pipe |                    -> pipes are |>  (| is bitwise OR)
 *   [W102] Twig filter names                -> upper->toUpperCase, raw->safe, …
 *   [W103] loop.index / loop.first …        -> {{ for i, v of list }}
 *
 * Optional smoke test: if the "ventojs" package is installed/resolvable,
 * every file is also compiled with the real engine (env.load), which catches
 * syntax errors that regexes cannot. Skipped silently otherwise.
 *
 * Usage:
 *   node check-templates.js [options] [files-or-dirs...]
 *     (no args = scan *.vto recursively from the current directory)
 *   --no-smoke    skip the ventojs compile pass
 *   -h, --help    this help
 *
 * Exit codes: 0 = no errors (warnings possible), 1 = errors found,
 *             2 = usage/IO problem.
 */

const fs = require("node:fs");
const path = require("node:path");

/* ------------------------------------------------------------------ output */

let hadErrors = false;

function report(file, loc, severity, code, message, hint) {
  const rel = path.relative(process.cwd(), file) || file;
  const where = `${rel}:${loc.line}:${loc.col}`;
  const suffix = hint ? `\n${" ".repeat(where.length + 8)}hint: ${hint}` : "";
  console.error(`${where}  [${code}] ${severity}: ${message}${suffix}`);
  if (severity === "error") {
    hadErrors = true;
  }
}

function usage() {
  console.log(`check-templates.js — static linter for VentoJS (.vto) templates

Usage: node check-templates.js [--no-smoke] [-h] [files-or-dirs...]

With no arguments, all *.vto files under the current directory are checked
(node_modules and .git are skipped). If the npm package "ventojs" can be
resolved, each template is additionally compiled by the real engine.
`);
}

/* --------------------------------------------------------------- utilities */

function makeLocator(source) {
  const lineStarts = [0];
  for (let k = 0; k < source.length; k++) {
    if (source[k] === "\n") {
      lineStarts.push(k + 1);
    }
  }
  return (index) => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (lineStarts[mid] <= index) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }
    return { line: low + 1, col: index - lineStarts[low] + 1 };
  };
}

/** Return the index just after the quoted string starting at code[index]. */
function skipString(code, index) {
  const quote = code[index];
  let cursor = index + 1;
  while (cursor < code.length) {
    const ch = code[cursor];
    if (ch === "\\") {
      cursor += 2;
      continue;
    }
    if (ch === quote) {
      return cursor + 1;
    }
    cursor += 1;
  }
  return cursor;
}

/**
 * Split a template into comments and tags. Tag bodies respect quoted
 * strings so that {{ "}}" }} does not end the tag early.
 */
function extractTags(source) {
  const tags = [];
  let position = 0;
  while (true) {
    const open = source.indexOf("{{", position);
    if (open === -1) {
      break;
    }
    if (source.startsWith("{{#", open)) {
      const end = source.indexOf("#}}", open + 3);
      const stop = end === -1 ? source.length : end + 3;
      tags.push({ kind: "comment", start: open, stop });
      position = stop;
      continue;
    }
    let close = open + 2;
    let quote = null;
    while (close < source.length) {
      const ch = source[close];
      if (quote) {
        if (ch === "\\") {
          close += 2;
          continue;
        }
        if (ch === quote) {
          quote = null;
        }
        close += 1;
        continue;
      }
      if (ch === "'" || ch === '"' || ch === "`") {
        quote = ch;
        close += 1;
        continue;
      }
      if (ch === "}" && source[close + 1] === "}") {
        break;
      }
      close += 1;
    }
    const terminated = close < source.length;
    const stop = Math.min(close + 2, source.length);
    const body = terminated
      ? source.slice(open + 2, close)
      : source.slice(open + 2);
    tags.push({ kind: "tag", start: open, stop, terminated, code: body.trim() });
    position = stop;
  }
  return tags;
}

/** True if the code contains a lone "=" outside strings/brackets (not ==, <=, >=, !=, =>). */
function hasTopLevelAssign(code) {
  let depth = 0;
  let index = 0;
  while (index < code.length) {
    const ch = code[index];
    if (ch === "'" || ch === '"' || ch === "`") {
      index = skipString(code, index);
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") {
      depth += 1;
    } else if (ch === ")" || ch === "]" || ch === "}") {
      depth -= 1;
    } else if (ch === "=" && depth === 0) {
      const prev = code[index - 1];
      const next = code[index + 1];
      const isComparison =
        next === "=" || prev === "=" || prev === "!" || prev === "<" || prev === ">";
      if (isComparison) {
        index += 2;
        continue;
      }
      return true;
    }
    index += 1;
  }
  return false;
}

/* -------------------------------------------------------------- twig names */

// Twig/Liquid/Nunjucks filter name -> what to do in Vento instead.
const TWIG_FILTERS = {
  upper: "use |> toUpperCase",
  lower: "use |> toLowerCase",
  capitalize: "use |> replace(/^./, c => c.toUpperCase())",
  title: "there is no built-in — write a small env.filter or JS chain",
  trim: "use |> trim  (prototype methods work as pipe targets)",
  escape: "built-in filter |> escape exists — just drop Twig args like ('html')",
  e: "|> escape is the long form; both exist in Vento",
  raw: "Vento autoescaping is OFF by default — usually delete it; with autoescape on use |> safe",
  safe: "|> safe exists (only relevant when autoescape is enabled)",
  default: "use the {{ default var = fallback }} tag or {{ v || fallback }}",
  length: "write {{ arr.length }} directly",
  first: "write {{ arr[0] }}",
  last: "write {{ arr.at(-1) }}",
  join: "use |> join(sep)  (prototype method)",
  reverse: "use |> toReversed() or .slice().reverse()",
  sort: "use |> sort() / toSorted()",
  merge: "spread objects: {{ { ...a, ...b } }}",
  date: "no built-in — use Intl.DateTimeFormat or a helper passed as data/filter",
  number_format: "use Intl.NumberFormat",
  nl2br: 'value.replace(/\\n/g, "<br>")',
  striptags: 'value.replace(/<[^>]*>/g, "")',
  abs: "Math.abs(x)",
  round: "Math.round(x)",
  slice: "use |> slice(a, b)  (prototype method)",
};

const TWIG_OPEN = /\{%-?/g;
const TWIG_END_TAG = /^end(?:if|for|set|macro|block|raw)\b/;
const CLOSING_TAG = /^\/\s*([a-z]+)\s*$/;
const FOR_IN = [
  /^[A-Za-z_$][\w$]*\s*,\s*[A-Za-z_$][\w$]*\s+in\s+/,
  /^[A-Za-z_$][\w$]*\s+in\s+/,
];
const LOOP_VARS = /\bloop\s*\.\s*(index0?|first|last|revindex0?|length|parent)\b/g;
const FILTER_NAME = /^\s*([A-Za-z_][\w]*)/;

/* ---------------------------------------------------------------- one file */

function lintFile(file, source) {
  const loc = makeLocator(source);
  const stats = { errors: 0, warnings: 0 };

  const err = (index, code, message, hint) => {
    report(file, loc(index), "error", code, message, hint);
    stats.errors += 1;
  };
  const warn = (index, code, message, hint) => {
    report(file, loc(index), "warning", code, message, hint);
    stats.warnings += 1;
  };

  /** Pipe and loop-variable checks for plain expression/printing tags. */
  const checkExpressionTag = (code, index) => {
    for (const found of code.matchAll(LOOP_VARS)) {
      warn(index, "W103", `Twig “${found[0]}” does not exist`, "get the position with {{ for i, v of list }}");
    }
    let cursor = 0;
    while (cursor < code.length) {
      const ch = code[cursor];
      if (ch === "'" || ch === '"' || ch === "`") {
        cursor = skipString(code, cursor);
        continue;
      }
      if (ch !== "|") {
        cursor += 1;
        continue;
      }
      const prev = code[cursor - 1];
      const next = code[cursor + 1];
      if (next === ">" || next === "|" || prev === "|" || next === "=") {
        // "|>", "||", "|=" are fine
        cursor += next === ">" ? 2 : 1;
        continue;
      }
      const filterMatch = code.slice(cursor + 1).match(FILTER_NAME);
      const filterName = filterMatch ? filterMatch[1].toLowerCase() : "";
      if (TWIG_FILTERS[filterName]) {
        warn(index, "W102", `Twig filter “${filterName}” is not available`, TWIG_FILTERS[filterName]);
      } else {
        warn(index, "W101", "single pipe “|” is not the Vento pipe operator", "chain transformations with |>  (a lone | is bitwise OR)");
      }
      cursor += 1;
    }
  };

  /* -- E001: {% %} anywhere outside comments ----------------------------- */

  const tags = extractTags(source);
  const commentSpans = tags
    .filter((tag) => tag.kind === "comment")
    .map((tag) => [tag.start, tag.stop]);
  const insideComment = (index) =>
    commentSpans.some(([start, stop]) => index >= start && index < stop);

  for (const opening of source.matchAll(TWIG_OPEN)) {
    if (insideComment(opening.index)) {
      continue;
    }
    err(
      opening.index,
      "E001",
      "{% %} delimiters do not exist in Vento — everything uses {{ }}",
      "logic tags look like {{ if cond }} … {{ /if }}; {% … %} would be printed literally",
    );
  }

  /* -- walk all tags ------------------------------------------------------ */

  const stack = []; // open blocks: { name, closer, index }
  let layoutDepth = 0;

  const pushBlock = (name, closer, index) => {
    stack.push({ name, closer, index });
    if (name === "layout") {
      layoutDepth += 1;
    }
  };

  const popBlock = (closer, index) => {
    const top = stack.at(-1);
    if (!top) {
      err(index, "E006", `closing {{ ${closer} }} has no matching open tag`, "delete it or add the opening tag");
      return;
    }
    if (top.closer !== closer) {
      const openerLine = loc(top.index).line;
      err(
        index,
        "E006",
        `{{ ${closer} }} closes “{{ ${top.name}… }}” from line ${openerLine}`,
        `expected {{ ${top.closer} }}`,
      );
      // recover: drop down to the matching opener, if any
      const matchIdx = stack.map((entry) => entry.closer).lastIndexOf(closer);
      if (matchIdx !== -1) {
        stack.length = matchIdx;
      }
      return;
    }
    const closed = stack.pop();
    if (closed.name === "layout") {
      layoutDepth -= 1;
    }
  };

  for (const tag of tags) {
    if (tag.kind === "comment") {
      continue;
    }

    // E010: stray "}}" between tags
    const nextOpen = source.indexOf("{{", tag.stop);
    const gap = source.slice(tag.stop, nextOpen === -1 ? source.length : nextOpen);
    let strayAt = gap.indexOf("}}");
    while (strayAt !== -1) {
      warn(tag.stop + strayAt, "E010", "stray “}}” outside any tag", "probably an extra closing delimiter");
      strayAt = gap.indexOf("}}", strayAt + 2);
    }

    // E009: unterminated tag
    if (!tag.terminated) {
      err(tag.start, "E009", "tag is never closed — missing “}}”");
      continue;
    }

    const code = tag.code.replace(/^-/, "").replace(/-$/, "").trim();
    const isCommentBody = code === "" || code.startsWith("#");
    const isRawJs = code.startsWith(">"); // {{> statement }}
    if (isCommentBody || isRawJs) {
      continue;
    }

    // E004: Twig-style end tags and elif
    const endTag = code.match(TWIG_END_TAG);
    if (endTag) {
      err(tag.start, "E004", `“{{ ${endTag[0]} }}” does not exist`, "Vento closes blocks with slash form, e.g. {{ /if }} / {{ /for }}");
      continue;
    }
    if (/^elif\b/.test(code)) {
      err(tag.start, "E004", "“elif” does not exist", "use {{ else if condition }}");
      continue;
    }

    // E003: macros
    if (/^(async\s+)?macro\b/.test(code)) {
      err(tag.start, "E003", "there is no “macro” tag in Vento", "use {{ function name(args) }} … {{ /function }}; export it with {{ export function … }}");
      continue;
    }

    // closing tag
    const closing = code.match(CLOSING_TAG);
    if (closing) {
      popBlock(`/${closing[1]}`, tag.start);
      continue;
    }

    // E002: include/layout with a "with" clause
    const takesDataDirectly = /^(include|layout)\b/.test(code);
    const usesWithKeyword = /\swith\s+(?=\{)/.test(code);
    if (takesDataDirectly && usesWithKeyword) {
      err(tag.start, "E002", "include/layout take data directly — there is no “with” keyword", '{{ include "./card.vto" { title } }}');
    }

    // loops
    if (/^for\b/.test(code)) {
      pushBlock("for", "/for", tag.start);
      const header = code.slice(3).trim().replace(/^await\s+/, "");
      if (FOR_IN.some((pattern) => pattern.test(header))) {
        err(tag.start, "E005", "loops use “of”, not “in”", "{{ for item of list }} — two vars give index/key first: {{ for i, v of list }}");
      }
      continue;
    }

    if (/^if\b/.test(code)) {
      pushBlock("if", "/if", tag.start);
      continue;
    }

    // set / export (block mode has no top-level assignment)
    const setExport = code.match(/^(set|export)\b/);
    if (setExport) {
      const kind = setExport[1];
      if (/^(async\s+)?function\b/.test(code.slice(kind.length).trimStart())) {
        pushBlock("function", "/export", tag.start); // closes with {{ /export }}
        continue;
      }
      if (!hasTopLevelAssign(code)) {
        pushBlock(kind, `/${kind}`, tag.start); // {{ set name |> f }} … {{ /set }}
      }
      continue;
    }

    if (/^(async\s+)?function\b/.test(code)) {
      pushBlock("function", "/function", tag.start);
      continue;
    }

    if (/^layout\b/.test(code)) {
      pushBlock("layout", "/layout", tag.start);
      continue;
    }

    // echo: "{{ echo }}" / "{{ echo |> f }}" are blocks, inline echo "text" is not
    if (/^echo(\s|$)/.test(code)) {
      const rest = code.slice(4).trim();
      if (rest === "" || rest.startsWith("|>")) {
        pushBlock("echo", "/echo", tag.start);
      }
      continue;
    }

    // slot
    if (/^slot\b/.test(code)) {
      if (layoutDepth === 0) {
        warn(tag.start, "E008", "{{ slot }} used outside a {{ layout }} block", "slots only exist in the body of a layout tag");
      }
      pushBlock("slot", "/slot", tag.start);
      continue;
    }

    // default
    if (/^default\b/.test(code)) {
      if (layoutDepth > 0) {
        err(tag.start, "E007", "{{ default }} inside a {{ layout }} block fails to compile", "put the default tag in the layout target file instead");
      }
      const isInline = hasTopLevelAssign(code);
      if (!isInline) {
        pushBlock("default", "/default", tag.start);
      }
      continue;
    }

    checkExpressionTag(code, tag.start);
  }

  // leftovers on the stack ("/layout" is optional — auto-closed at EOF)
  for (const open of stack) {
    if (open.name === "layout") {
      continue;
    }
    report(file, loc(open.index), "error", "E006", `{{ ${open.name} }} is never closed`, `add {{ ${open.closer} }}`);
    stats.errors += 1;
  }

  return stats;
}

/* --------------------------------------------------------------- discovery */

function collectFiles(targets) {
  const files = [];

  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") {
        continue;
      }
      const filePath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(filePath);
      } else if (entry.isFile() && entry.name.endsWith(".vto")) {
        files.push(filePath);
      }
    }
  };

  if (targets.length === 0) {
    walk(process.cwd());
  } else {
    for (const target of targets) {
      const info = fs.statSync(target);
      if (info.isDirectory()) {
        walk(target);
      } else {
        files.push(path.resolve(target));
      }
    }
  }
  return [...new Set(files)].sort();
}

/* ------------------------------------------------------- engine smoke test */

/**
 * Resolve "ventojs" starting from `base` (project directory).
 * Returns a specifier that import() can load, or null.
 */
function resolveVento(base) {
  const { createRequire } = require("node:module");
  const { pathToFileURL } = require("node:url");

  // 1) normal resolution, includes the CommonJS condition
  try {
    const anchor = path.join(path.resolve(base), "package.json");
    return createRequire(anchor).resolve("ventojs");
  } catch {
    // fall through: ESM-only packages fail require.resolve
  }

  // 2) walk up looking for node_modules/ventojs manually
  let dir = path.resolve(base);
  while (true) {
    const pkgDir = path.join(dir, "node_modules", "ventojs");
    const pkgFile = path.join(pkgDir, "package.json");
    if (fs.existsSync(pkgFile)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8"));
        const exported = pkg.exports ? pkg.exports["."] : undefined;
        let entry = typeof exported === "string" ? exported : undefined;
        if (!entry && exported && typeof exported === "object") {
          entry = exported.import?.default ?? exported.default ?? pkg.main;
        }
        return pathToFileURL(path.join(pkgDir, entry ?? pkg.main ?? "index.js")).href;
      } catch {
        return null;
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return null;
    }
    dir = parent;
  }
}

async function smokeTest(files) {
  // resolve from the scanned project (cwd) first, then from this script's location
  const ventoPath = resolveVento(process.cwd()) ?? resolveVento(__dirname);
  if (!ventoPath) {
    console.error("note: ventojs not resolvable — skipping compile smoke test (npm i ventojs to enable)");
    return;
  }
  const { default: vento } = await import(ventoPath);
  const env = vento({ includes: process.cwd() });
  for (const file of files) {
    try {
      await env.load(path.resolve(file));
    } catch (error) {
      const message = String(error.message ?? error).split("\n")[0];
      const rel = path.relative(process.cwd(), file);
      console.error(`${rel}  [C001] error: engine compile failed: ${message}`);
      hadErrors = true;
    }
  }
}

/* -------------------------------------------------------------------- main */

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("-h") || argv.includes("--help")) {
    usage();
    return 0;
  }
  const noSmoke = argv.includes("--no-smoke");
  const targets = argv.filter((arg) => arg !== "--no-smoke");

  let files;
  try {
    files = collectFiles(targets);
  } catch (error) {
    console.error(`check-templates: ${error.message}`);
    return 2;
  }
  if (files.length === 0) {
    console.error("check-templates: no .vto files found");
    return 0;
  }

  let errorCount = 0;
  let warningCount = 0;
  for (const file of files) {
    let source;
    try {
      source = fs.readFileSync(file, "utf8");
    } catch (error) {
      console.error(`${file}: cannot read (${error.message})`);
      hadErrors = true;
      continue;
    }
    const stats = lintFile(file, source);
    errorCount += stats.errors;
    warningCount += stats.warnings;
  }

  if (!noSmoke) {
    await smokeTest(files);
  }

  const verdict = hadErrors ? " — FAILED" : "";
  console.error(`\nchecked ${files.length} file(s): ${errorCount} error(s), ${warningCount} warning(s)${verdict}`);
  return hadErrors ? 1 : 0;
}

main().then(process.exit, (error) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exit(2);
});
