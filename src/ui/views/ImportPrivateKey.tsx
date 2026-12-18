import React, { useEffect, useState } from 'react';
import { Input, Form, message } from 'antd';
import { useNavigate, useLocation } from 'react-router';
import { Trans, useTranslation } from 'react-i18next';
import styles from './ImportPrivateKey.module.css';
import { KEYRING_CLASS, KEYRING_TYPE } from 'consts';
import IconSuccess from 'ui/assets/success.svg';

import { Navbar, StrayPageWithButton } from 'ui/component';
import { useWallet, useWalletRequest } from 'ui/utils';
import { clearClipboard } from 'ui/utils/clipboard';
import clsx from 'clsx';
import { useRepeatImportConfirm } from '../utils/useRepeatImportConfirm';
import { safeJSONParse } from '@/utils';
import { UI_TYPE } from '@/constant/ui';
import { useDesktopProfileStore } from '@/ui/state/desktopProfile';

const ImportPrivateKey: React.FC<{
  isInModal?: boolean;
  onBack?(): void;
  onNavigate?(type: string, state?: Record<string, any>): void;
}> = ({ isInModal, onBack, onNavigate }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const wallet = useWallet();
  const [form] = Form.useForm();
  const { t } = useTranslation();
  const [importedAccountsLength, setImportedAccountsLength] = useState<number>(
    0
  );
  const isWide = UI_TYPE.isTab || UI_TYPE.isDesktop;
  const setAddAddress = useDesktopProfileStore((state) => state.setAddAddress);

  const { show, contextHolder } = useRepeatImportConfirm();
  const [run, loading] = useWalletRequest(wallet.importPrivateKey, {
    onSuccess(accounts) {
      const successShowAccounts = accounts.map((item, index) => {
        return { ...item, index: index + 1 };
      });
      clearClipboard();
      if (UI_TYPE.isDesktop) {
        onNavigate?.('success', {
          accounts: successShowAccounts,
          title: t('page.newAddress.addressImported'),
          editing: true,
          importedAccount: true,
          importedLength: importedAccountsLength,
        });
      } else {
        navigate('/popup/import/success', {
          replace: true,
          state: {
            accounts: successShowAccounts,
            title: t('page.newAddress.addressImported'),
            editing: true,
            importedAccount: true,
            importedLength: importedAccountsLength,
          },
        });
      }
    },
    onError(err) {
      if (err.message?.includes?.('DuplicateAccountError')) {
        const address = safeJSONParse(err.message)?.address;
        show({
          address,
          type: KEYRING_CLASS.PRIVATE_KEY,
        });
      } else {
        form.setFields([
          {
            name: 'key',
            errors: [
              err?.message ||
                t('page.newAddress.privateKey.notAValidPrivateKey'),
            ],
          },
        ]);
      }
    },
  });

  useEffect(() => {
    (async () => {
      const importedAccounts = await wallet.getTypedAccounts(
        KEYRING_TYPE.SimpleKeyring
      );
      setImportedAccountsLength(importedAccounts.length);
      if (await wallet.hasPageStateCache()) {
        const cache = await wallet.getPageStateCache();
        if (cache && cache.path === location.pathname) {
          form.setFieldsValue(cache.states);
        }
      }
    })();

    return () => {
      wallet.clearPageStateCache();
    };
  }, []);

  return (
    <>
      {contextHolder}
      <StrayPageWithButton
        custom={isWide}
        spinning={loading}
        form={form}
        onSubmit={({ key }) => run(key)}
        hasBack={false}
        hasDivider
        noPadding
        className={clsx(isWide && 'rabby-stray-page')}
        NextButtonContent={t('global.confirm')}
        formProps={{
          className: 'h-[600px]',
          onValuesChange: (states) => {
            wallet.setPageStateCache({
              path: '/import/key',
              params: {},
              states,
            });
          },
        }}
        onBackClick={() => {
          if (onBack) {
            onBack();
            return;
          }
          if (window.history.length > 1) {
            navigate(-1);
          } else {
            navigate('/', { replace: true });
          }
        }}
        backDisabled={false}
      >
        <Navbar
          onBack={() => {
            if (isInModal) {
              setAddAddress({ visible: false, importType: '' });
            } else if (window.history.length > 1) {
              navigate(-1);
            } else {
              navigate('/', { replace: true });
            }
          }}
        >
          {t('page.newAddress.importPrivateKey')}
        </Navbar>
        <div className="rabby-container widget-has-ant-input">
          <div className="px-20 pt-24">
            <Form.Item
              name="key"
              rules={[
                {
                  required: true,
                  message: t('page.newAddress.privateKey.required'),
                },
              ]}
            >
              <Input
                className={'h-[52px] p-16 border-bright-on-active'}
                placeholder={t('page.newAddress.privateKey.placeholder')}
                autoFocus
                spellCheck={false}
                type="password"
                onPaste={() => {
                  clearClipboard();
                  message.success({
                    icon: (
                      <img src={IconSuccess} className="icon icon-success" />
                    ),
                    content: t('page.newAddress.seedPhrase.pastedAndClear'),
                    duration: 2,
                  });
                }}
              />
            </Form.Item>
            <div className={clsx(styles.tipTextList, 'mt-32')}>
              <section>
                <h3>
                  {t('page.newAddress.privateKey.whatIsAPrivateKey.question')}
                </h3>
                <p>
                  {t('page.newAddress.privateKey.whatIsAPrivateKey.answer')}
                </p>
              </section>
              <section>
                <h3>
                  {t(
                    'page.newAddress.privateKey.isItSafeToImportItInRabby.question'
                  )}
                </h3>
                <p>
                  {t(
                    'page.newAddress.privateKey.isItSafeToImportItInRabby.answer'
                  )}
                </p>
              </section>
              <section>
                <h3>
                  {t(
                    'page.newAddress.privateKey.isItPossibleToImportKeystore.question'
                  )}
                </h3>
                <p>
                  <Trans
                    t={t}
                    i18nKey="page.newAddress.privateKey.isItPossibleToImportKeystore.answer"
                  >
                    Yes, you can
                    <a
                      className="underline text-r-blue-default cursor-pointer"
                      onClick={() => {
                        if (UI_TYPE.isDesktop) {
                          onNavigate?.('json');
                        } else {
                          navigate('/import/json');
                        }
                      }}
                    >
                      import KeyStore
                    </a>
                    here.
                  </Trans>
                </p>
              </section>
            </div>
          </div>
        </div>
      </StrayPageWithButton>
    </>
  );
};

export default ImportPrivateKey;
