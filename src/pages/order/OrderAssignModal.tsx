import { tr } from '@/i18n'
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
import { MailOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { fetchPlans, type AdminPlan } from '@/api/plan'
import { assignOrder, getOrderPeriods, type OrderPeriod } from '@/api/order'
import { formatMoney, yuanToCents } from '@/lib/format'
import './OrderPage.css'

interface FormValues {
  email: string
  plan_id: number
  period: OrderPeriod
  amount_yuan: number
}

interface Props {
  open: boolean
  onClose: () => void
  onDone: () => void
}

/** 套餐表里各周期的价格列名与 period 值同名，可以直接取 */
function planPrice(plan: AdminPlan | undefined, period: OrderPeriod) {
  if (!plan) return null
  const value = (plan as unknown as Record<string, number | null>)[period]
  return typeof value === 'number' ? value : null
}

export default function OrderAssignModal({ open, onClose, onDone }: Props) {
  const [form] = Form.useForm<FormValues>()
  const [submitting, setSubmitting] = useState(false)

  const {
    data: plans,
    isLoading: plansLoading,
    isError: plansError,
  } = useQuery({
    queryKey: ['plans'],
    queryFn: fetchPlans,
    enabled: open,
  })

  const planId = Form.useWatch('plan_id', form)
  const period = Form.useWatch('period', form)
  const selectedPlan = plans?.find((p) => p.id === planId)
  const suggestedCents = planPrice(selectedPlan, period)

  async function handleOk() {
    let values: FormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSubmitting(true)
    try {
      const tradeNo = await assignOrder({
        email: values.email,
        plan_id: values.plan_id,
        period: values.period,
        total_amount: yuanToCents(values.amount_yuan),
      })
      message.success(tr('orders.orderCreatedPendingPayment', { number: tradeNo }))
      onDone()
      onClose()
      form.resetFields()
    } catch {
      // 业务错误（用户不存在 / 已有待支付订单）由拦截器弹出
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      title={tr('orders.manualOrder')}
      onCancel={onClose}
      onOk={handleOk}
      okText={tr('orders.createOrder')}
      cancelText={tr('common.cancel')}
      confirmLoading={submitting}
      width={640}
      mask={{ closable: false }}
      destroyOnHidden
      className="order-page-assign"
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 20 }}
        title={tr('orders.newOrdersAwaitPaymentAndDo')}
        description={tr('orders.manualPaymentHint')}
      />

      <Form<FormValues> form={form} layout="vertical" preserve={false}>
        <Form.Item
          name="email"
          label={tr('common.userEmail')}
          rules={[
            { required: true, message: tr('orders.enterTheUserSEmail') },
            { type: 'email', message: tr('common.enterAValidEmailAddress') },
          ]}
          tooltip={tr('orders.theUserMustAlreadyExist')}
        >
          <Input
            placeholder={tr('terms.userEmailExample')}
            prefix={<MailOutlined className="order-page-icon" />}
            autoComplete="off"
          />
        </Form.Item>

        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item
              name="plan_id"
              label={tr('common.plan')}
              rules={[{ required: true, message: tr('orders.selectAPlan') }]}
            >
              <Select
                style={{ width: '100%' }}
                placeholder={tr('orders.chooseAPlan')}
                // 用 isLoading 而不是 !plans：请求失败时要停止转圈，而不是一直转下去
                loading={plansLoading}
                notFoundContent={plansError ? tr('orders.planLoadFailed') : undefined}
                showSearch={{ optionFilterProp: 'label' }}
                options={(plans ?? []).map((p) => ({ value: p.id, label: p.name }))}
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item
              name="period"
              label={tr('common.billingCycle')}
              rules={[{ required: true, message: tr('orders.selectABillingCycle') }]}
            >
              <Select
                style={{ width: '100%' }}
                placeholder={tr('orders.chooseACycle')}
                options={Object.entries(getOrderPeriods()).map(([v, l]) => ({
                  value: v,
                  label: l,
                }))}
              />
            </Form.Item>
          </Col>
        </Row>

        <Form.Item
          name="amount_yuan"
          label={tr('commission.orderAmount')}
          rules={[
            { required: true, message: tr('orders.enterAnAmount') },
            { type: 'number', min: 0, message: tr('orders.amountCannotBeNegative') },
          ]}
          // 两种提示用同一种包装，选了套餐前后字号不跳
          extra={
            suggestedCents !== null ? (
              <>
                {tr('orders.listPriceForThisCycle')}{' '}
                <span className="order-page-money">{formatMoney(suggestedCents)}</span>
                {tr('orders.customAmountHint')}
              </>
            ) : (
              <>{tr('orders.giftAmountHint')}</>
            )
          }
        >
          <InputNumber
            min={0}
            step={0.01}
            precision={2}
            prefix="¥"
            style={{ width: '100%' }}
            placeholder="0.00"
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
