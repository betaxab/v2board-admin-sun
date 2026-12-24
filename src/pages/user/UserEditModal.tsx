import { tr } from '@/i18n'
import { useEffect, useState, type ReactNode } from 'react'
import {
  Alert,
  Button,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Typography,
  message,
  type InputNumberProps,
} from 'antd'
import { useQuery } from '@tanstack/react-query'
import dayjs, { type Dayjs } from 'dayjs'
import { ApiError } from '@/api/client'
import { fetchServerGroups } from '@/api/server'
import { getVerificationOptions } from './verification'
import { fetchPlans } from '@/api/plan'
import { describeCouponRate } from '@/api/promo'
import FormSection from '@/components/FormSection'
import SettingSwitch from '@/components/SettingSwitch'
import {
  getUserInfoById,
  updateUser,
  type AdminUser,
  type UserUpdatePayload,
} from '@/api/user'
import {
  bytesToGiB,
  centsToYuan,
  giBToBytes,
  yuanToCents,
} from '@/lib/format'
import './UserList.css'

interface FormValues {
  email: string
  password?: string
  transfer_enable_gib: number
  u_gib: number
  d_gib: number
  device_limit: number | null
  speed_limit: number | null
  /** null 表示长期有效 */
  expired_at: Dayjs | null
  neverExpire: boolean
  banned: boolean
  is_admin: boolean
  is_staff: boolean
  plan_id: number | null
  group_id: number | null
  verification_status: number
  commission_rate: number | null
  discount: number | null
  commission_type: number
  balance_yuan: number
  commission_balance_yuan: number
  remarks: string | null
  invite_user_email: string | null
}

interface Props {
  open: boolean
  user: AdminUser | null
  onClose: () => void
  onSaved: () => void
}

type UserDetail = Awaited<ReturnType<typeof getUserInfoById>>

/**
 * 详情加载状态。只有 ready 才允许保存：
 * 邀请人邮箱只能从详情里拿到，详情没到（或失败）时表单里那一栏是空的，
 * 这时保存会让后端把 invite_user_id 置 null —— 静默解除邀请关系。
 */
type DetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; detail: UserDetail }

/** 后端字段名 → 表单字段名。换算过单位的字段两边名字不同，422 要靠这张表落到输入框上 */
const FIELD_ERROR_TARGET: Record<string, keyof FormValues> = {
  email: 'email',
  password: 'password',
  transfer_enable: 'transfer_enable_gib',
  u: 'u_gib',
  d: 'd_gib',
  device_limit: 'device_limit',
  speed_limit: 'speed_limit',
  expired_at: 'expired_at',
  banned: 'banned',
  is_admin: 'is_admin',
  is_staff: 'is_staff',
  plan_id: 'plan_id',
  group_id: 'group_id',
  verification_status: 'verification_status',
  commission_rate: 'commission_rate',
  discount: 'discount',
  commission_type: 'commission_type',
  balance: 'balance_yuan',
  commission_balance: 'commission_balance_yuan',
  remarks: 'remarks',
}

function toFormValues(u: UserDetail): FormValues {
  return {
    email: u.email,
    password: '',
    transfer_enable_gib: bytesToGiB(u.transfer_enable),
    u_gib: bytesToGiB(u.u),
    d_gib: bytesToGiB(u.d),
    device_limit: u.device_limit,
    speed_limit: u.speed_limit,
    // expired_at: null = 长期有效，0 = 未订阅（两者都不给日期）
    expired_at: u.expired_at ? dayjs(u.expired_at * 1000) : null,
    neverExpire: u.expired_at === null,
    banned: u.banned === 1,
    is_admin: u.is_admin === 1,
    is_staff: u.is_staff === 1,
    plan_id: u.plan_id,
    group_id: u.group_id,
    verification_status: u.verification_status,
    commission_rate: u.commission_rate,
    discount: u.discount,
    commission_type: u.commission_type ?? 0,
    balance_yuan: centsToYuan(u.balance),
    commission_balance_yuan: centsToYuan(u.commission_balance),
    remarks: u.remarks,
    // 邀请人已不存在时后端给的是 invite_user: null，所以要用可选链
    invite_user_email: u.invite_user?.email ?? null,
  }
}

