import { AuthorizationListItem, Common, Hardfork } from '@ethereumjs/common';
import { FeeMarketEIP1559TxData, TransactionFactory } from '@ethereumjs/tx';
import { ethers } from 'ethers';
import {
  isHexString,
  addHexPrefix,
  intToHex,
  bytesToHex,
} from '@ethereumjs/util';
import { ethErrors } from 'eth-rpc-errors';
import {
  normalize as normalizeAddress,
  recoverPersonalSignature,
} from '@metamask/eth-sig-util';
import cloneDeep from 'lodash/cloneDeep';
import {
  keyringService,
  permissionService,
  sessionService,
  preferenceService,
  transactionWatchService,
  transactionHistoryService,
  pageStateCacheService,
  signTextHistoryService,
  RPCService,
  i18n,
} from 'background/service';
import { Session } from 'background/service/session';
import { TxPushType } from 'background/service/openapi';
import RpcCache from 'background/utils/rpcCache';
import Wallet from '../wallet';
import {
  CHAINS_ENUM,
  SAFE_RPC_METHODS,
  KEYRING_TYPE,
  KEYRING_CLASS,
  EVENTS,
  INTERNAL_REQUEST_SESSION,
  INTERNAL_REQUEST_ORIGIN,
} from 'consts';
import buildinProvider from 'background/utils/buildinProvider';
import BaseController from '../base';
import { Account } from 'background/service/preference';
import {
  validateGasPriceRange,
  is1559Tx,
  ApprovalRes,
  is7702Tx,
} from '@/utils/transaction';
import BigNumber from 'bignumber.js';
import { AddEthereumChainParams } from '@/ui/views/Approval/components/AddChain/type';
import { formatTxMetaForRpcResult } from 'background/utils/tx';
import { findChain, findChainByEnum, getEthChain } from '@/utils/chain';
import eventBus from '@/eventBus';
import {
  CustomTestnetTokenBase,
  TestnetChain,
  customTestnetService,
} from '@/background/service/customTestnet';
import { isString } from 'lodash';
import { broadcastChainChanged } from '../utils';
import { getOriginFromUrl } from '@/utils';
import { isAddress, keccak256, stringToHex, toHex } from 'viem';
import { ProviderRequest } from './type';
import { assertProviderRequest } from '@/background/utils/assertProviderRequest';
import {
  findInvalidTypedDataValue,
  findShadowedBuiltinType,
  isTypeGraphTooLarge,
  parseTypedDataJson,
} from '@/background/utils/typedDataTypes';
import { add0x } from '@/ui/utils/address';
import { removeLeadingZeroes } from '@/background/utils/7702';
import {
  getTxMatchData,
  isTempoSponsoredRawTransaction,
  shouldUseTempoTransaction,
  TempoTxCall,
  TxWithTempoExtras,
} from '@/utils/tempo';
import { fixKeyringAccountOnSigned } from '../walletUtils/fix';
import {
  getTxAddressesToCheck,
  hasBlockedAddress,
} from '@/background/service/blockedAddress';
import {
  isUserCancelledSigningError,
  markUserCancelledSigningError,
} from '@/background/utils/signingCancellation';
import {
  attachSigningContext,
  bindSigningCarrier,
  getSigningContext,
  takeSigningCarrier,
} from '@/utils/sentry';

/**
 * Fail-closed signing gate. Any signature path that consumes an approval
 * result must verify the result exists before touching the keyring: a null or
 * undefined `approvalRes` means the approval flow resolved without data (or
 * was never rendered), and signing anyway with `approvalRes?.extra` would be
 * the classic optional-chaining fail-open. Companion to the exact-id guard in
 * `notificationService.resolveApproval`/`rejectApproval`.
 */
const assertSigningApprovalResult = (approvalRes: unknown) => {
  if (approvalRes === undefined || approvalRes === null) {
    throw ethErrors.provider.userRejectedRequest({
      message: 'Signing approval result is missing; request rejected',
    });
  }
};

const convertToHex = (data: Buffer | bigint) => {
  if (typeof data === 'bigint') {
    return `0x${data.toString(16)}`;
  }
  return bytesToHex(data);
};

const toBigIntSafe = (value: unknown): bigint | undefined => {
  if (value === null || typeof value === 'undefined') return undefined;
  try {
    if (typeof value === 'bigint') return value;
    if (typeof value === 'number') return BigInt(value);
    if (typeof value === 'string') {
      if (!value.length) return undefined;
      return BigInt(value);
    }
  } catch (e) {
    return undefined;
  }
  return undefined;
};

const toNumberSafe = (value: unknown): number | undefined => {
  if (value === null || typeof value === 'undefined') return undefined;
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.length) {
    try {
      return Number(BigInt(value));
    } catch (e) {
      return Number(value);
    }
  }
  return undefined;
};

const omitUndefined = <T extends Record<string, any>>(obj: T) => {
  return Object.fromEntries(
    Object.entries(obj).filter(([_, value]) => typeof value !== 'undefined')
  ) as Partial<T>;
};

const isSimpleOrHdKeyringType = (type?: string) => {
  return type === KEYRING_TYPE.SimpleKeyring || type === KEYRING_TYPE.HdKeyring;
};

const normalizeHexValue = (value: unknown) => {
  if (value === null || typeof value === 'undefined') return undefined;
  if (typeof value === 'string') {
    if (!value.length || value === '0x' || value === '0X') return '0x0';
    return value;
  }
  return value;
};

const optionalValue = <T>(value: T | null | undefined) => {
  return value === null || typeof value === 'undefined' ? undefined : value;
};

const normalizeTempoCalls = (
  approvalRes: TxWithTempoExtras<ApprovalRes>
): TempoTxCall[] => {
  let rawCalls = approvalRes.calls;
  if (!Array.isArray(rawCalls) || !rawCalls.length) {
    const hasTopLevelCall = [
      approvalRes.to,
      approvalRes.data,
      approvalRes.value,
    ].some((value) => value != null && value !== '');
    if (!hasTopLevelCall) {
      throw new Error('tempo transaction has no approved calls');
    }
    rawCalls = [approvalRes];
  }

  // Missing call fields must stay missing after approval.
  return rawCalls.map(
    (call) =>
      omitUndefined({
        to: call?.to,
        data: call?.data,
        value: normalizeHexValue(call?.value),
      }) as TempoTxCall
  );
};

