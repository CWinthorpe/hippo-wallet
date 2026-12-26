import { TransactionGroup } from '@/background/service/transactionHistory';
import {
  customTestnetTokenToTokenItem,
  getTokenSymbol,
} from '@/ui/utils/token';
import { findChain } from '@/utils/chain';
import type { TxRequest } from '@rabby-wallet/rabby-api/dist/types';
import { useTranslation } from 'react-i18next';

// Hippo: legacy Rabby relayer status polling is retired. Ordinary pending
// transactions are tracked from RPC receipts; no relay request is issued for
// ordinary or legacy pending records.
export const useLoadTxRequests = (
  _pendings: TransactionGroup[],
  options?: {
    onSuccess?: (data: Record<string, TxRequest>) => void;
  }
) => {
  const reloadTxRequests = async () => {
    const empty: Record<string, TxRequest> = {};
    options?.onSuccess?.(empty);
    return empty;
  };

  return {
    txRequests: {} as Record<string, TxRequest>,
    reloadTxRequests,
  };
};

export const useLoadTxData = (item: TransactionGroup) => {
  const { t } = useTranslation();
  const chain = findChain({
    id: item.chainId,
  });

  const completedTx = item.txs.find(
    (tx) => tx.isCompleted && !tx.isSubmitFailed && !tx.isWithdrawed
  );

  const nativeToken =
    item.explain?.native_token ||
    (chain
      ? customTestnetTokenToTokenItem({
          id: chain.nativeTokenAddress,
          chainId: chain.id,
          symbol: chain.nativeTokenSymbol,
          decimals: chain.nativeTokenDecimals,
          amount: 0,
          rawAmount: '0',
        })
      : undefined);

  const hasTokenPrice = !!nativeToken;
  const gasTokenCount =
    hasTokenPrice && completedTx
      ? (Number(
          completedTx.rawTx.gasPrice || completedTx.rawTx.maxFeePerGas || 0
        ) *
          (completedTx.gasUsed || 0)) /
        1e18
      : 0;
  const gasUSDValue =
    gasTokenCount && nativeToken
      ? ((nativeToken?.price || 0) * gasTokenCount).toFixed(2)
      : 0;
  const gasTokenSymbol =
    hasTokenPrice && nativeToken ? getTokenSymbol(nativeToken) : '';

  return {
    gasTokenSymbol,
    gasUSDValue,
    gasTokenCount,
  };
};
