'use client';

import { SubNav } from '@/components/kit';
import { useTranslations } from 'next-intl';

export function SettingsNav() {
  const t = useTranslations();
  return (
    <SubNav
      items={[
        { href: '/settings', label: t('settings.tabCompany') },
        { href: '/settings/accounts', label: t('settings.tabAccounts') },
        { href: '/settings/users', label: t('settings.tabUsers') },
        { href: '/settings/tax', label: t('settings.tabTax') },
      ]}
    />
  );
}