const parseTempoSignature = (signature: string) => {
  const signatureHex = add0x(signature);
  if (!isHexString(signatureHex) || signatureHex.length < 132) {
    throw new Error('invalid tempo signature');
  }
  const rHex = `0x${signatureHex.slice(2, 66)}`;
  const sHex = `0x${signatureHex.slice(66, 130)}`;
  const v = parseInt(signatureHex.slice(130, 132), 16);
  const yParity = v === 27 || v === 28 ? v - 27 : v & 1;

  return {
    r: BigInt(rHex),
    s: BigInt(sHex),
    v: BigInt(v),
    yParity,
  };
};

const normalizeTempoSecp256k1Signature = (signature: unknown) => {
  if (signature === null || typeof signature === 'undefined') {
    return signature;
  }

  if (typeof signature === 'string') {
    const parsed = parseTempoSignature(signature);
    return {
      r: parsed.r,
      s: parsed.s,
      yParity: parsed.yParity,
    };
  }

  if (typeof signature !== 'object') {
    return undefined;
  }

  const sig = signature as any;
  const r = toBigIntSafe(sig.r);
  const s = toBigIntSafe(sig.s);
  const yParityCandidate = toNumberSafe(
    typeof sig.yParity !== 'undefined' ? sig.yParity : sig.v
  );
  const yParity =
    typeof yParityCandidate === 'number'
      ? yParityCandidate >= 27
        ? yParityCandidate - 27
        : yParityCandidate
      : undefined;

  if (
    typeof r === 'bigint' &&
    typeof s === 'bigint' &&
    typeof yParity === 'number'
  ) {
    return { r, s, yParity };
  }

  return undefined;
};

interface Web3WalletPermission {
  // The name of the method corresponding to the permission
  parentCapability: string;

  // The date the permission was granted, in UNIX epoch time
  date?: number;
}

const v1SignTypedDataVlidation = ({
  data: {
    params: [_, from],
  },
  account,
}: ProviderRequest) => {
  const currentAddress = account?.address?.toLowerCase();
  if (from.toLowerCase() !== currentAddress)
    throw ethErrors.rpc.invalidParams('from should be same as current address');
};

const signTypedDataVlidation = ({
  data: {
    params: [from, data],
  },
  session,
  account,
}: ProviderRequest) => {
  let parsed: ReturnType<typeof parseTypedDataJson>;
  try {
    parsed = parseTypedDataJson(data);
  } catch (e) {
    throw ethErrors.rpc.invalidParams('data is not a validate JSON string');
  }
  if (parsed.hasProtoKey) {
    throw ethErrors.rpc.invalidParams('invalid typed data');
  }
  const jsonData = parsed.json;
  const shadowedType = findShadowedBuiltinType(jsonData?.types);
  if (shadowedType) {
    throw ethErrors.rpc.invalidParams('invalid typed data');
  }
  if (isTypeGraphTooLarge(jsonData?.primaryType, jsonData?.types)) {
    throw ethErrors.rpc.invalidParams('invalid typed data');
  }
  if (findInvalidTypedDataValue(jsonData)) {
    throw ethErrors.rpc.invalidParams('invalid typed data');
  }
  if (!permissionService.isInternalOrigin(session!.origin)) {
    const currentChain = permissionService.getConnectedSite(session!.origin)
      ?.chain;
    if (jsonData.domain.chainId) {
      const chainItem = findChainByEnum(currentChain);
      if (
        !currentChain ||
        (chainItem && Number(jsonData.domain.chainId) !== chainItem.id)
      ) {
        throw ethErrors.rpc.invalidParams(
          'chainId should be same as current chainId'
        );
      }
    }
  }
  const currentAddress = account?.address.toLowerCase();
  if (from.toLowerCase() !== currentAddress)
    throw ethErrors.rpc.invalidParams('from should be same as current address');
};

// Node wording for a sender that cannot pay: "insufficient funds for gas
// * price + value", the OP-stack "insufficient funds for l1fee + ...", and
// "insufficient funds for transfer".
const INSUFFICIENT_FUNDS_PATTERN = /\binsufficient funds for (?:gas|l1fee|transfer)\b/i;

class ProviderController extends BaseController {
  @Reflect.metadata('PRIVATE', true)
  ethRpc = (req, forceChainServerId?: string) => {
    const {
      data: { method, params },
      session: { origin: _origin },
      account,
    } = req;

    let origin = _origin;

    if (
      !permissionService.hasPermission(origin) &&
      !SAFE_RPC_METHODS.includes(method)
    ) {
      throw ethErrors.provider.unauthorized();
    }

    if (
      method === 'eth_sendRawTransaction' ||
      method === 'eth_sendRawTransactionSync'
    ) {
      if (
        !Array.isArray(params) ||
        typeof params[0] !== 'string' ||
        !/^0x(?:[0-9a-fA-F]{2})+$/.test(params[0])
      ) {
        throw new Error('Unsupported raw transaction encoding.');
      }
      if (isTempoSponsoredRawTransaction(params[0])) {
        throw new Error(
          'Gasless, sponsored, and Gas Account transactions are not supported by Hippo Wallet.'
        );
      }
    }

    const site = permissionService.getSite(origin);

    if (method === 'net_version') {
      if (!site?.isConnected) {
        return Promise.resolve('1');
      }
      origin = INTERNAL_REQUEST_ORIGIN;
    }

    let chainServerId = getEthChain().serverId;
    if (site) {
      chainServerId =
        findChain({
          enum: site.chain,
        })?.serverId || getEthChain().serverId;
    }
    if (forceChainServerId) {
      chainServerId = forceChainServerId;
    }

    // The chain can be missing (custom network removed, chain list not yet
    // restored). Fail closed before the cache or any RPC is touched.
    const chain = findChain({
      serverId: chainServerId,
    });
    if (!chain) {
      throw ethErrors.provider.custom({
        code: 4902,
        message: `Unrecognized chain "${chainServerId}".`,
      });
    }

    const currentAddress = account?.address?.toLowerCase() || '0x';
    const rpcCacheChainId = `${chainServerId}:${RPCService.getRoutingVersion()}`;
    const cache = RpcCache.get(currentAddress, {
      method,
      params,
      chainId: rpcCacheChainId,
    });
    if (cache) return cache;
    if (RPCService.hasCustomRPC(chain.enum as CHAINS_ENUM)) {
      const promise = RPCService.requestCustomRPC(
        chain.enum as CHAINS_ENUM,
        method,
        params
      ).then((result) => {
        RpcCache.set(currentAddress, {
          method,
          params,
          result,
          chainId: rpcCacheChainId,
        });
        return result;
      });
      RpcCache.set(currentAddress, {
        method,
        params,
        result: promise,
        chainId: rpcCacheChainId,
      });
      return promise;
    }

    if (!chain.isTestnet) {
      const promise = RPCService.requestDefaultRPC({
        chainServerId,
        method,
        params,
        origin,
      }).then((result) => {
        RpcCache.set(currentAddress, {
          method,
          params,
          result,
          chainId: rpcCacheChainId,
        });
        return result;
      });
      RpcCache.set(currentAddress, {
        method,
        params,
        result: promise,
        chainId: rpcCacheChainId,
      });
      return promise;
    }

    const client = customTestnetService.getClient(chain.id);
    return client.request({ method, params });
  };

