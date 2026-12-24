import { tr } from '@/i18n'
import { useMemo, useState } from 'react'
import {
  Badge,
  Button,
  Dropdown,
  Modal,
  Space,
  Switch,
  Tabs,
  Tag,
  Tooltip,
  Typography,
  message,
} from 'antd'
import { ProTable, type ProColumns } from '@ant-design/pro-components/table'
import {
  BranchesOutlined,
  CloudServerOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  EyeInvisibleOutlined,
  PlusOutlined,
  ReloadOutlined,
  TeamOutlined,
} from '@ant-design/icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  copyNode,
  dropNode,
  fetchNodes,
  fetchServerGroups,
  fetchServerRoutes,
  SERVER_PROTOCOLS,
  updateNodeShow,
  type ServerNode,
  type ServerProtocol,
} from '@/api/server'
import { formatTime } from '@/lib/format'
import RowActions from '@/components/RowActions'
import { PROTOCOL_COLORS, getProtocolLabels, getProtocolShortLabels } from './protocolSchema'
import NodeEditModal from './NodeEditModal'
import ServerGroupPanel from './ServerGroupPanel'
import ServerRoutePanel from './ServerRoutePanel'
import './ServerPage.css'

type DotStatus = 'success' | 'warning' | 'error' | 'default'

/**
 * 节点运行状态。available_status 由后端 mergeData 附加：
 *   0 = 最近 5 分钟没有心跳（未运行）
 *   1 = 有心跳但最近 5 分钟没上报流量（未使用或异常）
 *   2 = 运行正常
 * 老数据没有这个字段时退回看 last_push_at。
 */
function nodeStatus(row: ServerNode): { status: DotStatus; text: string } {
  switch (row.available_status) {
    case 2:
      return { status: 'success', text: tr('servers.healthy') }
    case 1:
      return { status: 'warning', text: tr('servers.noTrafficIdleOrUnavailable') }
    case 0:
      return { status: 'error', text: tr('system.stopped') }
    default:
      return row.last_push_at
        ? { status: 'success', text: tr('servers.healthy') }
        : { status: 'default', text: tr('servers.neverReported') }
  }
}

/** 一行放得下的 #id 标签组，超出的收成 +N（悬停看全部），保证行高一致 */
function IdTags({ ids, max = 3 }: { ids: number[]; max?: number }) {
  const shown = ids.slice(0, max)
  const rest = ids.slice(max)
  return (
    <span className="server-page-tags">
      {shown.map((g) => (
        <Tag key={g} variant="filled">
          #{g}
        </Tag>
      ))}
      {rest.length > 0 && (
        <Tooltip title={rest.map((g) => `#${g}`).join(tr('common.listSeparator'))}>
          <Tag variant="filled">+{rest.length}</Tag>
        </Tooltip>
      )}
    </span>
  )
}

