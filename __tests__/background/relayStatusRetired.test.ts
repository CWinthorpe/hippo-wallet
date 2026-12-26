jest.mock('consts', () => ({
  INTERNAL_REQUEST_ORIGIN: 'chrome-extension://rabby',
  CHAINS_ENUM: {},
  EVENTS: { RELOAD_TX: 'RELOAD_TX', broadcastToUI: 'broadcastToUI' },
  KEYRING_TYPE: {},
}));
jest.mock('background/utils', () => ({
  createPersistStore: jest.fn(),
  isSameAddress: (a: string, b: string) => a.toLowerCase() === b.toLowerCase(),
}));
jest.mock('@/background/service/openapi', () => ({
  __esModule: true,
  default: {
    getTxRequests: jest.fn(async () => {
      throw new Error('retired relay status endpoint must not be called');
    }),
  },
}));
jest.mock('@/background/service/permission', () => ({
  __esModule: true,
  default: {},
}));
jest.mock('@/background/service/customTestnet', () => ({
  customTestnetService: {},
}));
jest.mock('@/background/service', () => ({
  RPCService: { requestReadRPC: jest.fn() },
  uninstalledService: {},
}));
jest.mock('@/utils/transaction', () => ({ makeTransactionId: jest.fn() }));
jest.mock('@/utils/chain', () => ({
  findChain: ({ id }: { id: number }) => ({
    id,
    serverId: id === 1 ? 'eth' : 'tempo',
  }),
  findChainByID: (id: number) => ({ id }),
}));
jest.mock('@/utils/tempo', () => ({ isTempoChain: () => false }));
jest.mock('@/utils/history', () => ({
  getGasDepositTxKey: jest.fn(),
}));
jest.mock('@/utils/preExecScope', () => ({
  getNextLocalNonce: jest.fn(),
  omitKeyedNonceTxs: (txs: unknown) => txs,
}));
jest.mock('@/utils/tx', () => ({
  checkIsPendingTxGroup: jest.fn(),
  checkIsSubmittedTxGroup: jest.fn(),
  findMaxGasTx: jest.fn(),
  replaceGroupOwner: jest.fn(),
  restoreGroupOwner: jest.fn(),
}));
jest.mock('@/eventBus', () => ({
  __esModule: true,
  default: { emit: jest.fn(), addEventListener: jest.fn() },
}));

import eventBus from '@/eventBus';
import openapiService from '@/background/service/openapi';
import { RPCService } from '@/background/service';
import transactionHistory from '@/background/service/transactionHistory';
import {
  classifyRemoteDataEndpoint,
  RemoteDataPolicyService,
} from '@/background/service/remoteDataPolicy';