  ethRequestAccounts = async (req) => {
    assertProviderRequest(req);
    const {
      session: { origin },
    } = req;
    if (!permissionService.hasPermission(origin)) {
      throw ethErrors.provider.unauthorized();
    }

    const _account = req.account;
    const account = _account ? [_account.address.toLowerCase()] : [];
    sessionService.broadcastEvent(
      'accountsChanged',
      account,
      origin,
      undefined
    );
    const connectSite = permissionService.getConnectedSite(origin);
    if (connectSite) {
      const chain = findChain({ enum: connectSite.chain });
      if (chain) {
        broadcastChainChanged({
          origin,
          chain,
        });
      }
    }

    return account;
  };

  @Reflect.metadata('SAFE', true)
  ethAccounts = async ({ session: { origin }, account }) => {
    if (!permissionService.hasPermission(origin) || !Wallet.isUnlocked()) {
      return [];
    }

    return account ? [account.address.toLowerCase()] : [];
  };

  ethCoinbase = async ({ session: { origin }, account }) => {
    if (!permissionService.hasPermission(origin)) {
      return null;
    }

    return account ? account.address.toLowerCase() : null;
  };

  @Reflect.metadata('SAFE', true)
  ethChainId = ({ session }: { session: Session }) => {
    const origin = session.origin;
    const site = permissionService.getWithoutUpdate(origin);

    return findChainByEnum(site?.chain, { fallback: CHAINS_ENUM.ETH })!.hex;
  };

