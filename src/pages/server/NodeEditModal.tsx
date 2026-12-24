import { tr } from '@/i18n'
import { useEffect, useState, type ReactNode } from 'react'
import {
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Tag,
  Typography,
  message,
} from 'antd'
import { useQuery } from '@tanstack/react-query'
import {
  fetchServerGroups,
  fetchServerRoutes,
  saveNode,
  type ServerNode,
  type ServerProtocol,
} from '@/api/server'
import FormSection from '@/components/FormSection'
import SettingSwitch from '@/components/SettingSwitch'
import {
  getCommonFields,
  jsonFieldNames,
  PROTOCOL_COLORS,
  getProtocolFields,
  getProtocolGroups,
  getProtocolShortLabels,
  switchFieldNames,
  type ProtocolField,
} from './protocolSchema'
import './ServerPage.css'

interface Props {
  open: boolean
  protocol: ServerProtocol
  /** null = 新增 */
  node: ServerNode | null
  onClose: () => void
  onSaved: () => void
}

/**
 * 表单值。用 `any` 的索引签名是因为字段集由 schema 在运行时决定，
 * 无法静态枚举；antd 的 setFieldsValue 也不接受 `unknown` 索引签名。
 * 类型安全靠 protocolSchema.ts 里的字段定义与后端校验规则保证。
 */
type Values = Record<string, any>

