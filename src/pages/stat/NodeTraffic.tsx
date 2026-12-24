import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Col, Row, Segmented, Space, Statistic, Table, Tooltip, message } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { getNodeTraffic, type TrafficResult, type TrafficRow, type TrafficView } from '@/api/nodeTraffic'
import TrafficFilters from './TrafficFilters'
import { availableViews, dateLabel, limits, nodeLabel, setView, usage, views } from './traffic'

const queryKey = (params: URLSearchParams) => ['node-traffic', params.toString()]
const counts = { overview: '有流量的节点', user_rank: '使用用户', node_rank: '使用节点', detail: '明细条数' }

function Bytes({ value }: { value: string }) {
  return <Tooltip title={value + ' B'}><span className="tabular-nums">{usage(value)}</span></Tooltip>
}

export default function NodeTraffic() {
  const [params, navigate] = useSearchParams()
  const client = useQueryClient()
  const lookup = useRef<AbortController | null>(null)
  const [resolving, setResolving] = useState(false)
  const [lookupError, setLookupError] = useState('')
  const urlError = params.has('email') || ['user_id', 'server_id'].some((key) =>
    params.has(key) && !/^[1-9]\d*$/.test(params.get(key)!)) || (params.has('server_id') && !params.get('server_type'))
  const query = useQuery({
    queryKey: queryKey(params),
    queryFn: ({ signal }) => getNodeTraffic(params, signal),
    enabled: !urlError,
  })

  useEffect(() => {
    setLookupError('')
    setResolving(false)
    return () => lookup.current?.abort()
  }, [params])

  function rejectDraft(reason: string) {
    lookup.current?.abort()
    setResolving(false)
    setLookupError(reason)
  }

  async function apply(next: URLSearchParams) {
    lookup.current?.abort()
    setLookupError('')
    setResolving(false)
    if (!next.has('email')) {
      if (next.toString() === params.toString() && !urlError) await query.refetch()
      else navigate(next)
      return
    }
    // 邮箱只提交给接口。成功后用解析出的 ID 保存历史，复用首次查询结果。
    const controller = new AbortController()
    lookup.current = controller
    setResolving(true)
    try {
      const result = await getNodeTraffic(next, controller.signal)
      if (controller.signal.aborted) return
      if (!result.meta.user) throw new Error('未找到用户')
      next.delete('email')
      next.set('user_id', String(result.meta.user.user_id))
      client.setQueryData(queryKey(next), result)
      navigate(next)
    } catch (error) {
      if (!controller.signal.aborted) setLookupError(error instanceof Error ? error.message : '邮箱查询失败')
    } finally {
      if (!controller.signal.aborted) setResolving(false)
    }
  }

  const error = urlError ? '请检查地址中的用户 ID、节点类型和节点 ID' : lookupError || query.error?.message
  const result = error || resolving ? undefined : query.data
  return (
    <Space orientation="vertical" size="medium" style={{ width: '100%', minWidth: 0 }}>
      <TrafficFilters key={params.toString()}
        params={params} result={query.data} onApply={apply} onInvalid={rejectDraft} loading={query.isFetching || resolving} />
      {error && <Alert type="error" showIcon title={error} description="请修正条件后重新查询。" />}
      {result && <TrafficTable result={result} params={params} apply={apply} loading={query.isFetching} />}
      {!result && !error && <Card loading />}
    </Space>
  )
}