  @Reflect.metadata('APPROVAL', [
    'SignTx',
    (req: ProviderRequest) => {
      assertProviderRequest(req);
      const {
        data: {
          params: [tx],
        },
        session,
        account,
      } = req;
      const isSpeedUp = !!tx.isSpeedUp;
      const isCancel = !!tx.isCancel;
      const currentAddress = account?.address?.toLowerCase();
      const currentChain =
        permissionService.isInternalOrigin(session.origin) ||
        isSpeedUp ||
        isCancel
          ? findChain({ id: tx.chainId })!.enum
          : permissionService.getConnectedSite(session.origin)?.chain;
      if (tx.from.toLowerCase() !== currentAddress) {
        throw ethErrors.rpc.invalidParams(
          'from should be same as current address'
        );
      }
      if (
        'chainId' in tx &&
        (!currentChain ||
          Number(tx.chainId) !== findChain({ enum: currentChain })?.id)
      ) {
        throw ethErrors.rpc.invalidParams(
          'chainId should be same as current chainId'
        );
      }
    },
  ])
  ethSendTransaction = async (options: {
    data: {
      $ctx?: any;
      params: any;
    };
    session: typeof INTERNAL_REQUEST_SESSION;
    approvalRes: ApprovalRes;
    pushed: boolean;
    result: any;
    account: Account;
  }) => {
    assertProviderRequest(options as any);
    if (options.pushed) return options.result;
    const approvalRecord = options.approvalRes as Record<string, any>;
    const isTempoSponsored =
      approvalRecord?.feePayer === true ||
      (approvalRecord?.feePayer !== undefined &&
        approvalRecord?.feePayer !== null &&
        approvalRecord?.feePayer !== false) ||
      (approvalRecord?.feePayerSignature !== undefined &&
        approvalRecord?.feePayerSignature !== null);
    if (
      options.approvalRes?.isGasLess ||
      options.approvalRes?.isGasAccount ||
      isTempoSponsored
    ) {
      throw new Error(
        'Gasless, sponsored, and Gas Account transactions are not supported by Hippo Wallet.'
      );
    }
    const {
      data: {
        params: [txParams],
      },
      session: { origin },
      approvalRes,
      account,
    } = cloneDeep(options);
    const currentAccount = account;
    const requestedFrom = txParams.from?.toLowerCase();
    const approvedFrom = approvalRes.from?.toLowerCase();
    if (
      !requestedFrom ||
      !approvedFrom ||
      requestedFrom !== approvedFrom ||
      Number(txParams.chainId) !== Number(approvalRes.chainId)
    ) {
      throw ethErrors.rpc.invalidParams(
        'approved transaction does not match request'
      );
    }
    const signingTxId = approvalRes.signingTxId;
    const approvingTx = transactionHistoryService.getSigningTx(signingTxId!);
    if (!approvingTx?.rawTx) {
      throw new Error(`approvingTx not found: ${signingTxId}`);
    }
    const keyring = await this._checkAddress(txParams.from, options);
    const assertSigningActive = () => {
      const unlocked = keyringService.isUnlocked();
      const keyringPresent = keyringService.keyrings.includes(keyring);
      if (
        transactionHistoryService.getSigningTx(signingTxId!) !== approvingTx ||
        !unlocked ||
        !keyringPresent
      ) {
        const error = ethErrors.provider.userRejectedRequest(
          'The transaction signing request is no longer active.'
        );
        // Not reported when the request ended for a known reason: the user
        // cancelled it, the wallet locked, the keyring went away, or the
        // transaction was already signed (another attempt submitted it).
        // (RABBY-3XT)
        if (
          transactionHistoryService.wasSigningTxUserCancelled(approvingTx) ||
          approvingTx.isSubmitted ||
          !unlocked ||
          !keyringPresent
        ) {
          markUserCancelledSigningError(error);
        }
        throw error;
      }
    };
    assertSigningActive();
    // Started now, awaited right before signing, so it overlaps the tx build.
    const isBlockedPromise = hasBlockedAddress([
      txParams.from,
      ...getTxAddressesToCheck(approvalRes),
      ...(Array.isArray((approvalRes as any).calls)
        ? (approvalRes as any).calls.flatMap((call) =>
            getTxAddressesToCheck(call || {})
          )
        : []),
    ]);
    const isSend = !!txParams.isSend;
    const isSpeedUp = !!txParams.isSpeedUp;
    const isCancel = !!txParams.isCancel;
    const extra = approvalRes.extra;
    const isCoboSafe = !!txParams.isCoboSafe;
    const pushType = approvalRes.pushType || 'default';

    const eip7702Revoke = options?.data?.$ctx?.eip7702Revoke || false;
    const eip7702RevokeAuthorization =
      options?.data?.$ctx?.eip7702RevokeAuthorization || [];

    delete txParams.isSend;
    delete txParams.isSwap;
    delete txParams.swapPreferMEVGuarded;
    delete approvalRes.isSend;
    delete approvalRes.isSwap;
    delete approvalRes.address;
    delete approvalRes.type;
    delete approvalRes.uiRequestComponent;
    delete approvalRes.traceId;
    delete approvalRes.extra;
    delete approvalRes.$ctx;
    delete approvalRes.signingTxId;
    delete approvalRes.pushType;
    delete approvalRes.lowGasDeadline;
    delete approvalRes.reqId;
    delete txParams.isCoboSafe;
    delete approvalRes.isGasLess;
    delete approvalRes.logId;
    delete approvalRes.isGasAccount;
    delete approvalRes.sig;
    delete approvalRes.$account;

    let is1559 = is1559Tx(approvalRes);
    const is7702 = is7702Tx(approvalRes);
    const chainForTx = findChain({
      id: approvalRes.chainId,
    });
    const isTempoTx = shouldUseTempoTransaction({
      tx: {
        ...txParams,
        ...approvalRes,
      },
      chainServerId: chainForTx?.serverId,
      isGasAccount: false,
      accountType: currentAccount.type,
    });
    if ((eip7702Revoke || is7702) && origin !== INTERNAL_REQUEST_ORIGIN) {
      throw new Error('not support 7702');
    }

    if (is7702 && !(eip7702Revoke || isSpeedUp)) {
      // todo
      throw new Error('not support 7702');
    }

    // Custom networks pick the tx type from chain and keyring support alone,
    // so an equal maxFee and tip stays type-2 there. Integrated chains keep
    // the legacy fallback; a chain we cannot find is treated as integrated.
    const isCustomNetwork = !!chainForTx?.isTestnet;
    if (
      is1559 &&
      approvalRes.maxFeePerGas === approvalRes.maxPriorityFeePerGas &&
      !eip7702Revoke &&
      !is7702 &&
      !isTempoTx &&
      !isCustomNetwork
    ) {
      // fallback to legacy transaction if maxFeePerGas is equal to maxPriorityFeePerGas
      approvalRes.gasPrice = approvalRes.maxFeePerGas;
      delete approvalRes.maxFeePerGas;
      delete approvalRes.maxPriorityFeePerGas;
      is1559 = false;
    }
    const common = Common.custom(
      {
        chainId: approvalRes.chainId,
      },
      { hardfork: Hardfork.Prague, eips: [7702] }
    );

    const txData = { ...approvalRes, gasLimit: approvalRes.gas };

    if (is1559 && !isTempoTx) {
      txData.type = '0x2';
    }

    if (isTempoTx) {
      txData.type = '0x76';
    }

    if (
      (is7702 && isSpeedUp) ||
      (eip7702Revoke && eip7702RevokeAuthorization?.length)
    ) {
      txData.type = '0x4';

      if (!isSpeedUp) {
        const authorizationList = [] as AuthorizationListItem[];

        for (const authorization of eip7702RevokeAuthorization) {
          assertSigningActive();
          const signature: string = await keyringService.signEip7702Authorization(
            keyring,
            {
              from: txParams.from,
              authorization: authorization,
            }
          );
          const r = signature.slice(0, 66) as `0x${string}`;
          const s = add0x(signature.slice(66, 130));
          const v = parseInt(signature.slice(130, 132), 16);
          const yParity = toHex(v - 27 === 0 ? 0 : 1);
          authorizationList.push({
            chainId: toHex(authorization[0]),
            address: authorization[1],
            nonce: toHex(authorization[2]),
            r: removeLeadingZeroes(r),
            s: removeLeadingZeroes(s),
            yParity: removeLeadingZeroes(yParity),
          } as any);
        }
        txData.authorizationList = authorizationList;
        approvalRes.authorizationList = authorizationList;
      }

      // bsc use gasPrice
      if (!txData.maxFeePerGas || !txData.maxPriorityFeePerGas) {
        txData.maxFeePerGas = txData.maxFeePerGas || txData.gasPrice;
        txData.maxPriorityFeePerGas =
          txData.maxPriorityFeePerGas || txData.gasPrice;
        delete txData.gasPrice;
      }

      if (!approvalRes.maxFeePerGas || !approvalRes.maxPriorityFeePerGas) {
        approvalRes.maxFeePerGas =
          approvalRes.maxFeePerGas || approvalRes.gasPrice;
        approvalRes.maxPriorityFeePerGas =
          approvalRes.maxPriorityFeePerGas || approvalRes.gasPrice;
        delete approvalRes.gasPrice;
      }
    }

    const tx = isTempoTx
      ? null
      : TransactionFactory.fromTxData(txData as FeeMarketEIP1559TxData, {
          common,
        });
    let opts;
    opts = extra;
    if (currentAccount.type === KEYRING_TYPE.GnosisKeyring) {
      buildinProvider.currentProvider.currentAccount = approvalRes!.account!.address;
      buildinProvider.currentProvider.currentAccountType = approvalRes!.account!.type;
      buildinProvider.currentProvider.currentAccountBrand = approvalRes!.account!.brandName;
      try {
        const provider = new ethers.providers.Web3Provider(
          buildinProvider.currentProvider
        );
        opts = {
          provider,
        };
      } catch (e) {
        console.log(e);
      }
    }
    // Pin the broadcast chain to the approved transaction's chain; the
    // connected site's chain is attacker-mutable mid-approval.
    const chain = (findChain({ id: approvalRes.chainId })?.enum ??
      permissionService.getConnectedSite(origin)?.chain) as CHAINS_ENUM;

    const { explain: cacheExplain, rawTx, action } = approvingTx;

    const chainItem = findChainByEnum(chain);

    const tempoCalls = isTempoTx ? normalizeTempoCalls(approvalRes) : undefined;
    const shouldUseKeyringTempoSign =
      isTempoTx && isSimpleOrHdKeyringType(currentAccount.type);

    let signedTx;
    let tempoSerializedRawTx: `0x${string}` | undefined;
    try {
      // Every tx signing path (SignTx, mini sign, direct sendTransaction)
      // lands here, so refuse blocked addresses before any keyring or device
      // is asked. Inside the try so the UI gets the usual signing failure.
      if (await isBlockedPromise) {
        // Same text as the blocked modal in SignTx / mini sign.
        throw ethErrors.rpc.transactionRejected(
          i18n.t('page.sendToken.blockedTransactionContent')
        );
      }
      assertSigningActive();
      if (isTempoTx) {
        const typedApprovalRes = approvalRes as any;
        const shouldUseFeePayerPlaceholder =
          'feePayerSignature' in typedApprovalRes ||
          typedApprovalRes.feePayer === true;
        const normalizedFeePayerSignature = normalizeTempoSecp256k1Signature(
          typedApprovalRes.feePayerSignature
        );
        const normalizedTempoGas = approvalRes.gas || approvalRes.gasLimit;
        const has1559FeeFields =
          typeof approvalRes.maxFeePerGas !== 'undefined' ||
          typeof approvalRes.maxPriorityFeePerGas !== 'undefined';
        const tempoTxData: any = omitUndefined({
          chainId: Number(approvalRes.chainId),
          type: '0x76',
          from: txParams.from,
          calls: tempoCalls,
          gas: normalizedTempoGas,
          gasPrice: has1559FeeFields ? undefined : approvalRes.gasPrice,
          maxFeePerGas: approvalRes.maxFeePerGas,
          maxPriorityFeePerGas: approvalRes.maxPriorityFeePerGas,
          nonce: approvalRes.nonce,
          nonceKey: typedApprovalRes.nonceKey,
          keyAuthorization: typedApprovalRes.keyAuthorization,
          validBefore: typedApprovalRes.validBefore,
          validAfter: typedApprovalRes.validAfter,
          authorizationList: typedApprovalRes.authorizationList,
          feePayerSignature: optionalValue(normalizedFeePayerSignature),
          feePayer:
            typedApprovalRes.feePayer === true &&
            typeof typedApprovalRes.feePayerSignature === 'undefined'
              ? true
              : undefined,
          feeToken: typedApprovalRes.feeToken,
        });
        if (!shouldUseKeyringTempoSign) {
          throw new Error(
            'tempo transaction is only supported for private key and mnemonic keyrings'
          );
        }
        signedTx = await keyringService.signTransaction(
          keyring,
          tempoTxData,
          txParams.from,
          opts
        );
        tempoSerializedRawTx = (signedTx as any).serializedTransaction;
        if (!tempoSerializedRawTx) {
          throw new Error('tempo transaction serialize failed');
        }
      } else {
        signedTx = await keyringService.signTransaction(
          keyring,
          tx,
          txParams.from,
          opts
        );
      }
      assertSigningActive();
      await fixKeyringAccountOnSigned({
        keyring,
        address: txParams.from,
      });
      assertSigningActive();
    } catch (e) {
      console.error(e);
      const signingCarrier = takeSigningCarrier(e);
      const signingContext =
        getSigningContext(e) ?? getSigningContext(signingCarrier);
      const carrier =
        signingCarrier ??
        (signingContext && e instanceof Error ? e : undefined);
      const errObj: any = {
        message: e && typeof e === 'object' ? e.message : e,
      };
      if (isUserCancelledSigningError(e)) markUserCancelledSigningError(errObj);
      if (signingContext && !carrier) {
        attachSigningContext(errObj, signingContext);
      }
      if (carrier) {
        bindSigningCarrier(errObj, carrier);
        errObj.reportedFromBackground = true;
      }
      if (keyring.type === KEYRING_CLASS.HARDWARE.ONEKEY && e?.code != null) {
        errObj.code = e.code;
      }
      errObj.method = EVENTS.COMMON_HARDWARE.REJECTED;

      throw errObj;
    }

    transactionHistoryService.updateSigningTx(signingTxId!, {
      isSubmitted: true,
    });
    const txDataWithRSV: any = {
      ...txData,
      ...(isTempoTx
        ? {}
        : {
            r: addHexPrefix(signedTx.r),
            s: addHexPrefix(signedTx.s),
            v: addHexPrefix(signedTx.v),
          }),
    };

    try {
      if (
        currentAccount.type === KEYRING_TYPE.GnosisKeyring ||
        currentAccount.type === KEYRING_TYPE.CoboArgusKeyring
      ) {
        return;
      }

      const onTransactionCreated = (info: {
        hash?: string;
        pushType?: TxPushType;
      }) => {
        const { hash, pushType = 'default' } = info;
        const { r, s, v, ...other } = approvalRes;

        if (hash) {
          const key = `${chain}-${getTxMatchData(
            [other, rawTx].find(Boolean) as any
          )}`;
          transactionHistoryService.postCacheHistoryData(key, hash);
        }

        if (isSend) {
          pageStateCacheService.clear();
        }
        const _rawTx = {
          ...rawTx,
          ...approvalRes,
          r: convertToHex(signedTx.r),
          s: convertToHex(signedTx.s),
          v: convertToHex(signedTx.v),
        };
        if (is1559) {
          delete _rawTx.gasPrice;
        } else {
          delete _rawTx.maxPriorityFeePerGas;
          delete _rawTx.maxFeePerGas;
        }
        transactionHistoryService.addTx({
          tx: {
            rawTx: _rawTx,
            createdAt: Date.now(),
            isCompleted: false,
            hash,
            failed: false,
            pushType,
          },
          explain: cacheExplain,
          actionData: action,
          origin,
          $ctx: options?.data?.$ctx,
          isDropFailed: true,
          isReplacement: !isSpeedUp && !isCancel,
        });
        transactionHistoryService.removeSigningTx(signingTxId!);
        if (hash) {
          transactionWatchService.addTx(
            `${txParams.from}_${approvalRes.nonce}_${chain}`,
            {
              nonce: approvalRes.nonce,
              hash,
              chain,
            }
          );
        }

        if (isCoboSafe) {
          preferenceService.resetCurrentCoboSafeAddress();
        }
      };
      const onTransactionSubmitFailed = (e: any, userCancelled = false) => {
        if (!isSpeedUp && !isCancel) {
          transactionHistoryService.addSubmitFailedTransaction({
            tx: {
              rawTx: approvalRes,
              createdAt: Date.now(),
              isCompleted: true,
              hash: '',
              failed: false,
              isSubmitFailed: true,
            },
            explain: cacheExplain,
            actionData: action,
            origin,
          });
        }
        // Callers pass either the error or its message, already prefixed
        // with the RPC origin; stringifying that message again wrapped it in
        // quotes.
        const errMsg =
          typeof e === 'string'
            ? e
            : e.details || e.message || JSON.stringify(e);
        const error = new Error(errMsg);
        // A node refusing the transaction for lack of balance is the
        // account's state, not a Rabby failure: not reported (RABBY-65C).
        if (userCancelled || INSUFFICIENT_FUNDS_PATTERN.test(errMsg)) {
          markUserCancelledSigningError(error);
        }
        throw error;
      };

      if (typeof signedTx === 'string') {
        onTransactionCreated({
          hash: signedTx,
          pushType: 'default',
        });
        return signedTx;
      }

      eventBus.emit(EVENTS.broadcastToUI, {
        method: EVENTS.TX_SUBMITTING,
      });

      try {
        validateGasPriceRange(approvalRes);
        let hash: string | undefined;
        const chainData = findChain({ enum: chain })!;
        const chainServerId = chainData.serverId;
        const rawTx = (isTempoTx
          ? tempoSerializedRawTx
          : bytesToHex(
              TransactionFactory.fromTxData(txDataWithRSV, {
                common,
              }).serialize()
            )) as `0x${string}` | undefined;

        if (!rawTx) {
          throw new Error('Transaction serialization failed');
        }

        if (chainData.isTestnet && !RPCService.hasCustomRPC(chain)) {
          const client = customTestnetService.getClient(chainData.id);
          const returnedHash = await client.request({
            method: 'eth_sendRawTransaction',
            params: [rawTx as any],
          });
          const localHash = keccak256(rawTx);
          if (
            typeof returnedHash !== 'string' ||
            returnedHash.toLowerCase() !== localHash.toLowerCase()
          ) {
            throw new Error(
              `Ambiguous transaction submission result; local hash ${localHash}`
            );
          }
          hash = returnedHash;
        } else {
          const allowMevBlocker =
            chain === CHAINS_ENUM.ETH &&
            !isSpeedUp &&
            !isCancel &&
            !is7702 &&
            !isTempoTx;
          let submission;
          try {
            submission = await RPCService.submitRawTransaction({
              chain,
              chainServerId,
              rawTx,
              allowMevBlocker,
            });
          } catch (submitError) {
            // Port of upstream #4297's post-push re-check onto Hippo's
            // single-endpoint broadcast: if the user's signing request was
            // cancelled or replaced while the broadcast was in flight, the
            // cancelled/replaced error wins over the raw RPC failure.
            assertSigningActive();
            throw submitError;
          }
          hash = submission.hash;
        }

        if (!hash) {
          throw new Error('Submit transaction failed');
        }

        onTransactionCreated({
          hash,
          pushType:
            chain === CHAINS_ENUM.ETH &&
            !RPCService.hasCustomRPC(chain) &&
            !isSpeedUp &&
            !isCancel &&
            !is7702 &&
            !isTempoTx
              ? 'mev'
              : 'default',
        });
        return hash;
      } catch (e: any) {
        const chainData = findChain({
          enum: chain,
        })!;
        let errMsg = e.details || e.message || JSON.stringify(e);
        if (chainData && chainData.isTestnet) {
          const customRPC = RPCService.getRPCByChain(chain);
          const rpcUrl = RPCService.hasCustomRPC(chain)
            ? customRPC?.broadcastUrl || customRPC?.url
            : (chainData as TestnetChain).rpcUrl;
          errMsg = rpcUrl
            ? `[From ${getOriginFromUrl(rpcUrl)}] ${errMsg}`
            : errMsg;
        }
        console.log('submit tx failed', e);
        onTransactionSubmitFailed(errMsg, isUserCancelledSigningError(e));
      }
    } catch (e) {
      throw typeof e === 'object' ? e : new Error(e);
    }
  };
  @Reflect.metadata('SAFE', true)
  netVersion = (req) => {
    return this.ethRpc({
      ...req,
      data: { method: 'net_version', params: [] },
    });
  };

