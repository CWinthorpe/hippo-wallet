import {
  getEthChain,
  mergeMainnetChainInventory,
  toMainnetList,
} from '@/utils/chain';
import bundledChains from '@/constant/default-support-chains.json';
import { setChainLists } from '../utils/chainLists';
import { SupportedChain } from './openapi';
import { permissionService, sessionService } from '.';
import { createPersistStore } from '../utils';
import { z } from 'zod';

const supportedChainsSchema = z.object({
  list: z.array(z.custom<SupportedChain>()).default(() => []),
  updatedAt: z.number().default(0),
});

type SupportedChainsStore = z.output<typeof supportedChainsSchema>;

class SyncChainService {
  timer: ReturnType<typeof setInterval> | null = null;
  store: SupportedChainsStore = supportedChainsSchema.parse({});

  init = async () => {
    this.store = await createPersistStore<SupportedChainsStore>({
      name: 'supported_chains',
      template: supportedChainsSchema.parse({}),
      schema: supportedChainsSchema,
      broadcastKeys: [],
    });
    // Hippo ships its reviewed chain inventory with the extension. The
    // persisted list only carries cache-only chains from earlier releases, so
    // the bundled list stays authoritative while those chains remain usable.
    const merged = mergeMainnetChainInventory(
      toMainnetList(bundledChains as SupportedChain[]),
      toMainnetList(this.store.list)
    );
    setChainLists({ mainnetList: merged });
  };

  /**
   * Hippo ships its reviewed chain inventory with the extension. Keeping this
   * compatibility method avoids migration breakage without contacting
   * static.debank.com or Rabby's supported-chain endpoint.
   */
  syncMainnetChainList = async (_options?: { force?: boolean }) => {
    this.store.updatedAt = Date.now();
  };

  /**
   * Disconnect the dapps whose chain was removed from the chain list. They are
   * told directly, as the permission check already filters them out of
   * broadcasts.
   *
   * Upstream (#4224) calls this after a remote chain-list sync, which Hippo
   * intentionally does not perform; live callers are the startup permission
   * bootstrap and custom-network removal in wallet.ts.
   */
  disconnectSitesWithUnsupportedChain = () => {
    const ethChain = getEthChain();
    permissionService
      .resetSitesWithUnsupportedChain()
      .filter((site) => site.isConnected)
      .forEach((site) => {
        sessionService.broadcastEvent('accountsChanged', [], site.origin, true);
        sessionService.broadcastEvent(
          'chainChanged',
          {
            chain: ethChain.hex,
            networkVersion: ethChain.network,
          },
          site.origin,
          true
        );
      });
  };

  resetTimer = () => undefined;

  roll = () => undefined;
}

export const syncChainService = new SyncChainService();
