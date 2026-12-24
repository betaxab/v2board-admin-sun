import { currentLanguage, tr } from '@/i18n'
import { useRef, useState } from 'react'
import type { ActionType, ProColumns } from '@ant-design/pro-components/table'
import { Button, Modal, Typography, message } from 'antd'
import { CheckCircleOutlined, CloseCircleOutlined, EyeOutlined, PlusOutlined } from '@ant-design/icons'
import { useResponsiveColumns } from '@/components/useResponsiveColumns'
import {
  cancelOrder,
  markOrderPaid,
  getOrderPeriods,
  getOrderType,
  isTrafficRecord,
  type AdminOrder,
} from '@/api/order'
import RowActions from '@/components/RowActions'
import { formatMoney, formatTime } from '@/lib/format'
import OrderAssignModal from './OrderAssignModal'
import OrderTable, { getTradeNoColumn, UserIdentity } from './OrderTable'
import OrderDetailDrawer, { OrderStatusTag } from './OrderDetailDrawer'

/** 确认框正文第一行的订单号。放在标题里会把 26 位的订单号连同标题一起折成两三行 */
function ConfirmTradeNo({ tradeNo }: { tradeNo: string }) {
  return (
    <div className="order-page-confirm-no">
      <span className="order-page-confirm-no-label">{tr('commission.orderNumber')}</span>
      <Typography.Text
        className="mono"
        copyable={{ text: tradeNo, tooltips: [tr('orders.copyOrderNumber'), tr('common.copied')] }}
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
      title: tr('orders.markThisOrderAsPaid'),
      content: (
        <>
          <ConfirmTradeNo tradeNo={row.trade_no} />
          <p>
            {tr('orders.paymentWarningPrefix')}<strong>{tr('orders.realPayment')}</strong>{tr('orders.activateWarning')}
          </p>
          <p style={{ marginBottom: 0 }}>
            {tr('orders.amountDue')} {formatMoney(row.total_amount)}
            {row.balance_amount ? tr('orders.plusFromTheAccountBalance', { amount: formatMoney(row.balance_amount) }) : ''}
          </p>
        </>
      ),
      okText: tr('orders.confirmPayment'),
      // 会立即开通订阅并派佣：默认焦点放在取消上，误按回车不会直接生效
      focusable: { autoFocusButton: 'cancel' },
      width: 520,
      onOk: async () => {
        await markOrderPaid(row.trade_no)
        message.success(tr('orders.markedAsPaid'))
        reload()
      },
    })
  }

  function confirmCancel(row: AdminOrder) {
    Modal.confirm({
      title: tr('orders.cancelThisOrder'),
      content: (
        <>
          <ConfirmTradeNo tradeNo={row.trade_no} />
          <p style={{ marginBottom: 0 }}>
            {row.balance_amount
              ? tr('orders.thePaidFromTheAccountBalance', { amount: formatMoney(row.balance_amount) })
              : tr('orders.thisOrderCannotBePaidAfter')}
          </p>
        </>
      ),
      okText: tr('orders.confirmCancellation'),
      // 「取消」和「确认取消」并排容易看混，关闭按钮叫「返回」；焦点默认也放在它上面
      cancelText: tr('common.back'),
      focusable: { autoFocusButton: 'cancel' },
      okButtonProps: { danger: true },
      width: 520,
      onOk: async () => {
        await cancelOrder(row.trade_no)
        message.success(tr('orders.orderCancelled'))
        reload()
      },
    })
  }

  const columns: ProColumns<AdminOrder>[] = [
    {
      title: tr('terms.id'),
      dataIndex: 'id',
      width: 74,
      render: (_, row) => <span className="tabular-nums">{row.id}</span>,
    },
    getTradeNoColumn(),
    // 套餐和邮箱平分其余空间，避免宽屏下订单号占用过多宽度。
    {
      title: tr('orders.planType'),
      dataIndex: 'plan_name',
      render: (_, row) => {
        const plan = row.plan_name ?? (row.type === 9 ? tr('orders.balanceTopUp') : '-')
        const type = getOrderType()[row.type] ?? row.type
        const period =
          getOrderPeriods()[row.period as keyof ReturnType<typeof getOrderPeriods>] ?? row.period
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
      title: tr('common.user'),
      dataIndex: 'user_id',
      render: (_, row) => <UserIdentity id={row.user_id} email={row.user_email} />,
    },
    {
      title: tr('common.amount'),
      dataIndex: 'total_amount',
      width: 128,
      align: 'right',
      render: (_, row) => (
        <div className="order-page-stack is-end">
          <span className="order-page-money">{formatMoney(row.total_amount)}</span>
          {/* 把抵扣/折扣拆开显示，否则「应付 0 元」看起来像 bug */}
          {row.balance_amount ? (
            <span className="order-page-sub">
              {tr('orders.balanceApplied')} {formatMoney(row.balance_amount)}
            </span>
          ) : null}
          {row.discount_amount ? (
            <span className="order-page-sub">
              {tr('orders.discount')} {formatMoney(row.discount_amount)}
            </span>
          ) : null}
          {row.surplus_amount ? (
            <span className="order-page-sub">
              {tr('orders.credit')} {formatMoney(row.surplus_amount)}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      title: tr('common.status'),
      dataIndex: 'status',
      width: currentLanguage() === 'en' ? 150 : '8.5%',
      align: 'center',
      render: (_, row) => <OrderStatusTag status={row.status} />,
    },
    {
      title: tr('orders.createdUpdated'),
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
      title: tr('common.actions'),
      key: 'option',
      valueType: 'option',
      width: currentLanguage() === 'en' ? 140 : 112,
      render: (_, row) => (
        <RowActions
          inline={1}
          actions={[
            { key: 'detail', label: tr('common.details'), icon: <EyeOutlined />, onClick: () => setDetail(row) },
            row.status === 0 && {
              key: 'paid',
              label: tr('orders.markAsPaid'),
              icon: <CheckCircleOutlined />,
              onClick: () => confirmPaid(row),
            },
            row.status === 0 && {
              key: 'cancel',
              label: tr('orders.cancelOrder'),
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
            {tr('orders.manualOrder')}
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