  @Reflect.metadata('SAFE', true)
  web3ClientVersion = () => {
    return `Hippo-Wallet/${process.env.release}`;
  };

  @Reflect.metadata('APPROVAL', ['ETHSign', () => null, { height: 390 }])
  ethSign = () => {
    throw new Error(
      "Signing with 'eth_sign' can lead to asset loss. For your safety, Hippo Wallet does not support this method."
    );
  };

  @Reflect.metadata('APPROVAL', [
    'SignText',
    (req) => {
      assertProviderRequest(req);
      const {
        data: {
          params: [_, from],
        },
        account,
      } = req;
      const currentAddress = account.address.toLowerCase();
      if (from.toLowerCase() !== currentAddress)
        throw ethErrors.rpc.invalidParams(
          'from should be same as current address'
        );
    },
  ])
  personalSign = async (req) => {
    assertProviderRequest(req);
    const { data, approvalRes, session, account: currentAccount } = req;
    if (!data.params) return;

    if (
      currentAccount.type === KEYRING_TYPE.GnosisKeyring &&
      isString(approvalRes)
    ) {
      return approvalRes;
    }
    assertSigningApprovalResult(approvalRes);
    const [string, from] = data.params;
    const hex = isHexString(string) ? string : stringToHex(string);
    const keyring = await this._checkAddress(from, req);
    const result = await keyringService.signPersonalMessage(
      keyring,
      { data: hex, from },
      approvalRes?.extra
    );

    signTextHistoryService.createHistory({
      address: from,
      text: string,
      origin: session.origin,
      type: 'personalSign',
    });
    return result;
  };

