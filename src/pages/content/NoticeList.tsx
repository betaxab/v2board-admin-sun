import { tr } from '@/i18n'
import { useRef, useState } from 'react'
import {
  Button,
  Card,
  Col,
  Form,
  Grid,
  type FormInstance,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
  message,
} from 'antd'
import {
  DeleteOutlined,
  EditOutlined,
  LinkOutlined,
  PictureOutlined,
  PlusOutlined,
  ReloadOutlined,
} from '@ant-design/icons'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  dropNotice,
  fetchNotices,
  saveNotice,
  toggleNoticeShow,
  type AdminNotice,
} from '@/api/promo'
import { formatTime } from '@/lib/format'
import RowActions from '@/components/RowActions'
import './ContentPages.css'

/** tags 在库里是 varchar，实际存 JSON 字符串 */
function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw as string[]
  if (typeof raw === 'string' && raw.trim() !== '') {
    try {
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed.map(String) : [raw]
    } catch {
      return [raw]
    }
  }
  return []
}

/**
 * 列表里的正文摘要：去掉 HTML 标签和常见 Markdown 记号只留文字（React 会转义，纯展示用）。
 * 先去标签再解实体，解出来的「<」不会被当成标签；行首记号要在合并空白之前去，否则认不出行首。
 */
function excerpt(content: string | null | undefined): string {
  if (!content) return ''
  return content
    .replace(/<[^>]*>/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // [文字](链接)、![图](地址)
    .replace(/^\s*(?:[-*_]\s*){3,}$/gm, '') // 分隔线 --- / ***
    .replace(/^\s*(?:[-+*]|\d+[.)]|#{1,6}|>)\s+/gm, '') // 列表、标题、引用
    .replace(/\*\*|__|~~|[*`]/g, '') // 粗体、删除线、行内代码
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

/**
 * 手机上标题列的宽度：表格可视宽度（100vw − 页面左右留白 2×16 − 卡片内边距 2×16 − 边框 2）
 * 再减去固定在右侧的操作列 80，标题正好铺到固定列之前，不被它盖住，省略号也看得见。
 */
const COMPACT_TITLE_WIDTH = 'calc(100vw - 146px)'

interface FormValues {
  title: string
  content: string
  img_url: string | null
  tags: string[] | null
}

/** 允许渲染成链接的地址协议 */
const SAFE_URL = /^https?:\/\//i

/** 空值占位「-」（有值的次要列用 .content-muted，对比度更高） */
const Muted = () => <Typography.Text type="secondary">-</Typography.Text>

export default function NoticeList() {
  const qc = useQueryClient()
  const formRef = useRef<FormInstance<FormValues>>(null)
  /**
   * 正在切换「显示」的行（可以同时有多行），开关上显示 loading、期间不可再点。
   * 后端 notice/show 是取反：连点两下等于没改，数据过期时还会反成相反的状态。
   */
  const [toggling, setToggling] = useState<ReadonlySet<number>>(() => new Set())
  /** 弹窗对应的公告：null 新增；关闭动画结束（afterClose）才清空，动画期间标题和按钮不跳变 */
  const [editing, setEditing] = useState<AdminNotice | null | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  /** 手机宽度：操作列只留图标，标题列收窄到固定列之前，不被遮住 */
  const compact = Grid.useBreakpoint().sm === false

  const { data: notices, isFetching } = useQuery({
    queryKey: ['notices'],
    queryFn: fetchNotices,
  })

  const reload = () => qc.invalidateQueries({ queryKey: ['notices'] })

  function openEditor(row: AdminNotice | null) {
    setEditing(row)
    setOpen(true)
  }

  /*
   * 表单回填：每次打开弹窗都挂载一张新表单（destroyOnHidden + key），用它自己的 FormInstance（经 ref 取），
   * 值走 initialValues。
   * - 原写法（共享 useForm 实例 + useEffect 里 setFieldsValue）在开发环境的 StrictMode 下会被清空：
   *   新挂载的 Form 被模拟卸载再挂载一次，preserve={false} 的字段被重置回 initialValues（空），
   *   实测 dev 下编辑弹窗每次都是空的。
   * - 共享实例 + initialValues 也不行：字段卸载时会被重置成「上一张表单」的 initialValues 留在 store 里，
   *   下一张表单挂载时 store 优先 —— 实测生产构建里编辑第二行显示的是第一行、新增显示上一条的内容。
   * 每张表单一个实例，挂载时 store 为空，initialValues 在两种环境下都准确。
   */
  const initialValues: Partial<FormValues> | undefined = editing
    ? {
        title: editing.title,
        content: editing.content,
        img_url: editing.img_url,
        tags: parseTags(editing.tags),
      }
    : undefined

  async function toggleShow(row: AdminNotice) {
    if (toggling.has(row.id)) return
    setToggling((prev) => new Set(prev).add(row.id))
    try {
      // 后端是取反
      await toggleNoticeShow(row.id)
      message.success(tr('common.updated'))
      reload()
    } catch {
      // 拦截器已提示
    } finally {
      setToggling((prev) => {
        const next = new Set(prev)
        next.delete(row.id)
        return next
      })
    }
  }

  async function handleOk() {
    const form = formRef.current
    if (!form) return
    let values: FormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }
    setSubmitting(true)
    try {
      await saveNotice({
        ...(editing ? { id: editing.id } : {}),
        title: values.title,
        content: values.content,
        // 后端是 nullable|url —— 空字符串会 422，必须转 null
        img_url: values.img_url?.trim() ? values.img_url.trim() : null,
        tags: values.tags && values.tags.length > 0 ? values.tags : null,
      })
      message.success(editing ? tr('content.announcementSaved') : tr('content.announcementPublished'))
      reload()
      setOpen(false)
    } catch {
      // 拦截器已提示
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Card
        title={
          <span className="content-card-title">
            <span>{tr('content.allAnnouncements')}</span>
            <Typography.Text type="secondary" className="content-card-desc">
              {notices ? tr('content.noticeCount', { total: notices.length }) : ''}{tr('content.allResultsNewestIdFirst')}
            </Typography.Text>
          </span>
        }
        extra={
          <Space size={8}>
            <Button icon={<ReloadOutlined />} onClick={reload}>
              {tr('common.refresh')}
            </Button>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => openEditor(null)}
            >
              {tr('content.newAnnouncement')}
            </Button>
          </Space>
        }
      >
        <Table<AdminNotice>
          rowKey="id"
          loading={isFetching}
          dataSource={notices ?? []}
          pagination={false}
          // 桌面：定宽列合计 704 + 标题最少 216 = 920，1280 宽屏（表格可用 958）不出现横向滚动。
          // 手机：标题列宽 = 表格可视宽度 − 操作列，正好铺到固定列之前（见 COMPACT_TITLE_WIDTH）；
          // 这里的 x 按标题最窄 160 算，列宽合计更大时表格按合计撑开
          scroll={{ x: compact ? 760 : 920 }}
          columns={[
            {
              title: tr('terms.id'),
              dataIndex: 'id',
              width: 72,
              responsive: ['sm'],
              render: (v: number) => <span className="tabular-nums content-muted">{v}</span>,
            },
            {
              title: tr('common.title'),
              dataIndex: 'title',
              width: compact ? COMPACT_TITLE_WIDTH : undefined,
              ellipsis: true,
              render: (_, row) => {
                const sub = excerpt(row.content)
                return (
                  <div className="content-title-cell">
                    <span className="content-title-cell-main" title={row.title}>
                      {row.title}
                    </span>
                    {sub && <span className="content-title-cell-sub">{sub}</span>}
                  </div>
                )
              },
            },
            {
              title: tr('content.tags'),
              dataIndex: 'tags',
              width: 184,
              render: (raw) => {
                const tags = parseTags(raw)
                return tags.length > 0 ? (
                  <div className="content-tags">
                    {tags.map((t) => (
                      <Tag key={t} variant="filled">
                        {t}
                      </Tag>
                    ))}
                  </div>
                ) : (
                  <Muted />
                )
              },
            },
            {
              title: tr('content.image'),
              dataIndex: 'img_url',
              width: 96,
              render: (v: string | null) =>
                // 只有 http(s) 地址才渲染成可点链接：img_url 员工账号也能写（StaffRoute notice/save），
                // 后端只校验 nullable|url，不能指望它挡住 javascript: 之类的协议
                v && SAFE_URL.test(v) ? (
                  <a
                    className="content-img-link"
                    href={v}
                    target="_blank"
                    rel="noreferrer"
                    title={v}
                  >
                    <LinkOutlined />
                    {tr('common.view')}
                  </a>
                ) : (
                  <Muted />
                ),
            },
            {
              title: tr('common.updatedLabel'),
              dataIndex: 'updated_at',
              width: 160,
              className: 'content-nowrap',
              render: (v: number) => (
                <span className="tabular-nums content-muted">{formatTime(v)}</span>
              ),
            },
            {
              title: tr('common.visible'),
              dataIndex: 'show',
              width: 80,
              align: 'center',
              render: (_, row) => (
                <Switch
                  size="small"
                  checked={row.show === 1}
                  loading={toggling.has(row.id)}
                  onChange={() => void toggleShow(row)}
                />
              ),
            },
            {
              title: tr('common.actions'),
              key: 'actions',
              width: compact ? 80 : 112,
              fixed: 'right',
              render: (_, row) => (
                <RowActions
                  actions={[
                    {
                      key: 'edit',
                      label: tr('common.edit'),
                      icon: <EditOutlined />,
                      iconOnly: compact,
                      onClick: () => openEditor(row),
                    },
                    {
                      key: 'delete',
                      label: tr('common.delete'),
                      icon: <DeleteOutlined />,
                      danger: true,
                      iconOnly: true,
                      onClick: () =>
                        Modal.confirm({
                          title: tr('content.deleteThisAnnouncement'),
                          content: tr('content.deleteWarning', { title: row.title }),
                          okText: tr('common.confirmDeletion'),
                          okButtonProps: { danger: true },
                          onOk: async () => {
                            await dropNotice(row.id)
                            message.success(tr('common.deleted'))
                            reload()
                          },
                        }),
                    },
                  ]}
                />
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={open}
        title={
          editing ? (
            <>
              {tr('content.editAnnouncement')}
              <Typography.Text type="secondary" className="content-modal-id">
                #{editing.id}
              </Typography.Text>
            </>
          ) : (
            tr('content.newAnnouncement')
          )
        }
        onCancel={() => setOpen(false)}
        afterClose={() => setEditing(undefined)}
        onOk={handleOk}
        okText={editing ? tr('common.save') : tr('common.create')}
        cancelText={tr('common.cancel')}
        confirmLoading={submitting}
        width={760}
        mask={{ closable: false }}
        destroyOnHidden
        // 弹窗距顶约 100px、头尾约 140px，再留 40px：手机上底边（含圆角）不出视口，不会弹窗和页面双重滚动
        styles={{ body: { maxHeight: 'calc(100vh - 280px)', overflowY: 'auto' } }}
      >
        {/*
          编辑走 notice/save 带 id —— 路由里那个 notice/update 是死路由
          （NoticeController 没有 update 方法，实测 500）。
        */}
        <Form<FormValues>
          key={editing?.id ?? 'new'}
          ref={formRef}
          layout="vertical"
          preserve={false}
          initialValues={initialValues}
        >
          <Form.Item
            name="title"
            label={tr('common.title')}
            rules={[{ required: true, message: tr('content.enterATitle') }]}
          >
            <Input placeholder={tr('content.announcementTitle')} />
          </Form.Item>
          <Form.Item
            name="content"
            label={tr('navigation.content')}
            rules={[{ required: true, message: tr('content.enterTheContent') }]}
          >
            <Input.TextArea
              className="content-editor"
              autoSize={{ minRows: 10, maxRows: 20 }}
              placeholder={tr('common.announcementBodyHtmlSupported')}
            />
          </Form.Item>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item
                name="img_url"
                label={tr('content.imageUrl')}
                // 后端校验是 nullable|url，随便填非 URL 会 422
                rules={[{ type: 'url', message: tr('settings.enterAValidUrl') }]}
                tooltip={tr('content.imageHint')}
              >
                <Input
                  prefix={<PictureOutlined className="muted" />}
                  placeholder={tr('terms.urlExample')}
                  allowClear
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="tags" label={tr('content.tags')} tooltip={tr('content.separateWithEnterCommasOrSpaces')}>
                <Select
                  mode="tags"
                  style={{ width: '100%' }}
                  placeholder={tr('content.pressEnterToAddATag')}
                  tokenSeparators={[',', ' ']}
                />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </>
  )
}