function NodeTable() {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<{
    protocol: ServerProtocol
    node: ServerNode | null
  } | null>(null)

  const { data: nodes, isFetching } = useQuery({
    queryKey: ['server-nodes'],
    queryFn: fetchNodes,
  })

  const reload = () => qc.invalidateQueries({ queryKey: ['server-nodes'] })

  // 预取权限组 / 路由规则（和编辑弹窗、另外两个标签页同一个 queryKey）：
  // 弹窗打开时选项已在缓存里，多选框不会先闪一下裸 ID 再变成名称
  useQuery({ queryKey: ['server-groups'], queryFn: fetchServerGroups })
  useQuery({ queryKey: ['server-routes'], queryFn: fetchServerRoutes })

  /** 各协议的节点数，用于新增菜单里的计数 */
  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of nodes ?? []) {
      map.set(n.type, (map.get(n.type) ?? 0) + 1)
    }
    return map
  }, [nodes])

  function protocolCount(protocol: ServerProtocol) {
    const total = counts.get(protocol)
    return total ? tr('servers.existing', { total }) : '-'
  }

  /** 标题行的运行状态汇总 */
  const summary = useMemo(() => {
    const s = { success: 0, warning: 0, down: 0 }
    for (const n of nodes ?? []) {
      const st = nodeStatus(n).status
      if (st === 'success') s.success += 1
      else if (st === 'warning') s.warning += 1
      else s.down += 1
    }
    return s
  }, [nodes])

  const columns: ProColumns<ServerNode>[] = [
    {
      // 节点和连接地址平分固定列之外的空间。
      title: tr('navigation.nodes'),
      dataIndex: 'name',
      render: (_, row) => {
        const st = nodeStatus(row)
        return (
          <span className="server-page-node">
            <Tooltip
              title={
                <>
                  {st.text}
                  <br />
                  {tr('servers.lastHeartbeat')} {formatTime(row.last_check_at)}
                  <br />
                  {tr('servers.lastReport')} {formatTime(row.last_push_at)}
                </>
              }
            >
              <span className="server-page-node-dot">
                <Badge status={st.status} />
              </span>
            </Tooltip>
            <Typography.Text
              className="server-page-node-name"
              ellipsis={{ tooltip: row.node_name ? row.name + ' · ' + row.node_name : row.name }}
            >
              {row.name}
            </Typography.Text>
            {row.parent_id ? (
              <Tooltip title={tr('servers.childNodeHint', { id: row.parent_id })}>
                <Tag variant="filled" color="processing">
                  {tr('servers.childNode')}
                </Tag>
              </Tooltip>
            ) : null}
            {row.show !== 1 && (
              <Tooltip title={tr('servers.hiddenFromUsers')}>
                <EyeInvisibleOutlined className="server-page-hidden-icon" aria-label={tr('servers.hidden')} />
              </Tooltip>
            )}
          </span>
        )
      },
    },
    {
      // 各协议的 ID 各自从 1 起，单独一列没意义，跟在协议后面（「父节点 ID」填的就是它）
      title: tr('servers.protocolId'),
      dataIndex: 'type',
      width: 144,
      filters: SERVER_PROTOCOLS.map((p) => ({
        text: (
          <span className="server-page-filter-item">
            <Badge color={PROTOCOL_COLORS[p]} />
            {getProtocolShortLabels()[p]}
          </span>
        ),
        value: p,
      })),
      onFilter: (value, row) => row.type === value,
      // 8 个协议正好比默认的 264px 高一点，放开高度免得最后一项要在下拉里再滚动
      filterDropdownProps: { rootClassName: 'server-page-filter-dropdown' },
      render: (_, row) => (
        <span className="server-page-proto-cell">
          <Tag
            variant="filled"
            color={PROTOCOL_COLORS[row.type]}
            className="server-page-proto"
            data-proto={row.type}
          >
            {getProtocolShortLabels()[row.type] ?? row.type}
          </Tag>
          <Typography.Text type="secondary" className="server-page-proto-id">
            #{row.id}
          </Typography.Text>
        </span>
      ),
    },
    {
      // 主机名过长时仅截断主机名，保留端口和复制按钮。
      title: tr('servers.address'),
      dataIndex: 'host',
      render: (_, row) => (
        <span className="server-page-addr">
          <Typography.Text
            className="mono server-page-addr-host"
            ellipsis={{ tooltip: row.host }}
          >
            {row.host}
          </Typography.Text>
          <span className="mono server-page-addr-port">:{row.port}</span>
          <Typography.Text
            className="server-page-addr-copy"
            copyable={{
              text: `${row.host}:${row.port}`,
              tooltips: [tr('servers.copyAddress'), tr('common.copied')],
            }}
          />
        </span>
      ),
    },
    {
      title: tr('servers.serverPort'),
      dataIndex: 'server_port',
      width: 84,
      align: 'right',
      render: (_, row) => <span className="tabular-nums">{row.server_port}</span>,
    },
    {
      title: tr('common.multiplier'),
      dataIndex: 'rate',
      width: 60,
      align: 'right',
      render: (_, row) => {
        const r = Number(row.rate)
        return (
          <Typography.Text
            className="tabular-nums"
            type={r > 1 ? 'warning' : r < 1 ? 'success' : undefined}
          >
            {row.rate}×
          </Typography.Text>
        )
      },
    },
    {
      title: tr('servers.online'),
      dataIndex: 'online',
      width: 60,
      align: 'right',
      render: (_, row) =>
        row.online === null || row.online === undefined ? (
          <Typography.Text type="secondary">-</Typography.Text>
        ) : (
          <span className="tabular-nums">{row.online}</span>
        ),
    },
    {
      title: tr('common.visible'),
      dataIndex: 'show',
      width: 56,
      align: 'center',
      render: (_, row) => (
        <Switch
          size="small"
          checked={row.show === 1}
          aria-label={row.show === 1 ? tr('servers.hideNode') : tr('servers.showNode')}
          onChange={async (checked) => {
            // 节点的 update 是**设值**（和 coupon/notice 的取反不同）
            await updateNodeShow(row.type, row.id, checked ? 1 : 0)
            message.success(checked ? tr('servers.visible') : tr('servers.hidden'))
            reload()
          }}
        />
      ),
    },
    {
      title: tr('common.accessGroup'),
      dataIndex: 'group_id',
      width: 130,
      render: (_, row) =>
        row.group_id && row.group_id.length > 0 ? (
          <IdTags ids={row.group_id} />
        ) : (
          <Typography.Text type="danger">{tr('servers.unassigned')}</Typography.Text>
        ),
    },
    {
      title: tr('common.actions'),
      key: 'option',
      valueType: 'option',
      width: 132,
      fixed: 'right',
      render: (_, row) => (
        <RowActions
          inline={2}
          actions={[
            {
              key: 'edit',
              label: tr('common.edit'),
              icon: <EditOutlined />,
              onClick: () => setEditing({ protocol: row.type, node: row }),
            },
            {
              key: 'copy',
              label: tr('servers.duplicateHiddenByDefault'),
              icon: <CopyOutlined />,
              iconOnly: true,
              onClick: async () => {
                await copyNode(row.type, row.id)
                message.success(tr('servers.duplicateSuccess'))
                reload()
              },
            },
            {
              key: 'delete',
              label: tr('servers.deleteNode'),
              icon: <DeleteOutlined />,
              danger: true,
              iconOnly: true,
              onClick: () =>
                Modal.confirm({
                  title: tr('servers.deleteNodeLabel', { name: row.name }),
                  content:
                    tr('servers.historyRetentionWarning'),
                  okText: tr('common.confirmDeletion'),
                  okButtonProps: { danger: true },
                  onOk: async () => {
                    await dropNode(row.type, row.id)
                    message.success(tr('servers.nodeDeleted'))
                    reload()
                  },
                }),
            },
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <ProTable<ServerNode>
        rowKey={(row) => `${row.type}-${row.id}`}
        loading={isFetching}
        dataSource={nodes ?? []}
        columns={columns}
        search={false}
        pagination={false}
        tableLayout="fixed"
        // 固定列共 666px，节点和连接地址各至少 220px。
        scroll={{ x: 1106 }}
        rowClassName={(row) => (row.show === 1 ? '' : 'server-page-row-hidden')}
        options={{ density: false, fullScreen: true, setting: true, reload: false }}
        headerTitle={
          <span className="server-page-title">
            <span>{tr('servers.allNodes')}</span>
            <Typography.Text
              type="secondary"
              className="server-page-title-sub server-page-title-sub-collapsible"
            >
              {tr('servers.nodeCountSummary', { total: nodes?.length ?? 0 })}
            </Typography.Text>
            <span className="server-page-summary">
              <Tooltip title={tr('servers.heartbeatAndTrafficReportedWithin5')}>
                <Badge status="success" text={tr('servers.healthyLabel', { total: summary.success })} />
              </Tooltip>
              <Tooltip title={tr('servers.inactiveTrafficHint')}>
                <Badge status="warning" text={tr('servers.noTraffic', { total: summary.warning })} />
              </Tooltip>
              <Tooltip title={tr('servers.noHeartbeatInTheLast5')}>
                <Badge status="error" text={tr('servers.stopped', { total: summary.down })} />
              </Tooltip>
            </span>
          </span>
        }
        toolBarRender={() => [
          <Button key="reload" icon={<ReloadOutlined />} onClick={reload}>
            {tr('common.refresh')}
          </Button>,
          <Dropdown
            key="add"
            trigger={['click']}
            placement="bottomRight"
            menu={{
              items: [
                {
                  type: 'group',
                  label: tr('servers.selectProtocol'),
                  children: SERVER_PROTOCOLS.map((p) => ({
                    key: p,
                    icon: <Badge color={PROTOCOL_COLORS[p]} />,
                    label: (
                      <span className="server-page-add-item">
                        <span>{getProtocolLabels()[p]}</span>
                        <span className="server-page-add-count">
                          {protocolCount(p)}
                        </span>
                      </span>
                    ),
                  })),
                },
              ],
              onClick: ({ key }) =>
                setEditing({ protocol: key as ServerProtocol, node: null }),
            }}
          >
            <Button type="primary" icon={<PlusOutlined />}>
              <Space size={6}>
                {tr('servers.addNode')}
                <DownOutlined style={{ fontSize: 11 }} />
              </Space>
            </Button>
          </Dropdown>,
        ]}
      />

      {editing && (
        <NodeEditModal
          open
          protocol={editing.protocol}
          node={editing.node}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      )}
    </>
  )
}

export default function ServerPage() {
  return (
    <Tabs
      defaultActiveKey="nodes"
      items={[
        {
          key: 'nodes',
          label: tr('servers.nodeList'),
          icon: <CloudServerOutlined />,
          children: <NodeTable />,
        },
        {
          key: 'groups',
          label: tr('common.accessGroup'),
          icon: <TeamOutlined />,
          children: <ServerGroupPanel />,
        },
        {
          key: 'routes',
          label: tr('servers.routingRules'),
          icon: <BranchesOutlined />,
          children: <ServerRoutePanel />,
        },
      ]}
    />
  )
}
