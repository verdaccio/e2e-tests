import { TestDefinition } from '../types';
import { auditSignaturesScenario } from './audit-signatures';
import { installMultipleDepsScenario } from './install-multiple-deps';
import { metadataScenario } from './metadata';
import { minimumReleaseAgeScenario } from './minimum-release-age';
import { registrySigningScenario } from './registry-signing';
import { reservedNamesScenario } from './reserved-names';
import { searchScenario } from './search';
import { tarballDisconnectScenario } from './tarball-disconnect';
import { tarballsScenario } from './tarballs';
import { uplinkFailureScenario } from './uplink-failure';

export const allScenarios: TestDefinition[] = [
  installMultipleDepsScenario,
  minimumReleaseAgeScenario,
  tarballsScenario,
  metadataScenario,
  searchScenario,
  uplinkFailureScenario,
  tarballDisconnectScenario,
  reservedNamesScenario,
  auditSignaturesScenario,
  registrySigningScenario,
];

export {
  installMultipleDepsScenario,
  minimumReleaseAgeScenario,
  searchScenario,
  tarballsScenario,
  metadataScenario,
  uplinkFailureScenario,
  tarballDisconnectScenario,
  reservedNamesScenario,
  auditSignaturesScenario,
  registrySigningScenario,
};
