import { localized, tr } from '@/i18n'
export const getVerificationOptions = localized(() => [
  { value: 0, label: tr('users.gray'), color: 'default' },
  { value: 1, label: tr('users.orange'), color: 'orange' },
  { value: 2, label: tr('settings.green'), color: 'green' },
  { value: 3, label: tr('users.red'), color: 'red' },
  { value: 4, label: tr('settings.dark'), color: '#262626' },
])
