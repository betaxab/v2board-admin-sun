import { useRef, useState } from 'react'
import type { ActionType, ProColumns } from '@ant-design/pro-components/table'
import { Button, Dropdown, Modal, Tooltip, message } from 'antd'
import { DownOutlined, EyeOutlined, LoadingOutlined } from '@ant-design/icons'
import {
  COMMISSION_EDITABLE_ORDER_STATUS,
  COMMISSION_STATUS,
  EDITABLE_COMMISSION_STATUS,
  getOrderDetail,
  ORDER_STATUS,
  updateOrderCommissionStatus,
  type AdminOrder,
} from '@/api/order'
import { formatMoney, formatTime } from '@/lib/format'
import { CommissionStatusDot, CommissionStatusTag } from './OrderDetailDrawer'
import CommissionDetailDrawer from './CommissionDetailDrawer'
import OrderTable, { tradeNoColumn, UserIdentity } from './OrderTable'

/** 佣金状态下拉里每个选项的一句话说明（与 changeCommissionStatus 里的处理一致） */
const COMMISSION_HINT: Record<(typeof EDITABLE_COMMISSION_STATUS)[number], string> = {
  0: '暂缓发放',
  1: '将真实打款',
  3: '作废',
}

type EditableCommissionStatus = (typeof EDITABLE_COMMISSION_STATUS)[number]

