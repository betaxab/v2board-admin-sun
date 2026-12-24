import { Alert, Button, Drawer, Grid, Spin, Table, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { getOrderDetail, type AdminOrder, type CommissionLogEntry, type OrderDetail } from '@/api/order'
import FormSection from '@/components/FormSection'
import { formatMoney, formatTime } from '@/lib/format'
import { CommissionStatusTag, DetailList, OrderStatusTag } from './OrderDetailDrawer'
import { UserIdentity } from './OrderTable'

function percentage(amount: number, base: number) {
  if (base <= 0) return '-'
  return ((amount / base) * 100).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + '%'
}

function Payouts({ detail, inviterEmail }: { detail: OrderDetail; inviterEmail?: string | null }) {
  const { md } = Grid.useBreakpoint()
  const logs = detail.commission_log ?? []
  const lastPaidAt = Math.max(0, ...logs.map((log) => log.created_at))
  const actual = detail.actual_commission_balance
  return (
    <>
      <DetailList
        items={[
          {
            key: 'inviter',
            label: '邀请人',
            children: detail.invite_user_id
              ? <UserIdentity id={detail.invite_user_id} email={inviterEmail} />
              : '-',
          },
          {
            key: 'buyer',
            label: '被邀请人',
            children: <UserIdentity id={detail.user_id} email={detail.user_email} />,
          },
          {
            key: 'actual',
            label: '实发佣金',
            children: <strong className="tabular-nums">{actual == null ? '-' : formatMoney(actual)}</strong>,
          },
          { key: 'paid', label: '发放时间', children: formatTime(lastPaidAt) },
        ]}
      />
      {!logs.length ? (
        <div className="order-page-subtable-empty">
          {detail.commission_status === 2 ? '佣金已标记为已发放，未找到发放日志。' : '暂无佣金发放记录'}
        </div>
      ) : !md ? (
        logs.map((log) => (
          <div key={log.id} className="commission-recipient">
            <DetailList
              items={[
                {
                  key: 'recipient',
                  label: '受益人',
                  children: <UserIdentity id={log.invite_user_id} email={log.invite_user_email} />,
                },
                { key: 'amount', label: '实发佣金', children: formatMoney(log.get_amount) },
                { key: 'share', label: '分佣占比', children: percentage(log.get_amount, detail.commission_balance) },
                { key: 'time', label: '发放时间', children: formatTime(log.created_at) },
              ]}
            />
          </div>
        ))
      ) : (
        <div className="order-page-subtable">
          <Table<CommissionLogEntry>
            rowKey="id"
            size="small"
            dataSource={logs}
            pagination={false}
            tableLayout="fixed"
            scroll={{ x: 556 }}
            columns={[
              {
                title: '受益人',
                dataIndex: 'invite_user_id',
                render: (_, log) => <UserIdentity id={log.invite_user_id} email={log.invite_user_email} />,
              },
              {
                title: '分佣占比',
                width: 100,
                align: 'right',
                render: (_, log) => percentage(log.get_amount, detail.commission_balance),
              },
              {
                title: '实发佣金',
                dataIndex: 'get_amount',
                width: 104,
                align: 'right',
                render: (amount: number) => formatMoney(amount),
              },
              {
                title: '发放时间',
                dataIndex: 'created_at',
                width: 154,
                render: (at: number) => <span className="order-page-times tabular-nums">{formatTime(at)}</span>,
              },
            ]}
          />
        </div>
      )}
    </>
  )
}

interface Props {
  order: AdminOrder | null
  onClose: () => void
}

export default function CommissionDetailDrawer({ order, onClose }: Props) {
  const id = order?.id
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['order-detail', id],
    queryFn: () => getOrderDetail(id!),
    enabled: id != null,
    staleTime: 0,
  })

  return (
    <Drawer
      title="佣金发放明细"
      open={!!order}
      onClose={onClose}
      width={720}
      rootClassName="order-page-drawer commission-drawer"
      destroyOnHidden
    >
      <Spin spinning={isFetching}>
        <div className="order-page-detail-body">
          {isError ? (
            <Alert
              type="error"
              showIcon
              message="佣金发放明细加载失败"
              action={<Button size="small" onClick={() => refetch()}>重试</Button>}
            />
          ) : data && order && (
            <>
              <div className="order-page-hero">
                <div className="order-page-hero-main">
                  <span className="order-page-hero-label">订单号</span>
                  <Typography.Text className="order-page-hero-no mono" copyable>
                    {data.trade_no}
                  </Typography.Text>
                  <div className="order-page-hero-meta">
                    <CommissionStatusTag status={data.commission_status} />
                    <span>创建于 {formatTime(data.created_at)}</span>
                  </div>
                </div>
                <div className="order-page-hero-amount">
                  <span className="order-page-hero-label">佣金金额</span>
                  <span className="order-page-hero-value">{formatMoney(data.commission_balance)}</span>
                </div>
              </div>
              <FormSection title="发放明细" first>
                <Payouts
                  detail={data}
                  inviterEmail={data.invite_user_id === order.invite_user_id ? order.invite_user_email : null}
                />
              </FormSection>

              <FormSection title="佣金计算">
                <DetailList
                  items={[
                    { key: 'amount', label: '订单金额', children: formatMoney(data.total_amount) },
                    { key: 'commission', label: '佣金金额', children: formatMoney(data.commission_balance) },
                    { key: 'rate', label: '佣金比例', children: percentage(data.commission_balance, data.total_amount) },
                    { key: 'actual', label: '实发占比', children: data.actual_commission_balance == null
                      ? '-' : percentage(data.actual_commission_balance, data.commission_balance) },
                    { key: 'status', label: '订单状态', children: <OrderStatusTag status={data.status} /> },
                    { key: 'paid', label: '支付时间', children: formatTime(data.paid_at) },
                  ]}
                />
                <Typography.Text type="secondary">
                  佣金比例按佣金金额与订单金额反算，可能有取整误差。实发占比和分佣占比均以佣金金额为基数。
                </Typography.Text>
              </FormSection>
            </>
          )}
        </div>
      </Spin>
    </Drawer>
  )
}
