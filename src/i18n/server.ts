import { tr, type MessageKey } from './index'
import en from './locales/en'
import zhCN from './locales/zh-CN'

// 旧接口返回文案而非错误码。仅匹配已知的系统提示和配置元数据，不处理用户填写的内容。
type ServerKey = Extract<MessageKey, `metadata.${string}` | `backend.${string}`>
const messages = new Map<string, ServerKey>()

function isServerKey(key: MessageKey): key is ServerKey {
  return key.startsWith('metadata.') || key.startsWith('backend.')
}

for (const key of Object.keys(zhCN) as MessageKey[]) {
  if (isServerKey(key)) {
    messages.set(zhCN[key], key)
    messages.set(en[key], key)
  }
}

export function serverMessageKey(text: string) {
  return messages.get(text)
}

export function serverText(text: string): string {
  const key = serverMessageKey(text)
  if (key) return tr(key)
  const lockout = /^There are too many password errors, please try again after (\d+) minutes\.$/.exec(text)
  if (lockout?.[1]) return tr('auth.tooManyAttempts', { minutes: lockout[1] })
  return text
}
