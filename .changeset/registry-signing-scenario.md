---
'@verdaccio/e2e-cli': minor
---

Add `scenario:registry-signing`: publishes a package with the client under test and verifies that
the registry signed it with a key it serves on `/-/npm/v1/keys`, that the signature verifies over
`name@version:integrity`, and that `audit signatures` passes for it (npm, pnpm 11.28+), also in a
project that mixes it with a package signed by the uplink. It skips against a registry that does not
serve keys or does not sign the packages published to it.
