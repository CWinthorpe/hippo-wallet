import React, { useState } from 'react';
import { Input, Form } from 'antd';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Navbar, StrayPageWithButton } from 'ui/component';
import { ReactComponent as RcUploader } from '@/ui/assets/uploader.svg';
import { useWallet, useWalletRequest } from 'ui/utils';
import clsx from 'clsx';
import { UI_TYPE } from '@/constant/ui';

const KeystoreUploader = ({
  className,
  onChange,
}: {
  className?: string;
  onChange: (file: File) => void;
}) => {
  const inputRef = React.useRef<HTMLInputElement>(null);
  return (
    <div
      className={clsx(
        'flex flex-col items-center justify-center rounded-[12px] border border-dashed border-r-neutral-line bg-r-neutral-card1 cursor-pointer w-full',
        className
      )}
      onClick={() => inputRef.current?.click()}
    >
      <input
        ref={inputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            onChange(file);
          }
        }}
      />
      <RcUploader className="mb-[8px] h-[40px] w-[40px] text-r-neutral-body" />
    </div>
  );
};

const ImportJson: React.FC<{
  isInModal?: boolean;
  onBack?(): void;
  onNavigate?(type: string, state?: Record<string, any>): void;
}> = ({ isInModal, onNavigate, onBack }) => {
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const wallet = useWallet();
  const [isUpload, setUpload] = useState(false);
  const { t } = useTranslation();
  const isWide = UI_TYPE.isTab || UI_TYPE.isDesktop;

  const [run, loading] = useWalletRequest(wallet.importJson, {
    onSuccess(accounts) {
      if (onNavigate) {
        onNavigate('success', {
          accounts,
          title: t('page.newAddress.addressImported'),
          editing: true,
          importedAccount: true,
        });
        return;
      }
      navigate('/popup/import/success', {
        replace: true,
        state: {
          accounts,
          title: t('page.newAddress.addressImported'),
          editing: true,
          importedAccount: true,
        },
      });
    },
    onError(err) {
      form.setFields([
        {
          name: 'password',
          errors: [err?.message || t('page.newAddress.incorrectPassword')],
        },
      ]);
    },
  });

  return (
    <StrayPageWithButton
      custom={isWide}
      className={clsx(
        isWide && 'rabby-stray-page',
        isInModal ? 'min-h-0 h-[600px] overflow-auto' : ''
      )}
      onSubmit={({ keyStore, password }) => run(keyStore, password)}
      form={form}
      spinning={loading}
      hasBack={false}
      hasDivider
      noPadding
      nextDisabled={!isUpload}
      NextButtonContent={t('global.confirm')}
    >
      <Navbar
        onBack={() => {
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
        desc={t('page.newAddress.keystore.description')}
      >
        {t('page.newAddress.importYourKeystore')}
      </Navbar>
      <div className="rabby-container widget-has-ant-input">
        <div className="px-20">
          <Form.Item
            className="mx-auto mt-[32px] mb-[24px]"
            name="keyStore"
            valuePropName="file"
          >
            <KeystoreUploader
              className="mx-auto h-[172px]"
              onChange={(file) => {
                setUpload(true);
                const reader = new FileReader();
                reader.onload = (e) => {
                  form.setFieldsValue({ keyStore: e.target?.result });
                };

                reader.readAsText(file);
              }}
            />
          </Form.Item>
          <Form.Item
            name="password"
            rules={[
              {
                required: true,
                message: t('page.newAddress.keystore.password.required'),
              },
            ]}
          >
            <Input
              placeholder={t('page.newAddress.keystore.password.placeholder')}
              type="password"
              size="large"
              spellCheck={false}
            />
          </Form.Item>
        </div>
      </div>
    </StrayPageWithButton>
  );
};

export default ImportJson;
