import { serverText } from '@/i18n/server'
import { currentLanguage, localized, tr } from '@/i18n'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import {
  Alert,
  Button,
  Card,
  Col,
  Flex,
  Form,
  Grid,
  Input,
  InputNumber,
  Modal,
  Result,
  Row,
  Select,
  Space,
  Spin,
  Tabs,
  Tag,
  Tooltip,
  message,
  type ColProps,
} from 'antd'
import {
  ApiOutlined,
  CloseCircleFilled,
  CloudServerOutlined,
  CustomerServiceOutlined,
  ExclamationCircleFilled,
  GlobalOutlined,
  LaptopOutlined,
  MailOutlined,
  ReloadOutlined,
  SafetyCertificateOutlined,
  SaveOutlined,
  SendOutlined,
  SettingOutlined,
  ShareAltOutlined,
  SkinOutlined,
  SyncOutlined,
  WalletOutlined,
} from '@ant-design/icons'
import { useQueries, useQueryClient } from '@tanstack/react-query'
import FormSection from '@/components/FormSection'
import SettingSwitch from '@/components/SettingSwitch'
import { ApiError } from '@/api/client'
import {
  fetchConfig,
  fetchEmailTemplates,
  fetchThemeTemplates,
  saveConfig,
  type RiskStatus,
  setTelegramWebhook,
  testSendMail,
} from '@/api/config'
import { securePath } from '@/settings'
import {
  getConfigGroups,
  DECLARED_FIELDS,
  FIELD_GROUP,
  JSON_FIELDS,
  SWITCH_FIELDS,
  stripEmptyTiers,
  TAG_FIELDS,
  type ConfigField,
} from './configSchema'
import './ConfigPage.css'

type Values = Record<string, any>

const GROUP_ICONS: Record<string, ReactNode> = {
  site: <GlobalOutlined />,
  safe: <SafetyCertificateOutlined />,
  risk: <SafetyCertificateOutlined />,
  subscribe: <SyncOutlined />,
  invite: <ShareAltOutlined />,
  server: <CloudServerOutlined />,
  email: <MailOutlined />,
  telegram: <SendOutlined />,
  frontend: <SkinOutlined />,
  ticket: <CustomerServiceOutlined />,
  deposit: <WalletOutlined />,
  app: <LaptopOutlined />,
}

/**
 * 输入类字段的列宽：宽屏按 schema 的 span，窄屏折成整行。
 * 8 / 16 在 sm 以上就保持（「版本号 + 下载地址」、三个一排的小数值），12 到 md 才两两并排。
 */
function colProps(span = 24): ColProps {
  if (span >= 24) return { span: 24 }
  if (span === 12) return { xs: 24, md: 12 }
  return { xs: 24, sm: span }
}

/**
 * 同一排开关卡片的列数不按视口断点，而按分组卡片自己的宽度（ConfigPage.css 里的容器查询）：
 * 有侧边栏又有分组导航时（例如 1024 宽），内容列只剩 500 多 px，按视口算的两列会把说明挤成三四行。
 * 这里只标出这一排有几个开关，列数交给 CSS。
 */
function switchRunClass(count: number) {
  return `config-page-switches ${count === 1 ? 'is-1' : count === 3 ? 'is-3' : 'is-2'}`
}

interface Section {
  title?: string
  description?: string
  fields: ConfigField[]
}

/** 按 schema 里的 section 标记切小节；没有标记的分组就是一个无标题小节 */
function splitSections(fields: ConfigField[]): Section[] {
  const sections: Section[] = []
  for (const field of fields) {
    const last = sections[sections.length - 1]
    if (field.section || !last) {
      sections.push({ ...field.section, fields: [field] })
    } else {
      last.fields.push(field)
    }
  }
  return sections
}

/**
 * 把一个小节里的字段按「开关 / 其它」切成连续的几排，开关和输入框不混在同一个 Row 里。
 * 只切不重排：页面上的字段顺序与 schema 完全一致（firstInPageOrder 依赖这一点）。
 */
