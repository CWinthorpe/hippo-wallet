import { Account } from '@/background/service/preference';
import { FallbackSiteLogo } from '@/ui/component';
import { useSecurityEngineStore } from '@/ui/state/securityEngine';
import { useShallow } from 'zustand/react/shallow';
import { useWallet } from '@/ui/utils';
import { TooltipWithMagnetArrow } from '@/ui/component/Tooltip/TooltipWithMagnetArrow';
import { Chain } from '@/types/chain';
import { Result } from '@rabby-wallet/rabby-security-engine';
import { Level } from '@rabby-wallet/rabby-security-engine/dist/rules';
import { ConnectedSite } from 'background/service/permission';
import clsx from 'clsx';
import { INTERNAL_REQUEST_ORIGIN, SecurityEngineLevel } from 'consts';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SecurityLevelTagNoText from '../SecurityEngine/SecurityLevelTagNoText';
import { AccountInfo } from './AccountInfo';
import { ActionGroup, Props as ActionGroupProps } from './ActionGroup';
import { useThemeMode } from '@/ui/hooks/usePreference';
import { findChain, getEthChain } from '@/utils/chain';

type GasLessConfig = Record<string, unknown>;
type GasAccountCheckResult = Record<string, unknown>;
import { isApprovalProcessDisabled } from './securityGate';
import { cn } from '@/ui/utils/cn';
import styles from './FooterBar.module.css';

interface Props extends Omit<ActionGroupProps, 'account'> {
  chain?: Chain;
  gnosisAccount?: Account;
  account: Account;
  securityLevel?: Level;
  origin?: string;
  originLogo?: string;
  hasUnProcessSecurityResult?: boolean;
  securityBlocked?: boolean;
  hasShadow?: boolean;
  isTestnet?: boolean;
  engineResults?: Result[];
  onIgnoreAllRules(): void;
  useGasLess?: boolean;
  showGasLess?: boolean;
  enableGasLess?: () => void;
  canUseGasLess?: boolean;
  Header?: React.ReactNode;
  gasLessFailedReason?: string;
  isWatchAddr?: boolean;
  gasLessConfig?: GasLessConfig;
  isGasNotEnough?: boolean;
  gasMethod?: 'native' | 'gasAccount';
  gasAccountCost?: GasAccountCheckResult;
  onChangeGasAccount?: () => void | Promise<void>;
  isGasAccountLogin?: boolean;
  isWalletConnect?: boolean;
  gasAccountCanPay?: boolean;
  noCustomRPC?: boolean;
  canGotoUseGasAccount?: boolean;
  canDepositUseGasAccount?: boolean;
  gasAccountAddress?: string;
  onOpenGasAccountDeposit?: () => void;
  disableGasAccountDeposit?: boolean;
  preserveApprovalContext?: boolean;
  gasTipsApprovalUiStyle?: boolean;
}

const SecurityLevelTipColor = {
  [Level.FORBIDDEN]: {
    bg: 'var(--r-red-light-2, #EFD4D1)',
    text: 'var(--r-red-dark, #AE2A19)',
    icon: SecurityEngineLevel[Level.FORBIDDEN].icon,
  },
  [Level.DANGER]: {
    bg: 'var(--r-red-light, #FFDFDB)',
    text: 'var(--r-red-default, #E34935)',
    icon: SecurityEngineLevel[Level.DANGER].icon,
  },
  [Level.WARNING]: {
    bg: 'var(--r-orange-light, #FFEDCB)',
    text: 'var(--r-orange-default, #FFB020)',
    icon: SecurityEngineLevel[Level.WARNING].icon,
  },
};

export const FooterBar: React.FC<Props> = ({
  origin,
  originLogo,
  gnosisAccount,
  account: currentAccount,
  securityLevel,
  engineResults = [],
  hasUnProcessSecurityResult,
  securityBlocked = false,
  hasShadow = false,
  onIgnoreAllRules,
  Header,
  ...props
}) => {
  const [
    connectedSite,
    setConnectedSite,
  ] = React.useState<ConnectedSite | null>(null);
  const account = gnosisAccount || currentAccount;
  const wallet = useWallet();
  const { t } = useTranslation();

  const { rules, processedRules, openRuleDrawer } = useSecurityEngineStore(
    useShallow((s) => ({
      rules: s.rules,
      processedRules: s.currentTx.processedRules,
      openRuleDrawer: s.openRuleDrawer,
    }))
  );

  const currentChain = useMemo(() => {
    if (origin === INTERNAL_REQUEST_ORIGIN) {
      return props.chain || getEthChain();
    } else {
      if (!connectedSite) return getEthChain();
      return findChain({
        enum: connectedSite.chain,
      })!;
    }
  }, [props.chain, origin, connectedSite]);

  const engineResultMap = useMemo(() => {
    const map: Record<string, Result> = {};
    engineResults.forEach((item) => {
      map[item.id] = item;
    });
    return map;
  }, [engineResults]);

  const handleClickRule = (id: string) => {
    const rule = rules.find((item) => item.id === id);
    if (!rule) return;
    const result = engineResultMap[id];
    openRuleDrawer({
      ruleConfig: rule,
      value: result?.value,
      level: result?.level,
      ignored: processedRules.includes(id),
    });
  };

  useEffect(() => {
    if (origin) {
      wallet.getConnectedSite(origin).then((site) => {
        site && setConnectedSite(site);
      });
    }
  }, [origin, wallet]);

  const { isDarkTheme } = useThemeMode();

  // Hippo has no Gas Account / gasless surfaces; upstream #4083 security gate
  // applies with those inputs fixed to off.
  const processDisabled = isApprovalProcessDisabled({
    securityBlocked,
    hasUnprocessedSecurityResult:
      !!securityLevel && !!hasUnProcessSecurityResult,
    payGasByGasAccount: false,
    useGasLess: false,
    disabledProcess: props.disabledProcess,
  });
  const tooltipEnabled = props.enableTooltip;
  // Keep the disabled reason tooltip open instead of showing it on hover.
  const showDisabledReason =
    processDisabled && !!tooltipEnabled && !!props.tooltipContent;

  if (!account) {
    return null;
  }

  return (
    <div className="relative">
      {!isDarkTheme && (
        <div className={clsx(styles.shadow, hasShadow && styles.shadowShow)} />
      )}
      <section
        className={cn(styles.wrapper, {
          'is-darkmode': hasShadow,
          'pt-[20px]': !Header,
        })}
      >
        {Header}
        <AccountInfo
          chain={props.chain}
          account={account}
          isTestnet={props.isTestnet}
        />
        <ActionGroup
          account={account}
          {...props}
          gasLess={false}
          disabledProcess={processDisabled}
          enableTooltip={tooltipEnabled}
          tooltipVisible={showDisabledReason}
        />
        {securityLevel && hasUnProcessSecurityResult && (
          <div
            className="security-level-tip"
            style={{
              color: SecurityLevelTipColor[securityLevel].bg,
              backgroundColor: SecurityLevelTipColor[securityLevel].bg,
            }}
          >
            <img
              src={SecurityLevelTipColor[securityLevel].icon}
              className="icon icon-level"
            />
            <span
              className="flex-1"
              style={{
                color: SecurityLevelTipColor[securityLevel].text,
              }}
            >
              {t('page.signFooterBar.processRiskAlert')}
            </span>
            <span
              className="underline text-13 font-medium cursor-pointer"
              style={{
                color: SecurityLevelTipColor[securityLevel].text,
              }}
              onClick={onIgnoreAllRules}
            >
              {t('page.signFooterBar.ignoreAll')}
            </span>
          </div>
        )}
      </section>
    </div>
  );
};
