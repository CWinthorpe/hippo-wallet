import { resolveTransferGas, isEthTransfer } from '@/utils/transferGas';
import { findChain } from '@/utils/chain';
import { isTempoChain } from '@/utils/tempo';
import { Tx } from 'background/service/openapi';
import BigNumber from 'bignumber.js';
import providerController from '../provider/controller';
import { transactionHistoryService } from '@/background/service';
import { t } from 'i18next';
import { INTERNAL_REQUEST_SESSION } from '@/constant';
import { decodeFunctionResult, encodeFunctionData } from 'viem';
import { Abis as TempoAbis, Addresses as TempoAddresses } from 'viem/tempo';
import type { PendingTxScope } from '@/utils/preExecScope';

export const getRecommendGas = async ({
  gas,
  tx,
  gasUsed,
  preparedHistoryGasUsed,
  chainId,
  transferGas,
}: {
  gasUsed: number;
  gas: number;
  tx: Tx;
  chainId: number;
  transferGas: number;
  preparedHistoryGasUsed?:
    | { gas_used?: number }
    | Promise<{ gas_used?: number }>
    | null;
}) => {
  if (isEthTransfer(tx)) {
    const estimate = resolveTransferGas(tx, gas, transferGas);
    // Do not use the old tx.gas or historical gas for a different recipient state.
    return {
      needRatio: true,
      gas: new BigNumber(estimate),
      gasUsed:
        estimate !== gas || !gasUsed || gasUsed > estimate ? estimate : gasUsed,
    };
  }
  if (gas > 0) {
    return {
      needRatio: true,
      gas: new BigNumber(gas),
      gasUsed,
    };
  }
  const txGas = tx.gasLimit || tx.gas;
  if (txGas && new BigNumber(txGas).gt(0)) {
    return {
      needRatio: true,
      gas: new BigNumber(txGas),
      gasUsed: Number(txGas),
    };
  }
  try {
    const chain = findChain({ id: chainId });
    if (!chain) throw new Error(t('background.error.invalidChainId'));
    const preparedGas = await preparedHistoryGasUsed;
    const gasUsed = preparedGas?.gas_used
      ? preparedGas.gas_used
      : Number(
          await providerController.ethRpc(
            {
              data: {
                method: 'eth_estimateGas',
                params: [
                  {
                    from: tx.from,
                    to: tx.to,
                    data: tx.data || '0x',
                    value: tx.value || '0x0',
                  },
                ],
              },
              session: INTERNAL_REQUEST_SESSION,
            },
            chain.serverId
          )
        );

    if (gasUsed > 0) {
      return {
        needRatio: true,
        gas: new BigNumber(gasUsed),
        gasUsed,
      };
    }
  } catch (e) {
    // NOTHING
  }

  return {
    needRatio: false,
    gas: new BigNumber(1000000),
    gasUsed: 1000000,
  };
};

export const getRecommendNonce = async ({
  from,
  chainId,
  nonceKey,
  scope,
}: {
  from: string;
  chainId: number;
  nonceKey?: string | number | bigint;
  /**
   * Which local txs the nonce follows besides the chain's count (see
   * `PendingTxScope`): the sending feature's own txs, `null` for dapp txs
   * (no feature), or `'all'` for account-wide nonces. Completed and recent
   * pending txs always count.
   */
  scope: PendingTxScope;
}) => {
  const chain = findChain({
    id: chainId,
  });
  if (!chain) {
    throw new Error(t('background.error.invalidChainId'));
  }
  const normalizedNonceKey = (() => {
    if (!isTempoChain(chain.serverId)) return undefined;
    if (typeof nonceKey === 'undefined' || nonceKey === null) return undefined;
    if (typeof nonceKey === 'bigint')
      return nonceKey > 0n ? nonceKey : undefined;
    if (typeof nonceKey === 'number') {
      if (!Number.isFinite(nonceKey) || nonceKey <= 0) return undefined;
      return BigInt(Math.trunc(nonceKey));
    }
    if (typeof nonceKey === 'string') {
      const trimmed = nonceKey.trim();
      if (!trimmed || trimmed === '0x' || trimmed === '0X') return undefined;
      const value = BigInt(trimmed);
      return value > 0n ? value : undefined;
    }
    return undefined;
  })();
  if (typeof normalizedNonceKey !== 'undefined') {
    const data = encodeFunctionData({
      abi: TempoAbis.nonce,
      functionName: 'getNonce',
      args: [from as `0x${string}`, normalizedNonceKey],
    });
    const result = await providerController.ethRpc(
      {
        data: {
          method: 'eth_call',
          params: [
            {
              to: TempoAddresses.nonceManager,
              data,
            },
            'latest',
          ],
        },
        session: INTERNAL_REQUEST_SESSION,
      },
      chain.serverId
    );
    const onChainNonce = decodeFunctionResult({
      abi: TempoAbis.nonce,
      functionName: 'getNonce',
      data: result as `0x${string}`,
    }) as bigint;
    return `0x${onChainNonce.toString(16)}`;
  }

  const onChainNonce = await providerController.ethRpc(
    {
      data: {
        method: 'eth_getTransactionCount',
        params: [from, 'latest'],
      },
      session: INTERNAL_REQUEST_SESSION,
    },
    chain.serverId
  );
  if (scope !== 'all') {
    const nonce = transactionHistoryService.getNextNonce(from, {
      chainId,
      chainNonce: new BigNumber(onChainNonce).toNumber(),
      scope,
    });
    return `0x${nonce.toString(16)}`;
  }
  const localNonce =
    transactionHistoryService.getNonceByChain(from, chainId) || 0;
  return `0x${BigNumber.max(onChainNonce, localNonce).toString(16)}`;
};
