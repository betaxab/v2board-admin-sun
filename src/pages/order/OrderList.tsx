import { useRef, useState } from 'react'
import type { ActionType, ProColumns } from '@ant-design/pro-components/table'
import { Button, Modal, Typography, message } from 'antd'
import { CheckCircleOutlined, CloseCircleOutlined, EyeOutlined, PlusOutlined } from '@ant-design/icons'
import { useResponsiveColumns } from '@/components/useResponsiveColumns'
import {
  cancelOrder,
  markOrderPaid,
  ORDER_PERIODS,
  ORDER_TYPE,
  isTrafficRecord,
  type AdminOrder,
} from '@/api/order'
import RowActions from '@/components/RowActions'
import { formatMoney, formatTime } from '@/lib/format'
import OrderAssignModal from './OrderAssignModal'
import OrderTable, { tradeNoColumn, UserIdentity } from './OrderTable'
import OrderDetailDrawer, { OrderStatusTag } from './OrderDetailDrawer'

/** 确认框正文第一行的订单号。放在标题里会把 26 位的订单号连同标题一起折成两三行 */
function ConfirmTradeNo({ tradeNo }: { tradeNo: string }) {
  return (
    <div className="order-page-confirm-no">
      <span className="order-page-confirm-no-label">订单号</span>
      <Typography.Text
        className="mono"
        copyable={{ text: tradeNo, tooltips: ['复制订单号', '已复制'] }}
      >
        {tradeNo}
      </Typography.Text>
    </div>
  )
}

export default function OrderList() {
  const tableRef = useRef<ActionType>(null)
  const [detail, setDetail] = useState<AdminOrder | null>(null)
  const [assignOpen, setAssignOpen] = useState(false)
  const reload = () => tableRef.current?.reload()

  const columnsState = useResponsiveColumns({ id: 'left', option: 'right' })

  function confirmPaid(row: AdminOrder) {
    Modal.confirm({
      title: '将这张订单标记为已支付？',
      content: (
        <>
          <ConfirmTradeNo tradeNo={row.trade_no} />
          <p>
            这会按<strong>真实付款</strong>处理这张订单：立即为用户开通订阅、
            计入统计、并按规则派发邀请佣金。回调号会记为 manual_operation。
          </p>
          <p style={{ marginBottom: 0 }}>
            应付金额 {formatMoney(row.total_amount)}
            {row.balance_amount ? `（另有余额抵扣 ${formatMoney(row.balance_amount)}）` : ''}
          </p>
        </>
      ),
      okText: '确认标记为已支付',
      // 会立即开通订阅并派佣：默认焦点放在取消上，误按回车不会直接生效
      focusable: { autoFocusButton: 'cancel' },
      width: 520,
      onOk: async () => {
        await markOrderPaid(row.trade_no)
        message.success('已标记为支付')
        reload()
      },
    })
  }

  function confirmCancel(row: AdminOrder) {
    Modal.confirm({
      title: '取消这张订单？',
      content: (
        <>
          <ConfirmTradeNo tradeNo={row.trade_no} />
          <p style={{ marginBottom: 0 }}>
            {row.balance_amount
              ? `该订单用余额抵扣了 ${formatMoney(row.balance_amount)}，取消后会退回用户余额。`
              : '取消后订单不可再支付，用户需重新下单。'}
          </p>
        </>
      ),
      okText: '确认取消',
      // 「取消」和「确认取消」并排容易看混，关闭按钮叫「返回」；焦点默认也放在它上面
      cancelText: '返回',
      focusable: { autoFocusButton: 'cancel' },
      okButtonProps: { danger: true },
      width: 520,
      onOk: async () => {
        await cancelOrder(row.trade_no)
        message.success('订单已取消')
        reload()
      },
    })
  }

  const columns: ProColumns<AdminOrder>[] = [
    {
      title: 'ID',
      dataIndex: 'id',
      width: 74,
      render: (_, row) => <span className="tabular-nums">{row.id}</span>,
    },
    tradeNoColumn,
    // 套餐和邮箱平分其余空间，避免宽屏下订单号占用过多宽度。
    {
      title: '套餐 / 类型',
      dataIndex: 'plan_name',
      render: (_, row) => {
        const plan = row.plan_name ?? (row.type === 9 ? '余额充值' : '-')
        const type = ORDER_TYPE[row.type as keyof typeof ORDER_TYPE] ?? row.type
        const period =
          ORDER_PERIODS[row.period as keyof typeof ORDER_PERIODS] ?? row.period
        return (
          <div className="order-page-stack">
            <span title={plan}>{plan}</span>
            {/* 充值单和零元流量记录只显示类型 */}
            <span className="order-page-sub">
              {row.type === 9 || isTrafficRecord(row.type) ? type : `${type} · ${period}`}
            </span>
          </div>
        )
      },
    },
    {
      title: '用户',
      dataIndex: 'user_id',
      render: (_, row) => <UserIdentity id={row.user_id} email={row.user_email} />,
    },
    {
      title: '金额',
      dataIndex: 'total_amount',
      width: 128,
      align: 'right',
      render: (_, row) => (
        <div className="order-page-stack is-end">
          <span className="order-page-money">{formatMoney(row.total_amount)}</span>
          {/* 把抵扣/折扣拆开显示，否则「应付 0 元」看起来像 bug */}
          {row.balance_amount ? (
            <span className="order-page-sub">
              余额抵扣 {formatMoney(row.balance_amount)}
            </span>
          ) : null}
          {row.discount_amount ? (
            <span className="order-page-sub">
              优惠 {formatMoney(row.discount_amount)}
            </span>
          ) : null}
          {row.surplus_amount ? (
            <span className="order-page-sub">
              折抵 {formatMoney(row.surplus_amount)}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: '8.5%',
      align: 'center',
      render: (_, row) => <OrderStatusTag status={row.status} />,
    },
    {
      title: '创建 / 更新时间',
      dataIndex: 'created_at',
      width: '14%',
      render: (_, row) => (
        <div className="order-page-stack order-page-times tabular-nums">
          <span>{formatTime(row.created_at)}</span>
          <span className="order-page-sub">{formatTime(row.updated_at)}</span>
        </div>
      ),
    },
    {
      title: '操作',
      key: 'option',
      valueType: 'option',
      width: 112,
      render: (_, row) => (
        <RowActions
          inline={1}
          actions={[
            { key: 'detail', label: '详情', icon: <EyeOutlined />, onClick: () => setDetail(row) },
            row.status === 0 && {
              key: 'paid',
              label: '标记支付',
              icon: <CheckCircleOutlined />,
              onClick: () => confirmPaid(row),
            },
            row.status === 0 && {
              key: 'cancel',
              label: '取消订单',
              icon: <CloseCircleOutlined />,
              danger: true,
              onClick: () => confirmCancel(row),
            },
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <OrderTable
        tableRef={tableRef}
        columns={columns}
        columnsState={columnsState}
        toolbar={
          <Button key="assign" type="primary" icon={<PlusOutlined />} onClick={() => setAssignOpen(true)}>
            手动开单
          </Button>
        }
      />

      <OrderDetailDrawer
        orderId={detail?.id ?? null}
        planName={detail?.plan_name ?? undefined}
        onClose={() => setDetail(null)}
      />

      <OrderAssignModal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        onDone={reload}
      />
    </>
  )
}