/**
 * 到期时间三态：长期有效(null) / 指定时间(时间戳) / 未设置(0)。
 * 未选日期且未勾长期有效时传 0 —— 传 null 会变成长期有效。
 */
function toExpiredAt(values: FormValues): number | null {
  if (values.neverExpire) return null
  if (values.expired_at) return Math.floor(values.expired_at.valueOf() / 1000)
  return 0
}

/**
 * 数值输入 + 单位。antd 5.29 起 InputNumber 的 addonAfter / addonBefore 已废弃，
 * 改用 Space.Compact + Space.Addon 拼出同样的外观。Form.Item 注入的 value / onChange / id
 * 原样转给 InputNumber，校验状态走 context，不受外层包装影响。
 */
function UnitNumber({
  unit,
  unitBefore,
  ...props
}: Omit<InputNumberProps<number>, 'addonAfter' | 'addonBefore'> & {
  unit: ReactNode
  /** 单位放在输入框前面（货币符号） */
  unitBefore?: boolean
}) {
  const addon = <Space.Addon className="user-page-unit">{unit}</Space.Addon>
  return (
    <Space.Compact block>
      {unitBefore && addon}
      <InputNumber<number> {...props} style={{ width: '100%' }} />
      {!unitBefore && addon}
    </Space.Compact>
  )
}

/**
 * 专属折扣的实时说明（纯展示）。值是**减免**比例，和按比例优惠券同一语义（见 describeCouponRate）：
 * 10 = 九折、90 = 一折、100 = 免费；后端 setVipDiscount 用 `if ($user->discount)`，所以 0 和留空都是没有折扣。
 */
function discountHint(value: number | null | undefined): string {
  if (value === null || value === undefined || value === 0) return tr('users.blankOr0NoPersonalDiscount')
  const desc = describeCouponRate(value)
  return Math.round(value) >= 100 ? tr('users.offFree', { discount: value }) : tr('users.off', { discount: value, price: desc })
}

