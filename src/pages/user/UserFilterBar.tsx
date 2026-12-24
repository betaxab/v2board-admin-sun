import { localized, tr } from '@/i18n'
import { Tooltip, Typography } from 'antd'
import { ExclamationCircleOutlined } from '@ant-design/icons'
import { getVerificationOptions } from './verification'
import type { ServerGroup } from '@/api/server'
import FilterBar, { type FilterFieldConfig } from '@/components/FilterBar'
import {
  USER_FILTER_CONDITIONS,
  type UserFilter,
  type UserFilterKey,
} from '@/api/user'

/**
 * 用户列表的过滤字段配置。
 *
 * 键白名单来自 UserFetch.php，多一个就 422。
 *
 * ⚠️ 单位：`transfer_enable` / `d` 的值后端会乘 1073741824 当 GB 处理
 * （UserController::filter()），所以输入框直接收 GB，不做换算。
 * 而 user/update 提交同名字段时是字节 —— 两处口径不同，别混用。
 *
 * ⚠️ 凭证类筛选：user/fetch 是 GET（后端路由定死，前端改不了），筛选值会以
 * `filter[0][value]=<完整 token>` 的形式和 secure_path 一起进 URL，
 * 落进 nginx access log、CDN/WAF 请求日志。token / uuid 本身就是订阅凭证，
 * 所以在输入框和已生效条件旁都提示一句，引导优先用邮箱或 ID 定位用户。
 */

/** 值属于订阅凭证、写进 URL 会进访问日志的筛选键 */
const CREDENTIAL_KEYS: readonly UserFilterKey[] = ['uuid', 'token']

const getFields = localized((): readonly FilterFieldConfig<UserFilterKey>[] => [
  { key: 'email', label: tr('common.email'), input: 'text' },
  { key: 'id', label: tr('terms.id'), input: 'number' },
  { key: 'transfer_enable', label: tr('plans.trafficQuota'), input: 'number', unit: tr('units.GB'), placeholder: tr('units.GB') },
  { key: 'd', label: tr('users.downloadTraffic'), input: 'number', unit: tr('units.GB'), placeholder: tr('units.GB') },
  { key: 'device_limit', label: tr('plans.deviceLimit'), input: 'number' },
  { key: 'expired_at', label: tr('users.expires'), input: 'number', placeholder: tr('users.unixTimestamp') },
  { key: 'plan_id', label: tr('users.planId'), input: 'number' },
  {
    key: 'banned',
    label: tr('users.banStatus'),
    input: 'select',
    options: [
      { value: '1', label: tr('users.banned') },
      { value: '0', label: tr('common.activeUser') },
    ],
  },
  {
    key: 'is_admin',
    label: tr('users.administratorStatus'),
    input: 'select',
    options: [
      { value: '1', label: tr('common.yes') },
      { value: '0', label: tr('common.no') },
    ],
  },
  { key: 'invite_by_email', label: tr('users.inviterEmail'), input: 'text' },
  { key: 'invite_user_id', label: tr('orders.inviterId'), input: 'number' },
  { key: 'uuid', label: tr('terms.uuid'), input: 'text', placeholder: tr('users.recordedInAccessLogsPreferEmail') },
  { key: 'token', label: tr('users.subscriptionToken'), input: 'text', placeholder: tr('users.recordedInAccessLogsPreferEmail') },
  { key: 'remarks', label: tr('common.notes'), input: 'text' },
])

interface Props {
  groups: ServerGroup[]
  value: UserFilter[]
  onChange: (filters: UserFilter[]) => void
  onSearch: () => void
}

export default function UserFilterBar({ groups, value, onChange, onSearch }: Props) {
  const hasCredentialFilter = value.some((f) => CREDENTIAL_KEYS.includes(f.key))
  return (
    <FilterBar<UserFilterKey>
      fields={[
        ...getFields(),
        { key: 'verification_status', label: tr('users.verificationStatus'), input: 'select', multiple: true, options: getVerificationOptions() },
        { key: 'group_id', label: tr('common.accessGroup'), input: 'select', multiple: true,
          options: groups.map(({ id, name }) => ({ value: id, label: name })) },
      ]}
      conditions={USER_FILTER_CONDITIONS}
      value={value}
      onChange={(f) => onChange(f as UserFilter[])}
      onSearch={(next) => {
        if (next !== value) onChange(next as UserFilter[])
        onSearch()
      }}
      extra={
        hasCredentialFilter ? (
          <Tooltip title={tr('users.theUserListUsesGetFilter')}>
            <Typography.Text type="warning" style={{ fontSize: 12 }}>
              <ExclamationCircleOutlined /> {tr('users.tokensAndUuidsAppearInAccess')}
            </Typography.Text>
          </Tooltip>
        ) : undefined
      }
    />
  )
}
