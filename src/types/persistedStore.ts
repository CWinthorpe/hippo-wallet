import type { ContactBookStore } from '@/background/service/contactBook';
import type { CurrencyStore } from '@/background/service/currency';
import type { CustomRPCServiceStore } from '@/background/service/rpc';
import type { RemovedTokensServiceStore } from '@/background/service/removedTokens';
import type { WhitelistStore } from '@/background/service/whitelist';
import type { PublicOpenapiStore } from '@/services/openapi';
import type { ChainLists } from '@/utils/chain';

export type PersistedStoreMap = {
  chains: ChainLists;
  contactBook: ContactBookStore;
  currency: CurrencyStore;
  openapi: PublicOpenapiStore;
  rpc: CustomRPCServiceStore;
  removedTokens: RemovedTokensServiceStore;
  whitelist: WhitelistStore;
};

export type PersistedStoreKey = keyof PersistedStoreMap;

export type PersistedStorePatch<Key extends PersistedStoreKey> = Partial<
  PersistedStoreMap[Key]
>;

export type PersistedStoreSnapshot<Key extends PersistedStoreKey> = {
  origin: string;
  revision: number;
  state: PersistedStoreMap[Key];
};
