import { currentLanguage, tr } from '@/i18n'
import type { ReactNode } from 'react'
import type { ServerGroup } from '@/api/server'
import { getVerificationOptions } from './verification'
import { Progress, Tag, Tooltip, Typography } from 'antd'
import type { ProColumns } from '@ant-design/pro-components/table'
import type { AdminUser } from '@/api/user'
import {
  formatBytes,
  formatMoney,
  formatTime,
  isExpired,
} from '@/lib/format'
import './UserList.css'

/**
 * 表格列定义。
 *
 * 只声明展示用的列 —— 后端 user/fetch 实际返回 38 个字段（含 password 哈希），
 * 这里刻意不碰那些敏感字段。
 *
 * search: false 是默认策略：后端的过滤是 filter[n][key|condition|value] 的自定义
 * 格式，且键有白名单，无法用 ProTable 的自动搜索表单直接对上，所以搜索区单独实现。
 *
 * 宽度预算：默认显示的列加上操作列要能一屏放下，否则固定在右侧的操作列会盖住紧挨着它的那一列
 * （原来盖住的是余额 / 佣金）。按 1280 宽的笔记本算（侧栏展开时表格可用宽度约 950px）：
 * 套餐和到期时间合成一列、余额和佣金合成一列、备注和角色标签放到邮箱下面一行；
 * 最后登录 / 注册时间默认隐藏，需要时从表格右上角的列设置里打开（打开后表格会自动出现横向滚动）。
 */

/** 默认隐藏的列（key），见上面的宽度预算 */
export const USER_COLUMNS_HIDDEN_BY_DEFAULT = ['last_login_at', 'created_at'] as const

/** 到期前多少天开始用警告色提醒 */
const EXPIRE_SOON_DAYS = 3

function Empty({ children = '-' }: { children?: ReactNode }) {
  return <Typography.Text type="secondary">{children}</Typography.Text>
}

/** 订阅列的第二行：到期时间（null / 0 两种「无到期」语义见 formatExpire） */
function ExpireLine({ expiredAt }: { expiredAt: number | null | undefined }) {
  if (expiredAt === null || expiredAt === undefined) {
    return <span className="user-page-sub is-success">{tr('common.noExpiry')}</span>
  }
  if (expiredAt === 0) {
    return <span className="user-page-sub">{tr('common.noSubscription')}</span>
  }
  if (isExpired(expiredAt)) {
    return (
      <Tooltip title={tr('common.expired')}>
        <span className="user-page-sub is-danger">{tr('users.expired')} {formatTime(expiredAt)}</span>
      </Tooltip>
    )
  }
  const daysLeft = Math.ceil((expiredAt * 1000 - Date.now()) / 86400000)
  const soon = daysLeft <= EXPIRE_SOON_DAYS
  return (
    <Tooltip title={tr('users.daysRemaining', { total: daysLeft })}>
      <span className={`user-page-sub${soon ? ' is-warning' : ''}`}>
        {tr('users.expiresLabel')} {formatTime(expiredAt)}
      </span>
    </Tooltip>
  )
}

