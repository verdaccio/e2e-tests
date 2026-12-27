/// <reference types="cypress" />
import { maybeIt } from '../features';
import type { OriginProxyInput, OriginProxyResult } from '../tasks';
import type { RegistryConfig } from '../types';
import { getSearchInput } from './search';

/**
 * The web UI must load everything from the origin that served the page.
 *
 * The registry derives its own address from the request (`Host`,
 * `X-Forwarded-Proto`) or from `VERDACCIO_PUBLIC_URL`. Behind a proxy that
 * address may be one the browser cannot reach, so it must only be used for
 * display and never for requests. Every other suite opens the registry
 * directly, where both addresses are the same and a mix-up goes unnoticed.
 *
 * See verdaccio/verdaccio#4795.
 */

type Deployment = OriginProxyResult;
type FixtureUrl = 'registryUrl' | 'publishUrl';

const OK = [200, 304];
const PKG_NAME = '@verdaccio/public-origin-fixture';
const PKG_SLUG = 'public-origin-fixture';

const describeIf = (enabled: boolean) => (enabled ? describe : describe.skip);

/** Publishes the fixture package once per suite and removes it afterwards. */
function useFixturePackage(getRegistryUrl: () => string) {
  let tempFolder: string | undefined;

  before(() => {
    cy.then(() =>
      cy.task('publishPackage', {
        registryUrl: getRegistryUrl(),
        pkgName: PKG_NAME,
        version: '1.0.0',
        unique: true,
      })
    ).then((result) => {
      tempFolder = result.tempFolder;
    });
  });

  after(() => {
    cy.task('unpublishPackage', {
      registryUrl: getRegistryUrl(),
      pkgName: PKG_NAME,
      tempFolder,
    });
    if (tempFolder) cy.task('cleanupPublished', tempFolder);
  });
}

/** Reads the options that the server hands over to the UI. */
function requestUiOptions(url: string) {
  return cy
    .request(`${url}/-/static/ui-options.js`)
    .then(({ body }) => JSON.parse(body.slice(body.indexOf('=') + 1).replace(/;\s*$/, '')));
}

