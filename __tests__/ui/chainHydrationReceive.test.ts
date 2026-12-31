import { act, createElement } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { WalletProvider } from '@/ui/utils';
import { RemoteDataPolicyGate } from '@/ui/views/RemoteDataPolicy';
import Receive from '@/ui/views/Receive';
import { wallet } from '@/ui/wallet';
import { getChainList } from '@/utils/chain';
import type { Chain } from '@/types/chain';

jest.mock('@/i18n', () => ({
  __esModule: true,
  default: { t: (key: string) => key, language: 'en' },
  changeLanguage: jest.fn(),
  addResourceBundle: jest.fn(),
  fetchLocale: jest.fn(),
  I18N_NS: 'translations',
}));
jest.mock('@/ui/wallet', () => ({
  onWalletReconnect: jest.fn(),
  wallet: {
    getStorageSnapshot: jest.fn(),
    setStorageItem: jest.fn(),
    getCustomTestnetLogos: jest.fn(),
    openapi: {},
  },
}));
jest.mock('@/ui/state/initializeBizStores', () => ({
  initializeBizStores: jest.fn(),
}));
jest.mock('@/ui/state/exchange', () => ({ initializeExchangeStore: jest.fn() }));
jest.mock('antd', () => ({
  Spin: () => createElement('div', { 'data-testid': 'spin' }),
  Button: (props: Record<string, unknown>) => createElement('button', props),
  message: { error: jest.fn(), success: jest.fn() },
  Switch: (props: Record<string, unknown>) => createElement('input', props),
}));
jest.mock('@/ui/component', () => ({
  PageHeader: ({ children }: { children?: unknown }) => children,
  Modal: { info: jest.fn(), error: jest.fn() },
}));
jest.mock('@/ui/component/ChainSelector/Modal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@/ui/component/SeedPhraseBackupAlert', () => ({
  SeedPhraseBackupAlert: () => null,
}));
jest.mock('@/ui/component/ThemeMode/ThemeIcon', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => createElement('span', props),
}));
jest.mock('@/ui/views/Dashboard/components/OfflineChainNotify', () => ({
  OfflineChainNotify: () => null,
}));
jest.mock('@/ui/views/CustomTestnet/components/EditTestnetModal', () => ({
  EditCustomTestnetModal: () => null,
}));
jest.mock('@/ui/hooks/usePreference', () => ({
  useThemeMode: () => ({ isDarkTheme: false }),
}));
jest.mock('qrcode.react', () => ({ QRCodeCanvas: () => null }));
jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key }),
}));

type Snapshot = {
  origin: string;
  revision: number;
  state: { mainnetList: readonly Chain[]; testnetList: readonly unknown[] };
};

const bundle = getChainList('mainnet');
const eth = bundle.find((item) => item.enum === 'ETH') as Chain;
const arc: Chain = {
  ...eth,
  id: 5042,
  enum: 'ARC',
  serverId: 'arc',
  name: 'Arc',
  hex: '0x13b2',
  network: '5042',
};

const account = {
  address: '0x0000000000000000000000000000000000000001',
  name: 'Test Account',
  type: 'HD Key Tree',
  brandName: 'HD',
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

const flush = async () => {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
};

describe('cold-start receive chain hydration', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeAll(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  });

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    jest.restoreAllMocks();
  });

  test('renders a cold receive link for a migrated cache-only chain after the snapshot', async () => {
    const snapshot = deferred<Snapshot>();
    jest.mocked(wallet.getStorageSnapshot).mockImplementation((key: string) => {
      if (key === 'chains') return snapshot.promise as any;
      return Promise.resolve({
        origin: 'bg',
        revision: 1,
        state: {},
      }) as any;
    });
    const uiWallet = {
      getRemoteDataPolicy: jest
        .fn()
        .mockResolvedValue({ configured: true, capabilities: {} }),
      syncGetCurrentAccount: jest.fn().mockResolvedValue(account),
      getAlianName: jest.fn().mockResolvedValue(account.name),
      getAddressCacheBalance: jest
        .fn()
        .mockResolvedValue({ total_usd_value: 0 }),
      getInMemoryAddressBalance: jest
        .fn()
        .mockResolvedValue({ total_usd_value: 0 }),
      getGnosisNetworkIds: jest.fn().mockResolvedValue([]),
      getCustomTestnetLogos: jest.fn(),
    };

    await act(async () => {
      root.render(
        createElement(
          WalletProvider as any,
          { wallet: uiWallet as any },
          createElement(
            RemoteDataPolicyGate,
            null,
            createElement(
              MemoryRouter,
              { initialEntries: ['/receive?chain=ARC'] },
              createElement(
                Routes,
                null,
                createElement(Route, {
                  path: '/receive',
                  element: createElement(Receive),
                })
              )
            )
          )
        )
      );
      await flush();
    });

    expect(container.textContent).not.toContain('Arc');

    await act(async () => {
      snapshot.resolve({
        origin: 'bg',
        revision: 1,
        state: { mainnetList: [...bundle, arc], testnetList: [] },
      });
      await flush();
    });

    expect(container.textContent).toContain('Arc');
  });
});
