import { tr } from '@/i18n'
import { useEffect, useState } from 'react'
import './TrafficFilters.css'
import { Button, Card, DatePicker, Form, Input, Select, Space, Tag, message } from 'antd'
import { FilterOutlined, SearchOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import { SERVER_PROTOCOLS } from '@/api/endpoints'
import type { TrafficResult } from '@/api/nodeTraffic'
import { getAdvanced, availableViews, dateLabel, fields, hundredths, nodeLabel, setView, type AdvancedField } from './traffic'

type Draft = Partial<Record<AdvancedField, string>> & {
  user?: string
  type?: string
  node?: string
  range: string
  dates?: [Dayjs, Dayjs]
}

interface Props {
  params: URLSearchParams
  result?: TrafficResult
  onApply: (next: URLSearchParams) => void
  onInvalid: (reason: string) => void
  loading: boolean
}

export default function TrafficFilters({ params, result, onApply, onInvalid, loading }: Props) {
  const [form] = Form.useForm<Draft>()
  const [expanded, setExpanded] = useState(false)
  const meta = result?.meta
  const type = Form.useWatch('type', form)
  const node = Form.useWatch('node', form)
  const user = Form.useWatch('user', form)
  const range = Form.useWatch('range', form)
  const overview = !node && !user?.trim()
  const selected = params.get('server_id')
  const options = (result?.nodes ?? [])
    .filter((n) => !type || n.server_type === type)
    .map((n) => ({ value: n.server_type + ':' + n.server_id, label: nodeLabel(n), id: n.server_id }))
  const applied = fields.filter((key) => params.has(key))
  const initial: Draft = {
    ...Object.fromEntries(applied.map((key) => [key, params.get(key)])),
    user: params.get('user_id') ?? '',
    type: params.get('server_type') ?? undefined,
    node: selected ? params.get('server_type') + ':' + selected : undefined,
    range: params.get('range') ?? '30d',
  }

  useEffect(() => {
    if (meta?.range === 'custom' && !form.isFieldTouched('dates')) {
      form.setFieldValue('dates', [
        dayjs(dateLabel(meta.start_at, meta.timezone)),
        dayjs(dateLabel(meta.end_at - 1, meta.timezone)),
      ])
    }
  }, [form, meta])

  function submit(values: Draft) {
    const next = new URLSearchParams()
    const identity = values.user?.trim()
    if (identity) {
      if (/^[1-9]\d*$/.test(identity)) next.set('user_id', identity)
      else if (identity.includes('@')) next.set('email', identity)
      else return onInvalid(tr('traffic.enterAPositiveIntegerUserId'))
    }
    if (values.type) next.set('server_type', values.type)
    if (values.node) {
      const [protocol, id] = values.node.split(':')
      if (!protocol || !id || (values.type && values.type !== protocol)) return onInvalid(tr('traffic.selectTheNodeAgain'))
      next.set('server_type', protocol)
      next.set('server_id', id)
    }
    next.set('range', values.range)
    if (values.range === 'custom') {
      if (!values.dates || !meta) return onInvalid(tr('common.selectADateRange'))
      const [start, end] = values.dates
      if (end.diff(start, 'day') >= 30) return onInvalid(tr('traffic.selectUpTo30ConsecutiveDays'))
      const midnight = (date: Dayjs) => dayjs.tz(date.format('YYYY-MM-DD'), meta.timezone).unix()
      next.set('start_at', String(midnight(start)))
      next.set('end_at', String(midnight(end.add(1, 'day'))))
    }
    const allowed = availableViews(!!identity, !!values.node)
    const view = result && allowed.includes(result.view) ? result.view : allowed[0]!
    const changedView = result && result.view !== view
    let clearedLimits = false
    for (const key of fields) {
      if (changedView && key !== 'server_rate' && params.has(key)) {
        clearedLimits = true
        continue
      }
      const raw = values[key]?.trim()
      if (raw && (view !== 'overview' || key.startsWith('actual'))) {
        if (!/^\d{1,40}(\.\d{1,2})?$/.test(raw)) return onInvalid(tr('traffic.invalidNumber', { field: getAdvanced()[key] }))
        next.set(key, raw)
      }
    }
    if (Number(next.get('server_rate')) > 99999999.99) return onInvalid(tr('traffic.multiplierCannotExceed9999999999'))
    for (const prefix of ['actual', 'billed']) {
      const min = next.get(prefix + '_min_gib')
      const max = next.get(prefix + '_max_gib')
      if (min && max && hundredths(min) > hundredths(max)) return onInvalid(tr('traffic.invalidTrafficRange'))
    }
    for (const key of ['sort', 'direction', 'pageSize']) {
      if (params.has(key)) next.set(key, params.get(key)!)
    }
    if (result) next.set('view', result.view)
    if (clearedLimits) message.info(tr('traffic.viewChangedPreviousTrafficRangeCleared'))
    setView(next, view)
    onApply(next)
  }

  return (
    <Card size="small">
      <Form form={form} layout="vertical" initialValues={initial} onFinish={submit}
        onFinishFailed={() => onInvalid(tr('traffic.checkTheFilters'))}
        onValuesChange={(changed) => {
          if ('type' in changed && changed.type && node && !node.startsWith(changed.type + ':')) {
            form.setFieldValue('node', undefined)
          }
        }}>
        <div className="traffic-filters">
          <Form.Item name="range" label={tr('common.date')}>
            <Select options={[
              { value: '7d', label: tr('traffic.last7Days') }, { value: '30d', label: tr('traffic.last30Days') },
              { value: 'custom', label: tr('traffic.custom'), disabled: !meta },
            ]} />
          </Form.Item>
          {range === 'custom' && (
            <Form.Item className="traffic-dates" name="dates" label={meta?.timezone || tr('traffic.dateRange')} rules={[{ required: true, message: tr('common.selectADate') }]}>
              <DatePicker.RangePicker style={{ width: '100%' }} allowClear={false}
                disabledDate={(date) => !!meta && (date.format('YYYY-MM-DD') < dateLabel(meta.min_at, meta.timezone)
                  || date.format('YYYY-MM-DD') > dateLabel(meta.today_at, meta.timezone))} />
            </Form.Item>
          )}
          <Form.Item className="traffic-user" name="user" label={tr('common.user')}>
            <Input allowClear placeholder={tr('traffic.userIdOrFullEmail')} />
          </Form.Item>
          <Form.Item className="traffic-type" name="type" label={tr('traffic.nodeType')}>
            <Select allowClear placeholder={tr('traffic.allTypes')}
              options={SERVER_PROTOCOLS.map((value) => ({ value, label: value }))} />
          </Form.Item>
          <Form.Item className="traffic-node" name="node" label={tr('navigation.nodes')}>
            <Select
              allowClear
              placeholder={tr('traffic.nameTrafficDisplayNameOrId')}
              options={options}
              showSearch={{
                optionFilterProp: 'label',
                filterSort: (a, b, { searchValue }) => {
                  const id = searchValue?.trim().replace(/^#/, '')
                  return Number(String(b.id) === id) - Number(String(a.id) === id)
                },
              }}
            />
          </Form.Item>
          <Space wrap className="traffic-actions">
            <Button htmlType="submit" type="primary" icon={<SearchOutlined />} loading={loading}>{tr('common.search')}</Button>
            <Button onClick={() => { form.resetFields(); setExpanded(false); onApply(new URLSearchParams()) }}>{tr('common.reset')}</Button>
            <Button type="text" icon={<FilterOutlined />} onClick={() => setExpanded(!expanded)}>{tr('traffic.advancedFilters')}</Button>
          </Space>
        </div>
        <div hidden={!expanded}>
          <Space wrap>
            {fields.map((key) => (
              <Form.Item key={key} name={key} label={getAdvanced()[key]}
                hidden={overview && !key.startsWith('actual')}>
                <Input allowClear style={{ width: 146 }} inputMode="decimal"
                  suffix={key === 'server_rate' ? '×' : tr('units.GiB')} />
              </Form.Item>
            ))}
          </Space>
        </div>
        {(meta?.user || applied.length > 0) && <Space wrap style={{ marginTop: 10 }}>
          {meta?.user && <Tag closable onClose={() => { form.setFieldValue('user', ''); form.submit() }}>
            #{meta.user.user_id} {meta.user.email ?? tr('common.deletedUser')}
          </Tag>}
          {applied.map((key) => <Tag key={key} closable onClose={() => {
            const next = new URLSearchParams(params)
            next.delete(key)
            next.delete('current')
            onApply(next)
          }}>{getAdvanced()[key]} {params.get(key)} {key === 'server_rate' ? '×' : tr('units.GiB')}</Tag>)}
        </Space>}
      </Form>
    </Card>
  )
}
