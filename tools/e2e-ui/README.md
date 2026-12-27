# @verdaccio/e2e-ui

Reusable Cypress test suites for the Verdaccio web UI. Targets Verdaccio.

## Install

```bash
pnpm add -D @verdaccio/e2e-ui cypress
```

## Wire up

`cypress.config.ts`:

```ts
import { defineConfig } from 'cypress';

import { setupVerdaccioTasks } from '@verdaccio/e2e-ui';

const registryUrl = process.env.VERDACCIO_URL || 'http://localhost:4873';

export default defineConfig({
  e2e: {
    baseUrl: registryUrl,
    supportFile: 'cypress/support/e2e.ts',
    specPattern: 'cypress/e2e/**/*.cy.ts',
    setupNodeEvents(on) {
      setupVerdaccioTasks(on, { registryUrl });
    },
  },
  env: { VERDACCIO_URL: registryUrl },
});
```

`cypress/support/e2e.ts`:

```ts
import '@verdaccio/e2e-ui/commands';
```

Spec file (one per suite, or use `registerAllTests`):

```ts
import { createRegistryConfig, homeTests } from '@verdaccio/e2e-ui';

const config = createRegistryConfig({
  registryUrl: Cypress.env('VERDACCIO_URL'),
});

homeTests(config);
```

## Available suites

| Export                      | Covers                                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `homeTests`                 | Empty-registry landing page, help card, 404                                                                                                         |
| `signinTests`               | Login dialog, greeting, logout                                                                                                                      |
| `layoutTests`               | `/-/static/ui-options.js` health, header chrome, footer                                                                                             |
| `searchTests`               | Search input, query fires, empty state, clear                                                                                                       |
| `settingsTests`             | Settings dialog, language picker, language switch                                                                                                   |
| `publishTests`              | Publishes via `cy.task`, asserts readme / sidebar / tabs                                                                                            |
| `provenanceTests`           | "Provenance" sidebar chip + dialog for versions carrying `dist.attestations` / `dist.signatures` (9.x, behind `features.provenance.sidebarSection`) |
| `publicOriginTests`         | Requests stay on the origin of the page behind a proxy (behind `features.publicOrigin.rewrittenHost`)                                               |
| `prefixedPublicOriginTests` | The same under `url_prefix` and with `VERDACCIO_PUBLIC_URL`; needs a server fixture                                                                 |

## Configuration

### Prefixed routing fixture

`prefixedRoutingTests(config)` checks a registry mounted under a URL prefix with
asynchronous middleware. Register it explicitly; `registerAllTests` does not
include it because it needs a dedicated server fixture.

```ts
import { createRegistryConfig, prefixedRoutingTests } from '@verdaccio/e2e-ui';

prefixedRoutingTests(createRegistryConfig({ registryUrl: 'http://localhost:4873' }));
```

Alongside `setupVerdaccioTasks`, register these tasks in `setupNodeEvents`:

- `startRoutingRegistry`: start an isolated instance of the Verdaccio build under
  test with asynchronous middleware. Return `{ registryUrl, publishUrl }`, where
  `registryUrl` includes the actual Express mount prefix (for example,
  `http://127.0.0.1:4874/registry`) and `publishUrl` reaches the same instance for
  publishing the fixture package. These URLs override the configured registry URL
  for this suite.
- `stopRoutingRegistry`: close the server, remove its temporary storage, and
  return `null`. It must be safe to call more than once. Also call it from
  `after:spec` so interrupted or failed tests do not leave the fixture running.

The consumer owns the server fixture so it tests its own Verdaccio build and
middleware plugin. The shared suite publishes a scoped package, checks the
prefixed package list, detail URL, sidebar, README, and ping, then cleans up the
publish directory and stops the fixture. Normal `testIds` overrides apply.

### Public origin suites