describe('legacy relayer status retirement', () => {
  const address = '0xUser';

  beforeEach(() => {
    jest.clearAllMocks();
    (transactionHistory as any).store = {
      transactions: {
        [address.toLowerCase()]: {
          '1-1': {
            chainId: 1,
            nonce: 1,
            isPending: true,
            txs: [
              {
                rawTx: { chainId: 1, nonce: '0x1' },
                createdAt: 0,
                isCompleted: false,
                failed: false,
                reqId: 'legacy-relay-id',
              },
            ],
          },
          '1-2': {
            chainId: 1,
            nonce: 2,
            isPending: true,
            txs: [
              {
                rawTx: { chainId: 1, nonce: '0x2' },
                createdAt: 0,
                isCompleted: false,
                failed: false,
                hash: '0xordinary',
              },
            ],
          },
        },
      },
    };
  });

  test('classifies legacy status endpoints as retired even with history/signing consent enabled', () => {
    expect(
      classifyRemoteDataEndpoint(
        'https://api.rabby.io/v1/wallet/get_tx_requests'
      )
    ).toBe('removed');
    expect(
      classifyRemoteDataEndpoint(
        'https://api.rabby.io/v1/wallet/get_tx_request'
      )
    ).toBe('removed');
    expect(
      classifyRemoteDataEndpoint(
        'https://api.rabby.io/v1/wallet/get_pending_tx_list'
      )
    ).toBe('removed');
    expect(
      classifyRemoteDataEndpoint(
        'https://api.rabby.io/v1/wallet/pending_tx_list'
      )
    ).toBe('removed');
    expect(
      classifyRemoteDataEndpoint(
        'https://api.rabby.io/v1/wallet/mempool_checks'
      )
    ).toBe('removed');

    const service = new RemoteDataPolicyService();
    (service as any).policy = {
      version: 1,
      configured: true,
      capabilities: {
        portfolio: false,
        history: true,
        signing: true,
        nft: false,
        approvals: false,
        security: false,
        dapps: false,
        feedback: false,
      },
      lastContacts: {},
      updatedAt: Date.now(),
    };
    (service as any).locked = false;

    for (const endpoint of [
      'https://api.rabby.io/v1/wallet/get_tx_requests?ids=legacy',
      'https://api.rabby.io/v1/wallet/pending_tx_count',
      'https://api.rabby.io/v1/wallet/mempool_checks?tx_id=0xordinary',
    ]) {
      expect(() => service.assertRequestAllowed(endpoint, true)).toThrow(
        'This upstream feature has been removed from Hippo Wallet'
      );
    }
  });

  test('background reload issues zero relay requests for ordinary and legacy pending records', async () => {
    await transactionHistory.reloadTxRequest({
      address,
      chainId: 1,
      nonce: 1,
    });
    await transactionHistory.reloadTxRequest({
      address,
      chainId: 1,
      nonce: 2,
    });

    expect(openapiService.getTxRequests).not.toHaveBeenCalled();
    expect(eventBus.emit).toHaveBeenCalledWith(
      expect.stringContaining('broadcastToUI'),
      expect.objectContaining({ method: 'RELOAD_TX' })
    );
  });

  test('legacy status and retry controls are removed from source', () => {
    const fs = require('fs');
    const path = require('path');
    const root = path.resolve(__dirname, '../..');
    const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
    const ui =
      read(
        'src/ui/views/TransactionHistory/components/TransactionPendingTag.tsx'
      ) +
      read('src/ui/views/TransactionHistory/components/TransactionItem.tsx') +
      read('src/ui/views/TransactionHistory/components/CancelTxPopup.tsx');
    const bg =
      read('src/background/service/transactionHistory.ts') +
      read('src/background/controller/wallet.ts');

    expect(ui).not.toContain('MempoolList');
    expect(ui).not.toContain('mempoolChecks');
    expect(ui).not.toContain('handleReBroadcast');
    expect(ui).not.toContain('retryPushTx');
    expect(ui).not.toContain('quickCancelTx');
    expect(ui).not.toContain('QUICK_CANCEL');
    expect(bg).not.toContain('getTxRequests');
    expect(bg).not.toContain('retryPushTx');
    expect(bg).not.toContain('quickCancelTx');
    expect(
      fs.existsSync(
        path.join(
          root,
          'src/ui/views/TransactionHistory/components/MempoolList.tsx'
        )
      )
    ).toBe(false);
  });

  test('ordinary RPC receipt tracking still works', async () => {
    jest.mocked(RPCService.requestReadRPC).mockResolvedValue({
      transactionHash: '0xordinary',
      status: '0x1',
      gasUsed: '0x5208',
      effectiveGasPrice: '0x1',
    } as any);

    const receipt = await transactionHistory.getRpcTxReceipt(
      'eth',
      '0xordinary'
    );

    expect(RPCService.requestReadRPC).toHaveBeenCalledWith({
      chainServerId: 'eth',
      method: 'eth_getTransactionReceipt',
      params: ['0xordinary'],
    });
    expect(receipt).toMatchObject({
      hash: '0xordinary',
      status: 1,
      gas_used: 21000,
      gasUsed: '0x5208',
    });
  });
});
