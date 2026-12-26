import { checkIsPendingTxGroup } from '@/utils/tx';
import { TransactionGroup } from 'background/service/transactionHistory';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { SvgPendingSpin } from 'ui/assets';

// Hippo: legacy relayer status popover/retry controls are removed. Pending
// records complete from local RPC receipt tracking only.
export const TransactionPendingTag = ({ item }: { item: TransactionGroup }) => {
  const { t } = useTranslation();
  const isPending = checkIsPendingTxGroup(item);

  if (!isPending) {
    return null;
  }

  return (
    <div className="pending">
      <SvgPendingSpin className="icon icon-pending-spin" />
      {t('page.activities.signedTx.status.pending')}
    </div>
  );
};
