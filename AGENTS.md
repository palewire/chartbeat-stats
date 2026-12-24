# AGENTS.md

This repository is one OpenClaw plugin, `@palewire/chartbeat-stats`, with the
skill it bundles. Read this file before changing anything.

## Layout

- `src/chartbeat-client.ts` holds the API logic: a `ChartbeatClient` class. It
  takes an injectable `fetch`, so tests never touch the network.
- `src/credentials.ts` works out which key and site a call uses.
- `src/index.ts` is wiring only: it declares the tools and calls the client.
- `src/*.test.ts` are the tests (`vitest`).
- `skills/chartbeat-stats/SKILL.md` is the bundled skill. It is text only and is
  shown to an agent only when the plugin is enabled.
- `openclaw.plugin.json` is **generated** by `openclaw plugins build`. The fields
  `skills`, `categories`, `recommendedPrompts`, `toolMetadata` and `uiHints` are
  kept by hand and survive a rebuild. Do not edit the rest. Run
  `npm run plugin:build` and commit the result.
- `assets/icon.png` is Chartbeat's own site icon, used unchanged. Do not redraw it.
- The minimum OpenClaw version is set by hand in `package.json`: `peerDependencies.openclaw`,
  `openclaw.compat.pluginApi`, `openclaw.build.openclawVersion` and
  `openclaw.install.minHostVersion`. `plugins build` keeps a floor that is already
  there and never lowers it. Set it to the oldest OpenClaw you have actually run
  the plugin on, and keep `devDependencies.openclaw` pinned to that version.
- `scripts/pack-clawpack.sh` builds the archive that is published. Both CI and the
  release use it.

## Rules

- Everything is read-only: `GET` requests only. The tools must never change
  anything in Chartbeat or write files.
- The API key goes in the `X-CB-AK` header only. It must never appear in a URL,
  an error message, a log line, a test fixture or a document. Tests use made-up
  keys.
- Keep runtime dependencies to `typebox`. Adding one needs a reason.
- A failed request must throw. It must never return an empty result.
- Keep this repository free of any employer, customer or site names. Use
  `example.com` in examples and tests.
- Write plain language in the skill and the docs. Add a doc comment to every
  exported function and say what it throws.
- Tests use fake responses only. No test may touch the network or an account.

## Commands

- `npm ci --ignore-scripts` installs the locked tools.
- `npm run check` runs lint, format check, manifest validation, tests and the
  coverage floor. Run it before opening a pull request.
- `npm run format` formats the source.
- `npm run plugin:build` rebuilds the manifest after changing a tool.

## Workflows and releasing

- Pin every action to a commit, and pin ClawHub's reusable workflow to an exact
  commit. Review the diff before moving a pin.
- Publishing needs the `CLAWHUB_TOKEN` repository secret. Do not create, read,
  print or rotate it. A person does that. See `RELEASING.md`.
- Never push a version tag or publish without explicit human approval.
