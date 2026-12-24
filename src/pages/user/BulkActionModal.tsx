import { localized, tr } from '@/i18n'
import { filterContains } from '@/api/conditions'
import { useMemo, useState } from 'react'
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  Modal,
  Spin,
  Tag,
  Typography,
  message,
} from 'antd'
import { ExclamationCircleOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { ApiError } from '@/api/client'
import {
  banUsersByFilter,
  clearUnknownOutcome,
  deleteUsersByFilter,
  fetchUsers,
  recentUnknownOutcome,
  rememberUnknownOutcome,
  sendMailByFilter,
  type UnknownOutcomeKind,
  type UserFilter,
} from '@/api/user'
import { formatTime } from '@/lib/format'
import './UserList.css'

export type BulkAction = 'ban' | 'allDel' | 'sendMail'

interface Props {
  action: BulkAction | null
  /** 当前生效的过滤条件。空数组 = 作用于全部用户 */
  filters: UserFilter[]
  onClose: () => void
  onDone: () => void
}

const getActionMeta = localized((): Record<
  BulkAction,
  {
    title: string
    verb: string
    danger: boolean
    needTypedConfirm: boolean
    /** 是否要单独统计并提示命中的管理员账号 */
    guardAdmins: boolean
    /** 超时（结果未知）时给管理员的说明 */
    unknownHint: string
    /**
     * 超时后要跨弹窗记住的操作（见 api/user.ts 的 rememberUnknownOutcome）。
     * 只有群发需要：封禁 / 删除关窗刷新列表就能看出结果，重试也基本幂等；
     * 群发刷新列表看不出任何痕迹，重发却会让所有人收到两封。
     */
    repeatGuard?: { kind: UnknownOutcomeKind; hint: string }
  }
> => ({
  ban: {
    title: tr('bulk.banUsersInBulk'),
    verb: tr('bulk.ban'),
    danger: true,
    needTypedConfirm: true,
    guardAdmins: true,
    unknownHint: tr('bulk.theServerMayStillBeBanning'),
  },
  allDel: {
    title: tr('bulk.deleteUsersInBulk'),
    verb: tr('common.delete'),
    danger: true,
    needTypedConfirm: true,
    guardAdmins: true,
    unknownHint: tr('bulk.theServerMayStillBeDeleting'),
  },
  sendMail: {
    title: tr('bulk.bulkEmail'),
    verb: tr('bulk.email'),
    danger: false,
    needTypedConfirm: false,
    guardAdmins: false,
    unknownHint: tr('bulk.possiblePartialDelivery'),
    repeatGuard: {
      kind: 'user.sendMail',
      hint: tr('bulk.theUserListCannotShowWhether'),
    },
  },
}))

/** 超时时记下的群发信息，重新打开时拿来和这次比对 */
interface BulkOutcomeDetail {
  filters: UserFilter[]
  count: number
  subject?: string
}

/** 统计命中的管理员用 */
const ONLY_ADMINS: UserFilter = { key: 'is_admin', condition: '=', value: '1' }
/** 「排除管理员」时追加到执行条件里的那一条 */
const EXCLUDE_ADMINS: UserFilter = { key: 'is_admin', condition: '=', value: '0' }

/**
 * 按「当前筛选结果」批量执行的操作。
 *
 * ⚠️ 这是整个用户管理里最危险的地方，值得把设计理由写下来：
 *
 * 后端的 ban / allDel / sendMail / dumpCSV 都是**按过滤条件**作用的，
 * 不接受 id 列表（UserController.php:305/328/281）。也就是说
 * **不带 filter 调用 allDel 会删掉全库用户**，连同他们的订单、邀请码、工单。
 * 后端也没有"按勾选行批量"的接口，所以前端做不到"只删勾选的几行"。
 *
 * 因此这里的设计原则是：
 *   1. 影响面必须显式写出来（多少个用户、什么条件），不让人凭感觉点确定；
 *   2. 无筛选条件时用最强的警告样式，因为那等于全库操作；
 *   3. 封禁和删除都要求手动输入数量确认 —— 删除不可恢复；封禁后端没有批量解封接口，
 *      误封一大片只能逐个编辑或改数据库，多一道摩擦是值得的；
 *   4. 后端的 ban / allDel 不区分管理员：条件一宽就会连当前管理员一起封掉
 *      （removeAllSession 立即踢下线，登录接口对 banned 用户直接拒绝），把所有人锁在后台外面。
 *      所以额外按「当前条件 + is_admin = 1」统计一次，命中时红字提示并默认追加 is_admin = 0；
 *   5. 请求超时 ≠ 没执行（后端是常驻进程，前端断开它照样跑完），超时后锁住确认按钮，
 *      让管理员先刷新确认，而不是原地重试造成重复群发。群发刷新列表看不出结果，
 *      这把锁还要跨弹窗保留（repeatGuard）：有效期内再打开，必须勾选「已核实」才能提交。
 */
export default function BulkActionModal({ action, ...rest }: Props) {
  if (!action) return null
  // 按 action 重新挂载：每次打开都从干净的状态开始（确认文字、排除管理员、当次的超时锁）。
  // 群发的超时记录不在组件状态里，见 repeatGuard
  return <BulkActionDialog key={action} action={action} {...rest} />
}

function BulkActionDialog({
  action,
  filters,
  onClose,
  onDone,
}: Omit<Props, 'action'> & { action: BulkAction }) {
  const meta = getActionMeta()[action]
  const [submitting, setSubmitting] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  // 条件里已经显式写了 is_admin（比如专门筛出管理员）就尊重这个意图，不默认排除
  const [excludeAdmins, setExcludeAdmins] = useState(
    () => !filters.some((f) => f.key === 'is_admin'),
  )
  const [outcomeUnknown, setOutcomeUnknown] = useState(false)
  // 上一次同类操作超时留下的记录：只在打开时读一次。有就必须先勾选「已核实」才能提交
  const [previous] = useState(() =>
    meta.repeatGuard
      ? recentUnknownOutcome<BulkOutcomeDetail>(meta.repeatGuard.kind)
      : null,
  )
  const [previousChecked, setPreviousChecked] = useState(false)
  const [mailForm] = Form.useForm<{ subject: string; content: string }>()

  const filtersKey = JSON.stringify(filters)

  /** 当前条件命中了多少个管理员。只有封禁 / 删除需要 */
  const adminScope = useQuery({
    queryKey: ['bulk-admin-scope', filtersKey],
    queryFn: () =>
      fetchUsers({ current: 1, pageSize: 10, filter: [...filters, ONLY_ADMINS] }),
    enabled: meta.guardAdmins,
    staleTime: 0,
    gcTime: 0,
  })
  const adminCount = adminScope.data?.total ?? 0
  const adminReady = !meta.guardAdmins || adminScope.isSuccess
  const excluding = meta.guardAdmins && excludeAdmins && adminCount > 0

  /** 真正提交给后端的条件。统计数量和执行必须用同一份 */
  const effectiveFilters = useMemo(
    () => (excluding ? [...filters, EXCLUDE_ADMINS] : filters),
    [excluding, filters],
  )

  /**
   * 影响数量在弹窗打开时**按当前条件重新查一次**，不复用表格的 total。
   *
   * 原因：用户可能改了筛选条件却没点「查询」，此时表格 total 还是旧条件的数字，
   * 而这里执行用的是新条件 —— 显示的数量和真实影响面就会不一致。
   * 确认数字必须和实际会被执行的条件来自同一次查询，所以等管理员统计出来、
   * 决定好是否排除管理员之后，再按最终条件数一次。
   */
  const scope = useQuery({
    queryKey: ['bulk-scope', action, JSON.stringify(effectiveFilters)],
    queryFn: () =>
      fetchUsers({
        current: 1,
        pageSize: 10,
        filter: effectiveFilters.length > 0 ? effectiveFilters : undefined,
      }),
    enabled: adminReady,
    // 每次打开都重新数，不吃缓存
    staleTime: 0,
    gcTime: 0,
  })

  const affectedCount = scope.data?.total ?? 0
  // 统计失败不能算「统计中」：否则管理员数量一查失败，scope 永远不会启用，
  // 弹窗就一直转圈、按钮一直写「正在统计」，也没有重试入口。
  // 查询失败后 isFetching 为 false，点重试时又变回 true，所以重试期间照样转圈。
  const countFailed = adminScope.isError || scope.isError
  const counting =
    adminScope.isFetching || scope.isFetching || (!countFailed && !scope.isSuccess)
  const isWholeDatabase = filters.length === 0
  // 数量还没查回来之前不允许提交，避免对着「0 个用户」点确定
  const confirmOk =
    !counting &&
    !outcomeUnknown &&
    (!previous || previousChecked) &&
    scope.isSuccess &&
    affectedCount > 0 &&
    (!meta.needTypedConfirm || confirmText.trim() === String(affectedCount))

  function handleCancel() {
    // 超时后关闭：刷新列表，让管理员看到后端实际执行到了哪一步
    if (outcomeUnknown) onDone()
    onClose()
  }

  async function handleOk() {
    let mail: { subject: string; content: string } | null = null
    if (action === 'sendMail') {
      try {
        mail = await mailForm.validateFields()
      } catch {
        return // 表单自己标红
      }
    }

    setSubmitting(true)
    try {
      if (action === 'ban') {
        await banUsersByFilter({ filter: effectiveFilters })
        message.success(tr('bulk.bannedUsers', { total: affectedCount }))
      } else if (action === 'allDel') {
        await deleteUsersByFilter({ filter: effectiveFilters })
        message.success(tr('bulk.deletedUsers', { total: affectedCount }))
      } else if (mail) {
        await sendMailByFilter({
          filter: effectiveFilters,
          subject: mail.subject,
          content: mail.content,
        })
        message.success(tr('bulk.bulkEmailQueuedForRecipients', { total: affectedCount }))
      }
      if (meta.repeatGuard) clearUnknownOutcome(meta.repeatGuard.kind)
      onDone()
      onClose()
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        // 超时 / 断网：结果未知，锁住确认按钮（拦截器已弹出通用提示，这里给出针对本操作的说明）
        setOutcomeUnknown(true)
        // 当次锁关窗就没了；群发刷新列表又看不出结果，所以再记一笔，下次打开继续拦
        if (meta.repeatGuard) {
          rememberUnknownOutcome<BulkOutcomeDetail>(meta.repeatGuard.kind, {
            filters: effectiveFilters,
            count: affectedCount,
            subject: mail?.subject,
          })
        }
      }
      // 其他接口错误由 client.ts 拦截器统一弹出
    } finally {
      setSubmitting(false)
    }
  }

  function scopeMessage(): string {
    // 「执行发送邮件给」读起来别扭，群发单独换个说法（纯文案）
    const doWhat = action === 'sendMail' ? tr('bulk.emailLabel') : tr('bulk.value', { action: meta.verb })
    // 没查成功之前 affectedCount 只是占位的 0，写成「将对全部 0 个用户…」会误导
    if (!scope.isSuccess) {
      return counting ? tr('bulk.countingAffectedUsers') : tr('bulk.waitingForCount')
    }
    if (isWholeDatabase) {
      return excluding
        ? tr('bulk.allExceptAdmins', { total: affectedCount, action: doWhat })
        : tr('bulk.allUsers', { total: affectedCount, action: doWhat })
    }
    return excluding
      ? tr('bulk.matchesExceptAdmins', { total: affectedCount, action: doWhat })
      : tr('bulk.matchedUsers', { total: affectedCount, action: doWhat })
  }

  const locked = submitting || outcomeUnknown
  const confirmMismatch =
    !!confirmText && confirmText.trim() !== String(affectedCount)

  return (
    <Modal
      open
      title={meta.title}
      onCancel={handleCancel}
      onOk={handleOk}
      confirmLoading={submitting}
      okButtonProps={{ danger: meta.danger, disabled: !confirmOk }}
      okText={
        outcomeUnknown
          ? tr('bulk.resultUnknownRefreshToConfirm')
          : counting
            ? tr('bulk.countingAffectedUsers')
            : !scope.isSuccess
              ? tr('bulk.countFailedActionDisabled')
              : tr('bulk.confirmAction', { action: meta.verb, total: affectedCount })
      }
      cancelText={tr('common.cancel')}
      // 执行中不许关：关掉再打开就能重复提交，而前一个请求在后端还在跑
      closable={!submitting}
      keyboard={!submitting}
      cancelButtonProps={{ disabled: submitting }}
      width={640}
      destroyOnHidden
      mask={{ closable: false }}
      // body 限高 100vh - 240 后弹窗最高约 100vh - 112（头 + 尾约 128px），top 56 让长弹窗上下各留 56px；
      // 默认 top 100 时底部只剩约 12px，遮罩还会多出一截滚动。不用 centered：切换内容时弹窗会上下跳
      style={{ top: 56 }}
      styles={{ body: { maxHeight: 'calc(100vh - 240px)', overflowY: 'auto' } }}
    >
      <div className="user-page-stack">
        {outcomeUnknown && (
          <Alert
            type="error"
            showIcon
            title={tr('bulk.timedOutTheServerMayStill')}
            description={meta.unknownHint}
          />
        )}

        {/* 当次又超时了就只看上面那条，不重复 */}
        {previous && meta.repeatGuard && !outcomeUnknown && (
          <Alert
            type="error"
            showIcon
            title={tr('bulk.thePreviousActionTimedOutResult', { action: meta.title, time: formatTime(Math.floor(previous.at / 1000)) })}
            description={
              <div className="user-page-alert-body">
                <p>{meta.repeatGuard.hint}</p>
                <div className="user-page-conds">
                  <span className="user-page-conds-label">{tr('bulk.previous')}</span>
                  {/* 提示框本身有底色，里面的标签带边框才认得出；危险靠图标和文字表达，不靠同色 */}
                  {previous.detail.subject && <Tag>{tr('bulk.subject')}{previous.detail.subject}</Tag>}
                  <Tag>{previous.detail.count} {tr('bulk.users')}</Tag>
                  {Array.isArray(previous.detail.filters) &&
                  previous.detail.filters.length > 0 ? (
                    previous.detail.filters.map((f, i) => <CondTag key={i} filter={f} />)
                  ) : (
                    <Tag icon={<ExclamationCircleOutlined />}>{tr('bulk.noFiltersAllUsers')}</Tag>
                  )}
                </div>
                <Checkbox
                  checked={previousChecked}
                  disabled={locked}
                  onChange={(e) => setPreviousChecked(e.target.checked)}
                >
                  {tr('bulk.acknowledgePreviousResult')}
                </Checkbox>
              </div>
            }
          />
        )}

        {submitting && (
          <Alert
            type="info"
            showIcon
            title={tr('bulk.processingMayTakeSeveralMinutesKeep')}
          />
        )}
      </div>

      <Spin spinning={counting}>
        <div className="user-page-stack">
          <Alert
            type={isWholeDatabase ? 'error' : 'warning'}
            showIcon
            title={scopeMessage()}
            description={
              <div className="user-page-alert-body">
                <p>
                  {tr('bulk.actionScope')}<strong>{tr('bulk.theCurrentFilteredResults')}</strong>{tr('bulk.selectedRowsDoNotAffectBulk')}
                </p>
                {effectiveFilters.length > 0 ? (
                  <div className="user-page-conds">
                    <span className="user-page-conds-label">{tr('bulk.currentFilters')}</span>
                    {filters.map((f, i) => (
                      <CondTag key={i} filter={f} />
                    ))}
                    {excluding && (
                      <Tag color="success" className="user-page-cond">
                        <span className="mono">{tr('terms.adminFlag')}</span>
                        <span className="user-page-cond-op">=</span>
                        <strong>0</strong>
                        <span>{tr('bulk.excludingAdministrators')}</span>
                      </Tag>
                    )}
                  </div>
                ) : null}
              </div>
            }
          />

          {countFailed && !counting && (
            <Alert
              type="error"
              showIcon
              title={
                adminScope.isError
                  ? tr('bulk.couldNotCountMatchingAdministrators')
                  : tr('bulk.couldNotCountMatchingUsers')
              }
              description={
                adminScope.isError
                  ? tr('bulk.countRequiredWarning')
                  : tr('bulk.confirmationCountMismatch')
              }
              action={
                <Button
                  size="small"
                  onClick={() =>
                    // 管理员统计失败时 scope 根本没启用，重试它就够了：成功后 scope 自动开始
                    void (adminScope.isError ? adminScope.refetch() : scope.refetch())
                  }
                >
                  {tr('common.retry')}
                </Button>
              }
            />
          )}

          {meta.guardAdmins && adminCount > 0 && (
            <Alert
              type="error"
              showIcon
              title={tr('bulk.adminsMatchedWarning', { total: adminCount })}
              description={
                <div className="user-page-alert-body">
                  <p>
                    {action === 'ban'
                      ? tr('bulk.adminBanWarning')
                      : tr('bulk.adminDeletionWarning')}
                  </p>
                  <Checkbox
                    checked={excludeAdmins}
                    disabled={locked}
                    onChange={(e) => {
                      setExcludeAdmins(e.target.checked)
                      // 影响数量会变，之前输入的确认数字作废
                      setConfirmText('')
                    }}
                  >
                    {tr('bulk.excludeAdministratorsAddIsAdmin0')}
                  </Checkbox>
                </div>
              }
            />
          )}

          {action === 'allDel' && (
            <Alert
              type="error"
              showIcon
              title={tr('bulk.deletionCannotBeUndone')}
              description={tr('bulk.ordersInviteCodesTicketsAndMessages')}
            />
          )}

          {action === 'ban' && (
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              {tr('bulk.banningEndsAllSessionsAndImmediately')}
            </Typography.Text>
          )}
        </div>

        {action === 'sendMail' && (
          <Form form={mailForm} layout="vertical" disabled={locked}>
            <Form.Item
              name="subject"
              label={tr('bulk.emailSubject')}
              rules={[{ required: true, whitespace: true, message: tr('bulk.enterASubject') }]}
            >
              <Input placeholder={tr('bulk.forExampleScheduledMaintenance')} />
            </Form.Item>
            <Form.Item
              name="content"
              label={tr('bulk.emailBody')}
              rules={[{ required: true, whitespace: true, message: tr('content.enterTheContent') }]}
              extra={tr('bulk.usesTheNotifyTemplateAndSend')}
            >
              <Input.TextArea autoSize={{ minRows: 6, maxRows: 12 }} placeholder={tr('bulk.htmlSupported')} />
            </Form.Item>
          </Form>
        )}

        {meta.needTypedConfirm && (
          <Form layout="vertical" disabled={locked}>
            <Form.Item
              label={
                <span>
                  {tr('bulk.enterCount', { action: meta.verb })}
                  <span className="user-page-confirm-num">
                    {scope.isSuccess ? affectedCount : '-'}
                  </span>
                </span>
              }
              validateStatus={confirmMismatch ? 'error' : undefined}
              help={confirmMismatch ? tr('bulk.countDoesNotMatch') : undefined}
            >
              <Input
                className="user-page-confirm-input"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={scope.isSuccess ? String(affectedCount) : ''}
                autoComplete="off"
                inputMode="numeric"
              />
            </Form.Item>
          </Form>
        )}
      </Spin>
    </Modal>
  )
}

/** 一条过滤条件：字段名（等宽） 比较符 值 */
function CondTag({ filter }: { filter: UserFilter }) {
  return (
    <Tag color="processing" className="user-page-cond">
      <span className="mono">{filter.key}</span>
      <span className="user-page-cond-op">{filter.condition === filterContains ? tr('filters.contains') : filter.condition}</span>
      <strong>{String(filter.value)}</strong>
    </Tag>
  )
}
