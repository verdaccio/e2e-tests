---
'@verdaccio/e2e-ui': minor
---

Add suites that check the web UI when the registry is behind a proxy and does
not know the address the browser uses. `publicOriginTests` runs against any
registry, and `prefixedPublicOriginTests` covers `url_prefix` and
`VERDACCIO_PUBLIC_URL`. Both are off by default: enable `features.publicOrigin`
on builds that load everything from the origin of the page.

Add the `startOriginProxy`, `stopOriginProxies` and `setPublicUrl` tasks.