  @Reflect.metadata('PRIVATE', true)
  private _signTypedData = async (
    {
      from,
      data,
      version,
      extra,
    }: {
      from: string;
      data: any;
      version: string;
      extra: any;
    },
    req: ProviderRequest
  ) => {
    const keyring = await this._checkAddress(from, req);
    let _data = data;
    if (version !== 'V1') {
      if (typeof data === 'string') {
        _data = JSON.parse(data);
      }
    }

    return keyringService.signTypedMessage(
      keyring,
      { from, data: _data },
      { version, ...(extra || {}) }
    );
  };

  @Reflect.metadata('APPROVAL', ['SignTypedData', v1SignTypedDataVlidation])
  ethSignTypedData = async (req) => {
    const {
      data: {
        params: [data, from],
      },
      session,
      approvalRes,
    } = req;
    assertProviderRequest(req);
    const currentAccount = req.account;
    if (
      currentAccount.type === KEYRING_TYPE.GnosisKeyring &&
      isString(approvalRes)
    ) {
      return approvalRes;
    }
    assertSigningApprovalResult(approvalRes);
    const result = await this._signTypedData(
      {
        from,
        data,
        version: 'V1',
        extra: approvalRes?.extra,
      },
      req
    );
    signTextHistoryService.createHistory({
      address: from,
      text: data,
      origin: session.origin,
      type: 'ethSignTypedData',
    });
    return result;
  };