/** The flows that make requests, checked against the address the browser uses. */
function registerFlows(
  config: RegistryConfig,
  getDeployment: () => Deployment,
  { forms }: { forms: boolean }
) {
  const { features, selectors, testIds, credentials } = config;
  const { header, package: pkg } = testIds;
  let misdirected: string[];

  const expectNoMisdirectedRequests = () => {
    cy.then(() => {
      expect(misdirected, 'requests to the address the server sees').to.deep.equal([]);
    });
  };

  const login = () =>
    cy.login(credentials.user, credentials.password, {
      loginButton: header.loginButton,
      ...selectors.loginDialog,
    });

  beforeEach(() => {
    const { url, serverOrigin } = getDeployment();
    misdirected = [];
    cy.intercept({ url: `${serverOrigin}/**` }, (request) => {
      misdirected.push(request.url);
      request.destroy();
    });
    // absolute on purpose: a request to any other origin does not match
    cy.intercept('GET', `${url}/-/verdaccio/data/packages*`).as('packages');
    cy.intercept('GET', `${url}/-/verdaccio/data/sidebar/**`).as('sidebar');
    cy.intercept('GET', `${url}/-/verdaccio/data/package/readme/**`).as('readme');
    // only the complete query: earlier ones are cancelled while typing
    cy.intercept('GET', `${url}/-/verdaccio/data/search/${PKG_SLUG}*`).as('search');
    cy.intercept('POST', `${url}/-/verdaccio/sec/login`).as('login');
    cy.intercept('GET', `${url}/**/*.tgz`).as('tarball');
  });

  it('serves a page whose assets resolve to the origin of the page', () => {
    const { url, serverOrigin } = getDeployment();
    cy.request(`${url}/`).then(({ body }) => {
      expect(body).not.to.include(serverOrigin);

      const page = new DOMParser().parseFromString(body, 'text/html');
      const base = page.querySelector('base')?.getAttribute('href');
      expect(base, 'base href').to.equal(`${new URL(url).pathname.replace(/\/$/, '')}/`);

      const assets = [...page.querySelectorAll('script[src], link[href]')]
        .map((element) => element.getAttribute('src') ?? element.getAttribute('href') ?? '')
        .filter((asset) => asset.includes('-/static/'));
      expect(assets, 'assets of the page').not.to.have.length(0);
      assets.forEach((asset) => {
        const { href } = new URL(asset, new URL(base!, url));
        expect(href.startsWith(`${url}/-/static/`), `${asset} is under ${url}`).to.equal(true);
        cy.request(href).its('status').should('eq', 200);
      });
    });
  });

  it('lists the packages and navigates to one', () => {
    const { url } = getDeployment();
    cy.visit(`${url}/`);
    cy.wait('@packages').its('response.statusCode').should('be.oneOf', OK);
    cy.contains(`[data-testid="${pkg.title}"]`, PKG_NAME).should('be.visible').click();
    cy.location('href').should('include', `${url}/-/web/detail/${PKG_NAME}`);
    cy.wait('@sidebar').its('response.statusCode').should('be.oneOf', OK);
    cy.wait('@readme').its('response.statusCode').should('be.oneOf', OK);
    expectNoMisdirectedRequests();
  });

  it('opens a package from a direct link and after a reload', () => {
    const { url } = getDeployment();
    cy.visit(`${url}/-/web/detail/${PKG_NAME}`);
    cy.wait('@sidebar').its('response.statusCode').should('be.oneOf', OK);
    cy.getByTestId(pkg.sidebar).should('be.visible');
    cy.reload();
    cy.wait('@sidebar').its('response.statusCode').should('be.oneOf', OK);
    cy.getByTestId(pkg.sidebar).should('be.visible');
    cy.location('href').should('include', `${url}/-/web/detail/${PKG_NAME}`);
    expectNoMisdirectedRequests();
  });

  it('logs in', () => {
    cy.visit(`${getDeployment().url}/`);
    login();
    cy.wait('@login').its('response.statusCode').should('be.oneOf', [200, 201]);
    cy.getByTestId(header.logInDialogIcon).click();
    cy.getByTestId(header.greetingsLabel).contains(credentials.user);
    expectNoMisdirectedRequests();
  });

  it('searches', () => {
    cy.visit(`${getDeployment().url}/`);
    getSearchInput().clear().type(PKG_SLUG, { delay: 30 });
    cy.wait('@search').its('response.statusCode').should('be.oneOf', OK);
    expectNoMisdirectedRequests();
  });

  maybeIt(features.publish.downloadTarball)('downloads a tarball', () => {
    cy.visit(`${getDeployment().url}/-/web/detail/${PKG_NAME}`);
    cy.wait('@sidebar');
    cy.getByTestId(pkg.downloadTarballBtn).should('be.visible').click();
    cy.wait('@tarball').its('response.statusCode').should('be.oneOf', OK);
    expectNoMisdirectedRequests();
  });

  if (!forms) return;

  maybeIt(features.signup.happyPath)('creates a user', () => {
    const { url } = getDeployment();
    const { signup } = selectors;
    const username = `e2e-origin-${Date.now()}`;
    cy.intercept('PUT', `${url}/-/verdaccio/sec/signup`).as('signup');
    cy.visit(`${url}/-/web/add-user`);
    cy.get(signup.usernameInput).type(username);
    cy.get(signup.passwordInput).type('e2e-password');
    cy.get(signup.emailInput).type(`${username}@example.com`);
    cy.get(signup.submitButton).should('not.be.disabled').click();
    cy.wait('@signup').its('response.statusCode').should('be.oneOf', [200, 201]);
    expectNoMisdirectedRequests();
  });

  maybeIt(features.changePassword.wrongOldPassword)(
    'sends the change password form',
    function (this: Mocha.Context) {
      const { url } = getDeployment();
      requestUiOptions(url).then((options) => {
        // the page only exists when the server enables the flag
        if (!options.flags?.changePassword) this.skip();
      });
      cy.intercept('PUT', `${url}/-/verdaccio/sec/reset_password`).as('reset');
      cy.visit(`${url}/`);
      login();
      cy.wait('@login');
      cy.getByTestId(header.logInDialogIcon).should('be.visible');
      cy.visit(`${url}/-/web/change-password`);
      cy.get('input[name="oldPassword"]').type('definitely-wrong-xyz');
      cy.get('form').then(($form) => {
        // released UIs also ask for the username
        const $username = $form.find('input[name="username"]');
        if ($username.length) cy.wrap($username).type(credentials.user);
      });
      cy.get('input[name="newPassword"]').type('newSecretPass123');
      cy.get('input[name="confirmPassword"]').type('newSecretPass123');
      cy.get('form button[type="submit"]').should('not.be.disabled').click();
      // rejected on purpose, so the password of the shared user does not change
      cy.wait('@reset').its('response.statusCode').should('be.within', 400, 599);
      expectNoMisdirectedRequests();
    }
  );
}

