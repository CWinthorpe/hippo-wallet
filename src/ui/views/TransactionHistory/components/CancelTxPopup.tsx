import { TransactionHistoryItem } from '@/background/service/transactionHistory';
import { CANCEL_TX_TYPE } from '@/constant';
import { Popup } from '@/ui/component';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { usePopupContainer } from '@/ui/hooks/usePopupContainer';
import styles from './CancelTxPopup.module.css';

interface Props {
  visible?: boolean;
  onClose?: () => void;
  onCancelTx?: (mode: CANCEL_TX_TYPE) => void;
  tx: TransactionHistoryItem;
}
export const CancelTxPopup = ({ visible, onClose, onCancelTx }: Props) => {
  const { t } = useTranslation();
  const { getContainer } = usePopupContainer();

  return (
    <Popup
      title={t('page.activities.signedTx.CancelTxPopup.title')}
      open={visible}
      onClose={onClose}
      closable
      size={232}
      isSupportDarkMode
      getContainer={getContainer}
    >
      <div className={styles.optionsList}>
        <div
          className="option-item"
          onClick={() => {
            onCancelTx?.(CANCEL_TX_TYPE.ON_CHAIN_CANCEL);
          }}
        >
          <div>
            <div className="option-item-title">
              {t(
                'page.activities.signedTx.CancelTxPopup.options.onChainCancel.title'
              )}
            </div>
            <div className="option-item-desc">
              {t(
                'page.activities.signedTx.CancelTxPopup.options.onChainCancel.desc'
              )}
            </div>
          </div>
          <img src="" alt="" />
        </div>
      </div>
    </Popup>
  );
};
