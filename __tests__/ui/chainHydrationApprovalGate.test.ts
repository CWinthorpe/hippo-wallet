import { act, createElement } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { WalletProvider } from '@/ui/utils';
import { RemoteDataPolicyGate } from '@/ui/views/RemoteDataPolicy';
import { wallet } from '@/ui/wallet';
import { findChain, getChainList } from '@/utils/chain';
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

describe('cold-start approval chain hydration', () => {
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

  test('holds an approval render until the delayed chain snapshot arrives', async () => {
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
    };
    let rendered = 0;
    const ApprovalProbe = () => {
      rendered += 1;
      // Mirrors the SignTx guard: a chain lookup at first render must resolve.
      const chain = findChain({ id: 5042 });
      if (!chain) throw new Error('No support chain found');
      return createElement('div', { className: 'approval-probe' }, chain.name);
    };

    await act(async () => {
      root.render(
        createElement(
          WalletProvider as any,
          { wallet: uiWallet as any },
          createElement(
            RemoteDataPolicyGate,
            null,
            createElement(ApprovalProbe)
          )
        )
      );
      await flush();
    });

    expect(rendered).toBe(0);
    expect(container.textContent).not.toContain('Arc');
    expect(container.querySelector('[data-testid="spin"]')).not.toBeNull();

    await act(async () => {
      snapshot.resolve({
        origin: 'bg',
        revision: 1,
        state: { mainnetList: [...bundle, arc], testnetList: [] },
      });
      await flush();
    });

    expect(rendered).toBeGreaterThan(0);
    expect(container.textContent).toContain('Arc');
  });
});
