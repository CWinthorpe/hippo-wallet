/* eslint "react-hooks/exhaustive-deps": ["error"] */
/* eslint-enable react-hooks/exhaustive-deps */
import { Button, DrawerProps, Form, Input, message, Modal, Switch } from 'antd';
import clsx from 'clsx';
import {
  INITIAL_OPENAPI_URL,
  CUSTOM_RPC_ENABLED,
  LANGS,
  ThemeIconType,
  ThemeModes,
} from 'consts';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ReactComponent as RcIconActivities } from 'ui/assets/dashboard/activities.svg';
import { ReactComponent as RcIconArrowRight } from 'ui/assets/dashboard/settings/icon-right-arrow.svg';
import { useRabbyDispatch, useRabbySelector } from '@/ui/store';
import { ReactComponent as RcIconAddresses } from 'ui/assets/dashboard/addresses.svg';
import { ReactComponent as RcIconCustomRPC } from 'ui/assets/dashboard/custom-rpc.svg';
import { ReactComponent as RcIconCustomTestnet } from 'ui/assets/dashboard/icon-custom-testnet.svg';
import { ReactComponent as RcIconPreferMetamask } from 'ui/assets/dashboard/icon-prefer-metamask.svg';
import { ReactComponent as RcIconAutoLock } from 'ui/assets/dashboard/settings/icon-auto-lock.svg';
import { ReactComponent as RcIconLockWallet } from 'ui/assets/dashboard/settings/lock.svg';
import { ReactComponent as RcIconSwitchPwdForNonWhitelistedTx } from 'ui/assets/dashboard/settings/switch-password-non-whitelisted-tx.svg';
import { ReactComponent as RcIconDappSwitchAddress } from 'ui/assets/dashboard/dapp-switch-address.svg';
import { ReactComponent as RcIconThemeMode } from 'ui/assets/settings/theme-mode.svg';
import { ReactComponent as RcIconCurrency } from 'ui/assets/settings/currency.svg';

import { ReactComponent as RCIconBiometric } from 'ui/assets/dashboard/settings/biometric.svg';
import { ReactComponent as RcIconClear } from 'ui/assets/icon-clear.svg';
import { ReactComponent as RcIconClearCC } from 'ui/assets/icon-clear-cc.svg';
import LogoRabby from 'ui/assets/logo-rabby-large.svg';
import { ReactComponent as RcIconServerCC } from 'ui/assets/server-cc.svg';
import IconSuccess from 'ui/assets/success.svg';
import { Checkbox, Field, PageHeader, Popup } from 'ui/component';
import {
  detectClientOS,
  getUiType,
  openInTab,
  openInternalPageInTab,
  useWallet,
} from 'ui/utils';
import './style.css';

import IconCheck from 'ui/assets/check-2.svg';
import { ReactComponent as RcIconSettingsFeatureConnectedDapps } from 'ui/assets/dashboard/settings/connected-dapps.svg';
import { ReactComponent as RcIconSettingsAboutSupporetedChains } from 'ui/assets/dashboard/settings/supported-chains.svg';
import { ReactComponent as RcIconSettingsAboutVersion } from 'ui/assets/dashboard/settings/version.svg';
import { ReactComponent as RcIconSettingsGitForkCC } from 'ui/assets/dashboard/settings/git-fork-cc.svg';
import { ReactComponent as RcIconSettingsSearchDapps } from 'ui/assets/dashboard/settings/search.svg';
import { ReactComponent as RcIconI18n } from 'ui/assets/dashboard/settings/i18n.svg';
import { ReactComponent as RcIconRemovedToken } from 'ui/assets/settings/removed-token.svg';
import { ReactComponent as RcIconFeedback } from 'ui/assets/dashboard/settings/feedback.svg';
import { ReactComponent as RcIconWarning } from 'ui/assets/warning-cc.svg';
import { ReactComponent as RcIconClearSigningCC } from 'ui/assets/dashboard/settings/clear-signing-cc.svg';
import { ReactComponent as RcIconDataAnalysisCC } from 'ui/assets/dashboard/settings/data-analysis-cc.svg';
import { ReactComponent as RcIconExtraFeeProtectionCC } from 'ui/assets/dashboard/settings/extra-fee-protection-cc.svg';
import { ReactComponent as RcIconInfoCC } from 'ui/assets/info-cc.svg';
import { TooltipV6 } from '@/ui/component/Tooltip/TooltipV6';

import IconIntro from 'ui/assets/dashboard/dapp-account-intro.png';

import Contacts from '../Contacts';
import { RecentConnectionsPopup } from '../RecentConnections';
import SwitchThemeModal from './components/SwitchThemeModal';
import { CurrencyModal } from './components/CurrencyModal';
import { useRemovedTokenPopup } from './components/RemovedTokenPopup';
import ThemeIcon from '@/ui/component/ThemeMode/ThemeIcon';
import FeedbackPopup from '../Feedback';
import { getChainList } from '@/utils/chain';
import { SvgIconCross } from '@/ui/assets';
import { sendPersonalMessage } from '@/ui/utils/sendPersonalMessage';

import { useMemoizedFn } from 'ahooks';
import { PwdForNonWhitelistedTxModal } from '@/ui/component/Whitelist/Modal';
import { isExtraFeeProtectionOn } from '@/utils/extraFeeProtection';
import { useCurrency } from '@/ui/hooks/useCurrency';
import {
  cleanupBiometricCredential,
  isBiometricUnlockSupported,
} from '@/ui/utils/biometric';
import { AuthenticationPopupPromise } from '@/ui/component/AuthenticationModal';
import { useOpenapiStore } from '@/ui/state/openapi';
import { appIsDebugPkg, appIsDev } from '@/utils/env';

/**
 * Upstream #4231 replaced the semver-compare dependency with this helper.
 */
