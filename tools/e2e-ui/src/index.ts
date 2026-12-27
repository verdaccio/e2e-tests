import { appendFileSync } from 'fs';

import { DEFAULT_FEATURES, mergeFeatures } from './features';
import {
  OriginProxyInput,
  OriginProxyResult,
  PublishPackageResult,
  PublishPackageTaskInput,
  UnpublishPackageInput,
  UnpublishPackageResult,
  cleanupPublished,
  publishPackage,
  startOriginProxy,
  stopOriginProxies,
  unpublishPackage,
} from './tasks';
import { DEFAULT_SELECTORS, DEFAULT_TEST_IDS, mergeSelectors, mergeTestIds } from './testIds';
// Re-export for convenience
import {
  changePasswordTests,
  detailTests,
  failureModeTests,
  homeDetailUxTests,
  homeTests,
  i18nKeyTests,
  layoutTests,
  manifestRenderingTests,
  provenanceTests,
  publicOriginTests,
  publishTests,
  searchTests,
  sessionTests,
  settingsTests,
  signinTests,
  signupTests,
} from './tests';
import { RegistryConfig, RegistryTaskResult, VerdaccioUiOptions } from './types';

export type { RegistryConfig, RegistryTaskResult, VerdaccioUiOptions } from './types';
export type {
  OriginProxyInput,
  OriginProxyResult,
  PublishPackageInput,
  PublishPackageTaskInput,
  PublishPackageResult,
  UnpublishPackageInput,
  UnpublishPackageResult,
} from './tasks';
export type { DeepPartial, Selectors, TestIds } from './testIds';
export type { Features } from './features';
export { DEFAULT_SELECTORS, DEFAULT_TEST_IDS } from './testIds';
export { DEFAULT_FEATURES, maybeIt } from './features';
export { publishPackage, cleanupPublished, unpublishPackage } from './tasks';
export {
  homeTests,
  signinTests,
  publishTests,
  searchTests,
  settingsTests,
  layoutTests,
  changePasswordTests,
  detailTests,
  failureModeTests,
  i18nKeyTests,
  manifestRenderingTests,
  sessionTests,
  signupTests,
  homeDetailUxTests,
  provenanceTests,
  prefixedRoutingTests,
  publicOriginTests,
  prefixedPublicOriginTests,
} from './tests';

/**
 * Build a full RegistryConfig from user-provided options with defaults.
 *
 * `testIds` and `selectors` are deep-merged per section with the
 * defaults in `./testIds`. Consumers targeting a non-default Verdaccio
 * build can override just the fields that drifted:
 *
 *   createRegistryConfig({
 *     registryUrl: 'http://localhost:4873',
 *     testIds: {
 *       header: { settingsTooltip: 'my-new-settings-btn' },
 *     },
 *   });
 */
export function createRegistryConfig(options: VerdaccioUiOptions): RegistryConfig {
  const url = new URL(options.registryUrl);
  return {
    registryUrl: options.registryUrl,
    port: options.port ?? (parseInt(url.port, 10) || 4873),
    credentials: options.credentials ?? { user: 'test', password: 'test' },
    title: options.title ?? 'Verdaccio',
    testIds: mergeTestIds(DEFAULT_TEST_IDS, options.testIds),
    selectors: mergeSelectors(DEFAULT_SELECTORS, options.selectors),
    features: mergeFeatures(DEFAULT_FEATURES, options.features),
  };
}

/**
 * Register Verdaccio Cypress tasks in setupNodeEvents.
 *
 * Usage in cypress.config.ts:
 *   import { setupVerdaccioTasks } from '@verdaccio/e2e-ui';
 *
 *   export default defineConfig({
 *     e2e: {
 *       setupNodeEvents(on) {
 *         setupVerdaccioTasks(on, { registryUrl: 'http://localhost:4873' });
 *       },
 *     },
 *   });
 */
