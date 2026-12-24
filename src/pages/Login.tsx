import { tr, useLanguage } from '@/i18n'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import { useEffect, useState } from 'react'
import { Button, Form, Input, Typography, message } from 'antd'
import { LockOutlined, UserOutlined } from '@ant-design/icons'
import { ApiError } from '@/api/client'
import { NotAdminError, useAuth } from '@/auth/AuthContext'
import { settings } from '@/settings'
import './Login.css'

interface LoginForm {
  email: string
  password: string
}

export default function Login() {
  const language = useLanguage()
  const [form] = Form.useForm<LoginForm>()
  useEffect(() => {
    document.title = tr('auth.signIn') + ' · ' + settings.title
    // 只刷新已经显示的校验错误，保留登录信息和未校验字段。
    const invalid = form.getFieldsError().filter(({ errors }) => errors.length)
    if (invalid.length) void form.validateFields(invalid.map(({ name }) => name)).catch(() => {})
  }, [form, language])
  const { signIn } = useAuth()
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(values: LoginForm) {
    setSubmitting(true)
    try {
      await signIn(values.email, values.password)
      message.success(tr('auth.signedIn'))
    } catch (error) {
      if (error instanceof NotAdminError) {
        // 客户端判定，不经过 axios 拦截器，这里必须自己提示
        message.error(error.message)
      } else if (error instanceof ApiError && error.status === 422) {
        // 登录请求带了 handle422（api/auth.ts），拦截器不弹 422，逐字段错误落到表单上。
        // 后端返回的 key 是任意字符串，只认本表单确实存在的字段，其余走兜底提示
        // （error.message 已被拦截器换成第一条字段错误，不是 Laravel 那句英文套话）。
        const formFields: (keyof LoginForm)[] = ['email', 'password']
        const fields = Object.entries(error.fieldErrors ?? {})
          .filter(([name]) => formFields.includes(name as keyof LoginForm))
          .map(([name, errors]) => ({
            name: name as keyof LoginForm,
            errors,
          }))
        if (fields.length > 0) {
          form.setFields(fields)
        } else {
          message.error(error.message)
        }
      }
      // 其余错误（含密码错误的 HTTP 500、超时）已由拦截器统一弹出，不重复提示
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="login-page"
      style={
        settings.backgroundUrl
          ? { backgroundImage: `url(${JSON.stringify(settings.backgroundUrl)})` }
          : undefined
      }
    >
      <div className="login-panel">
        <LanguageSwitcher />
        <div className="login-brand">
          {settings.logo ? (
            // no-referrer：logo 常放在外部图床，别让 Referer 把后台地址（secure_path）带过去
            <img className="login-logo" src={settings.logo} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span className="login-mark">
              {(settings.title || 'V').trim().charAt(0).toUpperCase()}
            </span>
          )}
          <Typography.Title level={3} className="login-title">
            {settings.title}
          </Typography.Title>
          <Typography.Text type="secondary">{tr('auth.signInToTheAdminPanel')}</Typography.Text>
        </div>

        <Form<LoginForm>
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
          requiredMark={false}
          size="large"
        >
          <Form.Item
            name="email"
            label={tr('common.email')}
            rules={[
              { required: true, message: tr('common.enterYourEmail') },
              { type: 'email', message: tr('common.enterAValidEmailAddress') },
            ]}
          >
            <Input
              prefix={<UserOutlined className="login-input-icon" />}
              placeholder={tr('terms.adminEmailExample')}
              autoComplete="username"
            />
          </Form.Item>

          <Form.Item
            name="password"
            label={tr('common.password')}
            rules={[
              { required: true, message: tr('common.enterYourPassword') },
              // 后端 AuthLogin.php 要求至少 8 位，前端先挡一道省一次往返
              { min: 8, message: tr('common.useAtLeast8Characters') },
            ]}
          >
            <Input.Password
              prefix={<LockOutlined className="login-input-icon" />}
              placeholder={tr('common.enterYourPassword')}
              autoComplete="current-password"
            />
          </Form.Item>

          <Button
            type="primary"
            htmlType="submit"
            loading={submitting}
            block
            className="login-submit"
          >
            {tr('auth.signIn')}
          </Button>
        </Form>

        <div className="login-footer">{tr('common.version', { version: settings.version })}</div>
      </div>
    </div>
  )
}
