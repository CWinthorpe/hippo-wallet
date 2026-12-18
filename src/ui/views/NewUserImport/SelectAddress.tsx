import { useWallet } from '@/ui/utils';
import { useMount } from 'ahooks';
import React from 'react';
import { useNavigate } from 'react-router';
import SelectAddress from '../SelectAddress';
import { useNewUserGuideStore } from './hooks/useNewUserGuideStore';

export const NewUserSelectAddress = () => {
  const { store } = useNewUserGuideStore();

  const navigate = useNavigate();

  const wallet = useWallet();

  useMount(async () => {
    if (!store.password) {
      navigate('/new-user/guide', { replace: true });
    }
    if (await wallet.isBooted()) {
      window.close();
    }
  });

  return <SelectAddress />;
};
