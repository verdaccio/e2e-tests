# @verdaccio/e2e-cli

## 4.3.0

### Minor Changes

- 9040972: Add `scenario:registry-signing`: publishes a package with the client under test and verifies that
  the registry signed it with a key it serves on `/-/npm/v1/keys`, that the signature verifies over
  `name@version:integrity`, and that `audit signatures` passes for it (npm, pnpm 11.28+), also in a
  project that mixes it with a package signed by the uplink. It skips against a registry that does not
  serve keys or does not sign the packages published to it.

## 4.2.1

### Patch Changes

- d12ec26: Update the generated pnpr configuration for `0.1.0-alpha.21`, which stores
  permissions separately from registries. Add `--print-config --server pnpr-grants`
  and import its output with `pnpr grants import` after importing the registries.
  The grants preserve public reads and authenticated publishing, metadata updates
  and unpublishing. Earlier pnpr releases are no longer supported by this config.

## 4.2.0

### Minor Changes

- d20294f: Follow the pnpr 0.1.0-alpha.20 config format in `--print-config`.

  pnpr now keeps its registries in the database and refuses a config file that declares them, so the battery config is printed in two parts: `--print-config --server pnpr` prints the server settings and `--print-config --server pnpr-registries` prints the registries document to store with `pnpr registries import` before the server starts. Earlier pnpr releases are no longer covered by the printed config.

- d20294f: Add `scenario:tarball-disconnect`, an on-demand scenario for clients that hang up in the middle of a proxied tarball download.

  The mock uplink gets a `stall-mid-stream` mode: it sends half a tarball and keeps the response open, so the scenario can drop the client connection and observe, from the uplink side, whether the registry cancels the request it had open. It then checks that the interrupted tarball is not cached truncated and that the package installs.

  Not every registry line carries the fix yet, so the scenario is skipped unless `E2E_PENDING_CONTRACT_CHECKS=tarball-disconnect` (or `true`) is set. It needs `--uplink-port` and the config from `--print-config`, like `scenario:uplink-failure`.

## 4.1.0

### Minor Changes

- 009dcaf: Cover registry signatures and the provenance UI.

  `@verdaccio/e2e-cli` gains `scenario:audit-signatures`: the mock uplink now generates an EC P-256 signing key per run, publishes it on `/-/npm/v1/keys` and signs its packages the way registry.npmjs.org does, so `npm audit signatures` can verify a package installed through the registry under test, and a tampered signature must be reported as invalid. The scenario needs the harness uplink config (`--uplink-port`) and a registry that relays `/-/npm/v1/keys`; on Verdaccio that is the experimental `flags.signatures: true`. Without it the probe gets a 404 and the scenario skips.

  `@verdaccio/e2e-ui` gains `provenanceTests`, behind the `provenance.sidebarSection` feature flag (default `false`): a published version carrying `dist.attestations` or `dist.signatures` shows the "Provenance" chip under "Distribution", the dialog lists the statement type, the key ids and the attestation link, the build details are requested only once the dialog opens, and a plain package renders no section. Test ids `package.provenanceBadge` and `package.provenanceDialog` are added.

### Patch Changes

- 009dcaf: Fix the pnpr config printed by `--print-config --server pnpr` for `@pnpm/pnpr@next` 0.1.0-alpha.18 and later.

  pnpr renamed `auth.htpasswd.max_users` to `maxUsers` and rejects the old spelling (`unknown field max_users, expected one of file, maxUsers`), so every battery run against pnpr failed before the registry started. The printed config uses the new name; the Verdaccio config keeps `max_users`.

## 4.0.1

### Patch Changes

- 6751b0c: Fix the bun adapter failing the `publish` test on bun 1.4.4.

  bun 1.4.4 removed the `--json` flag from `bun publish` and now exits with `error: bun publish has no --json flag.`, so the `publish` test failed for every registry under test. The bun adapter now drops `--json` from `publish`. The publish test already checked only the exit code for bun, and older bun versions behave the same without the flag.

- 6751b0c: Accept a registry URL with a trailing slash, such as pnpr's `http://localhost:4873/npm/`. The CLI built request paths by appending `/-/...` to it, so the slash produced `//-/user/...` and the test user could not be created. The ping test also compares the registry npm reports without its trailing slash, which npm adds to a bare host but not to a path.

## 4.0.0

### Major Changes

- 5d1dabc: Drop support for pnpm 10: the minimum supported major is now 11. The pnpm adapter fails fast with an explicit error when pnpm 10 is requested or found in PATH, and the `dist-tags`, `ping` and `search` tests no longer run for pnpm, since only pnpm 10 supported them.