/** JSON 字段：库里存字符串，表单里编辑字符串，提交时解析成对象 */
function stringifyJson(value: unknown): string {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

/** JSON / 多行文本：整行宽、放在分组最后 */
function isWide(field: ProtocolField): boolean {
  return field.type === 'json' || field.type === 'textarea'
}

const GROUP_MAIN = '__main'
const GROUP_ADVANCED = '__advanced'

interface Section {
  key: string
  title: ReactNode
  description?: ReactNode
  fields: ProtocolField[]
}

/**
 * 把协议字段按「小节」排版（纯展示，不影响提交的数据）：
 *   「XX 配置」（普通字段）→ schema 里声明的额外分组 → 「高级配置」（JSON / 多行文本）
 */
function buildSections(protocol: ServerProtocol, fields: ProtocolField[]): Section[] {
  const extra = getProtocolGroups()[protocol] ?? []
  const known = new Set(extra.map((g) => g.key))
  const buckets = new Map<string, ProtocolField[]>()
  for (const f of fields) {
    const key =
      f.group && known.has(f.group) ? f.group : isWide(f) ? GROUP_ADVANCED : GROUP_MAIN
    buckets.set(key, [...(buckets.get(key) ?? []), f])
  }
  const hasJson = (buckets.get(GROUP_ADVANCED) ?? []).some((f) => f.type === 'json')
  const sections: Section[] = [
    {
      key: GROUP_MAIN,
      title: tr('servers.settings', { protocol: getProtocolShortLabels()[protocol] }),
      description:
        protocol === 'v2node'
          ? tr('servers.combinedNodeHint')
          : undefined,
      fields: buckets.get(GROUP_MAIN) ?? [],
    },
    ...extra.map((g) => ({ ...g, fields: buckets.get(g.key) ?? [] })),
    {
      key: GROUP_ADVANCED,
      title: tr('servers.advancedSettings'),
      description: hasJson ? tr('servers.enterValidJsonOrLeaveBlank') : undefined,
      fields: buckets.get(GROUP_ADVANCED) ?? [],
    },
  ]
  return sections.filter((s) => s.fields.length > 0)
}

export default function NodeEditModal({
  open,
  protocol,
  node,
  onClose,
  onSaved,
}: Props) {
  const [form] = Form.useForm<Values>()
  const [submitting, setSubmitting] = useState(false)
  const isEdit = node !== null
  const nodeProtocol = Form.useWatch('protocol', form)
  const tls = Form.useWatch('tls', form)
  const supportsShadow = protocol === 'v2node' && nodeProtocol === 'shadowsocks'
  const shadow = supportsShadow && tls === 3

  const { data: groups } = useQuery({
    queryKey: ['server-groups'],
    queryFn: fetchServerGroups,
    enabled: open,
  })
  const { data: routes } = useQuery({
    queryKey: ['server-routes'],
    queryFn: fetchServerRoutes,
    enabled: open,
  })

  const specificFields = getProtocolFields()[protocol]
  const jsonFields = jsonFieldNames(protocol)
  const switchFields = switchFieldNames(protocol)
  const sections = buildSections(protocol, specificFields)

  useEffect(() => {
    if (!open) return
    if (node) {
      const values: Values = {
        name: node.name,
        rate: Number(node.rate),
        host: node.host,
        port: String(node.port),
        server_port: node.server_port,
        group_id: node.group_id ?? [],
        route_id: node.route_id ?? [],
        tags: node.tags ?? [],
        parent_id: node.parent_id,
      }
      for (const field of specificFields) {
        const raw = node[field.name]
        if (field.type === 'json') {
          values[field.name] = stringifyJson(raw)
        } else if (field.type === 'switch') {
          values[field.name] = raw === 1 || raw === true
        } else {
          values[field.name] = raw ?? undefined
        }
      }
      if (protocol === 'v2node') {
        const settings = (node.tls === 3 ? node.tls_settings ?? {} : {}) as Values
        if (node.tls === 3) {
          // 切回普通 TLS 时仅展示共用字段，密码始终留在专用控件。
          const common = { ...settings }
          for (const key of ['plugin', 'shadow_tls', 'shadow_tls_password', 'shadow_tls_version', 'wildcard_sni']) {
            delete common[key]
          }
          values.tls_settings = stringifyJson(common)
        }
        values.shadow = {
          shadow_tls: settings.shadow_tls,
          shadow_tls_version: Number(settings.shadow_tls_version ?? 2),
          shadow_tls_password: settings.shadow_tls_password,
          wildcard_sni: settings.wildcard_sni || 'off',
          fingerprint: settings.fingerprint,
        }
      }
      form.setFieldsValue(values)
    } else {
      form.resetFields()
      // 开关默认「关」：提交时本来就会把 undefined / false 都转成 0，数据不变；
      // 只是让必填的开关（如 vmess 的 tls）不碰也能通过校验，而不是报「请填写启用 TLS」
      form.setFieldsValue({
        rate: 1,
        ...(protocol === 'v2node' ? { shadow: { shadow_tls_version: 2, wildcard_sni: 'off' } } : {}),
        ...(protocol === 'hysteria' ? { version: 2 } : {}),
        group_id: [],
        route_id: [],
        tags: [],
        ...Object.fromEntries(switchFields.map((name) => [name, false])),
      })
    }
    // switchFields 由 protocol 决定（每次渲染都是新数组，不能放进依赖，否则会反复重置表单）
  }, [open, node, protocol, specificFields, form])

  async function handleOk() {
    let values: Values
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    // JSON 字段先在前端解析，语法错误当场报在表单上，
    // 而不是发出去等后端一个笼统的 500
    const payload: Values = { ...values }
    for (const name of jsonFields) {
      if (shadow && name === 'tls_settings' && node?.tls !== 3) continue
      const raw = payload[name]
      if (typeof raw === 'string' && raw.trim() !== '') {
        try {
          payload[name] = JSON.parse(raw)
        } catch {
          form.setFields([{ name, errors: [tr('common.invalidJson')] }])
          return
        }
      } else {
        payload[name] = null
      }
    }
    // 后端各协议的校验规则里布尔字段是 in:0,1，传 true/false 会 422
    for (const name of switchFields) {
      payload[name] = payload[name] ? 1 : 0
    }

    if (protocol === 'v2node') {
      payload.node_name = values.node_name?.trim() || null
      if (payload.tls === 3) {
        if (!supportsShadow || values.network === 'http' || values.obfs || values.obfs_password) {
          message.error(tr('servers.shadowTlsRequirements'))
          return
        }
        payload.tls_settings = {
          ...(node?.tls === 3 ? payload.tls_settings : {}),
          ...values.shadow,
          plugin: 'shadow-tls',
        }
      }
      delete payload.shadow
    }

    setSubmitting(true)
    try {
      await saveNode(protocol, {
        ...payload,
        ...(node ? { id: node.id } : {}),
      } as Parameters<typeof saveNode>[1])
      message.success(isEdit ? tr('servers.nodeSaved') : tr('servers.nodeCreated'))
      onSaved()
      onClose()
    } catch {
      // 拦截器已提示
    } finally {
      setSubmitting(false)
    }
  }

  function rulesFor(field: ProtocolField) {
    if (field.name === 'rate') {
      return [{ required: true, type: 'number' as const, min: 0, max: 99999999.99,
        message: tr('servers.multiplierRange') },
        { validator: async (_: unknown, value: number) => {
          if (value != null && Number(value.toFixed(2)) !== value) throw new Error(tr('servers.useUpToTwoDecimalPlaces'))
        } }]
    }
    if (field.name === 'node_name') {
      return [{ max: 255 }, { validator: async (_: unknown, value?: string) => {
        if (!node?.show && value?.trim() && value.trim() === form.getFieldValue('name')?.trim()) {
          throw new Error(tr('servers.aHiddenNodeSTrafficDisplay'))
        }
      } }]
    }
    return field.required
      ? [{ required: true, message: tr('servers.enter', { label: field.label }) }]
      : undefined
  }

  function renderControl(field: ProtocolField): ReactNode {
    switch (field.type) {
      case 'number':
        return (
          <InputNumber
            style={{ width: '100%' }}
            placeholder={field.placeholder}
            suffix={field.unit}
          />
        )
      case 'select':
        return (
          <Select
            style={{ width: '100%' }}
            allowClear={!field.required}
            placeholder={field.placeholder ?? tr('common.pleaseSelect')}
            options={field.name === 'tls' && supportsShadow
              ? [...(field.options ?? []), { value: 3, label: tr('terms.shadowTls') }] : field.options}
          />
        )
      case 'json':
        return (
          <Input.TextArea
            className="mono"
            autoSize={{ minRows: 3, maxRows: 10 }}
            spellCheck={false}
            placeholder={field.placeholder ?? '{ }'}
          />
        )
      case 'textarea':
        // 目前只有 padding_scheme 这类规则文本，等宽更好对照
        return (
          <Input.TextArea
            className="mono"
            spellCheck={false}
            autoSize={{ minRows: 3, maxRows: 10 }}
            placeholder={field.placeholder}
          />
        )
      default:
        return <Input placeholder={field.placeholder} />
    }
  }

  /** 普通字段 / JSON 字段：栅格里的一列，说明用标签旁的问号提示 */
  function renderField(field: ProtocolField) {
    const label =
      field.type === 'json' ? (
        <span className="server-page-json-label">
          {field.label}
          {/* 显示真实字段名：vmess 的 camelCase 和其它协议的 snake_case 一眼可辨 */}
          <code className="server-page-json-key">{field.name}</code>
        </span>
      ) : (
        field.label
      )
    return (
      <Col key={field.name} xs={24} md={field.span ?? (isWide(field) ? 24 : 12)}
        style={shadow && field.name === 'tls_settings' ? { display: 'none' } : undefined}>
        <Form.Item
          name={field.name}
          label={label}
          rules={rulesFor(field)}
          tooltip={
            field.help ? <span className="server-page-help">{field.help}</span> : undefined
          }
        >
          {renderControl(field)}
        </Form.Item>
      </Col>
    )
  }

  /** 开关字段：单独成行的 SettingSwitch 卡片，同一行等高；小节里只有一个开关时占满整行 */
  function renderSwitch(field: ProtocolField, alone: boolean) {
    return (
      <Col key={field.name} xs={24} md={alone ? 24 : (field.span ?? 12)}>
        <SettingSwitch
          name={field.name}
          title={field.label}
          description={field.help}
          rules={rulesFor(field)}
        />
      </Col>
    )
  }

  /** 一个小节：普通控件一个栅格 → 开关一行 → 宽字段 */
  function renderSectionBody(fields: ProtocolField[]) {
    const inputs = fields.filter((f) => f.type !== 'switch' && !isWide(f))
    const switches = fields.filter((f) => f.type === 'switch')
    const wide = fields.filter(isWide)
    return (
      <>
        {inputs.length > 0 && <Row gutter={16}>{inputs.map(renderField)}</Row>}
        {switches.length > 0 && (
          <Row gutter={16}>{switches.map((f) => renderSwitch(f, switches.length === 1))}</Row>
        )}
        {wide.length > 0 && <Row gutter={16}>{wide.map(renderField)}</Row>}
      </>
    )
  }

  return (
    <Modal
      open={open}
      title={
        <span className="server-page-modal-title">
          <span>{isEdit ? tr('servers.editNode') : tr('servers.addNode')}</span>
          <Tag variant="filled" color={PROTOCOL_COLORS[protocol]}>
            {getProtocolShortLabels()[protocol]}
          </Tag>
          {isEdit && (
            <Typography.Text type="secondary" className="server-page-modal-title-id">
              #{node!.id}
            </Typography.Text>
          )}
        </span>
      }
      onCancel={onClose}
      onOk={handleOk}
      okText={isEdit ? tr('common.save') : tr('common.create')}
      cancelText={tr('common.cancel')}
      confirmLoading={submitting}
      width={760}
      destroyOnHidden
      mask={{ closable: false }}
      styles={{ body: { maxHeight: 'calc(100vh - 240px)', overflowY: 'auto' } }}
    >
      <Form<Values> form={form} layout="vertical" preserve={false}
        onValuesChange={(changed) => {
          if (protocol === 'v2node' && 'protocol' in changed && changed.protocol !== 'shadowsocks' && tls === 3) {
            form.setFieldValue('tls', 0)
          }
        }}>
        <FormSection title={tr('servers.basicDetails')} first>
          <Row gutter={16}>{getCommonFields().map(renderField)}</Row>
        </FormSection>

        <FormSection
          title={tr('servers.accessAndRouting')}
          description={tr('servers.accessGroupsDetermineWhichPlansCan')}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="group_id"
                label={tr('common.accessGroup')}
                rules={[{ required: true, message: tr('servers.selectAtLeastOneAccessGroup') }]}
              >
                <Select
                  mode="multiple"
                  style={{ width: '100%' }}
                  maxTagCount="responsive"
                  placeholder={tr('servers.selectAccessGroups')}
                  showSearch={{ optionFilterProp: 'label' }}
                  loading={!groups}
                  // 选项还没回来时显示「#2」而不是裸数字「2」
                  labelRender={(p) => p.label ?? `#${p.value}`}
                  options={(groups ?? []).map((g) => ({
                    value: g.id,
                    label: `${g.name} (#${g.id})`,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="route_id" label={tr('servers.routingRules')}>
                <Select
                  mode="multiple"
                  allowClear
                  style={{ width: '100%' }}
                  maxTagCount="responsive"
                  placeholder={tr('servers.noRoutingRules')}
                  showSearch={{ optionFilterProp: 'label' }}
                  loading={!routes}
                  labelRender={(p) => p.label ?? `#${p.value}`}
                  options={(routes ?? []).map((r) => ({
                    value: r.id,
                    label: `${r.remarks} (#${r.id})`,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="tags" label={tr('content.tags')} tooltip={tr('servers.tagsHint')}>
                <Select
                  mode="tags"
                  style={{ width: '100%' }}
                  maxTagCount="responsive"
                  placeholder={tr('servers.pressEnterToAdd')}
                  tokenSeparators={[',']}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="parent_id"
                label={tr('servers.parentNodeId')}
                tooltip={tr('servers.setsThisNodeAsAChild')}
              >
                <InputNumber style={{ width: '100%' }} placeholder={tr('servers.noneIndependentNode')} />
              </Form.Item>
            </Col>
          </Row>
        </FormSection>

        {sections.map((s) => (
          <FormSection key={s.key} title={s.title} description={s.description}>
            {renderSectionBody(s.fields)}
            {protocol === 'v2node' && s.fields.some((field) => field.name === 'tls') && (
              <Row gutter={16} style={shadow ? undefined : { display: 'none' }}>
                <Col span={24}>
                  <Form.Item name={['shadow', 'shadow_tls']} label={tr('servers.shadowtlsMapping')}
                    rules={shadow ? [{ required: true, whitespace: true, message: tr('servers.enterAHandshakeTarget') }] : []}>
                    <Input placeholder={tr('terms.mappingExample')} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={['shadow', 'shadow_tls_version']} label={tr('servers.shadowtlsVersion')}>
                    <Select options={[2, 3].map((value) => ({ value, label: String(value) }))} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={['shadow', 'shadow_tls_password']} label={tr('servers.shadowtlsPassword')}>
                    <Input.Password placeholder={tr('coupons.leaveBlankToGenerate')} autoComplete="new-password" />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={['shadow', 'wildcard_sni']} label={tr('terms.wildcardSni')}>
                    <Select options={[
                      { value: 'off', label: tr('servers.wildcardOff') },
                      { value: 'authed', label: tr('servers.wildcardAuthed') },
                      { value: 'all', label: tr('servers.wildcardAll') },
                    ]} />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name={['shadow', 'fingerprint']} label={tr('servers.tlsFingerprint')}>
                    <Input placeholder={tr('terms.chrome')} />
                  </Form.Item>
                </Col>
              </Row>
            )}
          </FormSection>
        ))}
      </Form>
    </Modal>
  )
}