  @Reflect.metadata('APPROVAL', ['SignTypedData', v1SignTypedDataVlidation])
  ethSignTypedDataV1 = async (req) => {
    assertProviderRequest(req);
    const {
      data: {
        params: [data, from],
      },
      session,
      approvalRes,
      account,
    } = req;
    const currentAccount = account;
    if (
      currentAccount.type === KEYRING_TYPE.GnosisKeyring &&
      isString(approvalRes)
    ) {
      return approvalRes;
    }
    assertSigningApprovalResult(approvalRes);
    const result = await this._signTypedData(
      {
        from,
        data,
        version: 'V1',
        extra: approvalRes?.extra,
      },
      req
    );
    signTextHistoryService.createHistory({
      address: from,
      text: data,
      origin: session.origin,
      type: 'ethSignTypedDataV1',
    });
    return result;
  };

  @Reflect.metadata('APPROVAL', ['SignTypedData', signTypedDataVlidation])
  ethSignTypedDataV3 = async (req) => {
    assertProviderRequest(req);
    const {
      data: {
        params: [from, data],
      },
      session,
      approvalRes,
      account: currentAccount,
    } = req;
    if (
      currentAccount.type === KEYRING_TYPE.GnosisKeyring &&
      isString(approvalRes)
    ) {
      return approvalRes;
    }
    assertSigningApprovalResult(approvalRes);
    const result = await this._signTypedData(
      {
        from,
        data,
        version: 'V3',
        extra: approvalRes?.extra,
      },
      req
    );
    signTextHistoryService.createHistory({
      address: from,
      text: data,
      origin: session.origin,
      type: 'ethSignTypedDataV3',
    });
    return result;
  };

  @Reflect.metadata('APPROVAL', ['SignTypedData', signTypedDataVlidation])
  ethSignTypedDataV4 = async (req) => {
    const {
      data: {
        params: [from, data],
      },
      session,
      approvalRes,
      account: currentAccount,
    } = req;
    assertProviderRequest(req);
    if (
      currentAccount.type === KEYRING_TYPE.GnosisKeyring &&
      isString(approvalRes)
    ) {
      return approvalRes;
    }
    assertSigningApprovalResult(approvalRes);
    const result = await this._signTypedData(
      {
        from,
        data,
        version: 'V4',
        extra: approvalRes?.extra,
      },
      req
    );
    signTextHistoryService.createHistory({
      address: from,
      text: data,
      origin: session.origin,
      type: 'ethSignTypedDataV4',
    });
    return result;
  };

  @Reflect.metadata('APPROVAL', [
    'AddChain',
    ({
      data: {
        params: [chainParams],
      },
      session,
    }) => {
      if (!chainParams) {
        throw ethErrors.rpc.invalidParams('params is required but got []');
      }
      if (!chainParams.chainId) {
        throw ethErrors.rpc.invalidParams('chainId is required');
      }
      const connected = permissionService.getConnectedSite(session.origin);

      if (connected) {
        // if rabby supported this chain, do not show popup
        if (findChain({ id: chainParams.chainId })) {
          return true;
        }
      }
    },
    { height: 650 },
  ])
  walletAddEthereumChain = ({
    data: {
      params: [chainParams],
    },
    session: { origin },
    approvalRes,
  }: {
    data: {
      params: AddEthereumChainParams[];
    };
    session: {
      origin: string;
    };
    approvalRes?: {
      chain: CHAINS_ENUM;
      rpcUrl: string;
    };
  }) => {
    let chainId = chainParams.chainId;
    if (typeof chainId === 'number') {
      chainId = intToHex(chainId).toLowerCase();
    } else {
      chainId = `0x${new BigNumber(chainId).toString(16).toLowerCase()}`;
    }

    const chain = findChain({
      hex: chainId,
    });

    if (!chain) {
      throw new Error('This chain is not supported by Hippo Wallet yet.');
    }

    if (approvalRes) {
      RPCService.setRPC(approvalRes.chain, approvalRes.rpcUrl);
    }

    permissionService.updateConnectSite(
      origin,
      {
        chain: chain.enum,
      },
      true
    );

    broadcastChainChanged({
      origin,
      chain,
    });
    return null;
  };