const compareVersions = (a: string, b: string) => {
  const pa = a.split('.');
  const pb = b.split('.');
  for (let i = 0; i < 3; i++) {
    const na = Number(pa[i]);
    const nb = Number(pb[i]);
    if (na > nb) return 1;
    if (nb > na) return -1;
    if (!isNaN(na) && isNaN(nb)) return 1;
    if (isNaN(na) && !isNaN(nb)) return -1;
  }
  return 0;
};

const useAutoLockOptions = () => {
  const { t } = useTranslation();

  const options = [
    {
      value: 0,
      label: t('page.dashboard.settings.lock.never'),
    },
    {
      value: 7 * 24 * 60,
      label: t('page.dashboard.settings.7Days'),
    },
    {
      value: 24 * 60,
      label: t('page.dashboard.settings.1Day'),
    },
    {
      value: 4 * 60,
      label: t('page.dashboard.settings.4Hours'),
    },
    {
      value: 60,
      label: t('page.dashboard.settings.1Hour'),
    },
    {
      value: 10,
      label: t('page.dashboard.settings.10Minutes'),
    },
  ];
  if (appIsDebugPkg || appIsDev) {
    options.push({
      value: 1,
      label: '1 minute',
    });
  }
  return options;
};

interface SettingsProps {
  visible?: boolean;
  onClose?: DrawerProps['onClose'];
  autoScrollToBiometric?: boolean;
  onAutoScrollDone?: () => void;
}

const { confirm } = Modal;

const OpenApiModal = ({
  visible,
  onFinish,
  onCancel,
  value,
  title,
  defaultValue = INITIAL_OPENAPI_URL,
}: {
  title?: string;
  visible: boolean;
  onFinish(host: string): void;
  value: string;
  defaultValue: string;
  onCancel(): void;
}) => {
  const { useForm } = Form;
  const [isVisible, setIsVisible] = useState(false);
  const [form] = useForm<{ host: string }>();
  const { t } = useTranslation();

  title = title || t('page.dashboard.settings.backendServiceUrl');

  const handleSubmit = async ({ host }: { host: string }) => {
    setIsVisible(false);
    setTimeout(() => {
      onFinish(host);
    }, 500);
  };

  const restoreInitial = () => {
    form.setFieldsValue({
      host: defaultValue,
    });
  };

  const handleCancel = () => {
    setIsVisible(false);
    setTimeout(() => {
      onCancel();
    }, 500);
  };

  useEffect(() => {
    form.setFieldsValue({
      host: value,
    });
  }, [form, value]);

  useEffect(() => {
    setTimeout(() => {
      setIsVisible(visible);
    }, 100);
  }, [visible]);

  return (
    <div
      className={clsx('openapi-modal', { show: isVisible, hidden: !visible })}
    >
      <PageHeader
        forceShowBack
        onBack={handleCancel}
        className="pt-0 mb-[28px]"
      >
        {title}
      </PageHeader>
      <Form onFinish={handleSubmit} form={form}>
        <Form.Item
          name="host"
          rules={[
            {
              required: true,
              message: t('page.dashboard.settings.inputOpenapiHost'),
            },
            {
              pattern: /^((https|http)?:\/\/)[^\s]+\.[^\s]+/,
              message: t('page.dashboard.settings.pleaseCheckYourHost'),
            },
          ]}
        >
          <Input
            className="popup-input"
            placeholder={t('page.dashboard.settings.host')}
            size="large"
            autoFocus
            spellCheck={false}
          />
        </Form.Item>
        {form.getFieldValue('host') !== INITIAL_OPENAPI_URL && (
          <div className="flex justify-end">
            <Button type="link" onClick={restoreInitial} className="restore">
              {t('page.dashboard.settings.reset')}
            </Button>
          </div>
        )}
        <div className="flex justify-center mt-24 popup-footer">
          <Button
            type="primary"
            size="large"
            htmlType="submit"
            className="w-[200px]"
          >
            {t('page.dashboard.settings.save')}
          </Button>
        </div>
      </Form>
    </div>
  );
};

const DappAccountModal = ({
  visible,
  onFinish,
  onCancel,
}: {
  visible: boolean;
  onFinish(): void;
  onCancel(): void;
}) => {
  const { useForm } = Form;
  const [isVisible, setIsVisible] = useState(false);
  const [form] = useForm<{ host: string }>();
  const { t } = useTranslation();
  const dispatch = useRabbyDispatch();

  const handleSubmit = async () => {
    setIsVisible(false);
    dispatch.preference.enableDappAccount(true);
    onFinish?.();
  };

  const handleCancel = () => {
    setIsVisible(false);
    setTimeout(() => {
      onCancel();
    }, 500);
  };

  useEffect(() => {
    setTimeout(() => {
      setIsVisible(visible);
    }, 100);
  }, [visible]);

  return (
    <div
      className={clsx('dapp-account-modal flex flex-col', {
        show: isVisible,
        hidden: !visible,
      })}
    >
      <PageHeader
        closeable
        onClose={handleCancel}
        className="pt-0 text-[16px] leading-[19px] mb-[20px]"
        closeCn={'top-[-1px]'}
      >
        {t('page.dashboard.settings.DappAccount.title')}
      </PageHeader>
      <div className="flex-1">
        <div className="text-r-neutral-body text-[13px] leading-[18px] text-center mb-[20px]">
          {t('page.dashboard.settings.DappAccount.desc')}
        </div>
        <img src={IconIntro} alt="" />
      </div>
      <footer>
        <Button
          type="primary"
          block
          className="h-[48px] rounded-[8px] text-[16px]"
          onClick={handleSubmit}
        >
          {t('page.dashboard.settings.DappAccount.button')}
        </Button>
      </footer>
    </div>
  );
};

