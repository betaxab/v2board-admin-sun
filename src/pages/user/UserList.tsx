import { tr } from '@/i18n'
import { useCallback, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { fetchServerGroups } from '@/api/server'
import { ProTable, type ActionType } from '@ant-design/pro-components/table'
import {
  Button,
  Dropdown,
  Grid,
  Modal,
  Space,
  Tooltip,
  Typography,
  message,
} from 'antd'
import {
  BarChartOutlined,
  DeleteOutlined,
  DownOutlined,
  DownloadOutlined,
  EditOutlined,
  ExclamationCircleFilled,
  MailOutlined,
  PlusOutlined,
  ReloadOutlined,
  ShoppingOutlined,
  StopOutlined,
  SyncOutlined,
} from '@ant-design/icons'
import { ADMIN_ENDPOINTS } from '@/api/endpoints'
import { proTableRequest } from '@/api/request'
import {
  deleteUser,
  dumpUsersCSV,
  resetUserSecret,
  type AdminUser,
  type UserFilter,
} from '@/api/user'
import { downloadText } from '@/lib/download'
import RowActions from '@/components/RowActions'
import { USER_COLUMNS_HIDDEN_BY_DEFAULT, buildUserColumns } from './columns'
import UserFilterBar from './UserFilterBar'
import UserEditModal from './UserEditModal'
import UserGenerateModal from './UserGenerateModal'
import BulkActionModal, { type BulkAction } from './BulkActionModal'
import './UserList.css'

/** 列显示设置（哪些列隐藏）记在本机，刷新后保留 */
const COLUMNS_STATE_KEY = 'v2board_admin_v2_user_columns'

/**
 * 操作列宽度。宽屏：「编辑」+「⋮」（重置订阅 / 删除收进菜单）；
 * 手机：只有一个「⋮」，让 ID + 邮箱 + 操作列能在 390 宽下一屏放下。
 */
const ACTION_COLUMN_WIDTH = { wide: 88, narrow: 52 }

export default function UserList() {
  const navigate = useNavigate()
  const { data: groups = [] } = useQuery({ queryKey: ['server-groups'], queryFn: fetchServerGroups })
  const tableRef = useRef<ActionType>(null)
  const [filters, setFilters] = useState<UserFilter[]>([])
  const [editing, setEditing] = useState<AdminUser | null>(null)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [bulkAction, setBulkAction] = useState<BulkAction | null>(null)
  const [exporting, setExporting] = useState(false)

  const screens = Grid.useBreakpoint()
  // 手机上（< md）不固定左侧列，操作按钮只显示图标，否则固定列会占满整屏
  const wide = screens.md !== false
  const columns = buildUserColumns({ pin: wide, groups })
  const actionWidth = wide ? ACTION_COLUMN_WIDTH.wide : ACTION_COLUMN_WIDTH.narrow
  /**
   * 默认显示的列（含操作列）宽度之和。表格用 table-layout: fixed，
   * 容器更宽时按比例拉伸；在列设置里打开更多列、总宽超过它时自动出现横向滚动。
   */
  const tableMinWidth =
    columns
      .filter(
        (c) => !(USER_COLUMNS_HIDDEN_BY_DEFAULT as readonly unknown[]).includes(c.key),
      )
      .reduce((sum, c) => sum + (typeof c.width === 'number' ? c.width : 0), 0) + actionWidth

  const reload = useCallback(() => {
    tableRef.current?.reload()
  }, [])

  async function handleResetSecret(row: AdminUser) {
    Modal.confirm({
      title: tr('users.resetSubscriptionTitle', { email: row.email }),
      icon: <ExclamationCircleFilled />,
      content:
        tr('users.resetTokenWarning'),
      okText: tr('users.confirmReset'),
      okButtonProps: { danger: true },
      onOk: async () => {
        await resetUserSecret(row.id)
        message.success(tr('users.subscriptionReset'))
        reload()
      },
    })
  }

  async function handleDelete(row: AdminUser) {
    Modal.confirm({
      title: tr('users.deleteUser', { email: row.email }),
      icon: <ExclamationCircleFilled />,
      content:
        tr('users.thisPermanentlyDeletesTheUserOrders'),
      okText: tr('common.confirmDeletion'),
      okButtonProps: { danger: true },
      onOk: async () => {
        await deleteUser(row.id)
        message.success(tr('users.userDeleted'))
        reload()
      },
    })
  }

  async function handleExport() {
    setExporting(true)
    try {
      // 注意：导出同样是按**当前筛选条件**，不是按勾选行
      const csv = await dumpUsersCSV({ filter: filters })
      // 行数从 CSV 内容本身算，不用表格的 total —— 后者是上一次列表请求的结果，
      // 用户改了条件没点查询时会对不上（实测过：CSV 有 28 行却提示"已导出 0 个"）。
      const rows = csv
        .split('\n')
        .filter((line) => line.trim() !== '').length - 1 // 减掉表头
      const count = Math.max(0, rows)
      downloadText(csv, `v2board-users-${count}.csv`)
      message.success(tr('users.exportedUsers', { total: count }))
    } catch {
      // 拦截器已提示
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      <UserFilterBar groups={groups} value={filters} onChange={setFilters} onSearch={() => tableRef.current?.reload(true)} />

      <ProTable<AdminUser>
        actionRef={tableRef}
        rowKey="id"
        columns={[
          ...columns,
          {
            title: tr('common.actions'),
            key: 'option',
            valueType: 'option',
            // 宽屏：「编辑」文字按钮 +「⋮」；手机：只有「⋮」（编辑也在菜单里），见 ACTION_COLUMN_WIDTH
            width: actionWidth,
            fixed: 'right',
            render: (_, row) => (
              <span className={`user-page-actions${wide ? '' : ' is-touch'}`}>
                {/* 重置订阅 / 删除都收进「更多」：两者都会让用户的订阅立即失效，危险动作不该直接露在行里 */}
                <RowActions
                  inline={wide ? 1 : 0}
                  actions={[
                    {
                      key: 'edit',
                      label: tr('common.edit'),
                      icon: wide ? undefined : <EditOutlined />,
                      onClick: () => setEditing(row),
                    },
                    {
                      key: 'orders',
                      label: tr('users.viewOrders'),
                      icon: <ShoppingOutlined />,
                      onClick: () => navigate('/order?user_id=' + row.id),
                    },
                    {
                      key: 'traffic',
                      label: tr('users.trafficHistory'),
                      icon: <BarChartOutlined />,
                      onClick: () => navigate('/node-traffic?user_id=' + row.id),
                    },
                    {
                      key: 'reset',
                      label: tr('users.resetSubscription'),
                      icon: <SyncOutlined />,
                      onClick: () => handleResetSecret(row),
                    },
                    {
                      key: 'del',
                      label: tr('users.deleteUserLabel'),
                      icon: <DeleteOutlined />,
                      danger: true,
                      divider: true,
                      onClick: () => handleDelete(row),
                    },
                  ]}
                />
              </span>
            ),
          },
        ]}
        request={async (params, sort) => {
          const { current, pageSize } = params
          const result = await proTableRequest<AdminUser>(
            ADMIN_ENDPOINTS.user.fetch,
            {
              current,
              pageSize,
              // 后端要的是 filter[n][key|condition|value]，
              // 由 axios 的 Laravel 风格序列化器展开（见 api/serialize.ts）
              filter: filters.length > 0 ? filters : undefined,
            },
            sort as Record<string, 'ascend' | 'descend' | null>,
          )
          return result as { data: AdminUser[]; total: number; success: boolean }
        }}
        // 后端 pageSize < 10 会被强制改成 10，所以不提供更小的选项
        pagination={{
          defaultPageSize: 20,
          pageSizeOptions: [10, 20, 50, 100],
          showSizeChanger: true,
          showTotal: (t) => tr('users.userCount', { total: t }),
        }}
        search={false}
        // 手机上全屏没有意义，省下的位置让工具栏排成一行
        options={{ density: false, fullScreen: wide, setting: true, reload: false }}
        columnsState={{
          persistenceKey: COLUMNS_STATE_KEY,
          persistenceType: 'localStorage',
          defaultValue: Object.fromEntries(
            USER_COLUMNS_HIDDEN_BY_DEFAULT.map((key) => [key, { show: false }]),
          ),
        }}
        scroll={{ x: tableMinWidth }}
        dateFormatter="string"
        headerTitle={
          <Space size={10} wrap>
            <span>{tr('users.allUsers')}</span>
            <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {tr('users.bulkActionsApplyToFilteredResults')}
            </Typography.Text>
          </Space>
        }
        // 手机上刷新只显示图标（带 tooltip），导出收进「批量操作」菜单（它同样按筛选结果），
        // 这样工具栏在 360 / 375 宽下也能和列设置排成一行
        toolBarRender={() => [
          <Tooltip key="reload" title={wide ? undefined : tr('common.refresh')}>
            <Button icon={<ReloadOutlined />} onClick={reload} aria-label={wide ? undefined : tr('common.refresh')}>
              {wide && tr('common.refresh')}
            </Button>
          </Tooltip>,
          wide && (
            <Button
              key="export"
              icon={<DownloadOutlined />}
              loading={exporting}
              onClick={handleExport}
            >
              {tr('users.exportCsv')}
            </Button>
          ),
          <Dropdown
            key="bulk"
            // 必须显式指定 click：antd Dropdown 默认 hover 触发，
            // 鼠标扫过就展开一个含「批量删除」的菜单太容易误触。
            trigger={['click']}
            menu={{
              // 菜单里刻意不显示数量：那个数字只能取自上一次列表请求，
              // 用户改了筛选条件没点查询时就是错的。准确数量由弹窗打开时
              // 按当前条件重新查询后给出。
              items: [
                  ...(wide
                    ? []
                    : [
                        {
                          key: 'export',
                          icon: <DownloadOutlined />,
                          label: exporting ? tr('users.exporting') : tr('users.exportFilteredResultsToCsv'),
                          disabled: exporting,
                        },
                        { type: 'divider' as const },
                      ]),
                {
                  key: 'sendMail',
                  icon: <MailOutlined />,
                  label: tr('users.emailFilteredUsers'),
                },
                {
                  key: 'ban',
                  icon: <StopOutlined />,
                  label: tr('users.banFilteredUsers'),
                  danger: true,
                },
                { type: 'divider' },
                {
                  key: 'allDel',
                  icon: <DeleteOutlined />,
                  label: tr('users.deleteFilteredUsers'),
                  danger: true,
                },
              ],
              onClick: ({ key }) => {
                if (key === 'export') void handleExport()
                else setBulkAction(key as BulkAction)
              },
            }}
          >
            <Button>
              <Space size={4}>
                {tr('users.bulkActions')}
                <DownOutlined />
              </Space>
            </Button>
          </Dropdown>,
          <Button
            key="add"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setGenerateOpen(true)}
          >
            {tr('users.generateUsers')}
          </Button>,
        ].filter(Boolean)}
      />

      <UserEditModal
        open={editing !== null}
        user={editing}
        onClose={() => setEditing(null)}
        onSaved={reload}
      />

      <UserGenerateModal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        onDone={reload}
      />

      <BulkActionModal
        action={bulkAction}
        filters={filters}
        onClose={() => setBulkAction(null)}
        onDone={reload}
      />
    </>
  )
}
