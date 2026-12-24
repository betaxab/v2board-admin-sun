import { localized, tr } from '@/i18n'
import { useState } from 'react'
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
import { AppstoreAddOutlined, GiftOutlined, InfoCircleOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import dayjs, { type Dayjs } from 'dayjs'
import { fetchPlans } from '@/api/plan'
import {
  generateGiftcardsBatch,
  getGiftcardTypes,
  saveGiftcard,
} from '@/api/promo'
import { yuanToCents } from '@/lib/format'
import { downloadText } from '@/lib/download'
import FormSection from '@/components/FormSection'
import SettingSwitch from '@/components/SettingSwitch'
import './PromoPages.css'

type GiftcardType = 1 | 2 | 3 | 4 | 5

interface FormValues {
  mode: 'single' | 'batch'
  name: string
  type: GiftcardType
  /** type=1 时是元；type=2/5 是天；type=3 是 GB；type=4 不用填 */
  value?: number
  /** 仅 type=5：勾选才提交 value=0（永久套餐），见 VALUE_META[5] */
  permanent?: boolean
  plan_id?: number
  range: [Dayjs, Dayjs]
  limit_use: number | null
  code?: string
  generate_count?: number
}

interface Props {
  open: boolean
  onClose: () => void
  onSaved: () => void
}

/**
 * 各类型 value 的标签、单位与提示，口径来自 GiftcardGenerate.php + CSV 格式化逻辑。
 * 单位放在输入框的前缀/后缀里，label 不再重复写单位。
 */
const getValueMeta = localized((): Record<
  GiftcardType,
  { label: string; prefix?: string; suffix?: string; hint: string } | null
> => ({
  1: { label: tr('giftCards.faceValue'), prefix: '¥', hint: tr('giftCards.addsToTheUserSBalance') },
  2: { label: tr('promo.duration'), suffix: tr('common.days'), hint: tr('giftCards.extendsTheUserSSubscription') },
  3: { label: tr('promo.traffic'), suffix: tr('units.GB'), hint: tr('giftCards.increasesTheUserSTrafficQuota') },
  4: null, // 流量重置不需要 value
  // 不是「延长」：UserController::redeemgiftcard 只在用户没有套餐或套餐已过期时才生效，
  // 直接把套餐和到期时间覆盖成「兑换时刻 + value 天」；value == 0 则到期时间置空 = 永久。
  5: {
    label: tr('promo.duration'),
    suffix: tr('common.days'),
    hint: tr('giftCards.onlyForUsersWithoutAPlan'),
  },
}))

function confirmUnlimitedPermanent(): Promise<boolean> {
  return new Promise((resolve) => {
    Modal.confirm({
      title: tr('giftCards.unlimitedRedemptionsForALifetimePlan'),
      content:
        tr('giftCards.anyoneWithThisCodeCouldRedeem'),
      okText: tr('giftCards.generateAnyway'),
      okButtonProps: { danger: true },
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    })
  })
}

export default function GiftcardCreateModal({ open, onClose, onSaved }: Props) {
  const [form] = Form.useForm<FormValues>()
  const [submitting, setSubmitting] = useState(false)
  const mode = Form.useWatch('mode', form) ?? 'single'
  const type = (Form.useWatch('type', form) ?? 1) as GiftcardType
  const valueMeta = getValueMeta()[type]
  const permanentChecked = Form.useWatch('permanent', form) === true
  const isPermanent = type === 5 && permanentChecked

  const { data: plans } = useQuery({
    queryKey: ['plans'],
    queryFn: fetchPlans,
    enabled: open,
  })

  async function handleOk() {
    let values: FormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    // 只有显式勾选「永久」才发 value=0；没勾选时表单已要求至少 1 天
    const permanent = values.type === 5 && values.permanent === true
    if (permanent && values.limit_use == null && !(await confirmUnlimitedPermanent())) {
      return
    }
    setSubmitting(true)
    try {
      const base = {
        name: values.name,
        type: values.type,
        // type=1 后端按分存（CSV 里除以 100 显示）；其余类型是天/GB 原值
        ...(getValueMeta()[values.type]
          ? {
              value:
                values.type === 1
                  ? yuanToCents(values.value ?? 0)
                  : permanent
                    ? 0
                    : Math.round(values.value ?? 0),
            }
          : {}),
        ...(values.type === 5 ? { plan_id: values.plan_id ?? null } : {}),
        started_at: Math.floor(values.range[0].valueOf() / 1000),
        ended_at: Math.floor(values.range[1].valueOf() / 1000),
        limit_use: values.limit_use ?? null,
      }

      if (values.mode === 'batch') {
        const total = values.generate_count!
        const csv = await generateGiftcardsBatch({
          ...base,
          generate_count: total,
        })
        downloadText(csv, `v2board-giftcards-${total}.csv`)
        message.success(tr('giftCards.generatedCount', { total }))
      } else {
        await saveGiftcard({
          ...base,
          ...(values.code ? { code: values.code } : {}),
        })
        message.success(tr('giftCards.giftCardCreated'))
      }
      onSaved()
      onClose()
      form.resetFields()
    } catch {
      // 拦截器已提示
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      title={tr('giftCards.generateGiftCards')}
      onCancel={onClose}
      onOk={handleOk}
      confirmLoading={submitting}
      okText={mode === 'batch' ? tr('coupons.generateAndDownload') : tr('common.create')}
      cancelText={tr('common.cancel')}
      width={640}
      mask={{ closable: false }}
      destroyOnHidden
      styles={{ body: { maxHeight: 'calc(100vh - 240px)', overflowY: 'auto' } }}
    >
      <Form<FormValues>
        form={form}
        layout="vertical"
        preserve={false}
        className="promo-form"
        initialValues={{
          mode: 'single',
          type: 1,
          generate_count: 10,
          range: [dayjs(), dayjs().add(1, 'month')],
        }}
      >
        <FormSection title={tr('settings.basicInformation')} first>
          <Form.Item name="mode" label={tr('coupons.creationMode')}>
            <Segmented
              block
              className="promo-mode"
              options={[
                { value: 'single', label: tr('coupons.single'), icon: <GiftOutlined /> },
                { value: 'batch', label: tr('coupons.bulkGeneration'), icon: <AppstoreAddOutlined /> },
              ]}
            />
          </Form.Item>

          <Alert
            type="warning"
            showIcon
            title={tr('giftCards.codesAreReturnedOnlyOnce')}
            description={tr('giftCards.saveTheCodesFromTheCreation')}
          />

          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="name"
                label={tr('common.name')}
                rules={[{ required: true, message: tr('common.enterAName') }]}
              >
                <Input placeholder={tr('giftCards.forExampleEventReward')} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              {mode === 'batch' && (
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
                <Form.Item name="code" label={tr('giftCards.giftCardCode')} tooltip={tr('giftCards.leaveBlankForARandom16')}>
                  <Input className="mono" placeholder={tr('coupons.leaveBlankToGenerate')} />
                </Form.Item>
              )}
            </Col>
          </Row>
        </FormSection>

        <FormSection title={tr('giftCards.giftCardDetails')}>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="type"
                label={tr('common.type')}
                rules={[{ required: true, message: tr('common.selectAType') }]}
              >
                <Select
                  style={{ width: '100%' }}
                  options={Object.entries(getGiftcardTypes()).map(([v, l]) => ({
                    value: Number(v),
                    label: l,
                  }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              {valueMeta ? (
                <Form.Item
                  name="value"
                  label={valueMeta.label}
                  rules={
                    isPermanent
                      ? []
                      : [
                          { required: true, message: tr('coupons.enterAValue') },
                          // type=5 填 0 在后端等于永久套餐，不能让它混在普通天数里被随手填出来
                          ...(type === 5
                            ? [
                                {
                                  type: 'number' as const,
                                  min: 1,
                                  // 要在半列宽里一行放下，不然最后一个字会单独折到第二行
                                  message: tr('giftCards.minimum1DayForALifetime'),
                                },
                              ]
                            : []),
                        ]
                  }
                >
                  <InputNumber
                    // 不在输入框上卡 min=1：否则填 0 会被静默吞掉、只提示「请输入数值」，
                    // 让校验规则给出「要永久请打开永久套餐」的明确提示
                    min={0}
                    step={type === 1 ? 0.01 : 1}
                    precision={type === 1 ? 2 : 0}
                    prefix={valueMeta.prefix}
                    // 永久卡不看天数，后缀「天」也去掉
                    suffix={isPermanent ? undefined : valueMeta.suffix}
                    disabled={isPermanent}
                    placeholder={isPermanent ? tr('giftCards.lifetimeNoValueRequired') : type === 1 ? '0.00' : undefined}
                    style={{ width: '100%' }}
                  />
                </Form.Item>
              ) : (
                // 流量重置卡没有 value；占住右半列，保持和其它类型同样的两列栅格
                <Form.Item label={tr('giftCards.faceValue')}>
                  <Input disabled placeholder={tr('giftCards.noValueNeeded')} />
                </Form.Item>
              )}
            </Col>
          </Row>

          {type === 5 && (
            // 紧挨着它影响的「时长」：时长的校验错误就是让人来打开这个开关
            <SettingSwitch
              name="permanent"
              title={tr('giftCards.lifetimePlan')}
              description={tr('giftCards.clearTheExpiryDateOnRedemption')}
              onChange={(checked) => {
                if (checked) {
                  // 永久卡不看天数：清掉已填的值和它的校验错误，避免看起来像「N 天」
                  form.setFields([{ name: 'value', value: undefined, errors: [] }])
                }
              }}
            />
          )}

          <div className="promo-hint">
            <InfoCircleOutlined className="promo-hint-icon" />
            <span>
              {isPermanent
                ? tr('giftCards.onlyForUsersWithNoPlan')
                : valueMeta
                  ? valueMeta.hint
                  : tr('giftCards.trafficResetCardsHaveNoFace')}
            </span>
          </div>

          {type === 5 && (
            <>
              <Form.Item
                name="plan_id"
                label={tr('giftCards.targetPlan')}
                rules={[{ required: true, message: tr('giftCards.planDurationCardsRequireAPlan') }]}
              >
                <Select
                  placeholder={tr('orders.chooseAPlan')}
                  style={{ width: '100%' }}
                  options={(plans ?? []).map((p) => ({ value: p.id, label: p.name }))}
                />
              </Form.Item>
              {isPermanent && (
                <Alert
                  type="error"
                  showIcon
                  title={tr('giftCards.thisCardGrantsALifetimePlan')}
                  description={tr('giftCards.lifetimeRedemptionWarning')}
                />
              )}
            </>
          )}
        </FormSection>

        <FormSection title={tr('coupons.validityAndUsageLimits')} description={tr('giftCards.leaveBlankForUnlimitedRedemptions')}>
          <Row gutter={16}>
            <Col xs={24} md={16}>
              <Form.Item
                name="range"
                label={tr('common.validityPeriod')}
                rules={[{ required: true, message: tr('coupons.selectAValidityPeriod') }]}
              >
                <DatePicker.RangePicker showTime style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={24} md={8}>
              <Form.Item name="limit_use" label={tr('giftCards.redemptionLimit')}>
                <InputNumber min={1} suffix={tr('settings.attempts')} style={{ width: '100%' }} placeholder={tr('common.unlimited')} />
              </Form.Item>
            </Col>
          </Row>
        </FormSection>
      </Form>
    </Modal>
  )
}
