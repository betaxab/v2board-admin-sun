import { currentLanguage, localized, tr } from '@/i18n'
import { useState, type ReactNode, type RefObject } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ProTable, type ActionType, type ProTableProps, type ProColumns } from '@ant-design/pro-components/table'
import { Alert, Button, Flex, Typography } from 'antd'
import { ReloadOutlined } from '@ant-design/icons'
import { ADMIN_ENDPOINTS } from '@/api/endpoints'
import { proTableRequest } from '@/api/request'
import {
  getCommissionStatus,
  ORDER_FILTER_CONDITIONS,
  getOrderStatus,
  type AdminOrder,
  type OrderFilter,
  type OrderFilterKey,
  type OrderListQuery,
} from '@/api/order'
import FilterBar, { type FilterFieldConfig, type FilterItem } from '@/components/FilterBar'
import './OrderPage.css'

const getFilterFields = localized((): readonly FilterFieldConfig<OrderFilterKey>[] => [
  { key: 'trade_no', label: tr('commission.orderNumber'), input: 'text' },
  {
    key: 'status',
    label: tr('commission.orderStatus'),
    input: 'select',
    options: Object.entries(getOrderStatus()).map(([v, l]) => ({
      value: v,
      label: l,
    })),
  },
  { key: 'user_id', label: tr('common.userId'), input: 'number' },
  { key: 'invite_user_id', label: tr('orders.inviterId'), input: 'number' },
  { key: 'callback_no', label: tr('orders.paymentReference'), input: 'text' },
])

const getCommissionFields = localized((): readonly FilterFieldConfig<OrderFilterKey>[] => [
  {
    key: 'commission_status',
    label: tr('commission.commissionStatus'),
    input: 'select',
    options: Object.entries(getCommissionStatus()).map(([v, l]) => ({
      value: v,
      label: l,
    })),
  },
  { key: 'invite_user_id', label: tr('orders.inviterId'), input: 'number' },
  { key: 'user_id', label: tr('orders.inviteeId'), input: 'number' },
  { key: 'trade_no', label: tr('commission.orderNumber'), input: 'text' },
  { key: 'commission_balance', label: tr('commission.commissionAmount'), input: 'number', unit: tr('orders.cents'), placeholder: tr('orders.amountCents') },
])

export const getTradeNoColumn = localized((): ProColumns<AdminOrder> => ({
  title: tr('commission.orderNumber'),
  dataIndex: 'trade_no',
  width: 'clamp(224px, 14vw, 260px)',
  render: (_, row) => (
    <Typography.Text
      className="mono order-page-trade-no"
      copyable={{ text: row.trade_no, tooltips: [tr('orders.copyOrderNumber'), tr('common.copied')] }}
    >
      <span title={row.trade_no}>{row.trade_no}</span>
    </Typography.Text>
  ),
}))

interface UserIdentityProps {
  id: number
  email?: string | null
  wrap?: boolean
}

export function UserIdentity({ id, email, wrap = false }: UserIdentityProps) {
  const userId = (
    <Typography.Text
      className="order-page-user tabular-nums"
      copyable={{ text: String(id), tooltips: [tr('orders.copyUserId'), tr('common.copied')] }}
    >
      #{id}
    </Typography.Text>
  )

  // 列表保持单行省略，详情里完整显示邮箱。
  return wrap ? (
    <Flex vertical>
      <Typography.Text>{email || '-'}</Typography.Text>
      {userId}
    </Flex>
  ) : (
    <div className="order-page-stack">
      <span title={email || undefined}>{email || '-'}</span>
      {userId}
    </div>
  )
}

interface Props {
  tableRef: RefObject<ActionType | null>
  commission?: boolean
  columns: ProColumns<AdminOrder>[]
  columnsState?: ProTableProps<AdminOrder, OrderListQuery>['columnsState']
  toolbar?: ReactNode
}

export default function OrderTable({ tableRef, commission, columns, columnsState, toolbar }: Props) {
  const [params, setParams] = useSearchParams()
  const [manualFilters, setManualFilters] = useState<OrderFilter[]>([])
  // 用户管理和仪表盘的入口都要在首次查询时应用筛选，刷新后仍保留。
  const filterKey = commission ? 'commission_status' : 'user_id'
  const value = params.get(filterKey)
  const linkedFilter: OrderFilter | null = value ? { key: filterKey, condition: '=', value } : null
  const filters = linkedFilter ? [linkedFilter, ...manualFilters] : manualFilters

  const validValue = commission ? /^[0-3]$/ : /^[1-9]\d*$/
  if (value !== null && (!validValue.test(value) || params.getAll(filterKey).length !== 1)) {
    return <Alert type="error" showIcon title={commission ? tr('orders.reviewCommissionHint') : tr('orders.checkUserHint')} />
  }

  function updateFilters(next: FilterItem<OrderFilterKey>[], search = false) {
    // 手选状态替换仪表盘传入的状态，避免同时要求两种佣金状态。
    let nextValue: string | null = null
    const manual: OrderFilter[] = []
    for (const item of next) {
      if (item === linkedFilter || (commission && item.key === 'commission_status' && item.condition === '=')) {
        nextValue = String(item.value)
      } else {
        manual.push(item as OrderFilter)
      }
    }
    setManualFilters(manual)
    // 地址参数变化时 ProTable 会自动回到第一页并查询。
    if (nextValue !== value) {
      const query = new URLSearchParams(params)
      if (nextValue === null) query.delete(filterKey)
      else query.set(filterKey, nextValue)
      setParams(query, { replace: true })
    } else if (search) {
      tableRef.current?.reload(true)
    }
  }

  return (
    <>
      <FilterBar<OrderFilterKey>
        fields={commission ? getCommissionFields() : getFilterFields()}
        conditions={ORDER_FILTER_CONDITIONS}
        value={filters}
        includeDraftOnSearch={commission}
        onChange={updateFilters}
        onSearch={(next) => updateFilters(next, true)}
      />

      <ProTable<AdminOrder>
        actionRef={tableRef}
        params={{ [filterKey]: value }}
        rowKey="id"
        columns={columns}
        columnsState={columnsState}
        request={({ current, pageSize }) =>
          proTableRequest<AdminOrder>(ADMIN_ENDPOINTS.order.fetch, {
            current,
            pageSize,
            filter: filters.length > 0 ? filters : undefined,
            is_commission: commission ? 1 : undefined,
          })
        }
        pagination={{
          defaultPageSize: 20,
          pageSizeOptions: [10, 20, 50, 100],
          showSizeChanger: true,
          showTotal: (t) => commission ? tr('orders.recordCount', { total: t }) : tr('orders.orderCount', { total: t }),
        }}
        search={false}
        options={{ density: false, fullScreen: true, setting: true, reload: false }}
        tableLayout="fixed"
        scroll={{ x: currentLanguage() === 'en' ? (commission ? 1380 : 1250) : 1140 }}
        headerTitle={commission ? tr('navigation.commissions') : tr('orders.orderList')}
        toolBarRender={() => [
          <Button key="reload" icon={<ReloadOutlined />} onClick={() => tableRef.current?.reload()}>
            {tr('common.refresh')}
          </Button>,
          toolbar,
        ]}
      />
    </>
  )
}
