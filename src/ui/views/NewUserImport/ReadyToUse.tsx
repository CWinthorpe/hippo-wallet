import React from 'react';
import { Card } from '@/ui/component/NewUserImport';
import clsx from 'clsx';
import { useTranslation } from 'react-i18next';
import { ReactComponent as RcIconTriangle } from '@/ui/assets/new-user-import/triangle.svg';
import UserGuide1 from '@/ui/assets/new-user-import/guide-1.png';
import { ReactComponent as UserGuide1Icon } from '@/ui/assets/new-user-import/guide1.svg';
import { ReactComponent as UserGuide2Icon } from '@/ui/assets/new-user-import/guide2.svg';
import { Button } from 'antd';

export const ReadyToUse = () => {
  const { t } = useTranslation();

  return (
    <Card className="mx-[22px]">
      <div className="flex flex-col items-center">
        <div className="mt-[48px] mb-[11px] text-[26px] text-center w-[400px] font-semibold text-r-neutral-title1">
          {t('page.newUserImport.readyToUse.title')}
        </div>
        <div className="max-w-[320px] text-[18px] font-semibold text-rabby-blue-default text-center">
          {t('page.newUserImport.readyToUse.desc')}
        </div>
        <Button
          onClick={() => window.close()}
          block
          type="primary"
          className={clsx(
            'mt-auto h-[56px] shadow-none rounded-[8px]',
            'text-[17px] font-medium'
          )}
        >
          {t('global.Done')}
        </Button>
      </div>

      <div
        className={clsx(
          'fixed top-[40px] right-[90px]',
          'w-[242px] h-[300px]',
          'py-12 px-12',
          'bg-r-neutral-card-1 rounded-[12px]'
        )}
      >
        <RcIconTriangle className="absolute top-[-39px] right-[22px]" />
        <div className="flex flex-col gap-[11px]">
          <div className="flex flex-col">
            <div className="flex items-center">
              <UserGuide1Icon className="w-[20px] h-[20px] mr-[5px]" />
              <span className="text-[12px] font-semibold text-r-neutral-title1">
                {t('page.newUserImport.readyToUse.guides.step1')}
              </span>
            </div>
            <img
              src={UserGuide1}
              alt="user-guide-1"
              className="w-[186px] h-[96px] mt-[10px] ml-[25px]"
            />
          </div>
          <div className="flex flex-col">
            <div className="flex items-center">
              <UserGuide2Icon className="w-[20px] h-[20px] mr-[5px]" />
              <span className="text-[12px] font-semibold text-r-neutral-title1">
                {t('page.newUserImport.readyToUse.guides.step2')}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
};
