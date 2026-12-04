/**
 * Registru central pentru providerii macroeconomici InvestMind.
 */
import type { MacroDataProviderId } from '../../types/finance';
import type { IMacroProvider, MacroProviderMetadata } from './IMacroProvider';
import { OfficialLiveMacroProvider, ReferenceMacroProvider } from './MacroProviders';

const referenceSingleton = new ReferenceMacroProvider();
const officialLiveSingleton = new OfficialLiveMacroProvider();

export const MACRO_PROVIDER_OPTIONS: MacroProviderMetadata[] = [
  referenceSingleton.metadata,
  officialLiveSingleton.metadata,
];

export function createMacroProvider(providerId: MacroDataProviderId): IMacroProvider {
  switch (providerId) {
    case 'official_live':
      return officialLiveSingleton;
    case 'reference':
    default:
      return referenceSingleton;
  }
}

export type { IMacroProvider, MacroProviderMetadata };
