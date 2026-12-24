import { tr } from '@/i18n'
import { Alert, Card, Descriptions, Typography } from 'antd'
import { ENDPOINT_COUNT } from '@/api/endpoints'
import { adminApiBase, securePath, uiBasePath } from '@/settings'
import type { NavItem } from '@/layout/navigation'

/**
 * 未实现页面的占位。Phase 0 用它把完整信息架构立起来，
 * 后续阶段逐个替换成真页面。
 *
 * 顺带把运行期契约信息显示出来 —— 部署后打开任意页面就能确认
 * secure_path 是否正确注入、API 基址是否拼对，不用翻控制台。
 */
export default function Placeholder({ item }: { item: NavItem }) {
  return (
    <Card>
      <Typography.Title level={4}>{item.label}</Typography.Title>
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        title={tr('about.plannedForPhase', { phase: item.phase })}
      />
      <Descriptions
        column={1}
        size="small"
        bordered
        items={[
          {
            key: 'securePath',
            label: tr('terms.securePath'),
            children: securePath ? (
              <Typography.Text code>{securePath}</Typography.Text>
            ) : (
              <Typography.Text type="danger">
                {tr('about.missingSettings')}
              </Typography.Text>
            ),
          },
          {
            key: 'apiBase',
            label: tr('about.adminApiBaseUrl'),
            children: <Typography.Text code>{adminApiBase}</Typography.Text>,
          },
          {
            key: 'uiBase',
            label: tr('about.uiBasePath'),
            children: <Typography.Text code>{uiBasePath}</Typography.Text>,
          },
          {
            key: 'endpoints',
            label: tr('about.registeredEndpoints'),
            children: tr('about.endpointCount', { total: ENDPOINT_COUNT }),
          },
        ]}
      />
    </Card>
  )
}