export default function UserEditModal({ open, user, onClose, onSaved }: Props) {
  const [form] = Form.useForm<FormValues>()
  const [submitting, setSubmitting] = useState(false)
  const [detailState, setDetailState] = useState<DetailState>({
    status: 'loading',
  })
  const [reloadSeq, setReloadSeq] = useState(0)
  const userId = user?.id
  const base = detailState.status === 'ready' && detailState.detail.id === userId
    ? detailState.detail
    : null
  const lastLoginIp = base?.last_login_ip

  const { data: groups } = useQuery({
    queryKey: ['server-groups'],
    queryFn: fetchServerGroups,
    enabled: open,
  })
  const { data: plans } = useQuery({
    queryKey: ['plans'],
    queryFn: fetchPlans,
    enabled: open,
  })

  /**
   * 表单**只用打开时现拉的 getUserInfoById 回填，而且每次打开只回填一次**。
   *
   * 不用列表行 `user` 回填：那是上次刷新列表时的快照，页面开多久它就旧多久；
   * 期间节点每分钟上报的流量、用户用余额下的单、续费、到账的佣金，都会被旧快照覆盖回去。
   * 邀请人邮箱也只有详情里有（列表只给 invite_user_id）。
   *
   * 不走 react-query：它的缓存（staleTime 30s）会让重新打开时先拿到旧详情，
   * 后台 refetch 回来还会再 setFieldsValue 一次，把管理员改了一半的字段冲掉。
   * 这里明确「一次打开 = 一次请求 = 一次回填」，失败了由管理员手动点重试。
   */
  useEffect(() => {
    if (!open || userId === undefined) return
    let cancelled = false
    setDetailState({ status: 'loading' })
    getUserInfoById(userId).then(
      (detail) => {
        if (cancelled) return
        if (!detail) {
          setDetailState({ status: 'error', message: tr('users.emptyResponse') })
          return
        }
        // 用 setFields + touched:false 而不是 setFieldsValue：rc-field-form 2.x 的
        // setFieldsValue 会把值有变化的字段标成 touched，回填完就全是「改过」了。
        form.setFields(
          Object.entries(toFormValues(detail)).map(([name, value]) => ({
            name: name as keyof FormValues,
            value,
            touched: false,
          })),
        )
        setDetailState({ status: 'ready', detail })
      },
      (error: unknown) => {
        if (cancelled) return
        // 拦截器已弹过全局提示；这里把原因留在弹窗里，并禁止保存
        setDetailState({
          status: 'error',
          message: error instanceof Error ? error.message : tr('common.unknownError'),
        })
      },
    )
    return () => {
      cancelled = true
      // 关闭时复位，保证下次打开的第一帧就是「加载中」，确定按钮不会先闪成可点
      setDetailState({ status: 'loading' })
    }
  }, [open, userId, reloadSeq, form])

  async function handleSubmit() {
    if (!user || !base) return
    let values: FormValues
    try {
      values = await form.validateFields()
    } catch {
      return // antd 已在表单上标红
    }

    const payload: UserUpdatePayload = {
      id: user.id,
      email: values.email,
      banned: values.banned ? 1 : 0,
      is_admin: values.is_admin ? 1 : 0,
      is_staff: values.is_staff ? 1 : 0,
      // 省略权限组会按套餐重算，省略邀请人会解除邀请关系。
      group_id: values.group_id ?? null,
      plan_id: values.plan_id ?? null,
      invite_user_email: values.invite_user_email || null,
    }
    if (values.verification_status !== base.verification_status) {
      payload.verification_status = values.verification_status
    }
    // 空字符串必须不传，否则后端 min:8 会 422
    if (values.password) payload.password = values.password

    // 其余字段后端「不传就不改」，所以只提交和打开时的最新值不一样的：
    //   - 避免把打开弹窗之后后端发生的变化（流量上报、余额下单、续费、佣金到账）覆盖回去；
    //   - 避免流量经 GB 两位小数换算的精度损失（每次最多约 ±5MB，<5MB 的已用量直接归零）。
    // 除流量外，其余字段的换算都是无损的（分↔元、秒↔dayjs），直接和原始值比较即可。

    /**
     * 流量字段界面上是四舍五入到 0.01 GB 的值，所以和「回填时显示的值」比。
     * 例外：原值不足 0.005 GB 时界面本来就显示 0，管理员手动输入 0 / 清空是想清零，
     * 这时靠 isFieldTouched 区分（回填用 setFields touched:false，只有管理员动过才为真）。
     */
    const trafficChanged = (
      name: 'transfer_enable_gib' | 'u_gib' | 'd_gib',
      bytes: number,
    ) => {
      const shown = values[name]
      if (shown !== bytesToGiB(bytes)) return true
      return form.isFieldTouched(name) && !shown && !!bytes
    }
    if (trafficChanged('transfer_enable_gib', base.transfer_enable)) {
      payload.transfer_enable = giBToBytes(values.transfer_enable_gib)
    }
    if (trafficChanged('u_gib', base.u)) payload.u = giBToBytes(values.u_gib)
    if (trafficChanged('d_gib', base.d)) payload.d = giBToBytes(values.d_gib)

    const expiredAt = toExpiredAt(values)
    if (expiredAt !== base.expired_at) payload.expired_at = expiredAt

    const balance = yuanToCents(values.balance_yuan)
    if (balance !== base.balance) payload.balance = balance
    const commissionBalance = yuanToCents(values.commission_balance_yuan)
    if (commissionBalance !== base.commission_balance) {
      payload.commission_balance = commissionBalance
    }

    // 设备数 / 限速在用户购买套餐时也会被后端改写（OrderService），同样只在改过时提交
    const nullable = <T,>(v: T | null | undefined) => v ?? null
    if (nullable(values.device_limit) !== nullable(base.device_limit)) {
      payload.device_limit = nullable(values.device_limit)
    }
    if (nullable(values.speed_limit) !== nullable(base.speed_limit)) {
      payload.speed_limit = nullable(values.speed_limit)
    }
    if (nullable(values.commission_rate) !== nullable(base.commission_rate)) {
      payload.commission_rate = nullable(values.commission_rate)
    }
    if (nullable(values.discount) !== nullable(base.discount)) {
      payload.discount = nullable(values.discount)
    }
    if ((values.commission_type ?? 0) !== (base.commission_type ?? 0)) {
      payload.commission_type = values.commission_type ?? 0
    }
    // 空字符串与 null 等价：后端 ConvertEmptyStringsToNull 会把 '' 存成 null
    if ((values.remarks || null) !== (base.remarks || null)) {
      payload.remarks = values.remarks || null
    }

    setSubmitting(true)
    try {
      await updateUser(payload)
      message.success(tr('common.saved'))
      onSaved()
      onClose()
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        // updateUser 传了 handle422，拦截器不弹 422，这里必须自己把错误展示出来：
        // 能对上输入框的标在表单上，对不上的合并成一条提示，不能静默丢掉。
        const mapped: { name: keyof FormValues; errors: string[] }[] = []
        const unmapped: string[] = []
        for (const [name, errors] of Object.entries(error.fieldErrors ?? {})) {
          const target = FIELD_ERROR_TARGET[name]
          if (target) mapped.push({ name: target, errors })
          else unmapped.push(errors.join(tr('common.listSeparator')))
        }
        if (mapped.length > 0) form.setFields(mapped)
        if (unmapped.length > 0 || mapped.length === 0) {
          message.error(unmapped.join(tr('common.sentenceSeparator')) || error.message)
        }
      }
      // 其他错误（含 abort(500,'邮箱已被使用') 这类业务错误）已由拦截器弹出
    } finally {
      setSubmitting(false)
    }
  }

  const neverExpire = Form.useWatch('neverExpire', form)
  const discount = Form.useWatch('discount', form)
  const loadingDetail = detailState.status === 'loading'

  return (
    <Modal
      open={open}
      title={
        user ? (
          <span className="user-page-modal-title">
            <span>{tr('users.editUser')}{user.id}</span>
            <Typography.Text type="secondary" className="user-page-modal-subtitle" ellipsis>
              {user.email}
            </Typography.Text>
          </span>
        ) : (
          tr('users.editUserLabel')
        )
      }
      onCancel={onClose}
      onOk={handleSubmit}
      okText={tr('common.save')}
      cancelText={tr('common.cancel')}
      confirmLoading={submitting}
      // 详情没成功加载前不许保存（见 DetailState 注释）
      okButtonProps={{ disabled: !base }}
      width={760}
      destroyOnHidden
      mask={{ closable: false }}
      // body 限高 100vh - 240 后弹窗最高约 100vh - 112（头 + 尾约 128px），top 56 让长弹窗上下各留 56px；
      // 默认 top 100 时底部只剩约 12px，遮罩还会多出一截滚动。不用 centered：切换内容时弹窗会上下跳
      style={{ top: 56 }}
      styles={{ body: { maxHeight: 'calc(100vh - 240px)', overflowY: 'auto' } }}
    >
      {detailState.status === 'error' ? (
        // 加载失败时它是弹窗里唯一的内容，不留下边距，上下才对称
        <Alert
          type="error"
          showIcon
          title={tr('users.couldNotLoadUserDetailsSaving')}
          description={
            <div className="user-page-alert-body">
              <p>{detailState.message}</p>
              <p>
                {tr('users.toPreventIncompleteDataFromOverwriting')}
              </p>
            </div>
          }
          action={
            <Button size="small" onClick={() => setReloadSeq((n) => n + 1)}>
              {tr('common.retry')}
            </Button>
          }
        />
      ) : (
        <Spin spinning={loadingDetail}>
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 20 }}
            title={tr('users.inheritedFieldsHint')}
            // 说明默认只露一行，需要时展开：完整显示时手机上要占掉 7 行，把表单挤到下面
            description={
              <Typography.Paragraph
                className="user-page-alert-collapse"
                ellipsis={{
                  rows: 1,
                  expandable: 'collapsible',
                  symbol: (expanded) => (expanded ? tr('users.collapse') : tr('users.showDetails')),
                }}
              >
                {tr('users.changingThePlanSelectsItsAccess')}
              </Typography.Paragraph>
            }
          />

          {/* 加载中禁用整个表单：Spin 只挡鼠标，挡不住键盘 Tab 进输入框 */}
          <Form<FormValues>
            form={form}
            layout="vertical"
            preserve={false}
            disabled={loadingDetail}
          >
            <FormSection title={tr('users.account')} first>
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="email"
                    label={tr('common.email')}
                    rules={[
                      { required: true, message: tr('common.enterYourEmail') },
                      { type: 'email', message: tr('common.enterAValidEmailAddress') },
                    ]}
                  >
                    <Input placeholder={tr('terms.userEmailExample')} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="password"
                    label={tr('users.newPassword')}
                    tooltip={tr('users.leaveBlankToKeepThePassword')}
                    rules={[{ min: 8, message: tr('common.useAtLeast8Characters') }]}
                  >
                    <Input.Password placeholder={tr('users.leaveBlankToKeepUnchanged')} autoComplete="new-password" />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item name="verification_status" label={tr('users.verificationStatus')}>
                    <Select options={getVerificationOptions()} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item label={tr('users.lastSignInIp')} htmlFor="last_login_ip">
                    <Input
                      id="last_login_ip"
                      readOnly
                      value={lastLoginIp ?? ''}
                      placeholder="-"
                      title={lastLoginIp || undefined}
                      suffix={lastLoginIp ? (
                        <Typography.Text copyable={{ text: lastLoginIp, tooltips: [tr('users.copyIp'), tr('common.copied')] }} />
                      ) : <span />}
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item name="remarks" label={tr('common.notes')}>
                <Input.TextArea autoSize={{ minRows: 3, maxRows: 10 }} placeholder={tr('users.administratorsOnly')} />
              </Form.Item>
            </FormSection>

            <FormSection title={tr('settings.subscriptions')}>
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="plan_id"
                    label={tr('common.plan')}
                    tooltip={tr('users.clearValueHint')}
                  >
                    <Select
                      allowClear
                      placeholder={tr('users.noActivePlan')}
                      onChange={(id) => {
                        const selected = plans?.find((plan) => plan.id === id)
                        form.setFieldValue('group_id', (id ?? null) === base?.plan_id
                          ? base?.group_id : selected?.group_id ?? null)
                      }}
                      style={{ width: '100%' }}
                      options={(plans ?? []).map((p) => ({
                        value: p.id,
                        label: p.name,
                      }))}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item name="group_id" label={tr('common.accessGroup')}>
                    <Select
                      allowClear
                      showSearch={{ optionFilterProp: 'label' }}
                      placeholder={tr('users.noAccessGroup')}
                      options={groups?.map(({ id, name }) => ({ value: id, label: name }))}
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  {/*
                    长期有效时只是把日期框藏起来（hidden 仍保留字段注册和原值，关掉开关原日期还在），
                    换成一个只读的「长期有效」，免得界面上同时出现「长期有效」和一个具体到期日。
                    提交仍走 toExpiredAt，neverExpire 优先。
                  */}
                  <Form.Item name="expired_at" label={tr('users.expires')} hidden={!!neverExpire}>
                    <DatePicker showTime style={{ width: '100%' }} placeholder={tr('common.noSubscription')} />
                  </Form.Item>
                  <Form.Item label={tr('users.expires')} hidden={!neverExpire}>
                    <Input disabled value={tr('common.noExpiry')} />
                  </Form.Item>
                </Col>
              </Row>
              <SettingSwitch
                name="neverExpire"
                title={tr('common.noExpiry')}
                description={tr('users.ignoreTheSelectedExpiryDateTurn')}
              />
            </FormSection>

            <FormSection title={tr('plans.trafficAndLimits')}>
              <Row gutter={16}>
                <Col xs={24} sm={8}>
                  <Form.Item name="transfer_enable_gib" label={tr('plans.trafficQuota')}>
                    <UnitNumber unit={tr('units.GB')} min={0} step={1} />
                  </Form.Item>
                </Col>
                <Col xs={12} sm={8}>
                  <Form.Item name="u_gib" label={tr('users.uploadUsed')}>
                    <UnitNumber unit={tr('units.GB')} min={0} step={0.01} />
                  </Form.Item>
                </Col>
                <Col xs={12} sm={8}>
                  <Form.Item name="d_gib" label={tr('users.downloadUsed')}>
                    <UnitNumber unit={tr('units.GB')} min={0} step={0.01} />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={16}>
                <Col xs={12} sm={12}>
                  <Form.Item name="device_limit" label={tr('plans.deviceLimit')}>
                    <UnitNumber unit={tr('plans.devices')} min={0} placeholder={tr('common.unlimited')} />
                  </Form.Item>
                </Col>
                <Col xs={12} sm={12}>
                  <Form.Item name="speed_limit" label={tr('common.speedLimit')}>
                    <UnitNumber unit={tr('units.Mbps')} min={0} placeholder={tr('common.unlimited')} />
                  </Form.Item>
                </Col>
              </Row>
            </FormSection>

            <FormSection title={tr('users.fundsReferrals')}>
              <Row gutter={16}>
                <Col xs={12} sm={12}>
                  <Form.Item name="balance_yuan" label={tr('promo.balance')}>
                    <UnitNumber unit="¥" unitBefore min={0} step={0.01} precision={2} />
                  </Form.Item>
                </Col>
                <Col xs={12} sm={12}>
                  <Form.Item name="commission_balance_yuan" label={tr('users.commissionBalance')}>
                    <UnitNumber unit="¥" unitBefore min={0} step={0.01} precision={2} />
                  </Form.Item>
                </Col>
              </Row>
              {/* 这一行两项都带 extra，高度一致，不会把下一行挤歪 */}
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="commission_rate"
                    label={tr('users.referralRate')}
                    tooltip={tr('users.commissionThisUserEarnsOnOrders')}
                    rules={[{ type: 'number', min: 0, max: 100, message: '0-100' }]}
                    extra={tr('users.blankOr0UseTheGlobal')}
                  >
                    <UnitNumber unit="%" min={0} max={100} placeholder={tr('users.globalDefault')} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="discount"
                    label={tr('users.personalDiscount')}
                    tooltip={tr('users.discountPercentHint')}
                    rules={[{ type: 'number', min: 0, max: 100, message: '0-100' }]}
                    extra={discountHint(discount)}
                  >
                    <UnitNumber unit="%" min={0} max={100} placeholder={tr('users.none')} />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="commission_type"
                    label={tr('users.commissionMode')}
                    tooltip={tr('users.eligibleOrdersHint')}
                  >
                    <Select
                      style={{ width: '100%' }}
                      options={[
                        { value: 0, label: tr('plans.useGlobalSettings') },
                        { value: 1, label: tr('users.everyOrder') },
                        { value: 2, label: tr('settings.firstPaymentOnly') },
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    name="invite_user_email"
                    label={tr('users.inviterEmail')}
                    tooltip={tr('users.alwaysSavedClearToRemoveTheLabel')}
                  >
                    <Input placeholder={tr('commission.noInviter')} allowClear />
                  </Form.Item>
                </Col>
              </Row>
            </FormSection>

            <FormSection title={tr('users.permissionsStatus')}>
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <SettingSwitch
                    name="banned"
                    title={tr('bulk.ban')}
                    description={tr('users.alsoSignOutAllSessions')}
                  />
                </Col>
                <Col xs={24} sm={12}>
                  <SettingSwitch name="is_admin" title={tr('layout.administrator')} description={tr('users.canAccessTheAdminPanel')} />
                </Col>
              </Row>
              {/*
                后端 StaffRoute：工单、公告之外，员工还能调 user/update、user/ban、user/sendMail。
                这是授权开关，说明必须写全，所以单独占一整行，不挤在三分之一宽的卡片里折成三行
              */}
              <SettingSwitch
                name="is_staff"
                title={tr('users.staffSupport')}
                description={tr('users.staffAccessHint')}
              />
            </FormSection>
          </Form>
        </Spin>
      )}
    </Modal>
  )
}
