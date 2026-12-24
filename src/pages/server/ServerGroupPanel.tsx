import { tr } from '@/i18n'
import { useState } from 'react'
import { Button, Form, Input, Modal, Typography, message } from 'antd'
import { ProTable, type ProColumns } from '@ant-design/pro-components/table'
import { DeleteOutlined, EditOutlined, PlusOutlined, ReloadOutlined } from '@ant-design/icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  dropServerGroup,
  fetchServerGroups,
  saveServerGroup,
  type ServerGroup,
} from '@/api/server'
import RowActions from '@/components/RowActions'
import './ServerPage.css'

/** 计数列：0 显示成次要色，其余等宽数字 */
function CountCell({ value }: { value: number | undefined }) {
  const n = value ?? 0
  return (
    <Typography.Text className="tabular-nums" type={n === 0 ? 'secondary' : undefined}>
      {n}
    </Typography.Text>
  )
}

export default function ServerGroupPanel() {
  const qc = useQueryClient()
  const [form] = Form.useForm<{ name: string }>()
  const [editing, setEditing] = useState<ServerGroup | null | undefined>(undefined)
  /**
   * 弹窗表单的初始值。不能在打开前调 form.setFieldsValue：弹窗 destroyOnHidden +
   * preserve={false}，表单挂载时 rc-field-form 会把上次卸载的字段重置成 initialValues，
   * 提前塞进去的值会被冲掉（开发模式 StrictMode 下连第一次打开都是空的）。
   */
  const [initial, setInitial] = useState<{ name?: string }>({})
  const [submitting, setSubmitting] = useState(false)

  const { data: groups, isFetching } = useQuery({
    queryKey: ['server-groups'],
    queryFn: fetchServerGroups,
  })

  const reload = () => qc.invalidateQueries({ queryKey: ['server-groups'] })

  async function handleOk() {
    let values: { name: string }
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSubmitting(true)
    try {
      await saveServerGroup({
        ...(editing ? { id: editing.id } : {}),
        name: values.name,
      })
      message.success(editing ? tr('common.saved') : tr('common.created'))
      reload()
      setEditing(undefined)
      form.resetFields()
    } catch {
      // 拦截器已提示
    } finally {
      setSubmitting(false)
    }
  }

  const columns: ProColumns<ServerGroup>[] = [
    {
      title: tr('terms.id'),
      dataIndex: 'id',
      width: 72,
      render: (_, row) => <span className="tabular-nums">{row.id}</span>,
    },
    {
      title: tr('common.name'),
      dataIndex: 'name',
      ellipsis: true,
      render: (_, row) => <span className="server-page-strong">{row.name}</span>,
    },
    {
      title: tr('servers.users'),
      dataIndex: 'user_count',
      width: 110,
      align: 'right',
      render: (_, row) => <CountCell value={row.user_count} />,
    },
    {
      title: tr('servers.nodeCount'),
      dataIndex: 'server_count',
      width: 110,
      align: 'right',
      render: (_, row) => <CountCell value={row.server_count} />,
    },
    {
      title: tr('common.actions'),
      key: 'option',
      valueType: 'option',
      width: 146,
      fixed: 'right',
      // 紧挨着右对齐的数字列，多留一点左边距
      className: 'server-page-op-col',
      render: (_, row) => (
        <RowActions
          actions={[
            {
              key: 'rename',
              label: tr('servers.rename'),
              icon: <EditOutlined />,
              onClick: () => {
                setInitial({ name: row.name })
                setEditing(row)
              },
            },
            {
              key: 'delete',
              label: tr('common.delete'),
              icon: <DeleteOutlined />,
              danger: true,
              iconOnly: true,
              onClick: () =>
                Modal.confirm({
                  title: tr('servers.deleteAccessGroup', { name: row.name }),
                  content:
                    tr('servers.removeThisGroupFromAllNodes'),
                  okText: tr('common.confirmDeletion'),
                  okButtonProps: { danger: true },
                  onOk: async () => {
                    await dropServerGroup(row.id)
                    message.success(tr('common.deleted'))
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
      <ProTable<ServerGroup>
        rowKey="id"
        loading={isFetching}
        dataSource={groups ?? []}
        columns={columns}
        search={false}
        pagination={false}
        scroll={{ x: 560 }}
        options={{ density: false, fullScreen: true, setting: true, reload: false }}
        headerTitle={
          <span className="server-page-title">
            <span>{tr('servers.allAccessGroups')}</span>
            <Typography.Text type="secondary" className="server-page-title-sub">
              {tr('servers.accessGroupsDescription')}
            </Typography.Text>
          </span>
        }
        toolBarRender={() => [
          <Button key="reload" icon={<ReloadOutlined />} onClick={reload}>
            {tr('common.refresh')}
          </Button>,
          <Button
            key="add"
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => {
              setInitial({})
              setEditing(null)
            }}
          >
            {tr('servers.addAccessGroup')}
          </Button>,
        ]}
      />

      <Modal
        open={editing !== undefined}
        title={editing ? tr('servers.renameAccessGroup', { id: editing.id }) : tr('servers.addAccessGroup')}
        onCancel={() => setEditing(undefined)}
        onOk={handleOk}
        okText={editing ? tr('common.save') : tr('common.create')}
        cancelText={tr('common.cancel')}
        confirmLoading={submitting}
        width={520}
        destroyOnHidden
        mask={{ closable: false }}
      >
        {/* 后端 GroupController::save 只读 name，没有其它可配项 */}
        <Form form={form} layout="vertical" preserve={false} initialValues={initial}>
          <Form.Item
            name="name"
            label={tr('servers.groupName')}
            rules={[{ required: true, message: tr('servers.enterAGroupName') }]}
            extra={
              editing
                ? tr('servers.renamingDoesNotAffectLinkedPlans')
                : tr('servers.assignGroupHint')
            }
          >
            <Input placeholder={tr('servers.forExampleStandard')} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  )
}