function TrafficTable({ result, params, apply, loading }: {
  result: TrafficResult
  params: URLSearchParams
  apply: (next: URLSearchParams) => void
  loading: boolean
}) {
  const { meta, view, summary, total } = result
  const detail = view === 'detail'
  const overview = view === 'overview'
  const allowed = availableViews(!!meta.user, params.has('server_id'))

  function changeView(target: TrafficView, row?: TrafficRow) {
    const next = new URLSearchParams(params)
    if (row?.user_id) next.set('user_id', String(row.user_id))
    if (row?.server_id && row.server_type) {
      next.set('server_id', String(row.server_id))
      next.set('server_type', row.server_type)
    }
    if (Object.keys(limits).some((key) => next.has(key))) {
      for (const key of Object.keys(limits)) next.delete(key)
      message.info(target === 'detail' ? '已清除排行流量范围，展示组成该合计的明细' : '已清除上一视图的流量范围')
    }
    setView(next, target)
    apply(next)
  }

  function backToOverview() {
    const next = new URLSearchParams()
    for (const key of ['range', 'start_at', 'end_at']) {
      if (params.has(key)) next.set(key, params.get(key)!)
    }
    apply(next)
  }

  function sort(key: string) {
    return {
      sorter: true,
      sortOrder: meta.sort === key ? (meta.direction === 'asc' ? 'ascend' as const : 'descend' as const) : null,
    }
  }

  const columns: ColumnsType<TrafficRow> = []
  if (detail) {
    columns.push({ title: '日期', dataIndex: 'record_at', width: 132, ...sort('record_at'),
      render: (value: number) => dateLabel(value, meta.timezone) })
  } else {
    columns.push({ title: '排名', dataIndex: 'rank', width: 68 })
  }
  if (view !== 'node_rank' && !overview) {
    columns.push({ title: '用户', dataIndex: 'user_id', width: 218, ellipsis: true,
      render: (_, row) => <span>#{row.user_id} · {row.email || '已删除用户'}</span> })
  }
  if (view !== 'user_rank') {
    columns.push({ title: '上报节点', key: 'node', width: 250, ellipsis: true,
      render: (_, row) => nodeLabel(row) })
  }
  for (const [key, title] of [['u', '上行'], ['d', '下行'], ['actual_total', '实际合计']] as const) {
    columns.push({ title, dataIndex: key, width: 138, align: 'right',
      ...(!detail || key === 'actual_total' ? sort(key) : {}),
      render: (value: string) => <Bytes value={value} /> })
  }
  if (detail) columns.push({ title: '倍率', dataIndex: 'server_rate', width: 92, align: 'right', render: (v) => v + '×' })
  if (overview) {
    columns.push({ title: '流量占比', dataIndex: 'share_percent', width: 110, align: 'right', render: (v) => v + '%' })
  } else {
    columns.push({ title: '计费合计', dataIndex: 'billed_total', width: 138, align: 'right',
      ...sort('billed_total'), render: (value: string) => <Bytes value={value} /> })
  }
  if (!detail) columns.push({ title: '操作', key: 'action', width: 104, fixed: 'right',
    render: (_, row) => <Button type="link" size="small" onClick={() => changeView(overview ? 'user_rank' : 'detail', row)}>
      {overview ? '查看用户' : '查看明细'}
    </Button> })

  return (
    <Card size="small">
      <Row gutter={[16, 16]} style={{ padding: '8px 4px 20px' }}>
        <Col xs={12} lg={overview ? 6 : 4}><Statistic title={counts[view]} value={total} /></Col>
        {([['u', '实际上行'], ['d', '实际下行'], ['actual_total', '实际合计'], ['billed_total', '计费合计']] as const)
          .map(([key, title]) => summary[key] !== null && (
            <Col xs={12} lg={overview ? 6 : 5} key={key}>
              <Statistic title={title} value={summary[key]!} formatter={() => <Bytes value={summary[key]!} />} />
            </Col>
          ))}
      </Row>
      <Space wrap style={{ marginBottom: 16 }}>
        {allowed.length > 1 ? <Segmented<TrafficView> value={view}
          options={allowed.map((value) => ({ value, label: views[value] }))}
          onChange={(v) => changeView(v)} /> : <strong>{views[view]}</strong>}
        <span>{dateLabel(meta.start_at, meta.timezone)} 至 {dateLabel(meta.end_at - 1, meta.timezone)} · {meta.timezone}</span>
        {!overview && <Button type="link" onClick={backToOverview}>返回节点概览</Button>}
      </Space>
      <Table<TrafficRow>
        rowKey={(r) => r.id ?? String(r.rank)} dataSource={result.data} columns={columns}
        loading={loading} size="medium" scroll={{ x: 'max-content' }}
        locale={{ emptyText: overview ? '所选日期内暂无节点流量' : '暂无符合条件的流量记录' }}
        pagination={{ current: meta.current, pageSize: meta.pageSize, total, showSizeChanger: true,
          pageSizeOptions: [10, 20, 50, 100], showTotal: (count) => '共 ' + count + ' 条' }}
        onChange={(pagination, _, sorter, extra) => {
          const next = new URLSearchParams(params)
          next.set('current', String(extra.action === 'sort' ? 1 : pagination.current ?? 1))
          next.set('pageSize', String(pagination.pageSize ?? 20))
          if (extra.action === 'sort' && !Array.isArray(sorter)) {
            if (sorter.order) {
              next.set('sort', String(sorter.field))
              next.set('direction', sorter.order === 'ascend' ? 'asc' : 'desc')
            } else {
              next.delete('sort')
              next.delete('direction')
            }
          }
          apply(next)
        }} />
    </Card>
  )
}
