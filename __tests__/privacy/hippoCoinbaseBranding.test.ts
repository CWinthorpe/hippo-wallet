/**
 * @jest-environment node
 */
import fs from 'fs';
import path from 'path';
import {
  HIPPO_WALLET_ICON_DATA_URI,
  HIPPO_WALLET_NAME,
} from '@/constant/hippo-brand';

// Round-1 gpt61 blocker closure: Coinbase WalletLink import/reconnect used the
// keyring package's default appName "Rabby" and a static-assets.rabby.io icon.
// All Hippo entry points now pass the Hippo name/icon, and the patched keyring
// default no longer ships the legacy Rabby branding.
const root = path.resolve(__dirname, '../..');
const read = (rel: string) =>
  fs.readFileSync(path.join(root, rel), 'utf8');

const setAppInfo = jest.fn();

jest.mock(
  '@coinbase/wallet-sdk/dist/provider/CoinbaseWalletProvider',
  () => ({
    CoinbaseWalletProvider: class {
      on() {
        return this;
      }
      request() {
        return Promise.resolve(['0x0000000000000000000000000000000000000001']);
      }
      disconnect() {}
    },
  })
);

jest.mock('@coinbase/wallet-sdk/dist/relay/WalletLinkRelay', () => ({
  WalletLinkRelay: class {
    session = { id: 'test-session' };
    constructor() {}
    getQRCodeUrl() {
      return 'qr://test';
    }
    setAppInfo(...args: unknown[]) {
      setAppInfo(...args);
    }
  },
}));

jest.mock(
  '@coinbase/wallet-sdk/dist/relay/WalletSDKRelayEventManager',
  () => ({ WalletSDKRelayEventManager: class {} })
);

jest.mock('@coinbase/wallet-sdk/dist/version', () => ({
  LIB_VERSION: 'test',
}));

describe('Hippo Coinbase WalletLink branding', () => {
  beforeEach(() => setAppInfo.mockClear());

  test('the Coinbase keyring default advertises Hippo Wallet, not Rabby', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const CoinbaseKeyring = require('@rabby-wallet/eth-coinbase-keyring')
      .default;
    const keyring = new CoinbaseKeyring();
    keyring.connect();
    expect(setAppInfo).toHaveBeenLastCalledWith(
      HIPPO_WALLET_NAME,
      HIPPO_WALLET_ICON_DATA_URI
    );
    keyring.connect({
      address: '0x0000000000000000000000000000000000000001',
      appName: HIPPO_WALLET_NAME,
      appIcon: HIPPO_WALLET_ICON_DATA_URI,
    });
    expect(setAppInfo).toHaveBeenLastCalledWith(
      HIPPO_WALLET_NAME,
      HIPPO_WALLET_ICON_DATA_URI
    );
  });

  test('every controller/keyring Coinbase connect carries Hippo branding', () => {
    const wallet = read('src/background/controller/wallet.ts');
    const keyring = read('src/background/service/keyring/index.ts');
    const total =
      (wallet.match(
        /appName:\s*HIPPO_WALLET_NAME,\s*\n\s*appIcon:\s*HIPPO_WALLET_ICON_DATA_URI/g
      ) || []).length +
      (keyring.match(
        /appName:\s*HIPPO_WALLET_NAME,\s*\n\s*appIcon:\s*HIPPO_WALLET_ICON_DATA_URI/g
      ) || []).length;
    expect(total).toBe(3);
    expect(wallet).not.toMatch(/keyring\.connect\(\s*\)/);
  });

  test('legacy Coinbase Rabby branding is absent from the patched package', () => {
    const js = read(
      'node_modules/@rabby-wallet/eth-coinbase-keyring/dist/coinbase-keyring.js'
    );
    expect(js).not.toContain('static-assets.rabby.io');
    expect(js).not.toMatch(/appName:\s*'Rabby'/);
    expect(js).toContain("appName: 'Hippo Wallet'");
    expect(
      fs.existsSync(
        path.join(
          root,
          'patches/@rabby-wallet+eth-coinbase-keyring+0.0.0-beta.8.patch'
        )
      )
    ).toBe(true);
  });
});
