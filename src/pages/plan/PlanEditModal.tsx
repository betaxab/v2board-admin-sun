import { localized, tr } from '@/i18n'
import { useState } from 'react'
import {
  Alert,
  Col,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  message,
} from 'antd'
import { useQuery } from '@tanstack/react-query'
import {
  getResetTrafficMethods,
  savePlan,
  type AdminPlan,
} from '@/api/plan'
import { fetchUsers } from '@/api/user'
import FormSection from '@/components/FormSection'
import SettingSwitch from '@/components/SettingSwitch'
import { centsToYuan, yuanToCents } from '@/lib/format'
import './PlanPage.css'

/** 价格字段：后端存分，表单收元 */
const getPriceFields = localized(() => [
  { key: 'month_price', label: tr('orders.monthly') },
  { key: 'quarter_price', label: tr('orders.quarterly') },
  { key: 'half_year_price', label: tr('orders.semiannual') },
  { key: 'year_price', label: tr('orders.annual') },
  { key: 'two_year_price', label: tr('orders.everyTwoYears') },
  { key: 'three_year_price', label: tr('orders.everyThreeYears') },
  { key: 'onetime_price', label: tr('orders.oneTime') },
  { key: 'reset_price', label: tr('orders.trafficResetPack') },
] as const)

type PriceKey = (ReturnType<typeof getPriceFields>)[number]['key']

type FormValues = {
  name: string
  group_id: number
  transfer_enable: number
  device_limit: number | null
  speed_limit: number | null
  capacity_limit: number | null
  reset_traffic_method: number | null
  content: string | null
  limit_user_types: ('new' | 'old')[]
  hide_on_mismatch: boolean
  force_update: boolean
} & Record<PriceKey, number | null>

interface Props {
  open: boolean
  /** null = 新增 */
  plan: AdminPlan | null
  onClose: () => void
  onSaved: () => void
}

const resetOptions = () => Object.entries(getResetTrafficMethods()).map(([v, l]) => ({
  value: Number(v),
  label: l,
}))

/**
 * 表单回填走 Form 的 initialValues，而不是打开弹窗后在 useEffect 里 setFieldsValue：
 * Modal（destroyOnHidden）打开的第一帧还没挂载表单，effect 里写进去的值会在表单挂载时
 * 被 preserve={false} 的字段清掉（StrictMode 下第一次打开就是空的，生产环境第二次打开变空）。
 * 弹窗每次打开都会重新挂载 Form，initialValues 每次都生效。
 * 注意新增模式也是靠这次重新挂载清空上一次的输入：去掉 destroyOnHidden 前要先改回显式 resetFields。
 */
function toFormValues(plan: AdminPlan | null): Partial<FormValues> {
  if (!plan) return { limit_user_types: [], hide_on_mismatch: false, group_id: 1, transfer_enable: 100, force_update: false }
  const prices = Object.fromEntries(
    getPriceFields().map((f) => [
      f.key,
      plan[f.key] === null || plan[f.key] === undefined
        ? null
        : centsToYuan(plan[f.key] as number),
    ]),
  )
  return {
    name: plan.name,
    group_id: plan.group_id,
    transfer_enable: plan.transfer_enable,
    device_limit: plan.device_limit,
    speed_limit: plan.speed_limit,
    capacity_limit: plan.capacity_limit,
    limit_user_types: plan.limit_user_types ?? [],
    hide_on_mismatch: plan.hide_on_mismatch,
    reset_traffic_method: plan.reset_traffic_method,
    content: plan.content,
    force_update: false,
    ...prices,
  } as Partial<FormValues>
}

