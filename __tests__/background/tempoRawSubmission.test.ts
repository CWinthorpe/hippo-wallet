import 'reflect-metadata';
import { Transaction } from 'viem/tempo';
import providerController from '@/background/controller/provider/controller';
import { RPCService } from 'background/service';
import RpcCache from '@/background/utils/rpcCache';
import { customTestnetService } from '@/background/service/customTestnet';
import { findChain } from '@/utils/chain';

jest.mock('background/service', () => ({
  keyringService: {},
  permissionService: {
    hasPermission: jest.fn(() => true),
    getSite: jest.fn(() => undefined),
  },
  RPCService: {
    hasCustomRPC: jest.fn(() => false),
    getRoutingVersion: jest.fn(() => 0),
    requestCustomRPC: jest.fn(),
    requestDefaultRPC: jest.fn(async () => '0xdefault'),
  },
}));
jest.mock('consts', () => ({
  CHAINS_ENUM: { ETH: 'ETH' },
  SAFE_RPC_METHODS: [],
  INTERNAL_REQUEST_ORIGIN: 'https://rabby.io',
  KEYRING_TYPE: {},
  EVENTS: {},
}));
jest.mock('@/utils/chain', () => ({
  findChain: jest.fn(),
  findChainByEnum: jest.fn(),
  getEthChain: jest.fn(() => ({ serverId: 'eth' })),
}));
jest.mock('@/i18n', () => ({ t: (key: string) => key }));
jest.mock('@/utils', () => ({}));
jest.mock('@/utils/sentry', () => ({}));
jest.mock('@/background/controller/base', () => class {});
jest.mock('@/background/controller/wallet', () => ({}));
jest.mock('@/background/controller/utils', () => ({}));
jest.mock('@/background/service/customTestnet', () => ({
  customTestnetService: { getClient: jest.fn() },
}));
jest.mock('@/background/utils/rpcCache', () => ({
  __esModule: true,
  default: { get: jest.fn(), set: jest.fn() },
}));
jest.mock('@/background/utils/buildinProvider', () => ({}));
jest.mock('@/background/utils/tx', () => ({}));
jest.mock('@/background/controller/walletUtils/fix', () => ({}));

const ethChain = { id: 1, serverId: 'eth', enum: 'ETH', isTestnet: false };
const baseTempoTx = {
  chainId: 4217,
  nonce: 0,
  calls: [
    {
      to: '0x20c0000000000000000000000000000000000000' as const,
      data: '0x' as const,
      value: 1n,
    },
  ],
  gas: 21000n,
  maxFeePerGas: 2n,
  maxPriorityFeePerGas: 1n,
  type: 'tempo' as const,
};
const signature = {
  r: `0x${'11'.repeat(32)}` as const,
  s: `0x${'22'.repeat(32)}` as const,
  yParity: 0 as const,
};

const callRaw = async (method: string, raw: unknown) =>
  providerController.ethRpc(
    {
      data: { method, params: [raw] },
      session: { origin: 'https://rabby.io' },
      account: { address: '0xAbC' },
    },
    'eth'
  );

describe('generic ethRpc raw submission sponsorship guard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(RpcCache.get).mockReturnValue(undefined);
    jest
      .mocked(findChain)
      .mockImplementation(({ serverId }: any) =>
        serverId === 'eth' ? (ethChain as any) : undefined
      );
  });

  test('rejects sponsored Tempo envelopes before any RPC dispatch on eth_sendRawTransaction and Sync', async () => {
    const sponsored = await Transaction.serialize({
      ...baseTempoTx,
      feePayerSignature: signature,
    });

    for (const method of [
      'eth_sendRawTransaction',
      'eth_sendRawTransactionSync',
    ]) {
      await expect(callRaw(method, sponsored)).rejects.toThrow(
        'Gasless, sponsored, and Gas Account transactions are not supported by Hippo Wallet.'
      );
    }
    // Type 0x78 fee-payer envelope prefix is rejected before dispatch as well.
    await expect(
      callRaw('eth_sendRawTransaction', `0x78${'00'.repeat(16)}`)
    ).rejects.toThrow(
      'Gasless, sponsored, and Gas Account transactions are not supported by Hippo Wallet.'
    );

    expect(RPCService.requestDefaultRPC).not.toHaveBeenCalled();
    expect(RPCService.requestCustomRPC).not.toHaveBeenCalled();
    expect(customTestnetService.getClient).not.toHaveBeenCalled();
  });

  test('rejects unsupported raw encodings (including byte arrays of sponsored or self-paid txs) before dispatch', async () => {
    const sponsored = await Transaction.serialize({
      ...baseTempoTx,
      feePayerSignature: signature,
    });
    const selfPaid = await Transaction.serialize(baseTempoTx, signature);
    const sponsoredBytes = Array.from(
      Buffer.from(sponsored.slice(2), 'hex')
    );
    const selfPaidUint8 = new Uint8Array(
      Buffer.from(selfPaid.slice(2), 'hex')
    );

    const unsupported: unknown[] = [
      sponsoredBytes,
      selfPaidUint8,
      '0x',
      '0xzz',
      'not-hex',
      `0x${'1'.repeat(3)}`,
      123,
      {},
      null,
    ];

    for (const method of [
      'eth_sendRawTransaction',
      'eth_sendRawTransactionSync',
    ]) {
      for (const raw of unsupported) {
        await expect(callRaw(method, raw)).rejects.toThrow(
          'Unsupported raw transaction encoding.'
        );
      }
      await expect(callRaw(method, [])).rejects.toThrow(
        'Unsupported raw transaction encoding.'
      );
    }

    expect(RPCService.requestDefaultRPC).not.toHaveBeenCalled();
    expect(RPCService.requestCustomRPC).not.toHaveBeenCalled();
    expect(customTestnetService.getClient).not.toHaveBeenCalled();
  });

  test('self-paid Tempo raw submissions still reach exactly one endpoint', async () => {
    const selfPaid = await Transaction.serialize(baseTempoTx, signature);

    for (const method of [
      'eth_sendRawTransaction',
      'eth_sendRawTransactionSync',
    ]) {
      jest.clearAllMocks();
      jest
        .mocked(findChain)
        .mockImplementation(({ serverId }: any) =>
          serverId === 'eth' ? (ethChain as any) : undefined
        );
      jest
        .mocked(RPCService.requestDefaultRPC)
        .mockResolvedValue('0xsubmitted' as any);

      await expect(callRaw(method, selfPaid)).resolves.toBe('0xsubmitted');
      expect(RPCService.requestDefaultRPC).toHaveBeenCalledTimes(1);
      expect(RPCService.requestDefaultRPC).toHaveBeenCalledWith(
        expect.objectContaining({
          chainServerId: 'eth',
          method,
          params: [selfPaid],
        })
      );
      expect(RPCService.requestCustomRPC).not.toHaveBeenCalled();
      expect(customTestnetService.getClient).not.toHaveBeenCalled();
    }
  });
});