### Patch Changes

- 5d1dabc: Cover the login of an existing user in the `login` test: the retry with Basic that `npm login` sends and the one native `yarn npm login` sends (Basic on the GET and on the PUT), plus the rejection of a wrong password. Both are replayed over HTTP, so they run once per Yarn version.

## 3.4.0

### Minor Changes

- 718eae0: Add a `nub` package-manager adapter ([nubjs.com](https://nubjs.com),
  `@nubjs/nub`). nub is an all-in-one Node.js toolkit whose package-manager side
  only covers the install path, so the suite exercises its native `install` and
  `ci`. Registry and auth come from the project `.npmrc`; the adapter passes
  `--minimum-release-age=0` because nub enforces a strict 24h cooldown by default.
  Wired into the CLI (`--pm nub`) and the CI matrix.
- 2936f57: Add a `package-names` test and a `scenario:reserved-names` scenario.

  `package-names` publishes, serves and installs unusual names that are valid for existing npm packages (capitals, a leading underscore inside a scope, a scope named like a Windows device name, a leading hyphen). Rejection of names npm does not accept is a pending contract check, enabled with `E2E_PENDING_CONTRACT_CHECKS=package-names`.

  `scenario:reserved-names` uses the mock uplink to proxy packages named like Windows device names, which exist on npmjs, and checks that the registry stays healthy when they are requested with the uplink down. Downloading their tarballs, installing them and publishing such a name locally are pending contract checks, enabled with `E2E_PENDING_CONTRACT_CHECKS=reserved-names`. The `--print-config` config routes the new `nul.*` and `@e2e-uplink/*` patterns to the mock uplink.

  `dist-tags` also adds and removes tags named `aux` and `con`, and the mock uplink now serves scoped packages with the correct tarball file name.

- 59146b3: Add a `upm` package-manager adapter ([upm.sh](https://upm.sh)). upm proxies most
  commands to npm, so the suite exercises only its native `install` and `ci`.
  Registry, auth and the release-age cooldown (`min-release-age=0`) come from the
  project `.npmrc`. Wired into the CLI (`--pm upm`) and the CI matrix.

## 3.3.0

### Minor Changes

- 0b3718f: Add pnpr support to the battery tooling:

  - `--print-config --server pnpr` prints the recommended pnpr config for the
    full battery (pnpr's `registries:` shape; it rejects verdaccio's global
    `packages:` map). The pnpr config has no mock uplink — pnpr registry
    namespaces cannot claim the unscoped dynamic `e2e-uplink-*` names — so run
    pnpr without `--uplink-port` and the uplink tests skip, exactly like docker
    mode.
  - `--skip-test <name>` (repeatable) skips tests by name while still reporting
    them as SKIP, unlike `--test` which hides everything else. Used by
    `run-e2e.sh` to skip-list the tests that fail against the published
    `@pnpm/pnpr` until a release ships the parity fixes.

## 3.2.1

### Patch Changes

- ba3d48a: Make `scenario:minimum-release-age` compatible with pnpm 12:

  - pnpm 12's argument parser rejects the `--frozen-lockfile=false` form; the
    blocked-install phase now uses `--no-frozen-lockfile`, accepted by pnpm 10,
    11 and 12.
  - pnpm 12 no longer blocks new direct dependencies by default — it auto-adds
    them to `minimumReleaseAgeExclude` and proceeds. The scenario now sets
    `minimumReleaseAgeStrict: true` (ignored by pnpm 11) so the cooldown keeps
    failing with `ERR_PNPM_NO_MATURE_MATCHING_VERSION` as asserted.

## 3.2.0

### Minor Changes

- 980bdb6: The pending contract checks (search and tarball npmjs-contract assertions
  that are red against some published Verdaccio versions) can now be enabled
  per run with `E2E_PENDING_CONTRACT_CHECKS` — `true`/`all` for everything, or
  a comma-separated list of scenarios (`tarballs`, `search`), so a registry
  that fixes one family can pin it in CI while the other stays gated.

## 3.1.0

### Minor Changes

- 536ab30: chore: trigger release

## 3.0.0

### Major Changes

- 696bcfb: Drop support for end-of-life package managers:

  - **npm**: only majors 10, 11 and 12 are supported (npm 8 and 9 removed).
    npm 12 is stable now, so the CI matrix runs `npm@12` instead of a pinned
    pre-release.
  - **pnpm**: minimum supported major is 10 (pnpm 8 and 9 removed).
  - **Yarn Classic (v1)**: removed entirely — the `yarn-classic` adapter is gone
    and `--pm yarn-classic` / `--pm yarn1` now fail with a clear error pointing
    to `yarn-modern` (Yarn 3+).

  The npm and pnpm adapters now validate the resolved version and fail fast
  with an explicit error when an unsupported version is requested (or found in
  PATH), instead of running the suite against a client that is no longer
  maintained.

### Minor Changes

- 696bcfb: Add `scenario:search` — a contract battery for `GET /-/v1/search` pinning the
  registry.npmjs.org spec and what npm CLI 12 actually consumes: result shape
  (`maintainers` must be an array), real `total` vs page size, `from`/`size`
  pagination over local results and over results merged with an uplink, 400
  `ERR_TEXT_MISSING` without `text`, ISO 8601 `time`, the npmjs size clamp, and
  a real `npm search --json` on top. The shared mock uplink now implements
  `/-/v1/search` the way npmjs does (it applies `from`/`size` itself and reports
  the real `total`), which is what exposes double pagination in the registry
  under test. The contract checks run independently and are all reported before
  the scenario fails, so one run lists every divergence.

  The checks that are red against every current Verdaccio (real `total`, 400
  without `text`, ISO `time`, merged local+uplink pagination) ship disabled
  behind `PENDING_CONTRACT_CHECKS_ENABLED` so the scenario stays green in CI;
  flip the flag once the registry-side fixes land.

- 696bcfb: Add an HTTP-protocol e2e battery and the harness support it needs:

  - `scenario:tarballs`: publishes a large (~30 MB, incompressible) package and
    exercises the tarball endpoints — full download with Content-Length +
    shasum/integrity verification, repeated client aborts mid-download,
    concurrent downloads, 404s (missing package/version/mismatched filename),
    scoped `%2f`-encoded URLs, and an end-to-end install through the package
    manager.
  - `scenario:metadata`: packument battery — full packument shape (versions,
    dist-tags, readme, time), abbreviated metadata
    (`Accept: application/vnd.npm.install-v1+json`), `ETag`/`If-None-Match`
    → 304 revalidation, `dist.tarball` URL rewriting, scoped `%2f` URLs, 404
    error body, and coherence after publish/unpublish.
  - `scenario:uplink-failure`: starts a controllable mock uplink and verifies
    registry behavior when the uplink is healthy, drops the connection
    mid-tarball (no client hang, no poisoned cache), is slower than the
    configured timeout, or is down (cached packages still served, clean errors
    otherwise). Gated on `--uplink-port` / `E2E_UPLINK_PORT`.
  - New `--print-config` flag printing the recommended registry config for the
    full battery (`max_body_size: 100mb`, mock uplink wiring) so every consuming
    repo starts Verdaccio from the same single source of truth.
  - New `--uplink-port` flag and support for per-test minimum timeouts in
    `TestDefinition`.
  - The whole suite now runs fully offline: the generated config has no npmjs
    uplink, and every test publishes the packages it consumes (install, ci,
    audit, info and search no longer depend on react/is-odd/jquery/npmjs).
    Adapters that cannot publish (deno) get their fixtures through the raw
    registry HTTP API. Project `.npmrc` files disable npm's implicit
    audit/fund requests, and client-side tests always run from a prepared
    project so a stale token in the developer's global `~/.npmrc` cannot break
    them. The audit test skips cleanly when the audit upstream is unreachable.

### Patch Changes

- 696bcfb: Harden `scenario:metadata`: the abbreviated (install-v1) check now asserts
  `_id`, `_rev` and `readmeFilename` are absent (not just `readme` — all of them
  leaked once), and a new sub-test verifies the packument ETag changes after a
  new version is published, so a stuck ETag serving 304 forever fails the suite.
- 696bcfb: Harden the remaining scenarios:

  - `scenario:tarballs`: shasum/integrity assertions are now hard (their absence
    on a locally published version is a bug, not a skip), aborts now exercise
    three depths into the stream (first chunk, 25%, 50%) via a new `onChunk`
    download hook, and two gated contract checks pin that tarball responses
    should advertise `Content-Length` and must not be re-compressed for
    gzip-accepting clients (red against current registries — behind
    `PENDING_CONTRACT_CHECKS_ENABLED`).
  - `scenario:uplink-failure`: new sub-test for an uplink answering 500 (cached
    package still served, unknown fails cleanly, registry stays up), and the
    slow-uplink assertion tightened from 9s to 6s so retry/timeout
    multiplication regressions are caught earlier.
  - `scenario:install-multiple-deps`: the re-install phase now verifies the
    version that actually lands in `node_modules` — `^1.0.0` must resolve to
    1.0.0 even though `dist-tags.latest` points at 2.0.0 (npm/pnpm/bun; yarn
    PnP has no `node_modules`).

## 2.10.4

### Patch Changes

- 268bf03: chore: update dependencies (get-port 7, js-yaml 5, and tooling)

## 2.10.3

### Patch Changes

- 7250c67: Update Yarn modern login tests for Verdaccio without incoming Basic authentication. The login scenario now treats duplicate legacy login as unsupported and uses fresh users for publish and switch-user checks.

## 2.10.2

### Patch Changes

- 513ed8d: fix: support npm 12 in e2e-cli

  npm 12 wraps `npm info <pkg> --json` output in a single-element array instead of
  a bare object, which made the info, deprecate and install-multiple-deps tests read
  an `undefined` package name. Added a `normalizeInfo` helper that unwraps the array
  (backward-compatible with older npm).

  Also pin `min-release-age=0` in the generated project `.npmrc` so npm 12's new
  release-age cooldown — if set in a developer's global `~/.npmrc` — no longer rejects
  the freshly published packages the tests install.

## 2.10.1

### Patch Changes

- c855e2c: Remove the `star`/`unstar` CLI e2e test

  The `star` test (covering both starring and unstarring a package) has been removed, along with the `star`/`stars`/`unstar` command capabilities from the npm and pnpm adapters and the related documentation.

## 2.10.0

### Minor Changes

- 5a179ad: Add a pnpm scenario testing `minimumReleaseAge` with `minimumReleaseAgeExclude`

  A new `scenario:minimum-release-age` exercises pnpm's release-age cooldown (`minimumReleaseAge: 10080`) together with `minimumReleaseAgeExclude` (`@verdaccio/*`, `verdaccio-*`). It verifies that excluded packages install despite being freshly published while a non-excluded fresh package is blocked by the cooldown. The scenario is gated via a new `appliesTo` predicate on `TestDefinition` to pnpm 11.1.0+ (the cooldown is silently ignored in 11.0.x) and is skipped for other package managers.

## 2.9.0

### Minor Changes

- d788be0: feat: disable hardened mode for yarn 4

## 2.8.0

### Minor Changes

- 4986546: Add Bun and Deno package manager adapters for e2e CLI tests
  - Bun: supports publish, install, info, and audit commands
  - Deno: supports install and info commands (reads registry from .npmrc)

## 2.7.0

### Minor Changes

- 5d67472: Add ci test, install-multiple-deps scenario, and audit test improvements
  - Add `ci` test that verifies lockfile-based install (npm ci, pnpm --frozen-lockfile, yarn --frozen-lockfile/--immutable)
  - Add `scenario:install-multiple-deps` scenario that publishes a dependency tree and installs them in a consumer project
  - Restrict audit test to npm only and skip gracefully when the registry does not support the audit endpoint
  - Fix install test to work with npm@7 (removed audit field assertion)
  - Add verdaccio next-7 to CI matrix
  - Update CI to use .nvmrc for node version

## 2.6.0

### Minor Changes

- 881408e: feat: add pnpm v11 support with version-aware command handling

## 2.5.0

### Minor Changes

- c59d6cb: add login e2e for yarn
- 3f6c864: feat: add deprecate support for yarn modern adapter using @verdaccio/yarn-plugin-npm-deprecate
- 20b0092: feat: add ping support for yarn modern adapter using @verdaccio/yarn-plugin-npm-ping

## 2.4.0

### Minor Changes

- ad5b749: Replace `got` HTTP client with Node.js built-in `fetch`. Removes `got`, `p-cancelable` dependencies and pnpm overrides. Requires Node.js 18+.

## 2.3.0

### Minor Changes

- 92a6041: feat: add temp folder

## 2.2.0

### Minor Changes

- 43b958f: feat: add versions

## 2.1.1

### Patch Changes

- f2fe5f8: fix: add build folder

## 2.1.0

### Minor Changes

- 2d37347: Add dual CJS/ESM output format for both packages. Build now produces `build/esm/` (ES modules) and `build/cjs/` (CommonJS) via Vite 8 with separate rollup output configs. Package exports map `import` to ESM and `require` to CJS.

## 2.0.0

### Major Changes

- cfc77c9: feat: first release
