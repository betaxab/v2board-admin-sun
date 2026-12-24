import { GlobalOutlined } from '@ant-design/icons'
import { Button, Dropdown } from 'antd'
import { changeLanguage, languages, tr, useLanguage, type Language, type MessageKey } from '@/i18n'

const languageNames = {
  'zh-CN': 'language.simplified',
  'zh-TW': 'language.traditional',
  en: 'language.english',
} satisfies Record<Language, MessageKey>

export default function LanguageSwitcher() {
  const current = useLanguage()
  const label = tr('language.switch')
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      menu={{
        selectable: true,
        selectedKeys: [current],
        items: languages.map((lang) => ({
          key: lang,
          label: <span lang={lang}>{tr(languageNames[lang])}</span>,
          onClick: () => changeLanguage(lang),
        })),
      }}
    >
      <Button
        type="text"
        className="app-header-icon"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        icon={<GlobalOutlined aria-hidden />}
      />
    </Dropdown>
  )
}
