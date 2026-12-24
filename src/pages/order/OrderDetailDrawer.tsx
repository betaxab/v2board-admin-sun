import { tr } from '@/i18n'
import type { ReactNode } from 'react'
import {
  Descriptions,
  Drawer,
  Empty,
  Spin,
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
import FormSection from '@/components/FormSection'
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

const EMPTY = <span className="order-page-empty">-</span>

/** 金额：0 元用次要色，让真正有值的几项跳出来（仍是真实数值，不用空值那种更淡的颜色） */
function money(cents: number | null | undefined) {
  return cents ? (
    <span className="order-page-money">{formatMoney(cents)}</span>
  ) : (
    <span className="order-page-zero tabular-nums">{formatMoney(0)}</span>
  )
}

function idText(id: number | null | undefined) {
  return id ? <span className="tabular-nums">#{id}</span> : EMPTY
}

/** 抽屉固定 720 宽，任何视口下都是两列（手机上一列）；antd 默认在 xl 以上会变成 3/4 列 */
const DETAIL_COLUMN = { xs: 1, sm: 2, md: 2, lg: 2, xl: 2, xxl: 2 }

export function DetailList({ items = [] }: { items: DescriptionsProps['items'] }) {
  return (
    <Descriptions
      className="order-page-desc"
      size="small"
      colon={false}
      column={DETAIL_COLUMN}
      // 项数为奇数时让最后一项占满剩余列，否则 antd 会告警「span 之和与 column 不符」
      items={items.map((it, i) =>
        i === items.length - 1 && it.span === undefined ? { ...it, span: 'filled' } : it,
      )}
    />
  )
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
      rootClassName="order-page-drawer"
      title={tr('orders.orderDetails')}
      destroyOnHidden
    >
      <Spin spinning={isFetching}>
        <div className="order-page-detail-body">
          {data ? (
            <>
              <div className="order-page-hero">
                <div className="order-page-hero-main">
                  <span className="order-page-hero-label">{tr('commission.orderNumber')}</span>
                  <Typography.Text
                    className="order-page-hero-no mono"
                    copyable={{ text: data.trade_no, tooltips: [tr('orders.copyOrderNumber'), tr('common.copied')] }}
                  >
                    {data.trade_no}
                  </Typography.Text>
                  <div className="order-page-hero-meta">
                    <OrderStatusTag status={data.status} />
                    <span>
                      {getOrderType()[data.type] ?? data.type}
                    </span>
                    <span>·</span>
                    <span>{planLabel}</span>
                  </div>
                </div>
                <div className="order-page-hero-amount">
                  <span className="order-page-hero-label">{tr('orders.amountDue')}</span>
                  <span className="order-page-hero-value">
                    {formatMoney(data.total_amount)}
                  </span>
                </div>
              </div>

              {/* 状态 / 类型 / 套餐 / 应付金额已经在上面的摘要里，下面各小节不再重复 */}
              <FormSection title={tr('orders.orderInformation')} first>
                <DetailList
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
                      // 最后一项：DetailList 会让它占满所在行的剩余列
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
              </FormSection>

              <FormSection title={tr('common.user')}>
                <DetailList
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
                          style={{ overflowWrap: 'anywhere' }}
                          copyable={{ text: data.user_email, tooltips: [tr('orders.copyEmail'), tr('common.copied')] }}
                        >
                          {data.user_email}
                        </Typography.Text>
                      ) : EMPTY,
                    },
                    { key: 'inviter', label: tr('orders.inviterId'), children: idText(data.invite_user_id) },
                  ]}
                />
              </FormSection>

              <FormSection title={tr('common.amount')}>
                <DetailList
                  items={[
                    { key: 'discount', label: tr('orders.discountAmount'), children: money(data.discount_amount) },
                    { key: 'coupon', label: tr('orders.couponId'), children: idText(data.coupon_id) },
                    { key: 'balance', label: tr('orders.balanceApplied'), children: money(data.balance_amount) },
                    { key: 'handling', label: tr('common.fees'), children: money(data.handling_amount) },
                    { key: 'surplus', label: tr('orders.previousOrderCredit'), children: money(data.surplus_amount) },
                    { key: 'refund', label: tr('orders.creditReturnedToBalance'), children: money(data.refund_amount) },
                  ]}
                />
              </FormSection>

              <FormSection title={tr('orders.commission')}>
                {noCommission ? (
                  <div className="order-page-subtable-empty" style={{ marginBottom: 18 }}>
                    {tr('orders.noInviterThisOrderEarnsNo')}
                  </div>
                ) : (
                  <DetailList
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
                  <div className="order-page-subtable" style={{ marginTop: 6, marginBottom: 18 }}>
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
                  </div>
                ) : data.invite_user_id ? (
                  <div className="order-page-subtable-empty" style={{ marginTop: 6, marginBottom: 18 }}>
                    {tr('commission.noCommissionPayoutsYet')}
                  </div>
                ) : null}
              </FormSection>

              {data.surplus_orders && data.surplus_orders.length > 0 && (
                <FormSection
                  title={tr('orders.ordersCreditedTowardThisPurchase')}
                  description={tr('orders.unusedValueHint')}
                >
                  <div className="order-page-subtable" style={{ marginBottom: 8 }}>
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
                  </div>
                </FormSection>
              )}
            </>
          ) : (
            !isFetching && <Empty description={tr('orders.orderNotFound')} />
          )}
        </div>
      </Spin>
    </Drawer>
  )
}
