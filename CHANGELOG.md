# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.9.1

- Figure templates render only the `<figure>`; the example page wraps each one
  in `<li>`. Custom `templates.figure` overrides must move their list item out
  of the partial.
- SVGO workers receive only execArgv flags that worker threads accept. Parent-only
  flags no longer break worker startup.

## 0.9.0

- Initial release: `run()`/`Spriter` library with plugin hooks, and a config-file
  driven CLI (`svgforge-ng`) for the `defs`, `symbol`, `stack` and `view` modes.
- `mode` maps each sprite mode to its output files; one run can build several
  modes at once. The stylesheet name derives from the sprite name.
- Vento templates (autoescape) for sprites, stylesheets and example pages.
- SVGO optimization with an optional worker pool.
- `view` sprites hide non-target shapes with `:target`, so `<img>` fragments
  paint one icon instead of the whole sheet (213-tile preview: ~3 s → ~0.35 s).
- SVGO config files (`svgo.config.js`, `.mjs`, `.cjs`) are discovered from the
  working directory upward; `svgoOptions` overrides them.
- Custom `templates.figure` paths resolve relative to the working directory,
  like the other template paths.
- Template includes resolve absolute paths as-is, `./` paths relative to the
  including template, and bare paths against the working directory.