const ResetAccountModal = ({
  visible,
  onFinish,
  onCancel,
}: {
  visible: boolean;
  onFinish(): void;
  onCancel(): void;
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const [clearNonce, setClearNonce] = useState(false);
  const wallet = useWallet();
  const { t } = useTranslation();

  const handleCancel = () => {
    setIsVisible(false);
    setClearNonce(false);
    setTimeout(() => {
      onCancel();
    }, 500);
  };

  const handleResetAccount = async () => {
    const currentAddress = (await wallet.getCurrentAccount())?.address || '';
    await wallet.clearAddressPendingTransactions(currentAddress);
    if (clearNonce) {
      await wallet.clearAddressTransactions(currentAddress);
    }
    message.success({
      icon: <img src={IconSuccess} className="icon icon-success" />,
      content: t('page.dashboard.settings.pendingTransactionCleared'),
      duration: 1,
    });
    setIsVisible(false);
    setTimeout(() => {
      onFinish();
    }, 500);
  };

  useEffect(() => {
    setTimeout(() => {
      setIsVisible(visible);
    }, 100);
  }, [visible]);

  return (
    <div
      className={clsx('reset-account-modal', {
        show: isVisible,
        hidden: !visible,
      })}
    >
      <PageHeader
        forceShowBack
        onBack={handleCancel}
        className="pt-0 mb-[28px]"
      >
        {t('page.dashboard.settings.clearPending')}
      </PageHeader>
      <div>
        <p className="reset-account-content mb-16">
          {t('page.dashboard.settings.clearPendingTip1')}
        </p>
        <p className="reset-account-content">
          {t('page.dashboard.settings.clearPendingTip2')}
        </p>
        <div className="flex items-start gap-[4px] p-[10px] bg-r-red-light rounded-[6px] mt-[20px]">
          <div className="text-r-red-default pt-[2px]">
            <RcIconWarning />
          </div>
          <div className="text-r-red-default text-[13px] leading-[16px] font-medium">
            {t('page.dashboard.settings.clearPendingWarningTip')}
          </div>
        </div>
        <div className="flex flex-col mt-auto popup-footer px-20 bottom-18">
          <div className="absolute left-0 top-[40px] w-full h-0 border-solid border-t-[0.5px] border-rabby-neutral-line"></div>
          <div className="flex justify-center mb-[38px]">
            <Checkbox
              checked={clearNonce}
              unCheckBackground="transparent"
              checkIcon={
                clearNonce ? undefined : (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                  >
                    <path
                      d="M7.97578 13.7748C11.179 13.7748 13.7758 11.1781 13.7758 7.9748C13.7758 4.77155 11.179 2.1748 7.97578 2.1748C4.77253 2.1748 2.17578 4.77155 2.17578 7.9748C2.17578 11.1781 4.77253 13.7748 7.97578 13.7748Z"
                      stroke="var(--r-neutral-body)"
                      stroke-width="0.90625"
                      stroke-miterlimit="10"
                    />
                  </svg>
                )
              }
              onChange={setClearNonce}
            >
              <span className="text-13 text-r-neutral-body">
                {t('page.dashboard.settings.clearPendingCheckbox')}
              </span>
            </Checkbox>
          </div>

          <Button
            type="primary"
            size="large"
            block
            onClick={handleResetAccount}
          >
            {t('global.confirm')}
          </Button>
        </div>
      </div>
    </div>
  );
};

const AutoLockModal = ({
  visible,
  onFinish,
  onCancel,
}: {
  visible: boolean;
  onFinish(): void;
  onCancel(): void;
}) => {
  const wallet = useWallet();
  const { t } = useTranslation();
  const [isVisible, setIsVisible] = useState(false);
  const AUTO_LOCK_OPTIONS = useAutoLockOptions();
  const autoLockTime = useRabbySelector(
    (state) => state.preference.autoLockTime || 0
  );
  const dispatch = useRabbyDispatch();

  const handleCancel = () => {
    setIsVisible(false);
    setTimeout(() => {
      onCancel();
    }, 500);
  };

  const handleSelect = async (value: number) => {
    dispatch.preference.setAutoLockTime(value);
    setIsVisible(false);
    setTimeout(() => {
      onFinish();
    }, 500);
  };

  useEffect(() => {
    setTimeout(() => {
      setIsVisible(visible);
    }, 100);
  }, [visible]);

  return (
    <div
      className={clsx('auto-lock-modal', {
        show: isVisible,
        hidden: !visible,
      })}
    >
      <PageHeader
        forceShowBack
        onBack={handleCancel}
        className="pt-0 mb-[28px]"
      >
        {t('page.dashboard.settings.autoLockTime')}
      </PageHeader>
      <div className="auto-lock-option-list">
        {AUTO_LOCK_OPTIONS.map((item) => {
          return (
            <div
              className="auto-lock-option-list-item"
              key={item.value}
              onClick={() => {
                handleSelect(item.value);
              }}
            >
              {item.label}
              {autoLockTime === item.value && (
                <img
                  src={IconCheck}
                  alt=""
                  className="auto-lock-option-list-item-icon"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const SwitchLangModal = ({
  visible,
  onFinish,
  onCancel,
}: {
  visible: boolean;
  onFinish(): void;
  onCancel(): void;
}) => {
  const wallet = useWallet();
  const { t } = useTranslation();
  const [isVisible, setIsVisible] = useState(false);

  const locale = useRabbySelector((state) => state.preference.locale);
  const dispatch = useRabbyDispatch();

  const handleCancel = () => {
    setIsVisible(false);
    setTimeout(() => {
      onCancel();
    }, 500);
  };

  const handleSelect = async (value: string) => {
    dispatch.preference.switchLocale(value);
    setIsVisible(false);
    setTimeout(() => {
      onFinish();
    }, 500);
  };

  useEffect(() => {
    setTimeout(() => {
      setIsVisible(visible);
    }, 100);
  }, [visible]);

  return (
    <div
      className={clsx('auto-lock-modal', {
        show: isVisible,
        hidden: !visible,
      })}
    >
      <PageHeader
        forceShowBack
        onBack={handleCancel}
        className="pt-0 mb-[28px]"
      >
        {t('page.dashboard.settings.settings.currentLanguage')}
      </PageHeader>
      <div className="auto-lock-option-list">
        {LANGS.map((item) => {
          return (
            <div
              className="auto-lock-option-list-item"
              key={item.code}
              onClick={() => {
                handleSelect(item.code);
              }}
            >
              {item.name}
              {locale === item.code && (
                <img
                  src={IconCheck}
                  alt=""
                  className="auto-lock-option-list-item-icon"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// const ClaimRabbyBadge = ({ onClick }: { onClick: () => void }) => {
//   const { t } = useTranslation();
//   return (
//     <div className="setting-block">
//       <div className="setting-items">
//         <Field
//           leftIcon={
//             <ThemeIcon src={IconSettingsRabbyBadge} className="w-28 h-28" />
//           }
//           rightIcon={
//             <ThemeIcon
//               src={RcIconArrowCCRight}
//               className="icon icon-arrow-right w-20 h-20 text-r-green-default"
//             />
//           }
//           onClick={onClick}
//           className="bg-[rgba(16,157,99,0.20)] text-r-green-default hover:border-r-green-default font-medium"
//         >
//           {t('page.dashboard.settings.claimFreeGasBadge')}
//         </Field>
//       </div>
//     </div>
//   );
// };

type SettingItem = {
  leftIcon: ThemeIconType;
  leftIconClassName?: string;
  leftIconStyle?: React.CSSProperties;
  className?: string;
  content: React.ReactNode;
  description?: React.ReactNode;
  rightIcon?: React.ReactNode;
  onClick?: (...args: any[]) => any;
};

/**
 * Setting title followed by an ⓘ tooltip icon. The icon is kept on the same
 * line as the last word (or last character for text without spaces, e.g.
 * CJK), so a title that wraps neither pushes the icon to the right edge nor
 * leaves it alone on a new line.
 */
const TitleWithInfoTooltip = ({
  title,
  tooltip,
}: {
  title: string;
  tooltip: React.ReactNode;
}) => {
  const text = title.trimEnd();
  const lastSpace = text.lastIndexOf(' ');
  const chars = Array.from(text);
  const head =
    lastSpace >= 0 ? text.slice(0, lastSpace + 1) : chars.slice(0, -1).join('');
  const tail =
    lastSpace >= 0 ? text.slice(lastSpace + 1) : chars.slice(-1).join('');

  return (
    <span>
      {head}
      <span className="whitespace-nowrap">
        {tail}
        <TooltipV6 overlayClassName="rectangle" title={tooltip}>
          <RcIconInfoCC className="inline-block align-middle ml-[4px] w-[14px] h-[14px] text-r-neutral-foot hover:text-r-blue-default" />
        </TooltipV6>
      </span>
    </span>
  );
};

const SettingsInner = ({
  visible,
  onClose,
  onPopupToggleShow,
}: SettingsProps & {
  onPopupToggleShow: (type: 'nonWhitelistedTxPwdModal') => void;
}) => {
  const wallet = useWallet();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [showOpenApiModal, setShowOpenApiModal] = useState(false);
  const [showResetAccountModal, setShowResetAccountModal] = useState(false);
  const [isShowAutoLockModal, setIsShowAutoLockModal] = useState(false);
  const [isShowLangModal, setIsShowLangModal] = useState(false);
  const {
    removedTokenCount,
    openRemovedTokenPopup,
    removedTokenPopup,
  } = useRemovedTokenPopup();
  const [isShowCurrencyModal, setIsShowCurrencyModal] = useState(false);
  const [isShowThemeModeModal, setIsShowThemeModeModal] = useState(false);
  const [contactsVisible, setContactsVisible] = useState(false);
  const [connectedDappsVisible, setConnectedDappsVisible] = useState(false);
  const [feedbackVisible, setFeedbackVisible] = useState(false);
  const [isShowDappAccountModal, setIsShowDappAccountModal] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [clearSigningPending, setClearSigningPending] = useState(false);
  const [extraFeePending, setExtraFeePending] = useState(false);

  const lockShortcutLabel = useMemo(() => {
    return detectClientOS() === 'darwin' ? '⌘ + L' : 'Ctrl + L';
  }, []);

  const autoLockTime = useRabbySelector(
    (state) => state.preference.autoLockTime || 0
  );

  const isEnabledPwdForNonWhitelistedTx = useRabbySelector(
    (state) => state.preference.isEnabledPwdForNonWhitelistedTx
  );

  const isEnabledDappAccount = useRabbySelector(
    (state) => state.preference.isEnabledDappAccount
  );
  const isLedgerClearSigningEnabled = useRabbySelector(
    (state) => !!state.preference.isLedgerClearSigningEnabled
  );
  const isExtraFeeProtectionEnabled = useRabbySelector((state) =>
    isExtraFeeProtectionOn(state.preference.isExtraFeeProtectionEnabled)
  );
  const biometricUnlockEnabled = useRabbySelector(
    (state) => state.preference.biometricUnlockEnabled
  );
  const biometricUnlockCredentialId = useRabbySelector(
    (state) => state.preference.biometricUnlockCredentialId
  );
  const locale = useRabbySelector((state) => state.preference.locale);

  const AUTO_LOCK_OPTIONS = useAutoLockOptions();
  const isShowTestnet = useRabbySelector(
    (state) => state.preference.isShowTestnet
  );

  const themeMode = useRabbySelector((state) => state.preference.themeMode);

  const openapiStore = useOpenapiStore();

  const dispatch = useRabbyDispatch();
  const { currency, syncCurrencyList } = useCurrency();

  const autoLockTimeLabel = useMemo(() => {
    return (
      AUTO_LOCK_OPTIONS.find((item) => item.value === autoLockTime)?.label ||
      `${autoLockTime} minutes`
    );
  }, [autoLockTime, AUTO_LOCK_OPTIONS]);

  const langLabel = useMemo(() => {
    return LANGS.find((item) => item.code === locale)?.name;
  }, [locale]);

  const handleTogglePwdForNonWhitelistedTx = useMemoizedFn(() => {
    // if (isEnabledPwdForNonWhitelistedTx) {
    //   dispatch.preference.enablePwdForNonWhitelistedTx(false);
    // } else {
    //   setIsShowNonWhitelistedTxPwdModal(true);
    // }
    onPopupToggleShow('nonWhitelistedTxPwdModal');
  });

  const handleToggleExtraFeeProtection = useMemoizedFn(async () => {
    try {
      setExtraFeePending(true);
      if (isExtraFeeProtectionEnabled) {
        await dispatch.preference.disableExtraFeeProtection();
      } else {
        await dispatch.preference.enableExtraFeeProtection();
      }
    } catch (error) {
      message.error((error as Error)?.message || 'Failed to update setting');
    } finally {
      setExtraFeePending(false);
    }
  });

  const handleEnableDappAccount = useMemoizedFn(() => {
    if (isEnabledDappAccount) {
      dispatch.preference.enableDappAccount(false);
    } else {
      setIsShowDappAccountModal(true);
    }
  });

  // Biometric unlock is being sunset: the setting can only be turned off.
  const handleToggleBiometricUnlock = useMemoizedFn(
    async (checked: boolean) => {
      if (checked) {
        return;
      }

      // Turning biometric unlock off changes how the wallet is unlocked, so
      // require the password first. A canceled prompt leaves it enabled.
      try {
        await AuthenticationPopupPromise({
          title: t('page.dashboard.settings.biometricUnlockDisableTitle'),
          description: t('page.dashboard.settings.biometricUnlockDisableDesc'),
          confirmText: t('global.confirm'),
          wallet,
        });
      } catch {
        return;
      }

      setBiometricBusy(true);
      try {
        await cleanupBiometricCredential(biometricUnlockCredentialId || '');
        await dispatch.preference.setBiometricUnlock({ enabled: false });
        message.success(t('page.dashboard.settings.biometricUnlockDisabled'));
      } catch (error) {
        message.error(
          (error as Error)?.message ||
            t('page.dashboard.settings.biometricUnlockDisableFailed')
        );
      } finally {
        setBiometricBusy(false);
      }
    }
  );

  // Debug Kits only (stripped from production builds): biometric unlock can no
  // longer be enabled from the regular settings, so keep a way to set it up
  // for testing.
  const handleDebugToggleBiometricUnlock = useMemoizedFn(
    async (checked: boolean) => {
      if (!checked) {
        await handleToggleBiometricUnlock(false);
        return;
      }

      if (!(await isBiometricUnlockSupported())) {
        message.error(t('page.dashboard.settings.biometricUnlockUnsupported'));
        return;
      }
      setBiometricBusy(true);
      try {
        await wallet.openBiometricUnlockSetupWindow({ from: 'settings' });
      } finally {
        setBiometricBusy(false);
      }
      if (getUiType().isPop) {
        window.close();
      }
    }
  );

  const handleToggleLedgerClearSigning = useMemoizedFn(
    async (checked: boolean) => {
      try {
        setClearSigningPending(true);
        await dispatch.preference.setIsLedgerClearSigningEnabled(checked);
      } catch (error) {
        message.error((error as Error)?.message || 'Failed to update setting');
      } finally {
        setClearSigningPending(false);
      }
    }
  );

  const handleClickClearWatchMode = () => {
    confirm({
      className: 'modal-support-darkmode',
      title: t('page.dashboard.settings.warning'),
      content: t('page.dashboard.settings.clearWatchAddressContent'),
      onOk() {
        wallet.clearWatchMode();
      },
    });
  };

  const [hasNewVersion, setHasNewVersion] = useState(false);
  useEffect(() => {
    let mounted = true;
    wallet.openapi
      .getLatestVersion()
      .then((data) => {
        if (mounted) {
          setHasNewVersion(
            compareVersions(
              process.env.release || '0.0.0',
              data.version_tag
            ) === -1
          );
        }
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [wallet]);

  const [biometricSupported, setBiometricSupported] = useState(false);

  const updateVersion = () => {
    if (hasNewVersion) {
      confirm({
        width: 320,
        closable: true,
        centered: true,
        closeIcon: (
          <SvgIconCross className="w-14 fill-current text-r-neutral-foot" />
        ),
        className: clsx(
          'settings-update-confirm-modal',
          'modal-support-darkmode'
        ),
        title: t('page.dashboard.settings.updateVersion.title'),
        content: (
          <div className="text-14 leading-[18px] text-center text-r-neutral-body">
            {t('page.dashboard.settings.updateVersion.content')}
          </div>
        ),
        okText: t('page.dashboard.settings.updateVersion.okText'),
        onOk() {
          openInTab(
            'https://github.com/CWinthorpe/hippo-wallet/releases/latest'
          );
        },
      });
    } else {
      message.success({
        key: 'latest version',
        icon: <img src={IconSuccess} className="icon icon-success" />,
        content: (
          <span className="text-white">
            {t('page.dashboard.settings.updateVersion.successTip')}
          </span>
        ),
      });
    }
  };

  useEffect(() => {
    let mounted = true;
    isBiometricUnlockSupported().then((supported) => {
      if (mounted) {
        setBiometricSupported(supported);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    syncCurrencyList();
  }, [visible, syncCurrencyList]);

  const renderData = {
    features: {
      label: t('page.dashboard.settings.features.label'),
      items: [
        {
          leftIcon: RcIconLockWallet,
          content: t('page.dashboard.settings.features.lockWallet'),
          rightIcon: (
            <div className="setting-shortcut">
              {lockShortcutLabel.split(' + ').map((label) => (
                <span key={label} className="setting-shortcut-key">
                  {label}
                </span>
              ))}
              <ThemeIcon
                src={RcIconArrowRight}
                className="icon icon-arrow-right"
              />
            </div>
          ),
          onClick: () => {
            lockWallet();
          },
        },
        {
          leftIcon: RcIconActivities,
          content: t('page.dashboard.settings.features.signatureRecord'),
          onClick: () => {
            navigate('/activities');
          },
        },
        {
          leftIcon: RcIconAddresses,
          content: t('page.dashboard.settings.features.manageAddress'),
          onClick: () => {
            navigate('/settings/address');
          },
        },

        {
          leftIcon: RcIconSettingsSearchDapps,
          content: t('page.dashboard.settings.features.searchDapps'),
          onClick: () => {
            openInternalPageInTab('dapp-search');
          },
        },
        {
          leftIcon: RcIconSettingsFeatureConnectedDapps,
          content: t('page.dashboard.settings.features.connectedDapp'),
          onClick: () => {
            setConnectedDappsVisible(true);
          },
        },
      ] as SettingItem[],
    },
    settings: {
      label: t('page.dashboard.settings.settings.label'),
      items: [
        // Biometric unlock is being sunset: only shown to users who already
        // enabled it, so they can turn it off.
        ...(biometricUnlockEnabled
          ? [
              {
                leftIcon: RCIconBiometric,
                leftIconClassName: 'text-r-neutral-body',
                className: 'js-setting-biometric',
                content: t('page.dashboard.settings.settings.biometricUnlock'),
                rightIcon: (
                  <Switch
                    checked
                    disabled={biometricBusy}
                    loading={biometricBusy}
                    onChange={handleToggleBiometricUnlock}
                  />
                ),
              },
            ]
          : []),
        {
          leftIcon: RcIconSwitchPwdForNonWhitelistedTx,
          // Password for non-whitelisted transfers
          content: t(
            'page.dashboard.settings.settings.switchPasswordForNonWhitelistedTx'
          ),
          rightIcon: (
            <Switch
              checked={isEnabledPwdForNonWhitelistedTx}
              onChange={handleTogglePwdForNonWhitelistedTx}
            />
          ),
        },
        {
          leftIcon: RcIconExtraFeeProtectionCC,
          leftIconClassName: 'text-r-neutral-body',
          content: (
            <TitleWithInfoTooltip
              title={t('page.dashboard.settings.settings.extraFeeProtection')}
              tooltip={t(
                'page.dashboard.settings.settings.extraFeeProtectionDesc'
              )}
            />
          ),
          rightIcon: (
            <Switch
              checked={isExtraFeeProtectionEnabled}
              onChange={handleToggleExtraFeeProtection}
              loading={extraFeePending}
              disabled={extraFeePending}
            />
          ),
        },
        {
          leftIcon: RcIconClearSigningCC,
          leftIconClassName: 'text-r-neutral-body',
          content: t('page.dashboard.settings.settings.ledgerClearSigning'),
          rightIcon: (
            <Switch
              checked={isLedgerClearSigningEnabled}
              onChange={handleToggleLedgerClearSigning}
              loading={clearSigningPending}
              disabled={clearSigningPending}
            />
          ),
        },
        {
          leftIcon: RcIconDappSwitchAddress,
          content: t('page.dashboard.settings.settings.enableDappAccount'),
          rightIcon: (
            <Switch
              checked={isEnabledDappAccount}
              onChange={handleEnableDappAccount}
            />
          ),
        },
        {
          leftIcon: RcIconDataAnalysisCC,
          leftIconClassName: 'text-r-neutral-body',
          content: 'Privacy & Data Sources',
          description: 'Control every Rabby/DeBank connection',
          onClick: () => navigate('/settings/privacy-data'),
          rightIcon: (
            <ThemeIcon
              src={RcIconArrowRight}
              className="icon icon-arrow-right"
            />
          ),
        },
        {
          leftIcon: RcIconCustomTestnet,
          content: t('page.dashboard.settings.settings.customTestnet'),
          onClick: () => {
            navigate('/custom-testnet');
          },
        },
        ...(CUSTOM_RPC_ENABLED
          ? [
              {
                leftIcon: RcIconCustomRPC,
                content: t('page.dashboard.settings.settings.customRpc'),
                onClick: () => {
                  navigate('/custom-rpc');
                },
              },
            ]
          : []),
        {
          leftIcon: RcIconI18n,
          content: t('page.dashboard.settings.settings.currentLanguage'),
          onClick: () => {
            setIsShowLangModal(true);
          },
          rightIcon: (
            <>
              <span
                className="text-14 mr-[8px] text-r-neutral-foot"
                role="button"
              >
                {langLabel}
              </span>
              <ThemeIcon
                src={RcIconArrowRight}
                className="icon icon-arrow-right"
              />
            </>
          ),
        },
        ...(removedTokenCount
          ? [
              {
                leftIcon: RcIconRemovedToken,
                leftIconClassName:
                  'text-r-neutral-body [&_path]:stroke-current',
                content: t('page.dashboard.settings.removedToken.title'),
                onClick: () => {
                  openRemovedTokenPopup();
                },
                rightIcon: (
                  <>
                    <span className="text-14 mr-[8px] text-r-neutral-foot">
                      {removedTokenCount}
                    </span>
                    <ThemeIcon
                      src={RcIconArrowRight}
                      className="icon icon-arrow-right"
                    />
                  </>
                ),
              },
            ]
          : []),
        {
          leftIcon: RcIconCurrency,
          content: t('page.dashboard.settings.settings.currency'),
          onClick: () => {
            setIsShowCurrencyModal(true);
          },
          rightIcon: (
            <>
              <span
                className="text-14 mr-[8px] text-r-neutral-foot"
                role="button"
              >
                {currency.code}
              </span>
              <ThemeIcon
                src={RcIconArrowRight}
                className="icon icon-arrow-right"
              />
            </>
          ),
        },
        {
          leftIcon: RcIconThemeMode,
          content: t('page.dashboard.settings.settings.toggleThemeMode'),
          onClick: () => {
            setIsShowThemeModeModal(true);
          },
          rightIcon: (
            <>
              <span
                className="text-14 mr-[8px] text-r-neutral-foot"
                role="button"
              >
                {ThemeModes.find((item) => item.code === themeMode)?.name ||
                  '-'}
              </span>
              <ThemeIcon
                src={RcIconArrowRight}
                className="icon icon-arrow-right"
              />
            </>
          ),
        },
        {
          leftIcon: RcIconPreferMetamask,
          content: (
            <div className="text-[13px]">
              {t('page.dashboard.settings.settings.metamaskMode')}
            </div>
          ),
          onClick: () => {
            navigate('/metamask-mode-dapps');
          },
        },
        {
          leftIcon: RcIconAutoLock,
          content: t('page.dashboard.settings.autoLockTime'),
          onClick: () => {
            setIsShowAutoLockModal(true);
          },
          rightIcon: (
            <>
              <span
                className="text-14 mr-[8px] text-r-neutral-foot"
                role="button"
              >
                {autoLockTimeLabel}
              </span>
              <ThemeIcon
                src={RcIconArrowRight}
                className="icon icon-arrow-right"
              />
            </>
          ),
        },
        {
          leftIcon: RcIconClear,
          content: t('page.dashboard.settings.clearPending'),
          onClick: () => {
            setShowResetAccountModal(true);
          },
          rightIcon: (
            <ThemeIcon
              src={RcIconArrowRight}
              className="icon icon-arrow-right"
            />
          ),
        },
      ] as SettingItem[],
    },
    debugkits: {
      label: 'Debug Kits (Not present on production)',
      items: [
        {
          leftIcon: RCIconBiometric,
          leftIconClassName: 'text-r-neutral-body',
          content: <span>Biometric Unlock (for testing)</span>,
          rightIcon: (
            <Switch
              checked={!!biometricUnlockEnabled}
              disabled={biometricBusy}
              loading={biometricBusy}
              onChange={handleDebugToggleBiometricUnlock}
            />
          ),
        },
        {
          leftIcon: RcIconServerCC,
          content: (
            <span>{t('page.dashboard.settings.backendServiceUrl')}</span>
          ),
          onClick: () => setShowOpenApiModal(true),
          rightIcon: (
            <ThemeIcon
              src={RcIconArrowRight}
              className="icon icon-arrow-right"
            />
          ),
        },
        {
          leftIcon: RcIconServerCC,
          content: <span>Sync chain list</span>,
          onClick: () => {
            wallet.syncMainnetChainList({
              force: true,
            });
            message.success('success');
          },
          rightIcon: (
            <ThemeIcon
              src={RcIconArrowRight}
              className="icon icon-arrow-right"
            />
          ),
        },
        {
          leftIcon: RcIconClearCC,
          content: <span>{t('page.dashboard.settings.clearWatchMode')}</span>,
          onClick: handleClickClearWatchMode,
        },
        {
          leftIcon: RcIconSettingsGitForkCC,
          content: <span>Git Build Hash</span>,
          rightIcon: (
            <>
              <span className="text-14 mr-[8px]">
                {process.env.RABBY_BUILD_GIT_HASH}
              </span>
            </>
          ),
        },

        {
          leftIcon: RcIconSettingsGitForkCC,
          content: 'Test sendPersonalMessage',
          onClick: async () => {
            const currentAddress =
              (await wallet.getCurrentAccount())?.address || '';

            const result = await sendPersonalMessage({
              data: [
                '0x4578616d706c652060706572736f6e616c5f7369676e60206d657373616765',
                currentAddress,
                'Example password',
              ],
              wallet,
              onProgress: (progress) => {
                message.success('sendPersonalMessage progress: ' + progress);
              },
            });
            message.success('sendPersonalMessage result: ' + result.txHash);
          },
        },
      ] as SettingItem[],
    },
    about: {
      label: t('page.dashboard.settings.aboutUs'),
      items: [
        {
          leftIcon: RcIconFeedback,
          content: t('page.dashboard.home.panel.feedback'),
          onClick: () => {
            openInTab('https://github.com/CWinthorpe/hippo-wallet/issues');
          },
          rightIcon: (
            <ThemeIcon
              src={RcIconArrowRight}
              className="icon icon-arrow-right"
            />
          ),
        },
        {
          leftIcon: RcIconSettingsAboutVersion,
          content: t('page.dashboard.settings.currentVersion'),
          onClick: () => {
            updateVersion();
          },
          rightIcon: (
            <>
              <span
                className="text-14 mr-[8px] text-r-neutral-foot"
                role="button"
                onClick={updateVersion}
              >
                {process.env.release}
                <span
                  className={clsx(
                    'text-r-red-default ml-2',
                    !hasNewVersion && 'hidden'
                  )}
                >
                  (
                  <span
                    className={clsx('underline')}
                    role="button"
                    onClick={(evt) => {
                      evt.stopPropagation();
                      updateVersion();
                    }}
                  >
                    {t('page.dashboard.settings.updateAvailable')}
                  </span>
                  )
                </span>
              </span>
              <ThemeIcon
                src={RcIconArrowRight}
                className="icon icon-arrow-right"
              />
            </>
          ),
        },
        {
          leftIcon: RcIconSettingsAboutSupporetedChains,
          content: t('page.dashboard.settings.supportedChains'),
          onClick: () => {
            navigate('/settings/chain-list');
          },
          rightIcon: (
            <>
              <span
                className="text-14 mr-[8px] text-r-neutral-foot"
                role="button"
              >
                {getChainList('mainnet').length}
              </span>
              <ThemeIcon
                src={RcIconArrowRight}
                className="icon icon-arrow-right"
              />
            </>
          ),
        },
      ] as SettingItem[],
    },
  };

  if (!process.env.DEBUG) {
    // @ts-expect-error we know it's not defined on production
    delete renderData.debugkits;
  }

  const lockWallet = async () => {
    await wallet.lockWallet();
    navigate('/unlock');
  };

  const handleClose: DrawerProps['onClose'] = (e) => {
    setShowOpenApiModal(false);
    setShowResetAccountModal(false);
    onClose && onClose(e);
  };

  return (
    <div className="popup-settings">
      <div
        className={
          'absolute top-0 right-0 bottom-0 left-0 overflow-auto px-[20px] pt-[20px]'
        }
      >
        <div className={clsx('content')}>
          {/* <ClaimRabbyBadge onClick={onOpenBadgeModal} /> */}

          {Object.values(renderData).map((group, idxl1) => {
            return (
              <div key={`g-${idxl1}`} className="setting-block">
                <div className="setting-title">{group.label}</div>
                <div className="setting-items">
                  {group.items.map((data, idxl2) => (
                    <Field
                      key={`g-${idxl1}-item-${idxl2}`}
                      leftIcon={
                        <ThemeIcon
                          src={data.leftIcon}
                          className={clsx('icon', data.leftIconClassName)}
                          style={data.leftIconStyle}
                        />
                      }
                      rightIcon={
                        data.rightIcon || (
                          <ThemeIcon
                            src={RcIconArrowRight}
                            className="icon icon-arrow-right"
                          />
                        )
                      }
                      onClick={data.onClick}
                      className={clsx(
                        'bg-r-neutral-card-2 px-16 py-0 min-h-[52px] hover:bg-[rgba(134,151,255,0.2)]',
                        // One rounded group; a hovered row is rounded on its own.
                        'rounded-none first:rounded-t-[6px] last:rounded-b-[6px] hover:rounded-[6px]',
                        data.className,
                        !!data.description &&
                          'has-desc pt-12 items-start [&>.field-slot]:overflow-visible'
                      )}
                    >
                      {data.content}
                      {data.description && (
                        <p className="desc">{data.description}</p>
                      )}
                    </Field>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <footer className="footer">
          <div className="px-8 py-2 rounded hover:bg-r-blue-light-1 inline-block">
            <img
              className="inline-block cursor-pointer"
              src={LogoRabby}
              alt="Hippo Wallet project"
              onClick={() => {
                openInTab('https://github.com/CWinthorpe/hippo-wallet', false);
              }}
            />
          </div>
        </footer>
      </div>

      <Contacts
        visible={contactsVisible}
        onCancel={() => {
          setContactsVisible(false);
        }}
      />
      <DappAccountModal
        visible={isShowDappAccountModal}
        onFinish={() => {
          setIsShowDappAccountModal(false);
        }}
        onCancel={() => setIsShowDappAccountModal(false)}
      />
      <OpenApiModal
        visible={showOpenApiModal}
        value={openapiStore.host}
        defaultValue={INITIAL_OPENAPI_URL}
        onFinish={(host) => {
          openapiStore.setHost(host);
          setShowOpenApiModal(false);
        }}
        onCancel={() => setShowOpenApiModal(false)}
      />
      <ResetAccountModal
        visible={showResetAccountModal}
        onFinish={() => setShowResetAccountModal(false)}
        onCancel={() => setShowResetAccountModal(false)}
      />
      <AutoLockModal
        visible={isShowAutoLockModal}
        onFinish={() => setIsShowAutoLockModal(false)}
        onCancel={() => setIsShowAutoLockModal(false)}
      />
      <SwitchLangModal
        visible={isShowLangModal}
        onFinish={() => setIsShowLangModal(false)}
        onCancel={() => setIsShowLangModal(false)}
      />
      <CurrencyModal
        visible={isShowCurrencyModal}
        onFinish={() => setIsShowCurrencyModal(false)}
        onCancel={() => setIsShowCurrencyModal(false)}
      />
      {removedTokenPopup}
      <SwitchThemeModal
        visible={isShowThemeModeModal}
        onFinish={() => setIsShowThemeModeModal(false)}
        onCancel={() => setIsShowThemeModeModal(false)}
      />
      <RecentConnectionsPopup
        visible={connectedDappsVisible}
        onClose={() => {
          setConnectedDappsVisible(false);
        }}
      />
      <FeedbackPopup
        visible={feedbackVisible}
        onClose={() => setFeedbackVisible(false)}
      />
    </div>
  );
};

const Settings = (props: SettingsProps) => {
  const { visible, onClose, autoScrollToBiometric, onAutoScrollDone } = props;

  const [
    isShowNonWhitelistedTxPwdModal,
    setIsShowNonWhitelistedTxPwdModal,
  ] = useState(false);

  useEffect(() => {
    if (!visible || !autoScrollToBiometric) {
      return;
    }

    const timer = window.setTimeout(() => {
      const target = document.querySelector(
        '.settings-popup-wrapper .js-setting-biometric'
      ) as HTMLElement | null;
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      onAutoScrollDone?.();
    }, 120);

    return () => {
      window.clearTimeout(timer);
    };
  }, [visible, autoScrollToBiometric, onAutoScrollDone]);

  return (
    <>
      <Popup
        open={visible}
        onClose={onClose}
        height={488}
        push={false}
        bodyStyle={{ height: '100%', padding: '20px 20px 0 20px' }}
        destroyOnClose
        className="settings-popup-wrapper"
        isSupportDarkMode
      >
        <SettingsInner
          {...props}
          onPopupToggleShow={(type) => {
            if (type === 'nonWhitelistedTxPwdModal') {
              setIsShowNonWhitelistedTxPwdModal(true);
            }
          }}
        />
      </Popup>

      <PwdForNonWhitelistedTxModal
        visible={isShowNonWhitelistedTxPwdModal}
        onFinish={() => {
          setIsShowNonWhitelistedTxPwdModal(false);
        }}
        onCancel={() => setIsShowNonWhitelistedTxPwdModal(false)}
      />
    </>
  );
};

export default Settings;
