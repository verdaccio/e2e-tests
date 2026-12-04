import assert from 'assert';
import { createPublicKey, createVerify } from 'crypto';

import { PackageManagerAdapter, TestContext, TestDefinition } from '../types';
import { MockUplink } from '../utils/mock-uplink';
import { trace } from '../utils/process';
import { buildPackageTarball, publishLocalPackage } from '../utils/publish';

/**
 * Scenario: registry-signing
 *
 * A registry that publishes signing keys is expected by npm to sign every
 * package it serves, including the ones published to it. This scenario
 * publishes a package with the client under test and checks that the registry
 * signed it with a key it serves on `/-/npm/v1/keys`.
 *
 * On Verdaccio that needs `flags.signatures: true` and a `security.signing.key`.
 * A registry that does not serve keys, or serves them without signing what is
 * published to it, makes the scenario skip cleanly.
 *
 *   - the published version carries a sha512 integrity and a signature
 *   - the signature verifies with the key the registry serves, the way pacote does
 *   - `audit signatures` passes for the published package (npm, pnpm 11.28+)
 *   - and for a project mixing it with a package signed by the uplink (npm, with --uplink-port)
 */

type RegistryKey = { keyid: string; key: string; expires: string | null };
type Dist = { integrity?: string; signatures?: { keyid: string; sig: string }[] };

const SIGNED = /(\d+) packages? (?:has|have) .*verified.* registry signatures?/;

function uplinkPort(): number {
  return parseInt(process.env.E2E_UPLINK_PORT || '', 10);
}

// `pnpm audit signatures` is checked from 11.28, the first release it was run against
function canAuditSignatures(adapter: PackageManagerAdapter): boolean {
  if (adapter.type === 'npm') {
    return true;
  }
  const match = adapter.name.match(/^pnpm@(\d+)\.(\d+)/);
  if (adapter.type !== 'pnpm' || !match) {
    return false;
  }
  const major = parseInt(match[1], 10);
  return major > 11 || (major === 11 && parseInt(match[2], 10) >= 28);
}

async function fetchDist(ctx: TestContext, name: string, version: string): Promise<Dist> {
  const response = await fetch(`${ctx.registryUrl}/${name}`);
  assert.strictEqual(response.status, 200, `Expected 200 for ${name}, got ${response.status}`);
  const packument = (await response.json()) as { versions: Record<string, { dist: Dist }> };
  return packument.versions[version].dist;
}

async function auditSignatures(
  ctx: TestContext,
  label: string,
  dependencies: Record<string, string>
): Promise<number> {
  const { tempFolder } = await ctx.adapter.prepareProject(
    `e2e-registry-signing-consumer-${ctx.runId}-${label}`,
    '1.0.0',
    ctx.registryUrl,
    ctx.port,
    ctx.token,
    dependencies
  );
  await ctx.adapter.exec(
    { cwd: tempFolder },
    'install',
    ...ctx.adapter.registryArg(ctx.registryUrl)
  );
  const { stdout } = await ctx.adapter.exec(
    { cwd: tempFolder },
    'audit',
    'signatures',
    ...ctx.adapter.registryArg(ctx.registryUrl)
  );
  trace('audit signatures (%s): %s', label, stdout);
  const match = stdout.match(SIGNED);
  assert.ok(match, `Expected a verified signature report, got: ${stdout}`);
  return parseInt(match[1], 10);
}

async function testRegistrySigning(ctx: TestContext): Promise<void> {
  const pkg = `e2e-registry-signed-${ctx.runId}`;
  const version = '1.0.0';

  const probe = await fetch(`${ctx.registryUrl}/-/npm/v1/keys`);
  if (probe.status === 404) {
    trace('registry does not serve /-/npm/v1/keys (flags.signatures off?), skipping');
    return;
  }
  await publishLocalPackage(ctx, pkg, version);
  const dist = await fetchDist(ctx, pkg, version);
  if (!dist.signatures?.length) {
    trace('registry does not sign published packages (no signing key?), skipping');
    return;
  }
  const keys = ((await probe.json()) as { keys?: RegistryKey[] }).keys ?? [];
  const [signature] = dist.signatures;

  await ctx.subTest('a published version is signed with a key the registry serves', async () => {
    assert.ok(
      dist.integrity?.startsWith('sha512-'),
      `Expected a sha512 integrity: ${dist.integrity}`
    );
    const served = keys.map((key) => key.keyid);
    trace('signature keyid %s, registry keys %j', signature.keyid, served);
    assert.ok(served.includes(signature.keyid), `Key ${signature.keyid} is not in /-/npm/v1/keys`);
  });

  await ctx.subTest('the signature verifies over name@version:integrity', async () => {
    const key = keys.find(({ keyid }) => keyid === signature.keyid)!;
    const publicKey = createPublicKey({
      key: Buffer.from(key.key, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const verifies = (name: string): boolean =>
      createVerify('SHA256')
        .update(`${name}@${version}:${dist.integrity}`)
        .verify(publicKey, signature.sig, 'base64');
    assert.ok(verifies(pkg), 'The registry signature does not verify');
    assert.ok(!verifies(`${pkg}-other`), 'The signature verifies for another package name');
  });

  if (!canAuditSignatures(ctx.adapter)) {
    trace('%s has no `audit signatures`, client checks skipped', ctx.adapter.name);
    return;
  }

  await ctx.subTest('audit signatures verifies the published package', async () => {
    assert.strictEqual(await auditSignatures(ctx, 'local', { [pkg]: version }), 1);
  });

  // the mixed case needs the harness uplink, which only the npm jobs configure
  if (ctx.adapter.type !== 'npm' || !Number.isFinite(uplinkPort())) {
    return;
  }
  const mock = new MockUplink(uplinkPort());
  const proxied = `e2e-uplink-signed-mixed-${ctx.runId}`;
  mock.addPackage(proxied, buildPackageTarball(proxied, version), 'valid');
  await mock.start();
  try {
    await ctx.subTest(
      'audit signatures verifies published and proxied packages together',
      async () => {
        const verified = await auditSignatures(ctx, 'mixed', {
          [pkg]: version,
          [proxied]: version,
        });
        assert.strictEqual(verified, 2, `Expected 2 verified packages, got ${verified}`);
      }
    );
  } finally {
    await mock.stop();
  }
}

export const registrySigningScenario: TestDefinition = {
  name: 'scenario:registry-signing',
  requires: ['install'],
  timeout: 120_000,
  run: testRegistrySigning,
};
