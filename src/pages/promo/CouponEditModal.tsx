import { tr } from '@/i18n'
import { useEffect, useRef, useState } from 'react'
import {
  Alert,
  Col,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Segmented,
  Select,
  message,
} from 'antd'
import {
  AppstoreAddOutlined,
  InfoCircleOutlined,
  TagOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import dayjs, { type Dayjs } from 'dayjs'
import { fetchPlans } from '@/api/plan'
import { getOrderPeriods } from '@/api/order'
import {
  getCouponTypes,
  describeCouponRate,
  generateCouponsBatch,
  parseJsonArray,
  saveCoupon,
  type AdminCoupon,
  type CouponSavePayload,
} from '@/api/promo'
import { centsToYuan, yuanToCents } from '@/lib/format'
import { downloadText } from '@/lib/download'
import FormSection from '@/components/FormSection'
import './PromoPages.css'

interface FormValues {
  mode: 'single' | 'batch'
  name: string
  type: 1 | 2
  /** type=1 时是元，type=2 时是百分比 */
  value: number
  range: [Dayjs, Dayjs]
  // 这几个字段在表单里用 undefined 表示「不限」；提交时才转成后端要的 null。
  // antd 的 setFieldsValue 类型不接受 `T | null`。
  limit_use?: number
  limit_use_with_user?: number
  limit_plan_ids?: number[]
  limit_period?: string[]
  code?: string
  generate_count?: number
}

interface Props {
  open: boolean
  coupon: AdminCoupon | null
  onClose: () => void
  onSaved: () => void
}

/**
 * 编辑时只提交相对打开弹窗时**有改动**的限制字段，没改的整个省略（后端就不会动这一列）。
 *
 * 原因见 CouponSavePayload 的注释：显式传 null 会把列写成 NULL。
 * limit_plan_ids / limit_period 被写成 NULL = 取消限制；limit_use 是**剩余**次数，
 * 把列表快照里的旧值写回去，等于把这段时间被用掉的次数又送了回去。
 * 回填本身也做对了（见 toPlanIds），这里是第二道保险：哪怕回填出了偏差，没改就不会覆盖。
 *
 * 不用 form.isFieldTouched 判断「动没动」：setFieldsValue 回填时 rc-field-form 会把值有变化的
 * 字段标成 touched，回填完所有字段都是 touched。直接和回填时的原值比较才可靠。
 */
const LIMIT_KEYS = [
  'limit_use',
  'limit_use_with_user',
  'limit_plan_ids',
  'limit_period',
] as const

type LimitKey = (typeof LIMIT_KEYS)[number]
type LimitPayload = Pick<CouponSavePayload, LimitKey>

/** 减免比例达到这个值要二次确认（填 50 以上 = 五折以下） */
const LARGE_RATE = 50

/**
 * 限定套餐回填成多选值。下拉选项的 value 是数字 p.id，历史数据里 id 可能存成字符串，
 * 不转数字就对不上选项。后端 in_array 是宽松比较，转成数字再提交也不影响校验。
 */
function toPlanIds(raw: AdminCoupon['limit_plan_ids']): number[] {
  return parseJsonArray(raw)
    .map(Number)
    .filter((id) => Number.isFinite(id))
}

function toPeriods(raw: AdminCoupon['limit_period']): string[] {
  return parseJsonArray(raw).map(String)
}

/** 表单里的限制字段 → 提交形态：空值 / 空数组都是 null（= 不限） */
function normalizeLimits(v: Pick<FormValues, LimitKey>): Required<LimitPayload> {
  return {
    limit_use: v.limit_use ?? null,
    limit_use_with_user: v.limit_use_with_user ?? null,
    limit_plan_ids: v.limit_plan_ids && v.limit_plan_ids.length > 0 ? v.limit_plan_ids : null,
    limit_period: v.limit_period && v.limit_period.length > 0 ? v.limit_period : null,
  }
}

/** 打开弹窗时回填的原值，按同样的规则规整，供提交时比对 */
function originalLimits(c: AdminCoupon): Required<LimitPayload> {
  return normalizeLimits({
    limit_use: c.limit_use ?? undefined,
    limit_use_with_user: c.limit_use_with_user ?? undefined,
    limit_plan_ids: toPlanIds(c.limit_plan_ids),
    limit_period: toPeriods(c.limit_period),
  })
}

function sameLimit(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    // 多选的先后顺序没有意义
    const x = a.map(String).sort()
    const y = b.map(String).sort()
    return x.length === y.length && x.every((item, i) => item === y[i])
  }
  return a === b
}

