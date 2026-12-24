import { tr } from '@/i18n'
import type { ReactNode } from 'react'
import {
  Card,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Flex,
  Statistic,
  Table,
  Tag,
  Typography,
  type DescriptionsProps,
} from 'antd'
import { useQuery } from '@tanstack/react-query'
import {
  getCommissionStatus,
  getOrderDetail,
  getOrderPeriods,
  getOrderStatus,
  getOrderType,
  isTrafficRecord,
} from '@/api/order'
import { formatMoney, formatTime } from '@/lib/format'
import './OrderPage.css'

/*
 * 订单状态 / 佣金状态的标签颜色。列表和详情共用下面几个组件，保证同一状态全页同色。
 * 只导出组件（不导出常量），这样 Vite 的 Fast Refresh 仍能热替换这个文件。
 */
const ORDER_STATUS_COLOR: Record<number, string> = {
  0: 'warning', // 待支付
  1: 'processing', // 开通中
  2: 'default', // 已取消
  3: 'success', // 已完成
  4: 'purple', // 已折抵：已被新订单吸收，和「已取消」区分开
}

const COMMISSION_STATUS_COLOR: Record<number, string> = {
  0: 'warning', // 待确认
  1: 'processing', // 发放中
  2: 'success', // 已发放
  3: 'default', // 无效
}

export function OrderStatusTag({ status }: { status: number }) {
  return (
    <Tag
      variant="filled"
      color={ORDER_STATUS_COLOR[status] ?? 'default'}
      className="order-page-tag"
    >
      {getOrderStatus()[status] ?? status}
    </Tag>
  )
}

export function CommissionStatusTag({
  status,
  color,
  icon,
  className,
  children,
}: {
  status: number
  /** 覆盖默认颜色（例如未完成订单却处于「发放中」时标红） */
  color?: string
  icon?: ReactNode
  className?: string
  /** 追加在状态名后面的内容（下拉箭头等） */
  children?: ReactNode
}) {
  return (
    <Tag
      variant="filled"
      color={color ?? COMMISSION_STATUS_COLOR[status] ?? 'default'}
      icon={icon}
      className={`order-page-tag${className ? ` ${className}` : ''}`}
    >
      {getCommissionStatus()[status] ?? status}
      {children}
    </Tag>
  )
}

/** 佣金状态下拉菜单里的小色点，与标签同色 */
export function CommissionStatusDot({ status }: { status: number }) {
  return (
    <span
      className={`order-page-dot is-${COMMISSION_STATUS_COLOR[status] ?? 'default'}`}
    />
  )
}

const EMPTY = <Typography.Text type="secondary">-</Typography.Text>

/** 金额：0 元用次要色，让真正有值的几项跳出来（仍是真实数值，不用空值那种更淡的颜色） */
function money(cents: number | null | undefined) {
  return cents ? (
    <span className="order-page-money">{formatMoney(cents)}</span>
  ) : (
    <Typography.Text type="secondary" className="tabular-nums">{formatMoney(0)}</Typography.Text>
  )
}

function idText(id: number | null | undefined) {
  return id ? <span className="tabular-nums">#{id}</span> : EMPTY
}

interface OrderSummaryProps {
  tradeNo: string
  amountTitle: string
  amount: number
  children: ReactNode
}

export function OrderSummary({ tradeNo, amountTitle, amount, children }: OrderSummaryProps) {
  return (
    <Card>
      <Flex wrap align="center" justify="space-between" gap="medium">
        <Flex vertical gap="small">
          <Typography.Text type="secondary">{tr('commission.orderNumber')}</Typography.Text>
          <Typography.Text
            strong
            className="mono"
            copyable={{ text: tradeNo, tooltips: [tr('orders.copyOrderNumber'), tr('common.copied')] }}
          >
            {tradeNo}
          </Typography.Text>
          <Flex wrap align="center" gap="small">{children}</Flex>
        </Flex>
        <Statistic title={amountTitle} value={formatMoney(amount)} />
      </Flex>
    </Card>
  )
}

// 抽屉最多并排两个字段，手机显示一列。
export function DetailList({ title, items }: Pick<DescriptionsProps, 'title' | 'items'>) {
  return <Descriptions title={title} column={{ xs: 1, sm: 2 }} items={items} />
}

