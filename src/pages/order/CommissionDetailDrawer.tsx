import { currentLanguage, tr } from '@/i18n'
import { Alert, Button, Divider, Drawer, Empty, Flex, Grid, Table, Typography } from 'antd'
import { useQuery } from '@tanstack/react-query'
import { getOrderDetail, type AdminOrder, type CommissionLogEntry, type OrderDetail } from '@/api/order'
import { formatMoney, formatTime } from '@/lib/format'
import { CommissionStatusTag, DetailList, OrderStatusTag, OrderSummary } from './OrderDetailDrawer'
import { UserIdentity } from './OrderTable'

function percentage(amount: number, base: number) {
  if (base <= 0) return '-'
  return ((amount / base) * 100).toLocaleString(currentLanguage(), { maximumFractionDigits: 2 }) + '%'
}

function Payouts({ detail, inviterEmail }: { detail: OrderDetail; inviterEmail?: string | null }) {
  const { md } = Grid.useBreakpoint()
  const logs = detail.commission_log ?? []
  const lastPaidAt = Math.max(0, ...logs.map((log) => log.created_at))
  const actual = detail.actual_commission_balance
  return (
    <Flex vertical gap="medium">
      <DetailList
        title={tr('commission.payoutDetails')}
        items={[
          {
            key: 'inviter',
            label: tr('commission.inviter'),
            children: detail.invite_user_id
              ? <UserIdentity wrap id={detail.invite_user_id} email={inviterEmail} />
              : '-',
          },
          {
            key: 'buyer',
            label: tr('commission.invitee'),
            children: <UserIdentity wrap id={detail.user_id} email={detail.user_email} />,
          },
          {
            key: 'actual',
            label: tr('commission.paidCommission'),
            children: <strong className="tabular-nums">{actual == null ? '-' : formatMoney(actual)}</strong>,
          },
          { key: 'paid', label: tr('commission.paidAt'), children: formatTime(lastPaidAt) },
        ]}
      />
      {!logs.length ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={detail.commission_status === 2
            ? tr('commission.commissionMarkedAsPaidButNo')
            : tr('commission.noCommissionPayoutsYet')}
        />
      ) : !md ? (
        logs.map((log) => (
          <div key={log.id}>
            <Divider />
            <DetailList
              items={[
                {
                  key: 'recipient',
                  label: tr('commission.recipient'),
                  children: <UserIdentity wrap id={log.invite_user_id} email={log.invite_user_email} />,
                },
                { key: 'amount', label: tr('commission.paidCommission'), children: formatMoney(log.get_amount) },
                { key: 'share', label: tr('commission.share'), children: percentage(log.get_amount, detail.commission_balance) },
                { key: 'time', label: tr('commission.paidAt'), children: formatTime(log.created_at) },
              ]}
            />
          </div>
        ))
      ) : (
        <Table<CommissionLogEntry>
          rowKey="id"
          size="small"
          dataSource={logs}
          pagination={false}
          tableLayout="fixed"
          scroll={{ x: 556 }}
          columns={[
            {
              title: tr('commission.recipient'),
              dataIndex: 'invite_user_id',
              render: (_, log) => <UserIdentity wrap id={log.invite_user_id} email={log.invite_user_email} />,
            },
            {
              title: tr('commission.share'),
              width: 100,
              align: 'right',
              render: (_, log) => percentage(log.get_amount, detail.commission_balance),
            },
            {
              title: tr('commission.paidCommission'),
              dataIndex: 'get_amount',
              width: 104,
              align: 'right',
              render: (amount: number) => formatMoney(amount),
            },
            {
              title: tr('commission.paidAt'),
              dataIndex: 'created_at',
              width: 154,
              render: (at: number) => <span className="order-page-times tabular-nums">{formatTime(at)}</span>,
            },
          ]}
        />
      )}
    </Flex>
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
      title={tr('commission.commissionPayoutDetails')}
      open={!!order}
      onClose={onClose}
      size={720}
      loading={isFetching}
      destroyOnHidden
    >
      {isError ? (
        <Alert
          type="error"
          showIcon
          title={tr('commission.failedToLoadCommissionPayoutDetails')}
          action={<Button size="small" onClick={() => refetch()}>{tr('common.retry')}</Button>}
        />
      ) : data && order && (
        <Flex vertical gap="large">
          <OrderSummary
            tradeNo={data.trade_no}
            amountTitle={tr('commission.commissionAmount')}
            amount={data.commission_balance}
          >
            <CommissionStatusTag status={data.commission_status} />
            <Typography.Text type="secondary">{tr('tickets.createdOn')} {formatTime(data.created_at)}</Typography.Text>
          </OrderSummary>

          <div>
            <Payouts
              detail={data}
              inviterEmail={data.invite_user_id === order.invite_user_id ? order.invite_user_email : null}
            />
            <Divider />
            <Flex vertical gap="medium">
              <DetailList
                title={tr('commission.commissionCalculation')}
                items={[
                  { key: 'amount', label: tr('commission.orderAmount'), children: formatMoney(data.total_amount) },
                  { key: 'commission', label: tr('commission.commissionAmount'), children: formatMoney(data.commission_balance) },
                  { key: 'rate', label: tr('commission.commissionRate'), children: percentage(data.commission_balance, data.total_amount) },
                  { key: 'actual', label: tr('commission.payoutRatio'), children: data.actual_commission_balance == null
                    ? '-' : percentage(data.actual_commission_balance, data.commission_balance) },
                  { key: 'status', label: tr('commission.orderStatus'), children: <OrderStatusTag status={data.status} /> },
                  { key: 'paid', label: tr('commission.paidOn'), children: formatTime(data.paid_at) },
                ]}
              />
              <Typography.Text type="secondary">
                {tr('commission.inferredRateHint')}
              </Typography.Text>
            </Flex>
          </div>
        </Flex>
      )}
    </Drawer>
  )
}