function splitRuns(fields: ConfigField[]): { switches: boolean; fields: ConfigField[] }[] {
  const runs: { switches: boolean; fields: ConfigField[] }[] = []
  for (const field of fields) {
    const switches = field.type === 'switch'
    const last = runs[runs.length - 1]
    if (last && last.switches === switches) last.fields.push(field)
    else runs.push({ switches, fields: [field] })
  }
  return runs
}

const getGroupSections = localized(() => new Map(getConfigGroups().map((g) => [g.key, splitSections(g.fields)])))

/** label 旁的小标记。都是 variant="filled" 的小号 Tag，不会把 label 撑高 */
function FieldLabel({ field }: { field: ConfigField }) {
  return (
    <span className="config-page-label">
      <span>{field.label}</span>
      {field.dangerous && (
        <Tag variant="filled" color="error" className="config-page-flag">
          {tr('settings.highImpact')}
        </Tag>
      )}
      {field.writeOnly && (
        <Tag variant="filled" color="warning" className="config-page-flag">
          {tr('settings.writeOnly')}
        </Tag>
      )}
      {field.readonly && (
        <Tag variant="filled" className="config-page-flag">
          {tr('settings.readOnly')}
        </Tag>
      )}
    </span>
  )
}

const getRiskLabels = localized(() => ({
  not_run: tr('settings.notRefreshedYet'), not_configured: tr('settings.noSubscriptionConfigured'), success: tr('settings.refreshSuccessful'),
  partial_failure: tr('settings.someRefreshesFailed'), total_failure: tr('settings.allRefreshesFailed'),
}))

function RefreshStatus({ title, status }: { title: string; status?: RiskStatus }) {
  if (!status) return null
  const failed = status.enabled && status.failed_count > 0
  return (
    <Alert
      className="config-page-group-alert"
      type={failed ? 'warning' : status.enabled && status.outcome === 'success' ? 'success' : 'info'}
      showIcon
      title={title + ' · ' + (status.enabled ? getRiskLabels()[status.outcome] : tr('tickets.closed'))}
      description={status.enabled && (
        <>
          {status.completed_at && new Date(status.completed_at * 1000).toLocaleString(currentLanguage()) + ' · '}
          {tr('settings.refreshSummary', {
            refreshed: status.refreshed_count,
            sources: status.source_count,
            failed: status.failed_count,
            retained: status.retained_count,
            valid: status.rule_count,
            invalid: status.invalid_line_count,
          })}
          {status.failed_sources.map(({ source, error }, i) => (
            <div key={i} style={{ overflowWrap: 'anywhere' }}>{source} · {serverText(error)}</div>
          ))}
        </>
      )}
    />
  )
}