/**
 * 放在 <Form> 里面、跟表单项同一次提交挂载，挂载时执行一次回填。
 *
 * 不在外层 useEffect([open]) 里 setFieldsValue：Modal(destroyOnHidden，旧名 destroyOnClose) 的内容比外层 effect
 * 晚一拍才挂载，开发环境 StrictMode 又会把新挂载的 Form.Item 卸载再装回，preserve={false}
 * 的字段卸载时会被重置成 initialValues —— 外层早先填进去的值全丢，编辑弹窗打开是空的。
 * 放在这里，StrictMode 重放 effect 时会再填一次；生产环境行为不变。
 */
function FillOnMount({ fill }: { fill: () => void }) {
  const fillRef = useRef(fill)
  fillRef.current = fill
  useEffect(() => {
    fillRef.current()
  }, [])
  return null
}

/** 有风险的设置先让管理员确认一次，返回是否继续。okText 跟主按钮的动词一致（保存 / 创建 / 生成） */
function confirmRisky(lines: string[], okText: string): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      title: tr('coupons.reviewTheseSettings'),
      content: (
        <ul style={{ paddingLeft: 18, margin: 0 }}>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ),
      okText,
      okButtonProps: { danger: true },
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    })
  })
}

export default function CouponEditModal({ open, coupon, onClose, onSaved }: Props) {
  const [form] = Form.useForm<FormValues>()
  const [submitting, setSubmitting] = useState(false)
  const isEdit = coupon !== null
  const mode = Form.useWatch('mode', form) ?? 'single'
  const type = Form.useWatch('type', form) ?? 1
  const rate = Form.useWatch('value', form)

  const { data: plans } = useQuery({
    queryKey: ['plans'],
    queryFn: fetchPlans,
    enabled: open,
  })

  // 每次打开弹窗（表单重新挂载）时回填，见 FillOnMount
  function fillForm() {
    if (coupon) {
      form.setFieldsValue({
        mode: 'single',
        name: coupon.name,
        type: coupon.type as 1 | 2,
        // type=1 库里是分，表单显示元；type=2 就是百分比原值
        value: coupon.type === 1 ? centsToYuan(coupon.value) : coupon.value,
        range: [dayjs(coupon.started_at * 1000), dayjs(coupon.ended_at * 1000)],
        limit_use: coupon.limit_use ?? undefined,
        limit_use_with_user: coupon.limit_use_with_user ?? undefined,
        // 必须按真实值回填：以前这里固定留空，下拉框显示「不限」，保存时又发了 null，
        // 受限券一编辑就变成全站通用券。模型 cast 成 array 通常是数组，也兼容 JSON 字符串。
        limit_plan_ids: toPlanIds(coupon.limit_plan_ids),
        limit_period: toPeriods(coupon.limit_period),
        code: coupon.code,
      })
    } else {
      form.resetFields()
      form.setFieldsValue({
        mode: 'single',
        type: 1,
        generate_count: 10,
        range: [dayjs(), dayjs().add(1, 'month')],
      } as FormValues)
    }
  }

  async function handleOk() {
    let values: FormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    // 限制字段：新增时空值发 null（= 不限）；编辑时没改动的整个省略，见 LIMIT_KEYS
    const limits: LimitPayload = normalizeLimits(values)
    if (coupon) {
      const original = originalLimits(coupon)
      for (const key of LIMIT_KEYS) {
        if (sameLimit(limits[key], original[key])) delete limits[key]
      }
    }

    // 二次确认：大比例减免（新填或改过比例时）；编辑时主动清空了原有的限定范围
    const risky: string[] = []
    const rateChanged =
      !coupon || values.type !== coupon.type || Math.round(values.value) !== coupon.value
    if (values.type === 2 && values.value >= LARGE_RATE && rateChanged) {
      const v = values.value
      const actual = describeCouponRate(v)
      // 「误读」= 把减免比例当成打几折（填 55 以为是 5.5 折）。只有误读和实际折数不同才提示；
      // 填 50 时两者恰好都是 5 折，再说「不是 5 折」反而把正确理解否定掉了。
      const misread = describeCouponRate(100 - v)
      risky.push(
        tr('coupons.discountSummary', { discount: v, percent: 100 - v, price: actual, note: v < 100 && misread !== actual ? tr('coupons.misreadDiscount', { price: misread }) : '' }),
      )
    }
    if (
      coupon &&
      limits.limit_plan_ids === null &&
      toPlanIds(coupon.limit_plan_ids).length > 0
    ) {
      risky.push(tr('coupons.clearPlansWarning'))
    }
    if (
      coupon &&
      limits.limit_period === null &&
      toPeriods(coupon.limit_period).length > 0
    ) {
      risky.push(tr('coupons.clearCyclesWarning'))
    }
    const confirmOkText = coupon
      ? tr('common.confirmSave')
      : values.mode === 'batch'
        ? tr('coupons.confirmGeneration')
        : tr('coupons.confirmCreation')
    if (risky.length > 0 && !(await confirmRisky(risky, confirmOkText))) return

    setSubmitting(true)
    try {
      const base = {
        name: values.name,
        type: values.type,
        // type=1 提交分；type=2 提交百分比整数
        value:
          values.type === 1 ? yuanToCents(values.value) : Math.round(values.value),
        started_at: Math.floor(values.range[0].valueOf() / 1000),
        ended_at: Math.floor(values.range[1].valueOf() / 1000),
        ...limits,
      }

      if (!isEdit && values.mode === 'batch') {
        const total = values.generate_count!
        const csv = await generateCouponsBatch({
          ...base,
          generate_count: total,
        })
        downloadText(csv, `v2board-coupons-${total}.csv`)
        message.success(tr('coupons.generatedCount', { total }))
      } else {
        await saveCoupon({
          ...(coupon ? { id: coupon.id } : {}),
          ...base,
          ...(values.code ? { code: values.code } : {}),
        })
        message.success(isEdit ? tr('common.saved') : tr('common.created'))
      }
      onSaved()
      onClose()
    } catch {
      // 拦截器已提示
    } finally {
      setSubmitting(false)
    }
  }

  const isBatch = mode === 'batch' && !isEdit

  return (
    <Modal
      open={open}
      title={isEdit ? tr('coupons.editCoupon', { name: coupon!.name }) : tr('coupons.newCoupon')}
      onCancel={onClose}
      onOk={handleOk}
      confirmLoading={submitting}
      okText={isEdit ? tr('common.save') : isBatch ? tr('coupons.generateAndDownload') : tr('common.create')}
      cancelText={tr('common.cancel')}
      width={640}
      mask={{ closable: false }}
      destroyOnHidden
      styles={{ body: { maxHeight: 'calc(100vh - 240px)', overflowY: 'auto' } }}
    >
      <Form<FormValues> form={form} layout="vertical" preserve={false} className="promo-form">
        <FillOnMount fill={fillForm} />

        <FormSection title={tr('settings.basicInformation')} first>
          {!isEdit && (
            <Form.Item name="mode" label={tr('coupons.creationMode')}>
              <Segmented
                block
                className="promo-mode"
                options={[
                  { value: 'single', label: tr('coupons.single'), icon: <TagOutlined /> },
                  { value: 'batch', label: tr('coupons.bulkGeneration'), icon: <AppstoreAddOutlined /> },
                ]}
              />
            </Form.Item>
          )}

          {isBatch && (
            <Alert
              type="warning"
              showIcon
              title={tr('coupons.bulkCsvHint')}
              description={tr('coupons.saveCodesWarning')}
            />
          )}

          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="name"
                label={tr('common.name')}
                rules={[{ required: true, message: tr('common.enterAName') }]}
              >
                <Input placeholder={tr('coupons.forExampleNewYearOffer')} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              {isBatch && (
                <Form.Item
                  name="generate_count"
                  label={tr('common.quantity')}
                  tooltip={tr('coupons.maximum500')}
                  rules={[
                    { required: true, message: tr('common.enterAQuantity') },
                    { type: 'number', min: 1, max: 500, message: '1-500' },
                  ]}
                >
                  <InputNumber min={1} max={500} suffix={tr('coupons.items')} style={{ width: '100%' }} />
                </Form.Item>
              )}
              {mode === 'single' && (
                <Form.Item
                  name="code"
                  label={tr('coupons.couponCode')}
                  tooltip={isEdit ? undefined : tr('coupons.leaveBlankForARandom8')}
                >
                  <Input className="mono" placeholder={tr('coupons.leaveBlankToGenerate')} />
                </Form.Item>
              )}
            </Col>
          </Row>
        </FormSection>

        <FormSection
          title={tr('coupons.discountDetails')}
          description={tr('coupons.fixedDiscountHint')}
        >
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="type"
                label={tr('coupons.discountType')}
                rules={[{ required: true, message: tr('common.selectAType') }]}
              >
                <Segmented
                  block
                  options={Object.entries(getCouponTypes()).map(([v, l]) => ({
                    value: Number(v),
                    label: l,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="value"
                // type=2 是「减免」比例：CouponService 把 total * value / 100 当优惠额，
                // 叫「折扣比例」会让人把 90 当成九折，实际是一折
                label={type === 1 ? tr('orders.discountAmount') : tr('coupons.discountRate')}
                rules={[
                  { required: true, message: tr('coupons.enterAValue') },
                  { type: 'number', min: 0, message: tr('coupons.cannotBeNegative') },
                  ...(type === 2
                    ? [{ type: 'number' as const, max: 100, message: tr('coupons.maximum100') }]
                    : []),
                ]}
              >
                <InputNumber
                  min={0}
                  max={type === 2 ? 100 : undefined}
                  step={type === 1 ? 0.01 : 1}
                  precision={type === 1 ? 2 : 0}
                  prefix={type === 1 ? '¥' : undefined}
                  suffix={type === 2 ? '%' : undefined}
                  placeholder={type === 1 ? '0.00' : tr('coupons.forExample1010Off')}
                  style={{ width: '100%' }}
                />
              </Form.Item>
            </Col>
          </Row>
          {type === 2 && (
            <div
              className={`promo-hint${
                typeof rate === 'number' && rate >= LARGE_RATE ? ' is-warning' : ''
              }`}
            >
              {typeof rate === 'number' && rate >= LARGE_RATE ? (
                <WarningOutlined className="promo-hint-icon" />
              ) : (
                <InfoCircleOutlined className="promo-hint-icon" />
              )}
              <span>
                {tr('coupons.enterThePercentageToSubtract10')}
                {typeof rate === 'number' && (
                  <>
                    {tr('coupons.current')}
                    <strong>
                      {tr('coupons.off', { discount: rate, price: describeCouponRate(rate) })}
                    </strong>
                  </>
                )}
              </span>
            </div>
          )}
        </FormSection>

        <FormSection
          title={tr('coupons.validityAndUsageLimits')}
          description={
            // 后端每用一次就把 limit_use 减 1（CouponService::use），编辑时看到的是剩余次数
            isEdit
              ? tr('coupons.eachUseReducesTheRemainingCount')
              : tr('coupons.leaveBlankForUnlimitedUses')
          }
        >
          <Form.Item
            name="range"
            label={tr('common.validityPeriod')}
            rules={[{ required: true, message: tr('coupons.selectAValidityPeriod') }]}
          >
            <DatePicker.RangePicker showTime style={{ width: '100%' }} />
          </Form.Item>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item name="limit_use" label={isEdit ? tr('coupons.usesLeft') : tr('coupons.totalUses')}>
                <InputNumber min={0} suffix={tr('settings.attempts')} style={{ width: '100%' }} placeholder={tr('common.unlimited')} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="limit_use_with_user" label={tr('coupons.usesPerUser')}>
                <InputNumber min={0} suffix={tr('settings.attempts')} style={{ width: '100%' }} placeholder={tr('common.unlimited')} />
              </Form.Item>
            </Col>
          </Row>
        </FormSection>

        <FormSection title={tr('coupons.eligibility')} description={tr('coupons.leaveBlankToAllowAllPlans')}>
          <Form.Item name="limit_plan_ids" label={tr('coupons.eligiblePlans')}>
            <Select
              mode="multiple"
              allowClear
              placeholder={tr('common.unlimited')}
              showSearch={{ optionFilterProp: 'label' }}
              style={{ width: '100%' }}
              options={(plans ?? []).map((p) => ({ value: p.id, label: p.name }))}
            />
          </Form.Item>
          <Form.Item name="limit_period" label={tr('coupons.eligibleCycles')}>
            <Select
              mode="multiple"
              allowClear
              placeholder={tr('common.unlimited')}
              showSearch={{ optionFilterProp: 'label' }}
              style={{ width: '100%' }}
              options={Object.entries(getOrderPeriods()).map(([v, l]) => ({
                value: v,
                label: l,
              }))}
            />
          </Form.Item>
        </FormSection>
      </Form>
    </Modal>
  )
}