export default function CommissionList() {
  const tableRef = useRef<ActionType>(null)
  const [detail, setDetail] = useState<AdminOrder | null>(null)

  /** 正在改佣金状态的订单（trade_no）。请求 + 刷新完成前禁用该行的下拉，防止连点 */
  const [commissionPending, setCommissionPending] = useState<ReadonlySet<string>>(
    () => new Set(),
  )

  async function applyCommissionStatus(
    row: AdminOrder,
    next: EditableCommissionStatus,
  ) {
    setCommissionPending((s) => new Set(s).add(row.trade_no))
    try {
      // 列表打开后定时任务可能已派佣。提交前重读，避免用旧状态覆盖已发放记录。
      const fresh = await getOrderDetail(row.id)
      if (
        Number(fresh.status) !== Number(row.status) ||
        Number(fresh.commission_status) !== Number(row.commission_status) ||
        Number(fresh.commission_balance) !== Number(row.commission_balance) ||
        Number(fresh.invite_user_id) !== Number(row.invite_user_id)
      ) {
        message.warning(
          Number(fresh.commission_status) === 2
            ? '该订单佣金已被定时任务发放（已发放），本次未做修改，列表已刷新'
            : '佣金信息已变化，本次未做修改，列表已刷新，请重新确认',
        )
        return
      }
      // 已有佣金发放记录却不是 2：只可能是之前被人手动从「已发放」改回来过（后端不拦）。
      // 这时再设成 1，下一轮定时任务会照样再打一次款（autoPayCommission 不看 commission_log），
      // 与确认框里「下一轮才会打款」的前提不符，直接拒绝
      const paidLogs = fresh.commission_log ?? []
      if (next === 1 && paidLogs.length > 0) {
        message.error(
          `该订单已有 ${paidLogs.length} 条佣金发放记录（共 ${formatMoney(
            paidLogs.reduce((sum, l) => sum + Number(l.get_amount), 0),
          )}），再设为「发放中」会重复打款，本次未做修改`,
        )
        return
      }
      await updateOrderCommissionStatus(row.trade_no, next)
      message.success('佣金状态已更新')
    } catch {
      // 拦截器已提示（重读失败时不会发写请求）。写请求超时的话后端可能已经写入了，下面照样刷新看真实状态
    } finally {
      // 等列表刷新回来再解除禁用：否则下拉会短暂显示旧值且可再次操作
      await tableRef.current?.reload()
      setCommissionPending((s) => {
        const n = new Set(s)
        n.delete(row.trade_no)
        return n
      })
    }
  }

  function changeCommissionStatus(row: AdminOrder, next: EditableCommissionStatus) {
    // 改成 0 / 3 只是暂缓或作废，不会动钱，直接改；改成 1 会真实打款，必须确认
    if (next !== 1) {
      void applyCommissionStatus(row, next)
      return
    }
    Modal.confirm({
      title: '将佣金设为「发放中」？',
      content: (
        <>
          <p>
            邀请人 <strong>#{row.invite_user_id}</strong>，被邀请人 #{row.user_id}，
            佣金 <strong>{formatMoney(row.commission_balance)}</strong>。
          </p>
          <p>
            确认后将跳过 3 天的自动审核期。下一轮定时任务会将佣金发到佣金余额，
            关闭提现时会发到账户余额。
          </p>
          <p style={{ marginBottom: 0 }}>
            若开启了三级分销，会按比例分给最多三级上线。打款后状态变为「已发放」，无法撤回。
          </p>
        </>
      ),
      okText: '确认发放',
      okButtonProps: { danger: true },
      // 会真实打款：默认焦点放在取消上，误按回车不会直接发放
      focusable: { autoFocusButton: 'cancel' },
      width: 520,
      onOk: () => applyCommissionStatus(row, 1),
    })
  }

  function confirmRevokeCommission(row: AdminOrder) {
    Modal.confirm({
      title: '撤回这笔佣金发放？',
      content: (
        <>
          <p style={{ marginBottom: 0 }}>
            这笔佣金尚未满足发放条件。确认将邀请人 #{row.invite_user_id} 的
            {formatMoney(row.commission_balance)} 佣金改回「待确认」？
          </p>
        </>
      ),
      okText: '撤回为待确认',
      width: 520,
      onOk: () => applyCommissionStatus(row, 0),
    })
  }

  function renderCommissionStatus(row: AdminOrder) {
    if (!row.invite_user_id) {
      return <span className="order-page-sub">无邀请人</span>
    }
    const pending = commissionPending.has(row.trade_no)
    // 订单必须已完成/已折抵才允许改佣金（原因见 COMMISSION_EDITABLE_ORDER_STATUS 的注释）
    const orderSettled = (
      COMMISSION_EDITABLE_ORDER_STATUS as readonly number[]
    ).includes(row.status)
    // 已发放(2) 后端的 OrderUpdate 白名单（in:0,1,3）不含，改不回来
    const statusEditable = (
      EDITABLE_COMMISSION_STATUS as readonly number[]
    ).includes(row.commission_status)

    if (orderSettled && statusEditable) {
      const current =
        COMMISSION_STATUS[row.commission_status as keyof typeof COMMISSION_STATUS]
      return (
        <Dropdown
          trigger={['click']}
          disabled={pending}
          menu={{
            selectable: true,
            selectedKeys: [String(row.commission_status)],
            items: EDITABLE_COMMISSION_STATUS.map((s) => ({
              key: String(s),
              label: (
                <span className="order-page-menu-item">
                  <CommissionStatusDot status={s} />
                  <span>{COMMISSION_STATUS[s]}</span>
                  <span className="order-page-menu-hint">{COMMISSION_HINT[s]}</span>
                </span>
              ),
            })),
            onClick: ({ key }) => {
              const next = Number(key) as EditableCommissionStatus
              // 和原来的 Select 一样：点当前值不算修改，不发请求
              if (next === Number(row.commission_status)) return
              changeCommissionStatus(row, next)
            },
          }}
        >
          <button
            type="button"
            className="order-page-status-trigger"
            disabled={pending}
            aria-haspopup="menu"
            aria-label={`佣金状态：${current}，点击修改`}
          >
            <CommissionStatusTag
              status={row.commission_status}
              icon={pending ? <LoadingOutlined /> : undefined}
            >
              <DownOutlined className="order-page-caret" />
            </CommissionStatusTag>
          </button>
        </Dropdown>
      )
    }
    if (!orderSettled && row.commission_status === 1) {
      // 未完成订单却在「发放中」：旧版后台可以随便改，历史数据里可能有。
      // 给一个撤回口子 —— 改回 0 是安全的，autoCheck 只会在订单完成后再推进到 1
      return (
        <span className="order-page-commission">
          <Tooltip title="订单尚未完成，下一轮定时任务仍会给这笔没收到的钱派佣">
            <span className="order-page-commission">
              <CommissionStatusTag
                status={row.commission_status}
                color="error"
                className="is-help"
              />
            </span>
          </Tooltip>
          <Button
            type="link"
            size="small"
            danger
            loading={pending}
            onClick={() => confirmRevokeCommission(row)}
          >
            撤回
          </Button>
        </span>
      )
    }
    if (!orderSettled) {
      return (
        <Tooltip
          title={`订单${
            ORDER_STATUS[row.status as keyof typeof ORDER_STATUS] ?? row.status
          }，完成后才能手动修改佣金状态`}
        >
          <span className="order-page-commission">
            <CommissionStatusTag status={row.commission_status} className="is-help" />
          </span>
        </Tooltip>
      )
    }
    return <CommissionStatusTag status={row.commission_status} />
  }

  const columns: ProColumns<AdminOrder>[] = [
    {
      title: 'ID',
      dataIndex: 'id',
      width: 82,
      render: (_, row) => <span className="order-page-nowrap tabular-nums">{row.id}</span>,
    },
    // 宽屏下两列用户信息各占约 16%，窄屏优先保留订单号、金额和时间的可读宽度。
    {
      title: '邀请人',
      dataIndex: 'invite_user_id',
      width: '16%',
      render: (_, row) => row.invite_user_id
        ? <UserIdentity id={row.invite_user_id} email={row.invite_user_email} />
        : '-',
    },
    {
      title: '被邀请人',
      dataIndex: 'user_id',
      width: '16%',
      render: (_, row) => <UserIdentity id={row.user_id} email={row.user_email} />,
    },
    { ...tradeNoColumn, width: 224 },
    {
      title: '订单金额',
      dataIndex: 'total_amount',
      width: 88,
      align: 'right',
      render: (_, row) => <span className="order-page-money">{formatMoney(row.total_amount)}</span>,
    },
    {
      title: '佣金金额',
      dataIndex: 'commission_balance',
      width: 88,
      align: 'right',
      render: (_, row) => <span className="order-page-money">{formatMoney(row.commission_balance)}</span>,
    },
    {
      title: '佣金状态',
      dataIndex: 'commission_status',
      width: 120,
      align: 'center',
      render: (_, row) => renderCommissionStatus(row),
    },
    {
      title: '创建 / 发放时间',
      dataIndex: 'created_at',
      width: 150,
      render: (_, row) => (
        <div className="order-page-stack order-page-times tabular-nums">
          <span>{formatTime(row.created_at)}</span>
          <span className="order-page-sub">{formatTime(row.commission_paid_at)}</span>
        </div>
      ),
    },
    {
      title: '操作',
      key: 'option',
      width: 116,
      render: (_, row) => (
        <Button type="link" size="small" icon={<EyeOutlined />} onClick={() => setDetail(row)}>
          查看明细
        </Button>
      ),
    },
  ]

  return (
    <>
      <OrderTable commission tableRef={tableRef} columns={columns} />
      <CommissionDetailDrawer order={detail} onClose={() => setDetail(null)} />
    </>
  )
}
