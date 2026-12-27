// @ts-ignore — resolved at runtime after build
import { createRegistryConfig, publicOriginTests } from '../../tools/e2e-ui/build/esm/index.js';

const registryUrl = Cypress.env('VERDACCIO_URL') || 'http://localhost:4873';
// needs a build with verdaccio/verdaccio#6606; PUBLIC_ORIGIN_UI=true turns it on
const enabled = String(Cypress.env('PUBLIC_ORIGIN_UI')) === 'true';
const config = createRegistryConfig({
  registryUrl,
  features: { publicOrigin: { rewrittenHost: enabled } },
});

publicOriginTests(config);
