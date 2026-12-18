import React, { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { Input, Button, InputRef } from 'antd';
import { useDebounceEffect } from 'ahooks';
import { useWallet } from 'ui/utils';
import { CHAINS_ENUM } from 'consts';
import { Popup, PageHeader } from 'ui/component';
import { isValidateUrl } from 'ui/utils/url';
import { RPCItem } from '@/background/service/rpc';
import { findChainByEnum } from '@/utils/chain';
import { useTranslation } from 'react-i18next';
import styles from './EditRPCModal.module.css';

const { TextArea } = Input;

const parseFallbackUrls = (value: string) =>
  value
    .split(/\r?\n/)
    .map((url) => url.trim())
    .filter(Boolean);

export type RPCFormValue = Pick<
  RPCItem,
  'url' | 'fallbackUrls' | 'broadcastUrl'
>;

const EditRPCModal = ({
  chain,
  rpcInfo,
  visible,
  onCancel,
  onConfirm,
}: {
  chain: CHAINS_ENUM;
  rpcInfo: { id: CHAINS_ENUM; rpc: RPCItem } | null;
  visible: boolean;
  onCancel(): void;
  onConfirm(value: RPCFormValue): void;
}) => {
  const wallet = useWallet();
  const chainItem = useMemo(() => findChainByEnum(chain), [chain]);
  const [rpcUrl, setRpcUrl] = useState('');
  const [fallbackText, setFallbackText] = useState('');
  const [broadcastUrl, setBroadcastUrl] = useState('');
  const [rpcErrorMsg, setRpcErrorMsg] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validatedConfiguration, setValidatedConfiguration] = useState('');
  const { t } = useTranslation();

  const inputRef = useRef<InputRef>(null);
  const validationSequence = useRef(0);
  const fallbackUrls = useMemo(() => parseFallbackUrls(fallbackText), [
    fallbackText,
  ]);
  const configuredUrls = useMemo(
    () => [rpcUrl, ...fallbackUrls, broadcastUrl].filter(Boolean),
    [rpcUrl, fallbackUrls, broadcastUrl]
  );
  const configurationKey = useMemo(
    () => JSON.stringify([chainItem?.id, ...configuredUrls]),
    [chainItem?.id, configuredUrls]
  );
  const urlsAreWellFormed = configuredUrls.every(isValidateUrl);
  const canSubmit = Boolean(
    rpcUrl &&
      urlsAreWellFormed &&
      !rpcErrorMsg &&
      !isValidating &&
      validatedConfiguration === configurationKey
  );

  const rpcValidation = async () => {
    const validationId = ++validationSequence.current;
    if (!chainItem || !rpcUrl || !urlsAreWellFormed) {
      if (validationId === validationSequence.current) {
        setValidatedConfiguration('');
        setRpcErrorMsg(
          rpcUrl && !urlsAreWellFormed
            ? t('page.customRpc.EditRPCModal.invalidRPCUrl')
            : ''
        );
      }
      return;
    }

    try {
      setIsValidating(true);
      const validity = await Promise.all(
        configuredUrls.map((url) => wallet.validateRPC(url, chainItem.id))
      );
      if (validationId !== validationSequence.current) {
        return;
      }
      if (validity.some((valid) => !valid)) {
        setValidatedConfiguration('');
        setRpcErrorMsg(t('page.customRpc.EditRPCModal.invalidChainId'));
      } else {
        setRpcErrorMsg('');
        setValidatedConfiguration(configurationKey);
      }
    } catch (e) {
      if (validationId === validationSequence.current) {
        setValidatedConfiguration('');
        setRpcErrorMsg(t('page.customRpc.EditRPCModal.rpcAuthFailed'));
      }
    } finally {
      if (validationId === validationSequence.current) {
        setIsValidating(false);
      }
    }
  };

  useEffect(() => {
    validationSequence.current += 1;
    setValidatedConfiguration('');
    setIsValidating(false);
  }, [configurationKey]);

  // Hippo: custom RPC validation also covers fallback and broadcast URLs
  // (user custom RPC policy surface), not just rpcUrl.
  useDebounceEffect(
    () => {
      rpcValidation();
    },
    [rpcUrl, fallbackText, broadcastUrl, chainItem?.id],
    { wait: 250 }
  );

  useEffect(() => {
    setRpcUrl(rpcInfo?.rpc.url || '');
    setFallbackText((rpcInfo?.rpc.fallbackUrls || []).join('\n'));
    setBroadcastUrl(rpcInfo?.rpc.broadcastUrl || '');
  }, [rpcInfo]);

  useEffect(() => {
    if (!visible) {
      setRpcUrl('');
      setFallbackText('');
      setBroadcastUrl('');
      setRpcErrorMsg('');
    }
    setTimeout(() => {
      inputRef.current?.input?.focus();
    });
  }, [visible]);

  return (
    <Popup
      size={440}
      open={visible}
      onCancel={onCancel}
      styles={{
        body: {
          paddingBottom: 0,
        },
      }}
      style={{
        zIndex: 1001,
      }}
      isSupportDarkMode
    >
      <div className={styles.editRpcWrapped}>
        <PageHeader forceShowBack onBack={onCancel} className="pt-0">
          {t('page.customRpc.EditRPCModal.title')}
        </PageHeader>
        <div className="text-center">
          <img
            className="w-[56px] h-[56px] mx-auto mb-12"
            src={chainItem?.logo || ''}
          />
          <div className="mb-8 text-20 text-r-neutral-title-1 leading-none">
            {chainItem?.name}
          </div>
        </div>

        <div className="mb-8 text-13 text-r-neutral-title-1 text-left">
          Primary read / estimate RPC
        </div>
        <Input
          ref={inputRef}
          className={clsx('rpc-input', { 'has-error': rpcErrorMsg })}
          value={rpcUrl}
          placeholder="https://eth.drpc.org"
          onChange={(event) => setRpcUrl(event.target.value.trim())}
        />

        <div className="mt-16 mb-8 text-13 text-r-neutral-title-1 text-left">
          Ordered read fallbacks (optional, one URL per line)
        </div>
        <TextArea
          className={clsx('rpc-input', { 'has-error': rpcErrorMsg })}
          value={fallbackText}
          autoSize={{ minRows: 2, maxRows: 3 }}
          placeholder="https://rpc.mevblocker.io"
          onChange={(event) => setFallbackText(event.target.value)}
        />

        <div className="mt-16 mb-8 text-13 text-r-neutral-title-1 text-left">
          Signed transaction broadcast RPC (optional)
        </div>
        <Input
          className={clsx('rpc-input', { 'has-error': rpcErrorMsg })}
          value={broadcastUrl}
          placeholder="Defaults to the primary RPC"
          onChange={(event) => setBroadcastUrl(event.target.value.trim())}
        />

        <div className="mt-8 text-12 leading-16 text-r-neutral-foot">
          Fallbacks apply only to stateless reads and estimates. Signed raw
          transactions go to exactly one broadcast endpoint and are never
          retried elsewhere. Use credential-free URLs in this private build.
        </div>
        {rpcErrorMsg && (
          <div className="text-r-red-default font-normal text-[12px] leading-[16px] mt-8">
            {rpcErrorMsg}
          </div>
        )}
        <div className="h-[84px] border-t-[0.5px] border-t-r-neutral-line bg-r-neutral-card-1 py-16 px-20 flex justify-between w-[100vw] absolute left-[-20px] bottom-0">
          <Button
            type="primary"
            size="large"
            className="rabby-btn-ghost w-[172px]"
            ghost
            onClick={onCancel}
          >
            {t('global.Cancel')}
          </Button>
          <Button
            type="primary"
            loading={isValidating}
            size="large"
            className="w-[172px]"
            disabled={!canSubmit}
            onClick={() =>
              onConfirm({
                url: rpcUrl,
                fallbackUrls,
                broadcastUrl: broadcastUrl || undefined,
              })
            }
          >
            {isValidating ? t('global.Loading') : t('global.Save')}
          </Button>
        </div>
      </div>
    </Popup>
  );
};

export default EditRPCModal;
