import type { SupportedChain } from '@/background/service/openapi';
import type { ConnectedSite } from '@/background/service/permission';
import bundledChains from '@/constant/default-support-chains.json';
import supportedChainsMigration from '@/migrations/supportedChainsMigration';
import type { Chain } from '@/types/chain';
import browser from 'webextension-polyfill';
import { resetMockExtensionStorage } from '../setupTests';

const mockHttpGet = jest.fn();
const mockBroadcastEvent = jest.fn();

jest.mock('@/background/utils/http', () => ({
  http: {
    get: (url: string) =>
      url.endsWith('/supported_chains.json')
        ? mockHttpGet(url)
        : Promise.resolve({ data: {} }),
  },
}));
jest.mock('@/background/utils/ipfs', () => ({
  getFormattedIpfsUrl: jest.fn(),
}));
jest.mock('@/background/service', () => ({
  openapiService: {},
  get permissionService() {
    return jest.requireActual('@/background/service/permission').default;
  },
  sessionService: {
    broadcastEvent: (...args: unknown[]) => mockBroadcastEvent(...args),
  },
}));

const bundled = bundledChains as SupportedChain[];
const eth = bundled.find((item) => item.id === 'eth')!;
const bsc = bundled.find((item) => item.id === 'bsc')!;
const arc: SupportedChain = {
  ...eth,
  id: 'arc',
  community_id: 5042,
  name: 'Arc',
  native_token: { ...eth.native_token, id: 'arc', symbol: 'USDC' },
  explorer_host: 'https://arc.etherscan.io',
};
const arcChain = {
  id: 5042,
  enum: 'ARC' as Chain['enum'],
  name: 'Arc',
  serverId: 'arc',
  hex: '0x13b2',
  network: '5042',
  nativeTokenSymbol: 'USDC',
  nativeTokenLogo: eth.native_token.logo,
  nativeTokenDecimals: 18,
  nativeTokenAddress: 'arc',
  needEstimateGas: eth.need_estimate_gas,
  scanLink: 'https://arc.etherscan.io/tx/_s_',
  logo: eth.logo_url,
  whiteLogo: eth.white_logo_url,
  eip: { '1559': true },
  blockInterval: eth.block_interval,
  severity: eth.severity,
};

const connectedSite = (origin: string, chain: string): ConnectedSite => ({
  origin,
  name: origin,
  icon: '',
  chain: chain as ConnectedSite['chain'],
  isSigned: false,
  isTop: false,
  isConnected: true,
});

const seedStorage = (values: Record<string, unknown>) =>
  browser.storage.local.set(values);

const seedSites = (...sites: ConnectedSite[]) =>
  seedStorage({
    permission: { dumpCache: sites.map((v) => ({ k: v.origin, v, e: 0 })) },
  });

const startBackground = async () => {
  jest.resetModules();
  const migrateData = (await import('@/migrations')).default;
  const { restoreChainsThenConnectedSites } = await import(
    '@/background/utils/restoreChains'
  );
  const { syncChainService } = await import('@/background/service/syncChain');
  const permissionService = (await import('@/background/service/permission'))
    .default;
  const chain = await import('@/utils/chain');

  await migrateData();
  await restoreChainsThenConnectedSites();

  return { ...chain, permissionService, syncChainService };
};

describe('mainnet chain list', () => {
  beforeEach(async () => {
    resetMockExtensionStorage();
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await seedStorage({
      dataVersion: supportedChainsMigration.version - 1,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('starts with the bundled list', async () => {
    const { getChainList } = await startBackground();

    expect(getChainList('mainnet').map((item) => item.serverId)).toEqual(
      bundled.filter((item) => !item.is_disabled).map((item) => item.id)
    );
  });

  it('never contacts the network for a chain list', async () => {
    const background = await startBackground();
    const before = background
      .getChainList('mainnet')
      .map((item) => item.serverId);

    await background.syncChainService.syncMainnetChainList({ force: true });

    expect(mockHttpGet).not.toHaveBeenCalled();
    expect(background.getChainList('mainnet').map((item) => item.serverId)).toEqual(
      before
    );
  });

  it('keeps the bundled inventory authoritative over a stale cache entry', async () => {
    await seedStorage({
      rabbyMainnetChainList: [
        { ...arcChain, enum: undefined },
        {
          ...arcChain,
          id: 1,
          enum: 'ETH',
          serverId: 'eth',
          name: 'Old Ethereum',
          hex: '0x1',
          network: '1',
        },
      ],
    });

    const background = await startBackground();

    expect(background.findChain({ serverId: 'eth' })?.name).toBe(
      bundled.find((item) => item.id === 'eth')!.name
    );
    expect(background.findChain({ serverId: 'arc' })).toEqual(arcChain);
  });

  it('keeps a cache-only chain and its dapps cached by 0.94.22 and earlier', async () => {
    await seedStorage({
      rabbyMainnetChainList: [arcChain],
      supported_chains: { updatedAt: Date.now() },
    });
    await seedSites(connectedSite('https://a.com', 'ARC'));

    const background = await startBackground();

    expect(
      background.getChainList('mainnet').map((item) => item.serverId)
    ).toEqual([
      ...bundled.filter((item) => !item.is_disabled).map((item) => item.id),
      'arc',
    ]);
    expect(background.findChain({ enum: 'ARC' })).toEqual(arcChain);
    expect(
      background.permissionService.getConnectedSite('https://a.com')
    ).toMatchObject({ chain: 'ARC', isConnected: true });
  });

  it('disconnects and notifies only the dapps on a removed chain', async () => {
    await seedSites(
      connectedSite('https://bsc.com', 'BSC'),
      connectedSite('https://eth.com', 'ETH'),
      { ...connectedSite('https://left.com', 'BSC'), isConnected: false }
    );
    const background = await startBackground();
    const { permissionService, syncChainService, updateChainStore, findChain } =
      background;
    const ethChain = findChain({ enum: 'ETH' })!;
    updateChainStore({ mainnetList: [ethChain] });

    syncChainService.disconnectSitesWithUnsupportedChain();

    expect(permissionService.hasPermission('https://bsc.com')).toBe(false);
    expect(permissionService.hasPermission('https://eth.com')).toBe(true);
    expect(mockBroadcastEvent.mock.calls).toEqual([
      ['accountsChanged', [], 'https://bsc.com', true],
      [
        'chainChanged',
        { chain: '0x1', networkVersion: '1' },
        'https://bsc.com',
        true,
      ],
    ]);
  });
});
