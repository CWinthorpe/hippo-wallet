import bundledChains from '@/constant/default-support-chains.json';
import type { SupportedChain } from '@/background/service/openapi';
import type { Chain } from '@/types/chain';
import {
  mergeMainnetChainInventory,
  toMainnetList,
} from '@/utils/chain';

const makeChain = (
  serverId: string,
  id: number,
  name: string,
  extra: Record<string, unknown> = {}
) =>
  ({
    serverId,
    id,
    name,
    ...extra,
  } as unknown as Chain);

describe('bundled mainnet chain inventory', () => {
  test('bundled metadata wins while cache-only chains remain available', () => {
    const merged = mergeMainnetChainInventory(
      [
        makeChain('eth', 1, 'Ethereum current'),
        makeChain('xdc', 50, 'XDC'),
      ],
      [
        makeChain('eth', 1, 'Ethereum stale', { cachedMarker: true }),
        makeChain('legacy-only', 123456, 'Legacy only'),
      ]
    );

    expect(merged.map((chain) => chain.serverId)).toEqual([
      'eth',
      'xdc',
      'legacy-only',
    ]);
    expect(merged[0]).toMatchObject({
      name: 'Ethereum current',
      cachedMarker: true,
    });
  });

  test('a legacy cache cannot hide newly bundled chains', () => {
    const bundled = toMainnetList(bundledChains as SupportedChain[]);
    const list = mergeMainnetChainInventory(bundled, [
      makeChain('eth', 1, 'Ethereum stale'),
      makeChain('legacy-only', 123456, 'Legacy only'),
    ]);
    const serverIds = new Set(list.map((chain) => chain.serverId));

    expect(serverIds.has('xdc')).toBe(true);
    expect(serverIds.has('kite')).toBe(true);
    expect(serverIds.has('hood')).toBe(true);
    expect(serverIds.has('legacy-only')).toBe(true);
    expect(list.find((chain) => chain.serverId === 'eth')?.name).not.toBe(
      'Ethereum stale'
    );
  });
});
