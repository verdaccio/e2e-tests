# Verdaccio E2E Testing

End-to-end tests for [Verdaccio](https://verdaccio.org) across all popular package managers and the web UI.

## Packages

| Package                               | Description                                   |
| ------------------------------------- | --------------------------------------------- |
| [`@verdaccio/e2e-cli`](tools/e2e-cli) | CLI e2e tests (publish, install, audit, etc.) |
| [`@verdaccio/e2e-ui`](tools/e2e-ui)   | Cypress UI e2e tests (home, signin, publish)  |

## Quick Start

```bash
pnpm install
pnpm build

# CLI tests — run against any Verdaccio
./scripts/run-e2e.sh 6 npm

# UI tests — run Cypress against any Verdaccio
./scripts/run-e2e-ui.sh 6

# Full matrix (all PMs x Verdaccio 6)
./scripts/run-e2e-matrix.sh
```

---

## `@verdaccio/e2e-cli`

A standalone CLI tool that runs the full Verdaccio e2e test suite against **any running registry**. No test framework dependency — just plain `assert`.

### Usage

```bash
verdaccio-e2e --registry http://localhost:4873
verdaccio-e2e -r http://localhost:4873 --pm npm --pm pnpm
verdaccio-e2e -r http://localhost:4873 --pm bun --pm deno
verdaccio-e2e -r http://localhost:4873 --test publish --test install
verdaccio-e2e -r http://localhost:4873 --pm yarn-modern=/path/to/yarn.js
verdaccio-e2e -r http://localhost:4873 -v   # verbose — shows each command
```

### CLI Options

| Option                 | Description                                                             | Default            |
| ---------------------- | ----------------------------------------------------------------------- | ------------------ |
| `-r, --registry <url>` | Verdaccio registry URL **(required)**                                   | —                  |
| `--pm <name[=path]>`   | Package manager to test (repeatable)                                    | `npm`              |
| `-t, --test <name>`    | Filter tests by name (repeatable)                                       | all supported      |
| `--token <token>`      | Auth token (skips user creation)                                        | auto-created       |
| `--timeout <ms>`       | Per-test timeout                                                        | `50000`            |
| `--uplink-port <port>` | Port for the mock uplink used by `scenario:uplink-failure`              | `$E2E_UPLINK_PORT` |
| `--print-config`       | Print the recommended registry config for the full battery and exit     | —                  |
| `--server <name>`      | Printed config: `verdaccio`, `pnpr`, `pnpr-registries` or `pnpr-grants` | `verdaccio`        |
| `-v, --verbose`        | Show each command executed                                              | `false`            |

The suite runs **fully offline**: every test publishes the packages it consumes, the generated registry config has no npmjs uplink, and the prepared projects disable npm's implicit audit/fund requests. Nothing in the suite depends on npmjs.org being reachable.

#### Running the full battery

The HTTP-protocol scenarios need a registry started with a specific config (`max_body_size` for the large-tarball tests, a mock uplink for the failure tests). The CLI prints that config so every consumer starts Verdaccio from the same source of truth:

```bash
verdaccio-e2e --print-config --uplink-port 4874 > /tmp/verdaccio-e2e/config.yaml
verdaccio --config /tmp/verdaccio-e2e/config.yaml --listen 4873 &
verdaccio-e2e --registry http://localhost:4873 --uplink-port 4874
```

Without `--uplink-port`, `scenario:uplink-failure` and `scenario:audit-signatures` are skipped and the rest of the suite runs against any plain registry. `scenario:audit-signatures` also needs the registry to relay `/-/npm/v1/keys` (on Verdaccio, the experimental `flags.signatures: true` added to the printed config); against a registry that answers 404 there it skips as well. `scenario:registry-signing` additionally needs the registry to sign the packages published to it (on Verdaccio, a `security.signing.key`); it skips when the published version carries no signature.

For pnpr >= `0.1.0-alpha.21`, print the server settings, registries and grants
separately. Import the registries first, then their grants, before starting the
server. The grants allow public reads and authenticated publishing, metadata
updates and unpublishing:

```bash
mkdir -p /tmp/pnpr-e2e
verdaccio-e2e --print-config --server pnpr > /tmp/pnpr-e2e/config.yaml
verdaccio-e2e --print-config --server pnpr-registries > /tmp/pnpr-e2e/registries.yaml
verdaccio-e2e --print-config --server pnpr-grants > /tmp/pnpr-e2e/grants.yaml
pnpr --config /tmp/pnpr-e2e/config.yaml registries import /tmp/pnpr-e2e/registries.yaml
pnpr --config /tmp/pnpr-e2e/config.yaml grants import /tmp/pnpr-e2e/grants.yaml
pnpr --config /tmp/pnpr-e2e/config.yaml --listen 127.0.0.1:4873 --public-url http://localhost:4873 &
```

Earlier pnpr releases are not supported by this configuration. pnpr runs without
the mock uplink; `scripts/run-e2e.sh pnpr npm` handles this setup and applies the
skip list for the published pnpr's known gaps.

### Supported Package Managers

| Adapter           | `--pm` value                   | Notes                                                                                  |
| ----------------- | ------------------------------ | -------------------------------------------------------------------------------------- |
| npm (10-12)       | `npm`                          | Uses `--registry` flag                                                                 |
| pnpm (10+)        | `pnpm`                         | Uses `--registry` flag                                                                 |
| Yarn Modern (v3+) | `yarn-modern=/path/to/yarn.js` | Uses `.yarnrc.yml` for registry config                                                 |
| Bun               | `bun`                          | Uses `--registry` flag (except `info` which reads `.npmrc`)                            |
| Deno              | `deno`                         | Reads registry from `.npmrc`, install and info only                                    |
| upm               | `upm`                          | Reads registry from `.npmrc`, native `install`/`ci` only (other commands proxy to npm) |
| nub               | `nub`                          | Reads registry from `.npmrc`, `install`/`ci` only (no publish/info/etc.)               |

> Dropped: npm 8/9, pnpm 8/9/10 and Yarn Classic (v1) are no longer
> supported by the suite.

### Tests

| Test          | npm  | pnpm | yarn-modern | bun  | deno | upm  | nub  |
| ------------- | ---- | ---- | ----------- | ---- | ---- | ---- | ---- |
| publish       | yes  | yes  | yes         | yes  | skip | skip | skip |
| install       | yes  | yes  | yes         | yes  | yes  | yes  | yes  |
| ci            | yes  | yes  | yes         | yes  | skip | yes  | yes  |
| info          | yes  | yes  | yes         | yes  | yes  | skip | skip |
| audit         | yes  | yes  | skip        | yes  | skip | skip | skip |
| deprecate     | yes  | yes  | yes         | skip | skip | skip | skip |
| dist-tags     | yes  | skip | skip        | skip | skip | skip | skip |
| package-names | yes  | yes  | yes         | yes  | yes  | yes  | yes  |
| login         | skip | skip | yes         | skip | skip | skip | skip |
| ping          | yes  | skip | yes         | skip | skip | skip | skip |
| search        | yes  | skip | skip        | skip | skip | skip | skip |
| unpublish     | yes  | yes  | skip        | skip | skip | skip | skip |

> **upm notes:** upm ([upm.sh](https://upm.sh)) proxies most commands straight
> to npm; only its resolver is native, so the suite runs just `install` and `ci`.
> Registry, auth and the release-age cooldown come from the project `.npmrc`
> (`min-release-age=0` is required — upm holds back sub-day-old versions by
> default, which would reject the freshly-published fixtures).
>
> **nub notes:** nub ([nubjs.com](https://nubjs.com), `@nubjs/nub`) is an
> all-in-one toolkit whose package-manager side only covers the install path, so
> the suite runs just `install` and `ci`. Registry and auth come from the project
> `.npmrc`; the adapter passes `--minimum-release-age=0` because nub enforces a
> strict 24h cooldown by default under the pnpm-style key (not npm's
> `min-release-age`), which would otherwise reject the freshly-published fixtures.

> **pnpm ≥11 notes:** pnpm v11 reimplemented many commands natively and removed `ping`, `search`, and `dist-tag`. Un-deprecate uses the new `pnpm undeprecate` command (other package managers use `deprecate pkg ""` with an empty message).
>
> **Bun notes:** `bun info` reads the registry from `.npmrc` (does not accept `--registry`). All other commands use `--registry`.
>
> **Deno notes:** Deno reads the registry entirely from `.npmrc`. Only `install` and `info` are supported. `deno info` uses `npm:<pkg>` specifiers with `--node-modules-dir=auto`.

### Scenarios

Scenarios are complex, multi-step tests that simulate real-world workflows beyond single-command operations. They exercise the registry under realistic conditions — many parallel requests, transitive dependency resolution, version updates, etc.

| Scenario                         | Description                                                                                                                                                                                                                                                                                | Requires                                                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scenario:install-multiple-deps` | Publishes a tree of packages (leaf, shared, intermediate with transitive deps), installs them all in a consumer project, verifies metadata, then publishes updated versions and re-installs with semver ranges                                                                             | `publish`, `install`, `info`                                                                                                                              |
| `scenario:minimum-release-age`   | Exercises pnpm's `minimumReleaseAge` cooldown + `minimumReleaseAgeExclude` globs: excluded fresh packages install, non-excluded ones are blocked                                                                                                                                           | pnpm 11.1+                                                                                                                                                |
| `scenario:tarballs`              | HTTP-level tarball battery over a large (~30 MB) package: full download integrity, client aborts mid-download, concurrent downloads, 404s, scoped `%2f` URLs, end-to-end install                                                                                                           | npm adapter                                                                                                                                               |
| `scenario:metadata`              | HTTP-level packument battery: full and abbreviated (install-v1) metadata shape, `ETag`/304 revalidation, `dist.tarball` URL rewriting, 404 error body, coherence after publish/unpublish                                                                                                   | npm adapter                                                                                                                                               |
| `scenario:search`                | Contract battery for `GET /-/v1/search`: result shape, real `total`, `from`/`size` pagination (local and merged with an uplink), 400 without `text`, ISO `time`, size clamp, plus a real `npm search` on top                                                                               | npm adapter (uplink checks need `--uplink-port`)                                                                                                          |
| `scenario:uplink-failure`        | Starts a controllable mock uplink and verifies registry behavior when the upstream is healthy, cuts the connection mid-tarball, is slower than the timeout, or is down                                                                                                                     | npm adapter, `--uplink-port` + battery config                                                                                                             |
| `scenario:tarball-disconnect`    | On demand. A client hangs up mid-download of a proxied tarball: the registry must cancel its uplink request right away, and the next download and install must get the complete package                                                                                                    | npm adapter, `--uplink-port` + battery config, `E2E_PENDING_CONTRACT_CHECKS=tarball-disconnect`                                                           |
| `scenario:audit-signatures`      | The mock uplink signs its packages like registry.npmjs.org and publishes its key on `/-/npm/v1/keys`; verifies that `npm audit signatures` passes for a package installed through the registry and reports a tampered signature as invalid                                                 | npm adapter, `--uplink-port` + `flags.signatures`                                                                                                         |
| `scenario:registry-signing`      | Publishes a package with the client under test and verifies that the registry signed it with a key served on `/-/npm/v1/keys`, that the signature verifies over `name@version:integrity`, and that `audit signatures` passes for it alone and together with a package signed by the uplink | every adapter that installs; `audit signatures` on npm and pnpm 11.28+; a registry that signs what it hosts (`flags.signatures` + `security.signing.key`) |
| `scenario:reserved-names`        | Proxies, installs and publishes packages named like Windows device names (`nul.*`, `@e2e-uplink/con.*`, `aux.*`), which exist on npmjs, and checks the registry stays healthy when the uplink is down                                                                                      | npm adapter, `--uplink-port` + battery config                                                                                                             |

Run a specific scenario:

```bash
verdaccio-e2e -r http://localhost:4873 -t scenario:install-multiple-deps
```

#### `scenario:install-multiple-deps`

Simulates a realistic `npm install` that triggers many parallel registry requests. The test has four phases:

1. **Publish seed packages** — publishes 5 leaf packages, a shared package, and an intermediate package that depends on some leaves + shared (8 packages total)
2. **Install all dependencies** — creates a consumer project that depends on all packages (including transitive overlap via the intermediate), runs `install`
3. **Verify installed packages** — asserts every package is in the registry with correct name, version, and dependency metadata
4. **Update and re-install** — publishes v2.0.0 of selected packages, creates a new consumer using `^` ranges, installs, and verifies `dist-tags.latest` reflects the update

#### `scenario:tarballs`

Publishes a large (~30 MB, incompressible) package and exercises the tarball endpoints directly over HTTP:

- full download with `Content-Length` + shasum/integrity verification
- repeated client aborts mid-download — the response must terminate, never leave the client hanging, and the registry must survive
- concurrent downloads of the same tarball
- correct 404s for missing package, missing version, and mismatched filename
- scoped packages through `%2f`-encoded URLs
- a final end-to-end install through the package manager

#### `scenario:metadata`

Packument battery over HTTP:

- full packument shape (`versions`, `dist-tags`, `readme`, `time`)
- abbreviated metadata via `Accept: application/vnd.npm.install-v1+json` — asserts internal fields (`_id`, `_rev`, `readme`) are **not** leaked, matching the npm registry contract
- `ETag` / `If-None-Match` → `304` revalidation
- `dist.tarball` URLs rewritten to the serving registry
- scoped `%2f` URLs, 404 error body shape, and metadata coherence after publish/unpublish

#### `scenario:search`

Pins the registry.npmjs.org `GET /-/v1/search` contract (spec + what npm CLI 12 actually consumes). Publishes a set of uniquely-prefixed packages and asserts over raw HTTP:

- result shape npm CLI depends on: `package.name`/`version` and `maintainers` as an **array** (npm CLI maps it without a guard — a non-array crashes `npm search`)
- `total` is the real number of matches, not the size of the returned page
- `from`/`size` pagination walks the local result set without gaps or overlaps
- **merged local + uplink pagination happens exactly once** — the mock uplink implements `/-/v1/search` the way npmjs does (it applies `from` itself), so a registry that slices again produces empty or shifted pages
- missing `text` → 400 `ERR_TEXT_MISSING` (spec), not an empty 200
- `time` is an ISO 8601 date-time
- oversized `size` requests are clamped (npmjs caps at 250), not an error
- a real `npm search <prefix> --json` finds every published package

The contract checks run independently and are all reported before the scenario fails, so a single run lists every divergence at once. The two uplink sub-tests are gated on `--uplink-port` / `E2E_UPLINK_PORT`.

> **Disabled by default**: the pending contract checks (search: real `total`, 400 without `text`, ISO `time`, merged local+uplink pagination, `package.version` on results; tarballs: `Content-Length` present, no gzip re-compression; package-names: 400 for names npm does not accept; reserved-names: tarballs, install and local publish). They pin the correct npmjs contract but are red against every current Verdaccio. Enable the full battery with `E2E_PENDING_CONTRACT_CHECKS=true`; make it the default once the registry-side fixes land.

#### `scenario:uplink-failure`

Starts a **controllable mock uplink** (on `--uplink-port`) and verifies how the registry behaves when its upstream misbehaves:

- healthy uplink: packages proxy normally
- uplink drops the connection mid-tarball: the client must not hang and the cache must not be poisoned
- uplink slower than the configured timeout: the request fails fast instead of multiplying retries
- uplink down: cached packages are still served, everything else fails cleanly

Requires the registry to be started with the config from `--print-config` (it wires the mock uplink in). Gated on `--uplink-port` / `E2E_UPLINK_PORT` — skipped otherwise.

#### `scenario:tarball-disconnect`

**On demand**: not every registry line carries the fix, so it only runs with `E2E_PENDING_CONTRACT_CHECKS=tarball-disconnect` (or `true`) and is reported as `SKIP` otherwise.

```bash
E2E_PENDING_CONTRACT_CHECKS=tarball-disconnect verdaccio-e2e -r http://localhost:4873 --uplink-port 4874 -t scenario:tarball-disconnect
```

The scenario owns both ends of the registry. The mock uplink sends half a tarball and keeps the response open, the client drops its connection, and the mock watches the request the registry had open:

- the registry cancels the uplink request right after the client leaves, also with several clients leaving at once
- the interrupted tarball is not cached truncated: the next download is complete and fetched again from the uplink
- the package manager installs the interrupted package

A registry without the fix only lets go when its own uplink timeout fires (3s in the `--print-config` config), so the cancellation is asserted well under that: `E2E_DISCONNECT_BUDGET_MS`, default `1500`. Same requirements as `scenario:uplink-failure`.

#### `scenario:reserved-names`

Packages named like Windows device names (`nul`, `con`, `aux`, with or without an extension) exist on npmjs. Using the same mock uplink, the scenario checks that the registry:

- proxies their packuments
- answers them with `200` (cached) or `404` (not cached), never a `5xx`, once the uplink is down
- pending (`E2E_PENDING_CONTRACT_CHECKS=reserved-names`): proxies their tarballs, the npm client installs them, and a local publish of such a name is accepted or cleanly refused (`404`) with the registry staying healthy

Uses the `nul.*` and `@e2e-uplink/*` patterns of the `--print-config` config. Gated on `--uplink-port` / `E2E_UPLINK_PORT` — skipped otherwise.

See [docs/cli-tests.md](docs/cli-tests.md) for detailed descriptions of what each test asserts.

### Programmatic API

```ts
import {
  allTests,
  createBunAdapter,
  createDenoAdapter,
  createNpmAdapter,
  createPnpmAdapter,
  runAll,
} from '@verdaccio/e2e-cli';

const adapters = [createNpmAdapter(), createPnpmAdapter(), createBunAdapter(), createDenoAdapter()];
const { results, exitCode } = await runAll(adapters, allTests, 'http://localhost:4873', token, {
  timeout: 50000,
  concurrency: 1,
});
```

Run only scenarios:

```ts
import { allScenarios, createNpmAdapter, runAll } from '@verdaccio/e2e-cli';

const { results, exitCode } = await runAll(
  [createNpmAdapter()],
  allScenarios,
  'http://localhost:4873',
  token,
  {
    timeout: 120000,
    concurrency: 1,
  }
);
```

---

## `@verdaccio/e2e-ui`

A Cypress plugin that provides reusable Verdaccio UI test suites. Run the same tests against any Verdaccio version without copying test files.

### Install

```bash
npm install @verdaccio/e2e-ui cypress
```

### Setup

**`cypress.config.ts`**

```ts
import { defineConfig } from 'cypress';

import { setupVerdaccioTasks } from '@verdaccio/e2e-ui';

export default defineConfig({
  e2e: {
    baseUrl: 'http://localhost:4873',
    setupNodeEvents(on) {
      setupVerdaccioTasks(on, { registryUrl: 'http://localhost:4873' });
    },
  },
});
```

**`cypress/support/e2e.ts`**

```ts
import '@verdaccio/e2e-ui/commands';
```

**`cypress/e2e/verdaccio.cy.ts`**

```ts
import { createRegistryConfig, registerAllTests } from '@verdaccio/e2e-ui';

const config = createRegistryConfig({ registryUrl: 'http://localhost:4873' });
registerAllTests(config);
```

Or pick individual suites:

```ts
import { createRegistryConfig, homeTests, signinTests } from '@verdaccio/e2e-ui';

const config = createRegistryConfig({
  registryUrl: 'http://localhost:4873',
  title: 'My Verdaccio', // optional, default: 'Verdaccio'
  credentials: { user: 'admin', password: 'admin' }, // optional
});

homeTests(config);
signinTests(config);
```

### Test Suites

| Suite          | Tests                                                                     |
| -------------- | ------------------------------------------------------------------------- |
| `homeTests`    | Page title, help card (empty registry), 404 page                          |
| `signinTests`  | Login, logout                                                             |
| `publishTests` | Publish package, navigate detail, readme, dependencies, versions, uplinks |

### Custom Commands

Importing `@verdaccio/e2e-ui/commands` adds:

| Command                    | Description                             |
| -------------------------- | --------------------------------------- |
| `cy.getByTestId(id)`       | Find element by `data-testid` attribute |
| `cy.login(user, password)` | Login to Verdaccio UI                   |

### Exports

| Export                             | Description                    |
| ---------------------------------- | ------------------------------ |
| `setupVerdaccioTasks(on, options)` | Register Cypress tasks         |
| `createRegistryConfig(options)`    | Build config with defaults     |
| `registerAllTests(config)`         | Register all test suites       |
| `homeTests(config)`                | Home page tests                |
| `signinTests(config)`              | Login/logout tests             |
| `publishTests(config)`             | Package publish + detail tests |

---

## Scripts

| Script                                | Description                                                       |
| ------------------------------------- | ----------------------------------------------------------------- |
| `./scripts/run-e2e.sh [version] [pm]` | Run CLI tests against a registry (verdaccio or pnpr)              |
| `./scripts/run-e2e-ui.sh [version]`   | Run Cypress UI tests against a Verdaccio version                  |
| `./scripts/run-e2e-matrix.sh`         | Run CLI tests for all detected PMs x verdaccio 6, next-7 and pnpr |

All scripts accept `--docker` to use Docker images instead of local npm install.

```bash
./scripts/run-e2e.sh 6 npm                # CLI: verdaccio@6, npm
./scripts/run-e2e.sh next-7 npm           # CLI: verdaccio@next-7, npm
./scripts/run-e2e.sh pnpr npm             # CLI: @pnpm/pnpr@next, npm
./scripts/run-e2e.sh --docker 6 npm       # CLI: Docker verdaccio@6
./scripts/run-e2e-ui.sh 6                  # UI: verdaccio@6
./scripts/run-e2e-ui.sh --docker 6         # UI: Docker verdaccio@6
./scripts/run-e2e-ui.sh --open             # UI: interactive Cypress
./scripts/run-e2e-matrix.sh               # Full CLI matrix
./scripts/run-e2e-matrix.sh --docker      # Full CLI matrix via Docker
```

## Build

All packages built with **Vite 8** in library mode. Pure ESM, no Babel.

```bash
pnpm build        # build all tools
pnpm clean        # clean build output
```
