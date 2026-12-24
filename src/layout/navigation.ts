import { localized, tr } from '@/i18n'
/**
 * 侧边栏导航结构。
 *
 * 与计划的分阶段推进对应：`phase` 标记该页面属于哪一阶段，
 * `done: false` 的项在界面上会显示成「待实现」占位页，
 * 这样 Phase 0 就能看到完整的信息架构，后续阶段只是把占位换成真页面。
 *
 * `group` 决定侧边栏里的分组标题，顺序按 NAV_GROUPS。
 */

export interface NavItem {
  /** 路由路径（相对 uiBasePath） */
  key: string
  label: string
  /** antd 图标名，在 AdminLayout 里映射成组件 */
  icon: string
  /** 所属分组，见 NAV_GROUPS */
  group: NavGroupKey
  /** 页面副标题，显示在顶栏标题下方 */
  description?: string
  /** 属于计划里的第几阶段 */
  phase: number
  /** 是否已实现 */
  done: boolean
}

export const getNavGroups = localized(() => [
  { key: 'overview', label: tr('navigation.overview') },
  { key: 'business', label: tr('navigation.usersOrders') },
  { key: 'commerce', label: tr('navigation.productsPromotions') },
  { key: 'content', label: tr('navigation.content') },
  { key: 'infra', label: tr('navigation.nodes') },
  { key: 'system', label: tr('navigation.system') },
] as const)

export type NavGroupKey = (ReturnType<typeof getNavGroups>)[number]['key']

export const getNavItems = localized((): readonly NavItem[] => [
  { key: '/', label: tr('navigation.dashboard'), icon: 'dashboard', group: 'overview', description: tr('navigation.revenueUsersAndTraffic'), phase: 5, done: true },
  { key: '/stat', label: tr('navigation.reports'), icon: 'bar-chart', group: 'overview', description: tr('navigation.revenueUsersAndTraffic'), phase: 5, done: true },
  { key: '/node-traffic', label: tr('navigation.nodeTraffic'), icon: 'bar-chart', group: 'overview', description: tr('navigation.nodeTrafficDescription'), phase: 5, done: true },
  { key: '/user', label: tr('navigation.users'), icon: 'team', group: 'business', description: tr('navigation.userDescription'), phase: 1, done: true },
  { key: '/order', label: tr('navigation.orders'), icon: 'shopping', group: 'business', description: tr('navigation.orderDescription'), phase: 2, done: true },
  { key: '/commission', label: tr('navigation.commissions'), icon: 'wallet', group: 'business', description: tr('navigation.commissionDescription'), phase: 2, done: true },
  { key: '/ticket', label: tr('navigation.tickets'), icon: 'message', group: 'business', description: tr('navigation.replyToAndCloseSupportTickets'), phase: 7, done: true },
  { key: '/plan', label: tr('navigation.plans'), icon: 'appstore', group: 'commerce', description: tr('navigation.planDescription'), phase: 3, done: true },
  { key: '/coupon', label: tr('navigation.coupons'), icon: 'tag', group: 'commerce', description: tr('navigation.generateAndManageCouponCodes'), phase: 3, done: true },
  { key: '/giftcard', label: tr('navigation.giftCards'), icon: 'gift', group: 'commerce', description: tr('navigation.generateAndManageGiftCards'), phase: 3, done: true },
  { key: '/notice', label: tr('navigation.announcements'), icon: 'notification', group: 'content', description: tr('navigation.publishAnnouncementsForUsers'), phase: 3, done: true },
  { key: '/knowledge', label: tr('navigation.knowledgeBase'), icon: 'book', group: 'content', description: tr('navigation.guidesAndHelpArticles'), phase: 3, done: true },
  { key: '/server', label: tr('navigation.servers'), icon: 'cloud', group: 'infra', description: tr('navigation.nodesAccessGroupsAndRoutingRules'), phase: 4, done: true },
  { key: '/config', label: tr('navigation.settings'), icon: 'setting', group: 'system', description: tr('navigation.settingsDescription'), phase: 6, done: true },
  { key: '/payment', label: tr('navigation.payments'), icon: 'credit-card', group: 'system', description: tr('navigation.paymentGatewaysAndFees'), phase: 7, done: true },
  { key: '/theme', label: tr('navigation.themes'), icon: 'skin', group: 'system', description: tr('navigation.userPortalTheme'), phase: 7, done: true },
  { key: '/system', label: tr('navigation.systemStatus'), icon: 'monitor', group: 'system', description: tr('navigation.queuesProcessesAndSystemLogs'), phase: 7, done: true },
])