/**
 * Runs against the configured registry, through proxies started by the
 * `startOriginProxy` task. Needs no server fixture.
 */
export function publicOriginTests(config: RegistryConfig) {
  const enabled = config.features.publicOrigin.rewrittenHost;

  const scenarios: Array<{ title: string; proxy: OriginProxyInput }> = [
    {
      title: 'when the proxy rewrites the Host header',
      proxy: { name: 'rewritten-host' },
    },
    {
      // the reverse of HTTPS terminated at the proxy: no certificate needed
      title: 'when the server derives another protocol',
      proxy: { name: 'other-protocol', host: false, forwardedProto: 'https' },
    },
  ];

  describeIf(enabled)('web UI on an origin the server does not know', () => {
    useFixturePackage(() => config.registryUrl);

    after(() => {
      cy.task('stopOriginProxies');
    });

    scenarios.forEach(({ title, proxy }) => {
      describe(title, () => {
        let deployment: Deployment;

        before(() => {
          cy.task('startOriginProxy', proxy).then((result) => {
            deployment = result;
          });
        });

        registerFlows(config, () => deployment, { forms: true });
      });
    });

    describe('when the registry is reached through several hosts', () => {
      let first: Deployment;
      let second: Deployment;

      before(() => {
        cy.task('startOriginProxy', { name: 'first-host', host: 'first.internal.invalid' }).then(
          (result) => {
            first = result;
          }
        );
        cy.task('startOriginProxy', { name: 'second-host', host: 'second.internal.invalid' }).then(
          (result) => {
            second = result;
          }
        );
      });

      // the page is cached on the server: a visit must not decide what others get
      it('never serves a page or options that belong to another host', () => {
        [first, second, first].forEach((current) => {
          const other = current === first ? second : first;
          ['/', '/-/static/ui-options.js'].forEach((path) => {
            cy.request(`${current.url}${path}`)
              .its('body')
              .should('not.include', new URL(other.serverOrigin).host);
          });
        });
      });

      ['first', 'second'].forEach((name) => {
        it(`loads the packages through the ${name} host after the other one was used`, () => {
          const [current, other] = name === 'first' ? [first, second] : [second, first];
          cy.intercept('GET', `${current.url}/-/verdaccio/data/packages*`).as('packages');
          cy.request(`${other.url}/`);
          cy.visit(`${current.url}/`);
          cy.wait('@packages').its('response.statusCode').should('be.oneOf', OK);
          cy.contains(`[data-testid="${config.testIds.package.title}"]`, PKG_NAME).should(
            'be.visible'
          );
        });
      });
    });
  });
}

/** Starts the consumer's server fixture and makes sure its test user exists. */
function startFixture(config: RegistryConfig, urlPrefix: string | null) {
  cy.task('stopRoutingRegistry');
  return cy
    .task<{ registryUrl: string; publishUrl: string }>('startRoutingRegistry', { urlPrefix })
    .then((fixture) => {
      const { user, password } = config.credentials;
      cy.request({
        method: 'PUT',
        url: `${fixture.publishUrl}/-/user/org.couchdb.user:${user}`,
        body: { name: user, password },
      });
      return cy.wrap(fixture, { log: false });
    });
}

/**
 * The same flows under a path. Needs the `startRoutingRegistry` and
 * `stopRoutingRegistry` tasks of `prefixedRoutingTests`.
 */