export default function PlanEditModal({ open, plan, onClose, onSaved }: Props) {
  const [form] = Form.useForm<FormValues>()
  const [submitting, setSubmitting] = useState(false)
  const isEdit = plan !== null
  const forceUpdate = Form.useWatch('force_update', form)

  // force_update 改写的是 plan_id 指向本套餐的**全部**用户（含已过期），而 plan.count
  // 只是有效用户数（countActiveUsers），直接拿它当影响人数会少报。所以开关打开时另查一次总数。
  // user/fetch 和 plan/save 一样走 withoutGlobalScopes（跨站点），口径一致。
  const {
    data: affectedTotal,
    isFetching: countingAffected,
    isError: affectedCountFailed,
    refetch: refetchAffected,
  } = useQuery({
    queryKey: ['plan-force-update-affected', plan?.id],
    queryFn: () =>
      fetchUsers({
        current: 1,
        pageSize: 10,
        filter: [{ key: 'plan_id', condition: '=', value: plan!.id }],
      }),
    select: (r) => r.total,
    enabled: open && isEdit && !!forceUpdate,
  })

  /**
   * 影响人数的说明文字，Alert 和二次确认共用。
   * total：number = 查到的总数；null = 统计失败；undefined = 还在统计
   */
  function affectedSummary(total: number | null | undefined): string {
    const active = plan?.count ?? 0
    if (typeof total === 'number') {
      const expired = Math.max(0, total - active)
      return tr('plans.affectedUsers', { total, active, expired })
    }
    if (total === null) {
      return tr('plans.unknownUserCount', { active })
    }
    return tr('plans.countingUsers', { active })
  }

  /**
   * force_update 不可撤销、影响面大，保存前再确认一次。
   * Modal.confirm 的 content 在弹出那一刻就定死了，不会跟着查询结果刷新，
   * 所以调用方必须先等统计出结果（或确定失败）再把数字传进来，
   * 不能让管理员对着「正在统计…」点确认。
   */
  function confirmForceUpdate(
    values: FormValues,
    total: number | null,
  ): Promise<boolean> {
    return new Promise((resolve) => {
      Modal.confirm({
        title: tr('plans.overwriteExistingUserLimits'),
        content: (
          <>
            <p>
              {tr('plans.affectedWarning', { summary: affectedSummary(total) })}
            </p>
            <p>
              {tr('plans.quotaSummary', {
                group: values.group_id,
                traffic: values.transfer_enable,
                devices: values.device_limit ?? tr('common.unlimited'),
                speed: values.speed_limit ? tr('units.withUnit', { amount: values.speed_limit, unit: tr('units.Mbps') }) : tr('common.unlimited'),
              })}
            </p>
            <p style={{ marginBottom: 0 }}>
              {tr('plans.extraTrafficHint')}
            </p>
          </>
        ),
        okText: tr('plans.overwriteAndSave'),
        okButtonProps: { danger: true },
        width: 520,
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      })
    })
  }

  async function handleOk() {
    let values: FormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    if (isEdit && values.force_update) {
      // 先拿到人数再弹确认。cancelRefetch:false：开关刚打开、自动统计还在路上时复用那个请求；
      // 已经有结果时也重查一次，拿保存前一刻的数。统计期间保存按钮转圈，防止连点弹出多个确认框
      setSubmitting(true)
      let total: number | null
      try {
        const r = await refetchAffected({ cancelRefetch: false })
        // 失败时 data 可能还留着上一次的旧数，不能拿来当影响人数
        total = r.isError || r.data === undefined ? null : r.data
      } finally {
        setSubmitting(false)
      }
      if (!(await confirmForceUpdate(values, total))) return
    }
    setSubmitting(true)
    try {
      const prices = Object.fromEntries(
        getPriceFields().map((f) => [
          f.key,
          values[f.key] === null || values[f.key] === undefined
            ? null
            : yuanToCents(values[f.key] as number),
        ]),
      )
      await savePlan({
        ...(plan ? { id: plan.id } : {}),
        name: values.name,
        group_id: values.group_id,
        transfer_enable: values.transfer_enable,
        content: values.content ?? null,
        device_limit: values.device_limit ?? null,
        speed_limit: values.speed_limit ?? null,
        capacity_limit: values.capacity_limit ?? null,
        limit_user_types: values.limit_user_types ?? [],
        hide_on_mismatch: values.hide_on_mismatch ? 1 : 0,
        reset_traffic_method: values.reset_traffic_method ?? null,
        ...(isEdit && values.force_update ? { force_update: 1 as const } : {}),
        ...prices,
      })
      message.success(isEdit ? tr('plans.planSaved') : tr('plans.planCreated'))
      onSaved()
      onClose()
    } catch {
      // 拦截器已提示
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      title={isEdit ? tr('plans.editPlan', { name: plan!.name }) : tr('plans.newPlan')}
      onCancel={onClose}
      onOk={handleOk}
      okText={isEdit ? tr('common.save') : tr('common.create')}
      cancelText={tr('common.cancel')}
      // 开了「同步覆盖」时保存按钮转成危险色，和下方的红色提示呼应
      okButtonProps={{ danger: isEdit && !!forceUpdate }}
      confirmLoading={submitting}
      width={760}
      destroyOnHidden
      mask={{ closable: false }}
      // 240px 时弹窗总高（top 100 + 头 + 尾 + 底边距 24）比视口多 12px，外层 wrap 会跟着滚
      styles={{ body: { maxHeight: 'calc(100vh - 280px)', overflowY: 'auto' } }}
    >
      <Form<FormValues>
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={toFormValues(plan)}
        className="plan-page-form"
      >
        <FormSection title={tr('settings.basicInformation')} first>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="name"
                label={tr('plans.planName')}
                rules={[{ required: true, message: tr('common.enterAName') }]}
              >
                <Input placeholder={tr('plans.forExampleStandard')} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item
                name="group_id"
                label={tr('plans.accessGroupId')}
                tooltip={tr('plans.accessGroupHint')}
                rules={[{ required: true, message: tr('plans.enterAnAccessGroupId') }]}
              >
                <InputNumber min={1} controls={false} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item
                name="transfer_enable"
                label={tr('plans.trafficQuota')}
                tooltip={tr('plans.storedInGbRatherThanBytes')}
                rules={[{ required: true, message: tr('plans.enterATrafficQuota') }]}
              >
                <InputNumber min={0} controls={false} suffix={tr('units.GB')} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
        </FormSection>

        <FormSection title={tr('plans.pricing')} description={tr('plans.pricingHint')}>
          <Row gutter={16}>
            {getPriceFields().map((f) => (
              <Col xs={12} md={6} key={f.key}>
                <Form.Item name={f.key} label={f.label}>
                  <InputNumber
                    min={0}
                    step={0.01}
                    precision={2}
                    controls={false}
                    prefix="¥"
                    style={{ width: '100%' }}
                    placeholder={tr('plans.notForSale')}
                  />
                </Form.Item>
              </Col>
            ))}
          </Row>
        </FormSection>

        <FormSection title={tr('plans.trafficAndLimits')} description={tr('plans.leaveBlankForUnlimited')}>
          <Row gutter={16}>
            <Col xs={12} md={6}>
              <Form.Item name="device_limit" label={tr('plans.deviceLimit')}>
                <InputNumber
                  min={0}
                  controls={false}
                  suffix={tr('plans.devices')}
                  style={{ width: '100%' }}
                  placeholder={tr('common.unlimited')}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="speed_limit" label={tr('common.speedLimit')}>
                <InputNumber
                  min={0}
                  controls={false}
                  suffix={tr('units.Mbps')}
                  style={{ width: '100%' }}
                  placeholder={tr('common.unlimited')}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="capacity_limit" label={tr('plans.capacity')} tooltip={tr('plans.maximumNumberOfUsers')}>
                <InputNumber
                  min={0}
                  controls={false}
                  suffix={tr('plans.users')}
                  style={{ width: '100%' }}
                  placeholder={tr('common.unlimited')}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="reset_traffic_method" label={tr('settings.trafficResetSchedule')}>
                <Select
                  allowClear
                  placeholder={tr('plans.useGlobalSettings')}
                  options={resetOptions()}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
          </Row>
        </FormSection>

        <FormSection title={tr('plans.purchaseRestrictions')}>
          <Form.Item name="limit_user_types" label={tr('plans.eligibleUsers')}>
            <Select
              mode="multiple"
              allowClear
              placeholder={tr('plans.allUserTypes')}
              options={[{ value: 'new', label: tr('plans.newUsers') }, { value: 'old', label: tr('plans.existingUsers') }]}
            />
          </Form.Item>
          <SettingSwitch name="hide_on_mismatch" title={tr('plans.hideFromIneligibleUsers')}
            description={tr('plans.visibleToSubscribers')} />
        </FormSection>

        <FormSection title={tr('plans.other')}>
          <Form.Item name="content" label={tr('plans.planDescription')}>
            <Input.TextArea
              autoSize={{ minRows: 3, maxRows: 10 }}
              placeholder={tr('plans.visibleToUsersHtmlSupported')}
            />
          </Form.Item>
        </FormSection>

        {isEdit && (
          <FormSection title={tr('plans.bulkSync')} description={tr('plans.existingUsersWarning')}>
            <SettingSwitch
              name="force_update"
              title={tr('plans.overwriteExistingUserLimitsLabel')}
              description={tr('plans.planOnlyHint')}
            />
            {forceUpdate && (
              <Alert
                type="error"
                showIcon
                className="plan-page-force-alert"
                title={tr('plans.syncLimitsWarning', { summary: affectedSummary(
                  countingAffected
                    ? undefined
                    : affectedCountFailed
                      ? null
                      : affectedTotal,
                ) })}
                description={
                  <>
                    <ul className="plan-page-force-list">
                      <li>
                        {tr('plans.savingReplacesTheAccessGroupTraffic')}
                      </li>
                      <li>{tr('plans.extraTrafficFromGiftCardsAndLabel')}</li>
                      <li>{tr('plans.usageWillRemainAnyoneWhoExceeds')}</li>
                    </ul>
                    <div className="plan-page-force-final">{tr('plans.thisCannotBeUndone')}</div>
                  </>
                }
              />
            )}
          </FormSection>
        )}
      </Form>
    </Modal>
  )
}