  @Reflect.metadata('APPROVAL', [
    'SwitchChain',
    ({ data, session }) => {
      if (!data.params[0]) {
        throw ethErrors.rpc.invalidParams('params is required but got []');
      }
      if (!data.params[0]?.chainId) {
        throw ethErrors.rpc.invalidParams('chainId is required');
      }
      const connected = permissionService.getConnectedSite(session.origin);
      if (connected) {
        const { chainId } = data.params[0];
        // if rabby supported this chain, do not show popup
        if (
          findChain({
            id: chainId,
          })
        ) {
          return true;
        }
        throw ethErrors.provider.custom({
          code: 4902,
          message: `Unrecognized chain ID "${chainId}". Try adding the chain using wallet_switchEthereumChain first.`,
        });
      }
    },
    { height: 650 },
  ])
  walletSwitchEthereumChain = ({
    data: {
      params: [chainParams],
    },
    session: { origin },
  }) => {
    let chainId = chainParams.chainId;
    if (typeof chainId === 'number') {
      chainId = intToHex(chainId).toLowerCase();
    } else {
      chainId = `0x${new BigNumber(chainId).toString(16).toLowerCase()}`;
    }

    const chain = findChain({ hex: chainId });

    if (!chain) {
      throw ethErrors.provider.custom({
        code: 4902,
        message: `Unrecognized chain ID "${chainId}". Try adding the chain using wallet_switchEthereumChain first.`,
      });
    }

    permissionService.updateConnectSite(
      origin,
      {
        chain: chain.enum,
      },
      true
    );

    broadcastChainChanged({
      origin,
      chain,
    });
    return null;
  };

  @Reflect.metadata('APPROVAL', [
    'AddAsset',
    ({ data, session }) => {
      if (!data.params) {
        throw ethErrors.rpc.invalidParams('params is required');
      }
      if (!data.params.type) {
        throw ethErrors.rpc.invalidParams('Asset type is required');
      }
      if (
        !data.params.options?.address ||
        !isAddress(data.params.options?.address, {
          strict: false,
        })
      ) {
        throw ethErrors.rpc.invalidParams(
          `Invalid address '${data.params.options?.address}'.`
        );
      }
      return null;
    },
    { height: 600 },
  ])
  walletWatchAsset = ({
    approvalRes,
  }: {
    approvalRes: { id: string; chain: string } & CustomTestnetTokenBase;
  }) => {
    const { id, chain, chainId, symbol, decimals } = approvalRes;
    const chainInfo = findChain({
      serverId: chain,
    });
    if (chainInfo?.isTestnet) {
      customTestnetService.addToken({
        chainId,
        symbol,
        decimals,
        id,
      });
    } else {
      preferenceService.addCustomizedToken({
        address: id,
        chain,
      });
    }
  };

  walletRequestPermissions = ({ data: { params: permissions } }) => {
    const result: Web3WalletPermission[] = [];
    if (permissions && 'eth_accounts' in permissions[0]) {
      result.push({ parentCapability: 'eth_accounts' });
    }
    return result;
  };

  @Reflect.metadata('SAFE', true)
  walletGetPermissions = ({ session: { origin } }) => {
    const result: Web3WalletPermission[] = [];
    if (Wallet.isUnlocked() && Wallet.getConnectedSite(origin)) {
      result.push({ parentCapability: 'eth_accounts' });
    }
    return result;
  };

  /**
   * https://github.com/MetaMask/metamask-improvement-proposals/blob/main/MIPs/mip-2.md
   */
  @Reflect.metadata('SAFE', true)
  walletRevokePermissions = ({ session: { origin }, data: { params } }) => {
    if (Wallet.isUnlocked() && Wallet.getSite(origin)) {
      if (params?.[0] && 'eth_accounts' in params[0]) {
        Wallet.removeConnectedSite(origin);
      }
    }
    return null;
  };

  personalEcRecover = ({
    data: {
      params: [data, sig, extra = {}],
    },
  }) => {
    return recoverPersonalSignature({
      ...extra,
      data,
      signature: sig,
    });
  };

  @Reflect.metadata('SAFE', true)
  netListening = () => {
    return true;
  };

  @Reflect.metadata('PRIVATE', true)
  private _checkAddress = async (address, req) => {
    // eslint-disable-next-line prefer-const
    let { address: currentAddress, type } = req.account || {};
    currentAddress = currentAddress?.toLowerCase();
    if (
      !currentAddress ||
      currentAddress !== normalizeAddress(address)?.toLowerCase()
    ) {
      throw ethErrors.rpc.invalidParams({
        message:
          'Invalid parameters: must use the current user address to sign',
      });
    }
    const keyring = await keyringService.getKeyringForAccount(
      currentAddress,
      type
    );

    return keyring;
  };

  @Reflect.metadata('APPROVAL', [
    'GetPublicKey',
    (req) => {
      assertProviderRequest(req);
      const {
        data: {
          params: [address],
        },
        session: { origin },
        account,
      } = req;

      if (address?.toLowerCase() !== account?.address?.toLowerCase()) {
        throw ethErrors.rpc.invalidParams({
          message:
            'Invalid parameters: must use the current user address to sign',
        });
      }
    },
    { height: 390 },
  ])
  ethGetEncryptionPublicKey = async ({
    data: {
      params: [address],
    },
    session: { origin },
    approvalRes,
  }) => {
    return approvalRes?.data;
  };

  @Reflect.metadata('APPROVAL', [
    'Decrypt',
    ({
      data: {
        params: [message, address],
      },
      session: { origin },
    }) => {
      return null;
    },
  ])
  ethDecrypt = async ({
    data: {
      params: [message, address],
    },
    session: { origin },
    approvalRes,
  }) => {
    return approvalRes.data;
  };

  ethGetTransactionReceipt = async (req) => {
    try {
      const res = await this.ethRpc(req);
      return res;
    } catch (e) {
      const idxKeyPhrases = ['index', 'progress'];
      if (idxKeyPhrases.some((phrase) => e.message?.includes(phrase))) {
        return null;
      } else {
        throw e;
      }
    }
  };

  ethGetTransactionByHash = async (req) => {
    const {
      data: {
        params: [hash],
      },
    } = req;
    const tx = transactionHistoryService.getPendingTxByHash(hash);
    if (tx) return formatTxMetaForRpcResult(tx);
    return this.ethRpc({
      ...req,
      data: { method: 'eth_getTransactionByHash', params: [hash] },
    });
  };

  @Reflect.metadata('APPROVAL', [
    'ImportAddress',
    ({ data }) => {
      if (!data.params[0]) {
        throw ethErrors.rpc.invalidParams('params is required but got []');
      }
      if (!data.params[0]?.chainId) {
        throw ethErrors.rpc.invalidParams('chainId is required');
      }
    },
    { height: 628 },
  ])
  walletImportAddress = async () => {
    return null;
  };
}

export default new ProviderController();
