/**
 * Contractul stratului de provider interschimbabil pentru date macroeconomice
 * (FRED, BCE Data Portal, Eurostat, BNR, INS România).
 */
import type { MacroDataProviderId, MacroSnapshot } from '../../types/finance';

export interface MacroProviderMetadata {
  id: MacroDataProviderId;
  label: string;
  description: string;
}

export interface IMacroProvider {
  readonly metadata: MacroProviderMetadata;
  fetchMacroSnapshot(forceRefresh?: boolean): Promise<MacroSnapshot>;
}