export default function ConfigPage() {
  const qc = useQueryClient()
  const [form] = Form.useForm<Values>()
  const [saving, setSaving] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  /** 受控的标签页：校验失败时要切到出错字段所在的那一页 */
  const [activeTab, setActiveTab] = useState(getConfigGroups()[0]?.key ?? '')
  /**
   * 表单是否已经用 config/fetch 的结果回填过。
   * 没回填时表单里全是 undefined，以前的 buildPayload 会把所有开关写成 0、
   * 把 deposit_bounus 写成 []，后端 in:0,1 照单全收并落盘 —— 注册重新开放、
   * 人机/邮箱验证与密码错误锁定全部失效、关闭的提现被重新打开。
   */
  const [populated, setPopulated] = useState(false)
  /**
   * 未保存修改的提示（只用于展示，不参与提交 —— 提交永远取整个 store）。
   * baseline 是最近一次回填的值；值改回原样、或被清成 undefined（buildPayload 会跳过）都不算修改。
   */
  const baseline = useRef<Values>({})
  const [dirty, setDirty] = useState<ReadonlySet<string>>(() => new Set())
  const screens = Grid.useBreakpoint()
  const compact = screens.lg === false
  /** 手机宽度：「重新读取」只留图标，保存栏保持一行 */
  const narrow = screens.sm === false
  const [testingMail, setTestingMail] = useState(false)
  const [settingWebhook, setSettingWebhook] = useState(false)

  const [configQuery, emailTplQuery, themeTplQuery] = useQueries({
    queries: [
      { queryKey: ['config'], queryFn: fetchConfig },
      { queryKey: ['email-templates'], queryFn: fetchEmailTemplates },
      { queryKey: ['theme-templates'], queryFn: fetchThemeTemplates },
    ],
  })

  const config = configQuery.data

  /** 后端返回了但 schema 没声明的字段 —— 提示出来，避免静默遗漏 */
  const undeclared = useMemo(() => {
    if (!config) return []
    const all: string[] = []
    for (const group of Object.values(config)) {
      for (const key of Object.keys(group)) {
        if (key === 'ip_risk_refresh_status' || key === 'email_risk_refresh_status') continue
        if (!DECLARED_FIELDS.has(key)) all.push(key)
      }
    }
    return all
  }, [config])

  useEffect(() => {
    if (!config) return
    const flat: Values = {}
    for (const group of Object.values(config)) {
      for (const [key, value] of Object.entries(group)) {
        if (!DECLARED_FIELDS.has(key)) continue
        if (SWITCH_FIELDS.has(key)) {
          flat[key] = value === 1 || value === '1' || value === true
        } else if (TAG_FIELDS.has(key)) {
          flat[key] = Array.isArray(value) ? value : []
        } else if (JSON_FIELDS.has(key)) {
          // 线上常见的 [null]（原版后台的「不赠送」）剔除空项后就是空，回填成空文本域
          const cleaned = Array.isArray(value) ? stripEmptyTiers(value) : value
          flat[key] =
            cleaned === null || cleaned === undefined
              ? ''
              : typeof cleaned === 'string'
                ? cleaned
                : Array.isArray(cleaned) && cleaned.length === 0
                  ? ''
                  : JSON.stringify(cleaned, null, 2)
        } else {
          flat[key] = value ?? undefined
        }
      }
    }
    form.setFieldsValue(flat)
    baseline.current = flat
    // 回填覆盖到的字段恢复成线上值；fetch 不回显的字段（try_out_enable 等）不会被覆盖，改动仍在
    setDirty((prev) => new Set([...prev].filter((name) => !(name in flat))))
    setPopulated(true)
  }, [config, form])

  function trackDirty(changed: Values) {
    setDirty((prev) => {
      const next = new Set(prev)
      for (const [name, value] of Object.entries(changed)) {
        const same = JSON.stringify(value) === JSON.stringify(baseline.current[name])
        if (value === undefined || same) next.delete(name)
        else next.add(name)
      }
      return next
    })
  }

  const dirtyGroups = useMemo(
    () => new Set([...dirty].map((name) => FIELD_GROUP.get(name))),
    [dirty],
  )

  /** 有校验错误的分组，在导航上标红点（setFields 不触发 onFieldsChange，挂 422 错误后要手动刷新） */
  const [errorGroups, setErrorGroups] = useState<ReadonlySet<string | undefined>>(() => new Set())
  function refreshErrorGroups() {
    const next = new Set(
      form
        .getFieldsError()
        .filter((f) => f.errors.length > 0)
        .map((f) => FIELD_GROUP.get(String(f.name[0]))),
    )
    setErrorGroups((prev) =>
      prev.size === next.size && [...next].every((g) => prev.has(g)) ? prev : next,
    )
  }

  /**
   * 只有「最近一次读取成功」且「表单已回填」才允许保存。
   * 读取失败时，表单可能只有默认值，此时禁止覆盖线上配置。
   * 「重新读取」失败（isError 但还留着旧数据）也一样禁用，要求先读成功。
   */
  const canSave = configQuery.isSuccess && populated && !configQuery.isFetching

  /** 切到字段所在的标签页并滚过去。flushSync：先让标签页切出来，隐藏面板里的元素滚不过去 */
  function focusField(name: string) {
    const group = FIELD_GROUP.get(name)
    if (group) flushSync(() => setActiveTab(group))
    form.scrollToField(name, { block: 'center' })
  }

  /** 按页面上的字段顺序取第一个出错的字段，保证每次跳到的是同一个 */
  function firstInPageOrder(names: Set<string>): string | undefined {
    return [...DECLARED_FIELDS].find((n) => names.has(n))
  }

  /**
   * 把 config/save 的 422 逐字段落到表单上。
   * 后端的错误键是 Laravel 的属性名：一般就是字段名；数组元素的错误可能是
   * `deposit_bounus.0` 这种，归到顶层字段。schema 没声明的键汇总成提示，不能丢。
   */
  function showSaveFieldErrors(error: ApiError) {
    const byField = new Map<string, string[]>()
    const orphan: string[] = []
    for (const [key, errors] of Object.entries(error.fieldErrors ?? {})) {
      const name = key.split('.')[0] ?? key
      if (FIELD_GROUP.has(name)) {
        byField.set(name, [...(byField.get(name) ?? []), ...errors])
      } else {
        orphan.push(...errors)
      }
    }

    if (byField.size > 0) {
      form.setFields([...byField].map(([name, errors]) => ({ name, errors })))
      refreshErrorGroups()
      const first = firstInPageOrder(new Set(byField.keys()))
      if (first) focusField(first)
    }

    // ConfigSave 是整单校验：一个字段不合法，本次提交的所有改动都没有写入。
    // 必须说清楚，否则管理员会以为同一次改的安全开关已经生效了。
    if (byField.size > 0) {
      message.error(
        tr('settings.invalidFields', { total: byField.size }),
      )
      if (orphan.length > 0) message.error(orphan.join(tr('common.sentenceSeparator')))
    } else {
      message.error(
        tr('settings.validationFailed', { message: orphan.join(tr('common.sentenceSeparator')) || error.message }),
      )
    }
  }

  function optionsFor(field: ConfigField) {
    if (field.name === 'email_template') {
      return (emailTplQuery.data ?? []).map((t) => ({ value: t, label: t }))
    }
    if (field.name === 'frontend_theme') {
      return (themeTplQuery.data ?? []).map((t) => ({ value: t, label: t }))
    }
    return field.options
  }

  function renderControl(field: ConfigField): ReactNode {
    switch (field.type) {
      case 'number':
        return (
          <InputNumber
            style={{ width: '100%' }}
            disabled={field.readonly}
            suffix={field.unit}
            placeholder={field.placeholder}
          />
        )
      case 'select':
        return (
          <Select
            allowClear
            style={{ width: '100%' }}
            disabled={field.readonly}
            options={optionsFor(field)}
            placeholder={field.placeholder ?? tr('common.notSet')}
          />
        )
      case 'password':
        return (
          <Input.Password
            disabled={field.readonly}
            autoComplete="off"
            placeholder={field.placeholder}
          />
        )
      case 'tags':
        return (
          <Select
            mode="tags"
            style={{ width: '100%' }}
            disabled={field.readonly}
            tokenSeparators={[',', ' ']}
            placeholder={field.placeholder ?? tr('settings.typeAndPressEnterToAdd')}
            notFoundContent={null}
          />
        )
      case 'json':
        return (
          <Input.TextArea
            autoSize={{ minRows: 4, maxRows: 12 }}
            className="mono"
            disabled={field.readonly}
            placeholder={field.placeholder}
          />
        )
      case 'textarea':
        return (
          <Input.TextArea
            autoSize={{ minRows: 3, maxRows: 10 }}
            disabled={field.readonly}
            placeholder={field.placeholder}
          />
        )
      default:
        return <Input disabled={field.readonly} placeholder={field.placeholder} />
    }
  }

  /** 这个字段在当前断点下是否独占一行（与 colProps 的断点一致） */
  function isFullRow(span = 24) {
    if (span >= 24 || screens.sm === false) return true
    return span === 12 && screens.md === false
  }

  /**
   * 输入类字段。help：独占一行时放在下方（extra），和别的字段并排时放进 label 旁的问号，
   * 同一行高度一致。窄屏上半宽字段也折成整行了，这时同样放在下方，触屏上不用去点小问号。
   */
  function renderInput(field: ConfigField) {
    const helpAs = field.help
      ? isFullRow(field.span)
        ? 'extra'
        : (field.helpAs ?? 'tooltip')
      : undefined
    return (
      <Col {...colProps(field.span)} key={field.name}>
        <Form.Item
          name={field.name}
          label={<FieldLabel field={field} />}
          tooltip={helpAs === 'tooltip' ? field.help : undefined}
          extra={helpAs === 'extra' ? field.help : undefined}
          rules={field.rules}
        >
          {renderControl(field)}
        </Form.Item>
      </Col>
    )
  }

  /** 开关字段：SettingSwitch 卡片（标题 + help 作说明），同一排等高 */
  function renderSwitch(field: ConfigField) {
    return (
      <div className="config-page-switch-cell" key={field.name}>
        <SettingSwitch
          name={field.name}
          title={<FieldLabel field={field} />}
          description={field.help}
          // 显式传 true 才有禁用样式；其余情况传 undefined，交给 Form 的 disabled（没回填时整表禁用）
          disabled={field.readonly || !populated ? true : undefined}
        />
      </div>
    )
  }

  function renderSection(section: Section, index: number) {
    const rows = splitRuns(section.fields).map((run) =>
      run.switches ? (
        <div className={switchRunClass(run.fields.length)} key={run.fields[0]?.name}>
          {run.fields.map(renderSwitch)}
        </div>
      ) : (
        <Row gutter={16} key={run.fields[0]?.name}>
          {run.fields.map(renderInput)}
        </Row>
      ),
    )
    if (!section.title) return <div key={index}>{rows}</div>
    return (
      <FormSection
        key={index}
        title={section.title}
        description={section.description}
        extra={sectionAction(section)}
        first={index === 0}
      >
        {rows}
      </FormSection>
    )
  }

  /** 小节标题右侧的动作：放在它要用到的字段旁边 */
  function sectionAction(section: Section): ReactNode {
    if (section.fields.some((f) => f.name === 'telegram_bot_token')) {
      return (
        <Tooltip title={tr('settings.registerTheWebhookWithTelegramUsing')}>
          <Button
            size="small"
            icon={<ApiOutlined />}
            loading={settingWebhook}
            onClick={async () => {
              const token = form.getFieldValue('telegram_bot_token')
              if (!token) {
                message.warning(tr('settings.enterTheBotTokenFirst'))
                return
              }
              setSettingWebhook(true)
              try {
                await setTelegramWebhook(token)
                message.success(tr('settings.webhookConfigured'))
              } finally {
                setSettingWebhook(false)
              }
            }}
          >
            {tr('settings.setWebhook')}
          </Button>
        </Tooltip>
      )
    }
    return null
  }

  /** 分组卡片右上角的动作 */
  function groupAction(key: string): ReactNode {
    if (key === 'email') {
      return (
        <Tooltip title={tr('settings.usesTheSavedSmtpSettingsSave')}>
          <Button
            icon={<SendOutlined />}
            loading={testingMail}
            onClick={async () => {
              setTestingMail(true)
              try {
                await testSendMail()
                message.success(
                  tr('settings.testEmailSentToTheCurrent'),
                )
              } finally {
                setTestingMail(false)
              }
            }}
          >
            {tr('settings.sendTestEmail')}
          </Button>
        </Tooltip>
      )
    }
    return null
  }

  function buildPayload(values: Values): Values {
    const payload: Values = {}
    for (const group of getConfigGroups()) {
      for (const field of group.fields) {
        if (field.readonly) continue
        // 邮箱开关与地址需一起校验。未改动的风控设置不触发后端刷新或清理。
        if (group.key === 'risk') {
          const email = field.name.startsWith('email_')
          const touched = email
            ? dirty.has('email_risk_blacklist_enable') || dirty.has('email_risk_blacklist_urls')
            : dirty.has(field.name)
          if (!touched) continue
        }
        const raw = values[field.name]
        // undefined = 既没从 fetch 回填、也没被改过（fetch 不回显的 try_out_enable 就是这样，
        // 或者某个分组没返回）。**跳过，不要替它编一个值**：save 对缺失的键保留旧值，
        // 而把 undefined 强转成 0 / [] 会静默关掉线上的开关、清空充值赠送阶梯。
        if (raw === undefined) continue
        // secure_path 没改就不提交：ConfigSave 对它是 min:8 且整单校验，线上现存的路径若不满足
        // （例如沿用旧版 frontend_admin_path），每次保存都会 422，其它改动全部写不进去。
        // 不提交时后端保留原值，与提交原值等价。
        if (field.name === 'secure_path' && raw === securePath) continue
        if (SWITCH_FIELDS.has(field.name)) {
          // 后端是 in:0,1，传 true/false 会 422
          payload[field.name] = raw ? 1 : 0
        } else if (JSON_FIELDS.has(field.name)) {
          if (typeof raw === 'string' && raw.trim() !== '') {
            const parsed: unknown = JSON.parse(raw)
            payload[field.name] = Array.isArray(parsed) ? stripEmptyTiers(parsed) : parsed
          } else {
            // 回填过、被管理员清空（或线上本来就是空）才会走到这里 —— 这是明确的「不赠送」
            payload[field.name] = []
          }
        } else {
          payload[field.name] = raw
        }
      }
    }
    return payload
  }

  async function doSave() {
    // 按钮已禁用，这里再兜一次：没拿到线上值就绝不提交
    if (!canSave) return
    // 取整个 store（getFieldsValue(true)），不要用不带参数的 getFieldsValue()：
    // 后者只返回「已挂载」的 Form.Item，而 Tabs 默认不渲染没点开过的标签页，
    // 于是只改了「站点」就保存时，安全/邀请等页的开关全是 undefined。
    // 现在 Tabs 已 forceRender，这里仍取整个 store，双保险。
    const values = form.getFieldsValue(true) as Values
    let payload: Values
    try {
      payload = buildPayload(values)
    } catch {
      message.error(tr('settings.invalidJsonForTopUpBonuses'))
      return
    }

    const newSecurePath = payload['secure_path']
    const securePathChanged =
      typeof newSecurePath === 'string' && newSecurePath !== securePath

    setSaving(true)
    try {
      const result = await saveConfig(payload)
      if (!result.data) {
        setUncertain(true)
        return
      }
      const failed = [result.refresh_status, result.email_refresh_status]
        .some((status) => status && status.failed_count > 0)
      // 只影响「未保存修改」的提示：刚提交的值就是新的基线
      baseline.current = { ...baseline.current, ...values }
      setDirty(new Set())
      if (!securePathChanged) qc.invalidateQueries({ queryKey: ['config'] })
      if (securePathChanged) {
        Modal.warning({
          title: tr('settings.adminPathChanged'),
          content: tr('settings.theOldAddressNoLongerWorks', { path: newSecurePath }),
          okText: tr('settings.goToNewAddress'),
          onOk: () => {
            window.location.assign(`/${newSecurePath}`)
          },
        })
      } else {
        if (failed) message.warning(tr('settings.blocklistPartialFailure'))
        else message.success(tr('settings.settingsSaved'))
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        showSaveFieldErrors(error)
      } else if (error instanceof ApiError && error.status === 500 && error.messageKey === 'backend.updateFailed') {
        message.error(tr('settings.couldNotWriteSettingsCheckFile'))
      } else if (!(error instanceof ApiError) || !error.status || error.status >= 500) {
        // 文件写入后刷新缓存或重新加载进程仍可能失败，不自动重试。
        setUncertain(true)
      }
    } finally {
      setSaving(false)
    }
  }

  async function confirmSave() {
    if (!canSave) return
    try {
      // 各标签页都 forceRender 了，validateFields 能覆盖全部字段，不只是当前页
      await form.validateFields()
    } catch (e) {
      const errorFields =
        (e as { errorFields?: { name: (string | number)[] }[] }).errorFields ?? []
      const names = new Set(errorFields.map((f) => String(f.name[0])))
      const first = firstInPageOrder(names)
      if (first) focusField(first)
      message.error(
        names.size > 0
          ? tr('common.validationFailedForFieldsFixThem', { total: names.size })
          : tr('settings.checkTheFormBeforeSaving'),
      )
      return
    }

    Modal.confirm({
      title: tr('settings.saveSystemSettings'),
      icon: <ExclamationCircleFilled />,
      content: tr('settings.saveWarning'),
      okText: tr('common.confirmSave'),
      cancelText: tr('common.cancel'),
      onOk: doSave,
    })
  }

  if (uncertain) {
    return (
      <Card>
        <Result status="warning" title={tr('settings.couldNotConfirmWhetherSettingsTook')}
          subTitle={tr('settings.theFileMayAlreadyHaveBeen')}
          extra={<Button type="primary" onClick={() => window.location.reload()}>{tr('common.reload')}</Button>} />
      </Card>
    )
  }

  const reload = () => qc.invalidateQueries({ queryKey: ['config'] })

  let status: ReactNode
  if (configQuery.isError) {
    status = (
      <span className="config-page-savebar-state is-error">
        <CloseCircleFilled />
        {tr('settings.loadFailedWarning')}
      </span>
    )
  } else if (!populated) {
    status = <span className="config-page-savebar-state">{tr('settings.loadingCurrentSettings')}</span>
  } else if (errorGroups.size > 0) {
    status = (
      <span className="config-page-savebar-state is-error">
        <CloseCircleFilled />
        <span className="tabular-nums">{errorGroups.size}</span> {tr('settings.groupsHaveErrors')}
      </span>
    )
  } else if (dirty.size > 0) {
    status = (
      <span className="config-page-savebar-state is-dirty">
        <span className="config-page-dot" />
        <span className="tabular-nums">{dirty.size}</span> {tr('settings.unsavedChanges')}
      </span>
    )
  } else {
    status = <span className="config-page-savebar-state">{tr('settings.noUnsavedChanges')}</span>
  }

  const saveBar = (
    <div className="config-page-savebar">
      <div className="config-page-savebar-status">
        {status}
        <span className="config-page-savebar-hint">
          {tr('settings.savingAppliesChangesAcrossAllGroups')}
        </span>
      </div>
      <Space size={8} className="config-page-savebar-actions">
        <Tooltip title={narrow ? tr('common.reload') : undefined}>
          {/* 保存栏在 <Form disabled={!populated}> 里，显式 disabled={false}：首次读取失败时恰恰要靠它重试 */}
          <Button
            icon={<ReloadOutlined />}
            onClick={reload}
            aria-label={tr('common.reload')}
            disabled={false}
          >
            {narrow ? null : tr('common.reload')}
          </Button>
        </Tooltip>
        <Button
          type="primary"
          icon={<SaveOutlined />}
          loading={saving}
          disabled={!canSave}
          onClick={confirmSave}
        >
          {tr('common.save')}
        </Button>
      </Space>
    </div>
  )

  return (
    <Spin
      spinning={configQuery.isFetching || saving}
      description={saving ? tr('settings.savingSettings') : undefined}
    >
      <Flex vertical gap={16} className="config-page">
        {configQuery.isError && (
          <Alert
            type="error"
            showIcon
            title={tr('settings.couldNotLoadSystemSettingsSaving')}
            description={
              configQuery.error.message + tr('common.endSentence') +
              (populated
                ? tr('settings.thisFormMayBeOutdatedReload')
                : tr('settings.currentSettingsAreUnavailableSavingNow'))
            }
            action={
              <Button size="small" icon={<ReloadOutlined />} onClick={reload}>
                {tr('common.reload')}
              </Button>
            }
          />
        )}

        {undeclared.length > 0 && (
          <Alert
            type="info"
            showIcon
            title={tr('settings.unknownFields', { total: undeclared.length })}
            description={
              <>
                <div className="config-page-alert-text">
                  {tr('settings.readOnlyFieldsHint')}
                </div>
                <Space size={4} wrap>
                  {undeclared.map((k) => (
                    <Tag key={k} variant="filled" className="mono">
                      {k}
                    </Tag>
                  ))}
                </Space>
              </>
            }
          />
        )}

        {/* 没回填前整个表单禁用：空表单上的「关闭」开关不是线上的真实状态，不能让人在上面改 */}
        <Form<Values>
          form={form}
          layout="vertical"
          disabled={!populated}
          // 后端 422 用 setFields 挂上的错误，对没有前端 rules 的字段不会自动消失；
          // 字段一改就清掉，免得改对了还挂着旧红字
          onValuesChange={(changed) => {
            // 只清真的挂着错误的字段：对没有错误的字段也 setFields(errors: [])，rc-field-form 比较 meta 时
            // errors 和 warnings 是同一个空数组，开发环境会误报「There may be circular references」
            const withErrors = Object.keys(changed).filter(
              (name) => form.getFieldError(name).length > 0,
            )
            if (withErrors.length > 0) {
              form.setFields(withErrors.map((name) => ({ name, errors: [] })))
            }
            trackDirty(changed)
            refreshErrorGroups()
          }}
          // 前端 rules 的校验结果（含 validateFields）从这里进来
          onFieldsChange={refreshErrorGroups}
        >
          <Tabs
            className="config-page-tabs"
            classNames={{ popup: { root: 'config-page-tabs-popup' } }}
            tabPlacement={compact ? 'top' : 'start'}
            activeKey={activeTab}
            onChange={setActiveTab}
            items={getConfigGroups().map((group) => ({
              key: group.key,
              label: (
                <span className="config-page-tab">
                  <span className="config-page-tab-icon">
                    {GROUP_ICONS[group.key] ?? <SettingOutlined />}
                  </span>
                  <span className="config-page-tab-text">{group.title}</span>
                  {errorGroups.has(group.key) ? (
                    <span className="config-page-dot is-error" title={tr('settings.someFieldsAreInvalid')} />
                  ) : (
                    dirtyGroups.has(group.key) && (
                      <span className="config-page-dot" title={tr('settings.unsavedChangesLabel')} />
                    )
                  )}
                </span>
              ),
              // 必须 forceRender：Tabs 默认不渲染没点开过的面板，里面的 Form.Item 不注册，
              // validateFields 校验不到、setFields 的 422 错误也挂不上去
              forceRender: true,
              children: (
                <>
                  <Card
                    className="config-page-group"
                    title={
                      <div className="config-page-group-head">
                        <span className="config-page-group-icon">
                          {GROUP_ICONS[group.key] ?? <SettingOutlined />}
                        </span>
                        <div className="config-page-group-titles">
                          <div className="config-page-group-title">{group.title}</div>
                          {group.description && group.descriptionTone !== 'warning' && (
                            <div className="config-page-group-desc">{group.description}</div>
                          )}
                        </div>
                      </div>
                    }
                    extra={groupAction(group.key)}
                  >
                    {group.description && group.descriptionTone === 'warning' && (
                      <Alert
                        className="config-page-group-alert"
                        type="warning"
                        showIcon
                        title={group.description}
                      />
                    )}
                    {group.key === 'risk' && (
                      <>
                        <RefreshStatus title={tr('settings.ipBlocklist')} status={config?.risk?.ip_risk_refresh_status} />
                        <RefreshStatus title={tr('settings.emailBlocklist')} status={config?.risk?.email_risk_refresh_status} />
                      </>
                    )}
                    {(getGroupSections().get(group.key) ?? []).map(renderSection)}
                  </Card>
                  {/* 保存栏只挂在当前分组下面：紧跟卡片，字段少的分组也不会隔着导航的高度 */}
                  {group.key === activeTab && saveBar}
                </>
              ),
            }))}
          />
        </Form>

      </Flex>
    </Spin>
  )
}