interface Props {
  orderId: number | null
  /**
   * 列表行里的套餐名。order/detail 不返回 plan_name（只有 fetch 列表才拼），
   * 由列表把现成的名字带过来，不为一个名字再请求一次套餐列表
   */
  planName?: string
  onClose: () => void
}

export default function OrderDetailDrawer({ orderId, planName, onClose }: Props) {
  const { data, isFetching } = useQuery({
    queryKey: ['order-detail', orderId],
    queryFn: () => getOrderDetail(orderId!),
    enabled: orderId !== null,
  })

  let planLabel = '-'
  if (data?.type === 9) {
    // 充值单的 plan_id 是 0（User/OrderController 的 deposit 分支）
    planLabel = tr('orders.balanceTopUp')
  } else if (planName) {
    planLabel = planName
  } else if (data?.plan_id) {
    // 列表没带名字时退回显示套餐 ID
    planLabel = tr('orders.plan', { id: data.plan_id })
  }
  // 没有邀请人、也没有任何佣金数额：整块佣金信息都是 0，只留一句说明
  const noCommission =
    !!data &&
    !data.invite_user_id &&
    !data.commission_balance &&
    !data.actual_commission_balance

  return (
    <Drawer
      open={orderId !== null}
      onClose={onClose}
      size={720}
      title={tr('orders.orderDetails')}
      loading={isFetching}
      destroyOnHidden
    >
      {data ? (
        <Flex vertical gap="large">
          <OrderSummary tradeNo={data.trade_no} amountTitle={tr('orders.amountDue')} amount={data.total_amount}>
            <OrderStatusTag status={data.status} />
            <Typography.Text>{getOrderType()[data.type] ?? data.type} · {planLabel}</Typography.Text>
          </OrderSummary>

          <div>
            <DetailList
              title={tr('orders.orderInformation')}
              items={[
                { key: 'id', label: tr('orders.orderId'), children: <span className="tabular-nums">{data.id}</span> },
                // 充值单的 period 是 deposit，没有对应的周期名（列表里同样不显示）
                ...(data.type === 9 || isTrafficRecord(data.type)
                  ? []
                  : [
                      {
                        key: 'period',
                        label: tr('common.billingCycle'),
                        children:
                          getOrderPeriods()[data.period as keyof ReturnType<typeof getOrderPeriods>] ??
                          data.period,
                      },
                    ]),
                {
                  key: 'created',
                  label: tr('orders.orderedAt'),
                  children: <span className="tabular-nums">{formatTime(data.created_at)}</span>,
                },
                {
                  key: 'paid_at',
                  label: tr('commission.paidOn'),
                  children: isTrafficRecord(data.type) ? tr('orders.noPaymentRequired') : data.paid_at ? (
                    <span className="tabular-nums">{formatTime(data.paid_at)}</span>
                  ) : (
                    <Typography.Text type="secondary">{tr('orders.unpaid')}</Typography.Text>
                  ),
                },
                { key: 'payment', label: tr('orders.paymentMethodId'), children: idText(data.payment_id) },
                {
                  key: 'callback',
                  label: tr('orders.paymentReference'),
                  children: data.callback_no ? (
                    <Typography.Text className="mono" copyable>
                      {data.callback_no}
                    </Typography.Text>
                  ) : (
                    EMPTY
                  ),
                },
              ]}
            />
            <Divider />
            <DetailList
              title={tr('common.user')}
              items={[
                {
                  key: 'user',
                  label: tr('common.userId'),
                  children: (
                    <Typography.Text
                      className="tabular-nums"
                      copyable={{ text: String(data.user_id) }}
                    >
                      #{data.user_id}
                    </Typography.Text>
                  ),
                },
                {
                  key: 'user_email',
                  label: tr('common.userEmail'),
                  children: data.user_email ? (
                    <Typography.Text
                      copyable={{ text: data.user_email, tooltips: [tr('orders.copyEmail'), tr('common.copied')] }}
                    >
                      {data.user_email}
                    </Typography.Text>
                  ) : EMPTY,
                },
                { key: 'inviter', label: tr('orders.inviterId'), children: idText(data.invite_user_id) },
              ]}
            />
            <Divider />
            <DetailList
              title={tr('common.amount')}
              items={[
                { key: 'discount', label: tr('orders.discountAmount'), children: money(data.discount_amount) },
                { key: 'coupon', label: tr('orders.couponId'), children: idText(data.coupon_id) },
                { key: 'balance', label: tr('orders.balanceApplied'), children: money(data.balance_amount) },
                { key: 'handling', label: tr('common.fees'), children: money(data.handling_amount) },
                { key: 'surplus', label: tr('orders.previousOrderCredit'), children: money(data.surplus_amount) },
                { key: 'refund', label: tr('orders.creditReturnedToBalance'), children: money(data.refund_amount) },
              ]}
            />
            <Divider />
            <Flex vertical gap="medium">
              {noCommission ? (
                <>
                  <Typography.Title level={5}>{tr('orders.commission')}</Typography.Title>
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={tr('orders.noInviterThisOrderEarnsNo')} />
                </>
              ) : (
                <DetailList
                  title={tr('orders.commission')}
                  items={[
                    { key: 'commission', label: tr('orders.commission'), children: money(data.commission_balance) },
                    {
                      key: 'actual_commission',
                      label: tr('commission.paidCommission'),
                      children: money(data.actual_commission_balance),
                    },
                    {
                      key: 'commission_status',
                      label: tr('commission.commissionStatus'),
                      children: data.invite_user_id ? (
                        <CommissionStatusTag status={data.commission_status} />
                      ) : (
                        <Typography.Text type="secondary">{tr('commission.noInviter')}</Typography.Text>
                      ),
                    },
                  ]}
                />
              )}

              {data.commission_log && data.commission_log.length > 0 ? (
                <Table
                  size="small"
                  rowKey="id"
                  pagination={false}
                  dataSource={data.commission_log}
                  scroll={{ x: 'max-content' }}
                  columns={[
                    { title: tr('terms.id'), dataIndex: 'id', width: 64 },
                    {
                      title: tr('commission.paidAt'),
                      dataIndex: 'created_at',
                      width: 150,
                      render: (v: number) => (
                        <span className="tabular-nums order-page-nowrap">{formatTime(v)}</span>
                      ),
                    },
                    {
                      title: tr('commission.recipient'),
                      dataIndex: 'invite_user_id',
                      width: 96,
                      render: (v: number) => `#${v}`,
                    },
                    {
                      title: tr('commission.orderAmount'),
                      dataIndex: 'order_amount',
                      width: 110,
                      align: 'right',
                      render: (v: number) => formatMoney(v),
                    },
                    {
                      title: tr('orders.commissionEarned'),
                      dataIndex: 'get_amount',
                      width: 110,
                      align: 'right',
                      render: (v: number) => (
                        <span className="order-page-money">{formatMoney(v)}</span>
                      ),
                    },
                  ]}
                />
              ) : data.invite_user_id ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={tr('commission.noCommissionPayoutsYet')} />
              ) : null}
            </Flex>

            {data.surplus_orders && data.surplus_orders.length > 0 && (
              <>
                <Divider />
                <Flex vertical gap="medium">
                  <Typography.Title level={5}>{tr('orders.ordersCreditedTowardThisPurchase')}</Typography.Title>
                  <Typography.Text type="secondary">{tr('orders.unusedValueHint')}</Typography.Text>
                  <Table
                    size="small"
                    rowKey="id"
                    pagination={false}
                    dataSource={data.surplus_orders}
                    scroll={{ x: 'max-content' }}
                    columns={[
                      { title: tr('terms.id'), dataIndex: 'id', width: 64 },
                      {
                        title: tr('commission.orderNumber'),
                        dataIndex: 'trade_no',
                        ellipsis: true,
                        render: (v: string) => <span className="mono">{v}</span>,
                      },
                      {
                        title: tr('common.status'),
                        dataIndex: 'status',
                        width: 96,
                        render: (v: number) => <OrderStatusTag status={v} />,
                      },
                      {
                        title: tr('common.amount'),
                        dataIndex: 'total_amount',
                        width: 110,
                        align: 'right',
                        render: (v: number) => formatMoney(v),
                      },
                    ]}
                  />
                </Flex>
              </>
            )}
          </div>
        </Flex>
      ) : (
        <Empty description={tr('orders.orderNotFound')} />
      )}
    </Drawer>
  )
}