export function buildUserColumns({
  pin = true,
  groups = [],
}: {
  /** 是否把 ID / 邮箱固定在左侧。手机上固定列会占掉大半屏，只剩一条缝能滚动，所以关掉 */
  groups?: ServerGroup[]
  pin?: boolean
} = {}): ProColumns<AdminUser>[] {
  const english = currentLanguage() === 'en'
  return [
    {
      title: tr('terms.id'),
      key: 'id',
      dataIndex: 'id',
      width: 68,
      fixed: pin ? 'left' : undefined,
      sorter: true,
      render: (_, row) => <span className="user-page-id">{row.id}</span>,
    },
    {
      title: tr('common.email'),
      key: 'email',
      dataIndex: 'email',
      width: 204,
      fixed: pin ? 'left' : undefined,
      render: (_, row) => {
        const isAdmin = row.is_admin === 1
        const isStaff = row.is_staff === 1
        return (
          <div className="user-page-cell">
            <Typography.Text
              className="user-page-email"
              copyable={{ text: row.email, tooltips: [tr('orders.copyEmail'), tr('common.copied')] }}
              ellipsis={{ tooltip: row.email }}
            >
              {row.email}
            </Typography.Text>
            {/* 角色标签和备注放第二行：放在邮箱后面会把最该看清的邮箱挤成省略号 */}
            {(isAdmin || isStaff || row.remarks) && (
              <div className="user-page-line">
                {isAdmin && (
                  <Tag variant="filled" color="processing" className="user-page-tag">
                    {tr('layout.administrator')}
                  </Tag>
                )}
                {isStaff && (
                  <Tag variant="filled" color="purple" className="user-page-tag">
                    {tr('users.staff')}
                  </Tag>
                )}
                {row.remarks && (
                  <Typography.Text
                    className="user-page-sub user-page-remark"
                    ellipsis={{ tooltip: row.remarks }}
                  >
                    {row.remarks}
                  </Typography.Text>
                )}
              </div>
            )}
          </div>
        )
      },
    },
    {
      title: tr('common.status'),
      key: 'banned',
      dataIndex: 'banned',
      width: 76,
      render: (_, row) =>
        row.banned === 1 ? (
          <Tag variant="filled" color="error">
            {tr('users.banned')}
          </Tag>
        ) : (
          <Tag variant="filled" color="success">
            {tr('common.normal')}
          </Tag>
        ),
    },
    {
      title: tr('users.verificationStatus'),
      key: 'verification_status',
      dataIndex: 'verification_status',
      sorter: true,
      width: english ? 132 : 96,
      render: (_, row) => {
        const status = getVerificationOptions().find((o) => o.value === row.verification_status)
        return status ? <Tag color={status.color}>{status.label}</Tag> : '-'
      },
    },
    {
      title: tr('common.accessGroup'),
      key: 'group_id',
      dataIndex: 'group_id',
      sorter: true,
      width: 120,
      ellipsis: true,
      render: (_, row) => groups.find((g) => g.id === row.group_id)?.name ?? (row.group_id ? '#' + row.group_id : '-'),
    },
    {
      // 套餐 + 到期时间合成一列；排序仍按到期时间（dataIndex 就是后端的 sort 字段）
      title: tr('users.planExpiry'),
      key: 'expired_at',
      dataIndex: 'expired_at',
      // 172：「过期 2026-09-22 21:13」这一行在 1280 宽（不拉伸）时也不被截断
      width: 172,
      sorter: true,
      render: (_, row) => {
        // 全新用户：没套餐也没到期时间，一行「无订阅」就够了
        if (!row.plan_name && row.expired_at === 0) return <Empty>{tr('users.noActivePlan')}</Empty>
        return (
          <div className="user-page-cell">
            {row.plan_name ? (
              <Typography.Text ellipsis={{ tooltip: row.plan_name }}>
                {row.plan_name}
              </Typography.Text>
            ) : (
              <Empty>{tr('users.noPlan')}</Empty>
            )}
            <ExpireLine expiredAt={row.expired_at} />
          </div>
        )
      },
    },
    {
      title: tr('promo.traffic'),
      key: 'total_used',
      dataIndex: 'total_used',
      width: 148,
      sorter: true,
      render: (_, row) => {
        // transfer_enable = 0 表示没有配额（新建用户 / 无订阅），
        // 此时算百分比会除零，直接显示已用量
        if (!row.transfer_enable) {
          return (
            <div className="user-page-cell">
              <span className="user-page-traffic-text">{formatBytes(row.total_used)}</span>
              <span className="user-page-sub">{tr('users.noQuotaSet')}</span>
            </div>
          )
        }
        const ratio = row.total_used / row.transfer_enable
        const percent = Math.min(100, Math.round(ratio * 100))
        // 超额（红）按四舍五入后的 percent 判断，和进度条 / tooltip 里显示的「已用 100%」一致
        const exceeded = percent >= 100
        const level = exceeded ? 'is-danger' : ratio >= 0.8 ? 'is-warning' : ''
        return (
          <Tooltip
            title={
              <div className="tabular-nums">
                <div>{tr('users.used')} {percent}%</div>
                <div>{tr('common.upload')} {formatBytes(row.u)}</div>
                <div>{tr('common.download')} {formatBytes(row.d)}</div>
              </div>
            }
          >
            <div className={`user-page-traffic ${level}`}>
              <div className="user-page-traffic-text">
                {formatBytes(row.total_used)}
                <span className="user-page-traffic-total">
                  {' / '}
                  {formatBytes(row.transfer_enable)}
                </span>
              </div>
              <Progress
                percent={percent}
                size="small"
                showInfo={false}
                status={exceeded ? 'exception' : 'normal'}
                railColor="var(--va-color-fill-secondary)"
                strokeColor={ratio >= 0.8 && !exceeded ? 'var(--va-color-warning)' : undefined}
              />
            </div>
          </Tooltip>
        )
      },
    },
    {
      title: tr('users.devices'),
      key: 'alive_ip',
      dataIndex: 'alive_ip',
      width: english ? 98 : 68,
      render: (_, row) => {
        const limit = row.device_limit
        const label = (
          <span className={row.alive_ip ? undefined : 'muted'}>
            {row.alive_ip}
            <span className="muted"> / {limit || '∞'}</span>
          </span>
        )
        const tip = (
          <>
            <div>
              {tr('users.onlineDevices', {
                online: row.alive_ip,
                limit: limit ? tr('users.limitDevices', { total: limit }) : tr('users.unlimitedDevices'),
              })}
            </div>
            {row.ips && <div className="mono">{row.ips}</div>}
          </>
        )
        return <Tooltip title={tip}>{label}</Tooltip>
      },
    },
    {
      // 余额 + 佣金合成一列（见文件头的宽度预算），两行右对齐
      title: tr('users.balanceCommission'),
      key: 'balance',
      dataIndex: 'balance',
      width: english ? 158 : 108,
      align: 'right',
      render: (_, row) => (
        <div className="user-page-cell user-page-money">
          <span className={row.balance ? undefined : 'muted'}>{formatMoney(row.balance)}</span>
          <span className={`user-page-sub${row.commission_balance ? ' is-active' : ''}`}>
            {tr('orders.commission')} {formatMoney(row.commission_balance)}
          </span>
        </div>
      ),
    },
    {
      title: tr('users.lastSignIn'),
      key: 'last_login_at',
      dataIndex: 'last_login_at',
      width: 160,
      sorter: true,
      render: (_, row) =>
        row.last_login_at ? (
          <div className="user-page-cell">
            {formatTime(row.last_login_at)}
            <span className="user-page-sub mono">{row.last_login_ip || '-'}</span>
          </div>
        ) : <Empty>{tr('users.neverSignedIn')}</Empty>,
    },
    {
      title: tr('users.registered'),
      key: 'created_at',
      dataIndex: 'created_at',
      width: 160,
      sorter: true,
      render: (_, row) => formatTime(row.created_at),
    },
  ]
}
