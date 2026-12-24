import { useSyncExternalStore } from 'react'
import { createInstance, type InterpolationMap } from 'i18next'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'dayjs/locale/zh-tw'
import en from './locales/en'
import zhCN, { type MessageKey } from './locales/zh-CN'
import zhTW from './locales/zh-TW'

export type { MessageKey }
export const languages = ['zh-CN', 'zh-TW', 'en'] as const
export type Language = (typeof languages)[number]

const storageKey = 'v2board_admin_v2_language'
const resources = {
  'zh-CN': { translation: zhCN },
  'zh-TW': { translation: zhTW },
  en: { translation: en },
} satisfies Record<Language, { translation: Record<MessageKey, string> }>

function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(storageKey)
    return languages.find((lang) => lang === saved) ?? 'zh-CN'
  } catch {
    return 'zh-CN'
  }
}

const i18n = createInstance()
i18n.on('languageChanged', (lang) => {
  document.documentElement.lang = lang
  dayjs.locale(lang.toLowerCase())
})

// 资源随面板打包，首次渲染前同步初始化。文本由 React 转义。
void i18n.init({
  resources,
  lng: initialLanguage(),
  fallbackLng: 'zh-CN',
  supportedLngs: languages,
  load: 'currentOnly',
  initAsync: false,
  keySeparator: false,
  interpolation: { escapeValue: false },
})

// 根据简体中文原文推断插值参数，漏传或写错变量名时在编译期报错。
type MessageArgs<Text> = {} extends InterpolationMap<Text> ? [] : [values: InterpolationMap<Text>]

export function tr<K extends MessageKey>(key: K, ...args: MessageArgs<(typeof zhCN)[K]>): string
export function tr(key: MessageKey, values?: Record<string, unknown>): string {
  return i18n.t(key, { replace: values })
}

export function currentLanguage(): Language {
  return i18n.language as Language
}

function subscribe(onChange: () => void) {
  i18n.on('languageChanged', onChange)
  return () => { i18n.off('languageChanged', onChange) }
}

export function useLanguage() {
  return useSyncExternalStore(subscribe, currentLanguage)
}

export function changeLanguage(lang: Language) {
  if (lang === currentLanguage()) return
  void i18n.changeLanguage(lang)
  try {
    localStorage.setItem(storageKey, lang)
  } catch {
    // 禁用本地存储时仍允许切换当前页面的语言。
  }
}

// 按语言生成表单和列定义，避免在模块加载时固定文案，也避免每次渲染重建整份配置。
export function localized<T>(build: () => T): () => T {
  let cached: { language: Language; value: T } | undefined
  return () => {
    const language = currentLanguage()
    if (cached?.language !== language) cached = { language, value: build() }
    return cached.value
  }
}