Behind a proxy, the address the browser uses and the one the registry sees can
differ. These suites check that the web UI only makes requests to the origin that
served the page: page assets, package list, detail page (navigation, direct link
and reload), login, search and tarball download. The other suites open the
registry directly, so they cannot notice a mix-up.

`publicOriginTests(config)` needs no fixture. It starts its own proxies in front
of `registryUrl` and also covers the sign-up and change password forms when those
features are enabled, and one registry reached through several hosts.
`registerAllTests` includes it.

`prefixedPublicOriginTests(config)` repeats the checks under `url_prefix` and with
a `VERDACCIO_PUBLIC_URL` that has a path. Register it explicitly: it uses the
[prefixed routing fixture](#prefixed-routing-fixture), with two additions for
`features.publicOrigin.publicUrlPath`:

- `startRoutingRegistry` receives `{ urlPrefix }`. With `null` it must start the
  registry without `url_prefix`.
- The registry must run inside the Cypress process, where the `setPublicUrl` task
  sets the variable.

All of them are disabled by default because released builds fail them. Enable
them on builds with verdaccio/verdaccio#6606:

```ts
createRegistryConfig({
  registryUrl,
  features: { publicOrigin: { rewrittenHost: true, prefixed: true, publicUrlPath: true } },
});
```

### Registry options

```ts
createRegistryConfig({
  registryUrl: 'http://localhost:4873',
  credentials: { user: 'test', password: 'test' }, // optional
  testIds: { header: { settingsTooltip: 'my-btn' } }, // optional per-field override
  selectors: { loginDialog: { submitButton: '#go' } }, // optional per-field override
  features: { publish: { privateDownloadTarball: true } }, // optional feature flags
});
```

Every data-testid referenced by the suites is configurable. See
[`src/testIds.ts`](./src/testIds.ts) for the full `TestIds` + `Selectors`
shapes and defaults. Overrides are merged per section — unspecified fields
inherit from `DEFAULT_TEST_IDS` / `DEFAULT_SELECTORS`.

`features.publish.privateDownloadTarball` is disabled by default for
compatibility with Verdaccio 6.x. Enable it when testing Verdaccio 7.x or 9.x
builds that support Web UI bearer tokens on protected package tarball routes.

`features.provenance.sidebarSection` is disabled by default: the "Provenance"
sidebar section ships with the 9.x UI (verdaccio/verdaccio#6447). Enable it on
master and on 7.x once it consumes that `@verdaccio/ui-theme`.

## `publishPackage` task

Publishes a throwaway package so downstream specs have something to assert on.

```ts
cy.task('publishPackage', {
  pkgName: '@verdaccio/pkg-scoped',
  version: '1.0.0',
  dependencies: { debug: '4.0.0' },
  unique: true, // appends -t<timestamp> so reruns don't collide on 403
}).then((result) => {
  // result: { pkgName, version, tempFolder, stdout, stderr, exitCode }
});

// in after():
cy.task('cleanupPublished', tempFolder);
```

Under the hood: creates a throwaway user via `PUT /-/user/...`, scaffolds a
temp project with an `.npmrc` carrying the legacy auth token, spawns
`npm publish --tag latest`.

## Verdaccio config requirements

```yaml
web:
  enable: true
  login: true
  showSettings: true # required by settingsTests

userRateLimit:
  windowMs: 1000
  max: 10000 # default (1000 / 15min) is too tight for a full suite run

packages:
  '**':
    access: $all
    publish: $anonymous $authenticated
    unpublish: $anonymous $authenticated
    proxy: npmjs
```

Restart Verdaccio after changing these — it reads them at startup.

## Custom commands

- `cy.getByTestId(selector)` — shortcut for `cy.get('[data-testid=<selector>]')`
- `cy.login(user, password, selectors?)` — fills + submits the login dialog;
  pass `selectors` to override form field IDs for non-default builds

Task calls are strongly typed — `cy.task('publishPackage', …)` returns
`Chainable<PublishPackageResult>`, unknown task names fail at compile time.

## License

MIT