export function prefixedPublicOriginTests(config: RegistryConfig) {
  const { prefixed, publicUrlPath } = config.features.publicOrigin;
  const PREFIX = '/registry';

  const stopAll = () => {
    cy.task('stopOriginProxies');
    cy.task('stopRoutingRegistry');
    cy.task('setPublicUrl', null);
  };

  const prefixedScenarios: Array<{ title: string; proxy: OriginProxyInput; target: FixtureUrl }> = [
    {
      title: 'when the proxy rewrites the Host header and removes the prefix',
      proxy: { name: 'prefix-removed', stripPrefix: PREFIX },
      target: 'publishUrl',
    },
    {
      title: 'when the proxy rewrites the Host header and keeps the prefix',
      proxy: { name: 'prefix-kept' },
      target: 'registryUrl',
    },
    {
      title: 'when the server derives another protocol',
      proxy: {
        name: 'prefix-other-protocol',
        host: false,
        forwardedProto: 'https',
        stripPrefix: PREFIX,
      },
      target: 'publishUrl',
    },
  ];

  describeIf(prefixed)('web UI under url_prefix on an origin the server does not know', () => {
    let fixture: Record<FixtureUrl, string>;

    before(() => {
      cy.task('setPublicUrl', null);
      startFixture(config, PREFIX).then((result) => {
        fixture = result;
      });
    });
    useFixturePackage(() => fixture.publishUrl);
    after(stopAll);

    prefixedScenarios.forEach(({ title, proxy, target }) => {
      describe(title, () => {
        let deployment: Deployment;

        before(() => {
          cy.task('startOriginProxy', { ...proxy, target: new URL(fixture[target]).origin }).then(
            (result) => {
              // a proxy that keeps the prefix does not add it to the URL
              const url = proxy.stripPrefix ? result.url : `${result.url}${PREFIX}`;
              deployment = { ...result, url };
            }
          );
        });

        registerFlows(config, () => deployment, { forms: false });
      });
    });
  });

  const PUBLIC_ORIGIN = 'https://registry.example.invalid';

  [`${PUBLIC_ORIGIN}${PREFIX}`, `${PUBLIC_ORIGIN}${PREFIX}/`].forEach((publicUrl) => {
    describeIf(publicUrlPath)(`web UI with ${publicUrl} as public URL`, () => {
      let fixture: Record<FixtureUrl, string>;
      let deployment: Deployment;

      before(() => {
        cy.task('setPublicUrl', publicUrl);
        startFixture(config, null).then((result) => {
          fixture = result;
        });
        cy.then(() =>
          cy.task('startOriginProxy', {
            name: 'public-url',
            target: fixture.publishUrl,
            stripPrefix: PREFIX,
          })
        ).then(({ url }) => {
          deployment = { url, serverOrigin: PUBLIC_ORIGIN };
        });
      });
      useFixturePackage(() => fixture.publishUrl);
      after(stopAll);

      it('gives the UI the public URL as base, ending in a slash', () => {
        // with a prefix the path of the public URL is replaced and nothing is tested
        requestUiOptions(deployment.url).then((options) => {
          expect(options.url_prefix ?? '', 'url_prefix of the fixture').to.be.oneOf(['', '/']);
          expect(options.base).to.equal(`${PUBLIC_ORIGIN}${PREFIX}/`);
        });
      });

      it('keeps the path of the public URL in the tarball URLs', () => {
        cy.request(`${deployment.url}/${PKG_NAME}`).then(({ body }) => {
          const tarballs = Object.values<any>(body.versions).map(({ dist }) => dist.tarball);
          expect(tarballs).not.to.have.length(0);
          tarballs.forEach((tarball: string) => {
            const expected = `${PUBLIC_ORIGIN}${PREFIX}/${PKG_NAME}/-/`;
            expect(tarball.slice(0, expected.length)).to.equal(expected);
            // the proxy stands for the public URL, so the same path must download
            cy.request({
              url: tarball.replace(`${PUBLIC_ORIGIN}${PREFIX}`, deployment.url),
              encoding: 'binary',
            })
              .its('status')
              .should('eq', 200);
          });
        });
      });

      registerFlows(config, () => deployment, { forms: false });
    });
  });
}
