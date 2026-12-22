import { ADMIN_ENDPOINTS } from './endpoints'
import { adminUrl, call } from './request'
import { http, LONG_TIMEOUT } from './client'

export interface RiskStatus {
  enabled: boolean
  outcome: 'not_run' | 'not_configured' | 'success' | 'partial_failure' | 'total_failure'
  completed_at: number | null
  source_count: number
  refreshed_count: number
  failed_count: number
  retained_count: number
  rule_count: number
  invalid_line_count: number
  failed_sources: { source: string; error: string }[]
}

export type ConfigData = Record<string, Record<string, unknown>> & {
  risk?: { ip_risk_refresh_status?: RiskStatus; email_risk_refresh_status?: RiskStatus }
}

export function fetchConfig() {
  return call<ConfigData>(ADMIN_ENDPOINTS.config.fetch)
}

/** 只取某一个分组（后端支持 key 参数） */
export function fetchConfigGroup(key: string) {
  return call<ConfigData>(ADMIN_ENDPOINTS.config.fetch, { key })
}

interface ConfigSaveResult {
  data: boolean
  refresh_status?: RiskStatus
  email_refresh_status?: RiskStatus
}

/** 保存可能同步拉取风控订阅，刷新结果与配置写入结果分别返回。 */
export async function saveConfig(values: Record<string, unknown>) {
  const response = await http.post<ConfigSaveResult>(adminUrl(ADMIN_ENDPOINTS.config.save), values, {
    handle422: true,
    timeout: LONG_TIMEOUT,
  })
  return response.data
}

/** 可用的邮件模板目录名（resources/views/mail/ 下的子目录） */
export function fetchEmailTemplates() {
  return call<string[]>(ADMIN_ENDPOINTS.config.getEmailTemplate)
}

/** 可用的前台主题目录名（public/theme/ 下的子目录） */
export function fetchThemeTemplates() {
  return call<string[]>(ADMIN_ENDPOINTS.config.getThemeTemplate)
}

/**
 * 给当前登录的管理员邮箱发一封测试邮件。
 * 返回体里带 `log` 字段（SendEmailJob::handle 的返回），失败原因在里面。
 */
export function testSendMail() {
  return call<boolean>(ADMIN_ENDPOINTS.config.testSendMail)
}

/** 设置 Telegram Webhook。要传当前填写的 bot token（后端用它调 getMe/setWebhook） */
export function setTelegramWebhook(botToken: string) {
  return call<boolean>(ADMIN_ENDPOINTS.config.setTelegramWebhook, {
    telegram_bot_token: botToken,
  })
}
