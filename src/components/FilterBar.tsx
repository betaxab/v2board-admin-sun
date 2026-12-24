import { tr } from '@/i18n'
import { filterContains } from '@/api/conditions'
import { useState } from 'react'
import { Button, Input, InputNumber, Select, Space, Tag, Typography } from 'antd'
import { ClearOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons'
import './FilterBar.css'

/**
 * 通用过滤条。
 *
 * 后端多个列表接口共用同一套过滤模型：`filter[n][key|condition|value]` 三元组，
 * key 有白名单、condition 是 `> < = >= <= != 模糊` 之一（'模糊' 后端转成
 * LIKE %value%）。ProTable 自带的搜索表单表达不了「同一个键配不同比较符」，
 * 所以统一用这个组件。
 *
 * 每个页面只需给出自己的字段配置（键的白名单来自对应的 *Fetch.php）。
 */

export type FilterInputType = 'text' | 'number' | 'select'

export interface FilterFieldConfig<K extends string> {
  key: K
  label: string
  input: FilterInputType
  multiple?: boolean
  /** input === 'select' 时的选项 */
  options?: { value: string | number; label: string }[]
  /** 值的单位后缀，仅用于已添加条件的标签展示（例如 GB） */
  unit?: string
  /** 输入框占位符 */
  placeholder?: string
}

export interface FilterItem<K extends string> {
  key: K
  condition: string
  value: string | number | string[]
}

interface Props<K extends string> {
  fields: readonly FilterFieldConfig<K>[]
  conditions: readonly string[]
  value: FilterItem<K>[]
  onChange: (filters: FilterItem<K>[]) => void
  onSearch: (filters: FilterItem<K>[]) => void
  /** 查询时一并提交尚未点击「添加」的条件。 */
  includeDraftOnSearch?: boolean
  /** 显示在查询按钮旁的附加内容 */
  extra?: React.ReactNode
}

export default function FilterBar<K extends string>({
  fields,
  conditions,
  value,
  onChange,
  onSearch,
  includeDraftOnSearch,
  extra,
}: Props<K>) {
  const first = fields[0]
  const [draftKey, setDraftKey] = useState<K>(first!.key)
  const [draftCondition, setDraftCondition] = useState<string>(
    first!.input === 'text' ? filterContains : '=',
  )
  const [draftValue, setDraftValue] = useState<string | string[]>('')

  const field = fields.find((f) => f.key === draftKey) ?? first!

  const empty = draftValue.length === 0

  function withDraft() {
    if (empty) return value
    setDraftValue('')
    return [...value, { key: draftKey, condition: draftCondition, value: draftValue }]
  }

  function addFilter() {
    if (!empty) onChange(withDraft())
  }

  function renderValueInput() {
    if (field.input === 'select') {
      return (
        <Select
          className="filter-bar-value"
          mode={field.multiple ? 'multiple' : undefined}
          showSearch={{ optionFilterProp: 'label' }}
          maxTagCount="responsive"
          value={empty ? undefined : draftValue}
          onChange={setDraftValue}
          placeholder={field.placeholder ?? tr('common.select')}
          options={(field.options ?? []).map((o) => ({
            value: String(o.value),
            label: o.label,
          }))}
        />
      )
    }
    if (field.input === 'number') {
      return (
        <InputNumber
          className="filter-bar-value"
          value={draftValue === '' ? null : Number(draftValue)}
          onChange={(v) => setDraftValue(v === null ? '' : String(v))}
          placeholder={field.placeholder ?? tr('common.value')}
          onPressEnter={addFilter}
        />
      )
    }
    return (
      <Input
        className="filter-bar-value"
        value={String(draftValue)}
        onChange={(e) => setDraftValue(e.target.value)}
        placeholder={field.placeholder ?? tr('common.enterAValueAndPressEnter')}
        onPressEnter={addFilter}
        allowClear
      />
    )
  }

  return (
    <div className="filter-bar">
      <div className="filter-bar-row">
        <Space.Compact className="filter-bar-builder">
          <Select<K>
            className="filter-bar-key"
            value={draftKey}
            onChange={(k) => {
              setDraftKey(k)
              setDraftValue('')
              const next = fields.find((f) => f.key === k)
              setDraftCondition(next?.input === 'text' ? filterContains : '=')
            }}
            options={fields.map((f) => ({ value: f.key, label: f.label }))}
            popupMatchSelectWidth={false}
          />
          <Select
            className="filter-bar-cond"
            value={draftCondition}
            onChange={setDraftCondition}
            options={(field.multiple ? ["=", "!="] : conditions).map((c) => ({ value: c, label: c === filterContains ? tr('filters.contains') : c }))}
            popupMatchSelectWidth={false}
          />
          {renderValueInput()}
          <Button icon={<PlusOutlined />} onClick={addFilter} disabled={empty}>
            {tr('common.add')}
          </Button>
        </Space.Compact>

        <div className="filter-bar-actions">
          {extra}
          {value.length > 0 && (
            <Button
              icon={<ClearOutlined />}
              onClick={() => {
                setDraftValue('')
                onSearch([])
              }}
            >
              {tr('common.clear')}
            </Button>
          )}
          <Button
            type="primary"
            icon={<SearchOutlined />}
            onClick={() => onSearch(includeDraftOnSearch ? withDraft() : value)}
          >
            {tr('common.search')}
          </Button>
        </div>
      </div>

      {value.length > 0 && (
        <div className="filter-bar-tags">
          <span className="filter-bar-tags-label">{tr('common.filters')}</span>
          {value.map((f, i) => {
            const meta = fields.find((x) => x.key === f.key)
            const shown = (Array.isArray(f.value) ? f.value : [f.value])
              .map((v) => meta?.options?.find((o) => String(o.value) === String(v))?.label ?? v)
              .join(tr('common.listSeparator'))
            return (
              <Tag
                key={`${f.key}-${f.condition}-${f.value}-${i}`}
                closable
                variant="filled"
                color="processing"
                className="filter-bar-tag"
                onClose={() => onChange(value.filter((_, idx) => idx !== i))}
              >
                <span className="filter-bar-tag-key">{meta?.label ?? f.key}</span>
                <span className="filter-bar-tag-cond">{f.condition === filterContains ? tr('filters.contains') : f.condition}</span>
                <span className="filter-bar-tag-val">
                  {shown}
                  {meta?.unit ? ` ${meta.unit}` : ''}
                </span>
              </Tag>
            )
          })}
          <Typography.Text type="secondary" className="filter-bar-hint">
            {tr('common.clickSearchToApplyChanges')}
          </Typography.Text>
        </div>
      )}
    </div>
  )
}