export function setupVerdaccioTasks(on: Cypress.PluginEvents, options: VerdaccioUiOptions): void {
  const config = createRegistryConfig(options);

  // GitHub Actions Step Summary
  on('after:run', (results) => {
    const summaryFile = process.env.GITHUB_STEP_SUMMARY;
    if (!summaryFile || !results || !('runs' in results)) return;

    const cypressResults = results as CypressCommandLine.CypressRunResult;
    const lines: string[] = [];

    lines.push('## UI E2E Test Results\n');
    lines.push('| Spec | Tests | Passing | Failing | Pending | Duration |');
    lines.push('|------|-------|---------|---------|---------|----------|');

    for (const run of cypressResults.runs) {
      const specName = run.spec.relative || run.spec.name;
      const stats = run.stats;
      const icon = stats.failures > 0 ? '❌' : '✅';
      const dur = stats.duration ? `${(stats.duration / 1000).toFixed(1)}s` : '-';
      lines.push(
        `| ${icon} ${specName} | ${stats.tests} | ${stats.passes} | ${stats.failures} | ${stats.pending} | ${dur} |`
      );
    }

    lines.push('');
    const totals = cypressResults.totalTests ?? 0;
    const passed = cypressResults.totalPassed ?? 0;
    const failed = cypressResults.totalFailed ?? 0;
    const pending = cypressResults.totalPending ?? 0;
    const emoji = failed > 0 ? '❌' : '✅';
    lines.push(
      `${emoji} **${passed} passed**, **${failed} failed**, **${pending} pending** (${totals} total)\n`
    );

    appendFileSync(summaryFile, lines.join('\n'));
  });

  on('task', {
    registry(): RegistryTaskResult {
      return {
        registryUrl: config.registryUrl,
        port: config.port,
      };
    },
    /**
     * Publish a throwaway package to the registry.
     *
     * Usage from a Cypress spec:
     *
     *   cy.task('publishPackage', { pkgName: '@verdaccio/pkg-scoped' });
     *
     * Any field not provided falls back to the values configured here
     * (registryUrl, credentials). The task returns a PublishPackageResult.
     */
    async publishPackage(input: PublishPackageTaskInput): Promise<PublishPackageResult> {
      return publishPackage({
        registryUrl: input.registryUrl ?? config.registryUrl,
        credentials: input.credentials ?? config.credentials,
        pkgName: input.pkgName,
        version: input.version,
        dependencies: input.dependencies,
        devDependencies: input.devDependencies,
        manifest: input.manifest,
        unique: input.unique,
      });
    },
    /**
     * Remove a temp project folder returned by a previous publishPackage
     * call. Returns null (Cypress tasks must return something serializable).
     *
     *   cy.task('cleanupPublished', result.tempFolder);
     */
    async cleanupPublished(tempFolder: string): Promise<null> {
      await cleanupPublished(tempFolder);
      return null;
    },
    /**
     * Unpublish a package from the registry so the next test starts
     * from a clean slate. Accepts either a package name or a full input
     * object (to reuse a prior tempFolder's token).
     *
     *   cy.task('unpublishPackage', '@verdaccio/pkg-scoped');
     *   cy.task('unpublishPackage', { pkgName, tempFolder });
     */
    async unpublishPackage(
      input:
        | string
        | (Omit<UnpublishPackageInput, 'registryUrl'> & {
            registryUrl?: string;
          })
    ): Promise<UnpublishPackageResult> {
      const normalized =
        typeof input === 'string'
          ? { pkgName: input, registryUrl: config.registryUrl }
          : { ...input, registryUrl: input.registryUrl ?? config.registryUrl };
      return unpublishPackage(normalized);
    },
    /**
     * Start a reverse proxy that hides the browser's address from the
     * registry. Returns the URL to visit and the origin the server derives.
     *
     *   cy.task('startOriginProxy', { name: 'rewritten-host' });
     */
    async startOriginProxy(input: OriginProxyInput): Promise<OriginProxyResult> {
      return startOriginProxy({ ...input, target: input.target ?? config.registryUrl });
    },
    /** Stop every proxy started by `startOriginProxy`. */
    async stopOriginProxies(): Promise<null> {
      await stopOriginProxies();
      return null;
    },
    /**
     * Set `VERDACCIO_PUBLIC_URL` for registries that run inside the Cypress
     * process, such as the `startRoutingRegistry` fixture; `null` removes it.
     */
    setPublicUrl(url: string | null): null {
      if (url === null) delete process.env.VERDACCIO_PUBLIC_URL;
      else process.env.VERDACCIO_PUBLIC_URL = url;
      return null;
    },
  });
}

/**
 * Register all Verdaccio UI tests.
 *
 * Usage in a spec file:
 *   import { registerAllTests, createRegistryConfig } from '@verdaccio/e2e-ui';
 *
 *   const config = createRegistryConfig({ registryUrl: 'http://localhost:4873' });
 *   registerAllTests(config);
 *
 * Or pick individual suites:
 *   import { homeTests, signinTests } from '@verdaccio/e2e-ui';
 *
 *   const config = createRegistryConfig({ registryUrl: 'http://localhost:4873' });
 *   homeTests(config);
 *   signinTests(config);
 */
export function registerAllTests(config: RegistryConfig): void {
  homeTests(config);
  signinTests(config);
  layoutTests(config);
  searchTests(config);
  settingsTests(config);
  publishTests(config);
  detailTests(config);
  failureModeTests(config);
  i18nKeyTests(config);
  manifestRenderingTests(config);
  sessionTests(config);
  signupTests(config);
  homeDetailUxTests(config);
  provenanceTests(config);
  publicOriginTests(config);
  changePasswordTests(config);
}
