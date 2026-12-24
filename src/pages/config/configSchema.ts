import { localized, tr } from '@/i18n'
import type { FormRule } from 'antd'
import { securePath } from '@/settings'

/**
 * 系统配置的字段元数据。
 *
 * 两个关键事实：
 *  1. 风控刷新状态只读，另有 3 个可写但不回显的字段
 *     try_out_enable / telegram_discuss_id / telegram_channel_id。
 *     这三个界面上能填能提交，但打开页面时无法显示当前值（已在各自 help 里写明）。
 *  2. 校验规则里的 `in:0,1` 等枚举必须精确对上，否则 422。
 *     每个字段的 type/options 都是照 ConfigSave.php 抄的。
 */

export type ConfigFieldType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'switch'
  | 'select'
  | 'password'
  /** 字符串数组，用 tags 输入 */
  | 'tags'
  /** 任意 JSON，用文本域 */
  | 'json'

export interface ConfigField {
  name: string
  label: string
  type: ConfigFieldType
  options?: { value: string | number; label: string }[]
  help?: string
  /**
   * 前端预校验，照 ConfigSave::rules() 抄。
   * 不是为了替代后端（后端 422 会逐字段落到表单上），而是因为 ConfigSave 是整单校验：
   * 任何一个字段不合法，同一次提交里的所有改动（包括安全开关）都不会写入，提前拦住更稳。
   * 值为 undefined 时一律放行 —— 那表示没回填也没改过，buildPayload 根本不会提交它。
   */
  rules?: FormRule[]
  /** 只在 fetch 里出现、不在 save 白名单里 —— 展示但不可编辑 */
  readonly?: boolean
  /** 改动后影响面很大，需要额外确认 */
  dangerous?: boolean

  // ───── 以下全是展示用属性，不影响提交与校验 ─────

  /**
   * 宽屏下占 24 栅格里的几格（24 / 16 / 12 / 8）。窄屏自动折成整行，见 ConfigPage 的 colProps。
   * 开关不看它：开关统一渲染成 SettingSwitch 卡片，按同组开关数量排列。
   */
  span?: number
  /** 从这个字段开始一个新的小节（FormSection）。只写在小节的第一个字段上 */
  section?: { title: string; description?: string }
  /** 数值单位，渲染成输入框后缀；label 里不要再写一遍 */
  unit?: string
  placeholder?: string
  /**
   * help 放在哪。默认：整行字段放在输入框下方（extra），半行字段放进 label 旁的问号 ——
   * 同一行里只有部分字段带 extra 会把那一项撑高、下一行错位。
   * 同一行的字段都有 help 时可以显式写 'extra'。开关的 help 一律作为卡片里的说明文字。
   */
  helpAs?: 'extra' | 'tooltip'
  /** 可写但 fetch 不回显 —— label 旁标一个「不回显」 */
  writeOnly?: boolean
}

export interface ConfigGroup {
  /** 与 fetch 返回的分组键一致 */
  key: string
  title: string
  /** 展示在分组卡片标题下方 */
  description?: string
  /** 展示用：'warning' 时说明改成卡片顶部的警示条，而不是标题下的灰字 */
  descriptionTone?: 'warning'
  fields: ConfigField[]
}

const BOOL: Pick<ConfigField, 'type'> = { type: 'switch' }

/**
 * ConfigSave::rules() 里 deposit_bounus 闭包对每一项用的正则，原样照抄。
 * 读取方 OrderService::getbounus 是 `list($amount, $bounus) = explode(':', $tier)`，
 * 两段都按「元」乘 100 转成分，所以每项必须是 "充值金额:赠送金额" 字符串。
 */
const DEPOSIT_TIER = /^\d+(\.\d+)?:\d+(\.\d+)?$/

/**
 * 校验「充值赠送阶梯」文本域里的 JSON。
 *
 * 空项（null / ''）不报错：它们是原版后台留下的「不赠送」写法，由 stripEmptyTiers 在提交前剔除
 * （getbounus 对空项 explode 只得到一段，混在非空项里会 Undefined array key → 充值下单 500，所以不能原样提交）。
 * 另外对象/数字项在 PHP 8 下会让 preg_match 抛 TypeError（500 而不是 422），也必须前端拦住。
 */
/**
 * 剔除阶梯里的空项（null / ''）。
 *
 * 原版后台清空文本域时提交的是 `['']`，经 ConvertEmptyStringsToNull 落盘成 `[null]`；
 * 后端 getbounus 用 `$deposit_bounus[0] === null` 把它当「不赠送」。所以很多站点线上值就是
 * `[null]` —— 它合法，但不能再把空项原样写回去（与非空项混在一起时 explode 会炸）。
 * 回填、校验、提交三处都先过一遍这个函数：空项既不报错，也不提交。
 */
export function stripEmptyTiers(list: unknown[]): unknown[] {
  return list.filter((tier) => tier !== null && tier !== '')
}

async function validateDepositBounus(_: unknown, value: unknown) {
  if (value === undefined || value === null) return
  // 留空 = 不赠送，buildPayload 会提交 []
  if (typeof value !== 'string' || value.trim() === '') return
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error(tr('settings.invalidJsonExpected10010200'))
  }
  if (!Array.isArray(parsed)) {
    throw new Error(tr('settings.expectedAnArraySuchAs100'))
  }
  stripEmptyTiers(parsed).forEach((tier, i) => {
    if (typeof tier !== 'string' || !DEPOSIT_TIER.test(tier)) {
      throw new Error(
        tr('settings.invalidBonusTier', { index: i + 1, item: JSON.stringify(tier) }),
      )
    }
  })
}

export const getConfigGroups = localized((): ConfigGroup[] => [
  {
    key: 'site',
    title: tr('settings.site'),
    description: tr('settings.siteNameUrlRegistrationAndTrials'),
    fields: [
      { name: 'app_name', label: tr('settings.siteName'), type: 'text', span: 12, section: { title: tr('settings.basicInformation') } },
      { name: 'app_description', label: tr('settings.siteDescription'), type: 'text', span: 12 },
      { name: 'logo', label: tr('settings.logoUrl'), type: 'text', span: 12, help: tr('settings.enterAValidUrl') },
      { name: 'tos_url', label: tr('settings.termsOfServiceUrl'), type: 'text', span: 12, help: tr('settings.enterAValidUrl') },
      { name: 'currency', label: tr('settings.currencyCode'), type: 'text', span: 12, placeholder: tr('settings.forExampleCny') },
      { name: 'currency_symbol', label: tr('settings.currencySymbol'), type: 'text', span: 12, placeholder: tr('settings.forExample') },
      {
        name: 'app_url',
        label: tr('settings.siteUrl'),
        type: 'text',
        help: tr('settings.leaveBlankOrEnterAValid'),
        section: { title: tr('settings.siteAndSubscriptionUrls') },
      },
      {
        name: 'subscribe_url',
        label: tr('settings.subscriptionUrl'),
        type: 'text',
        span: 12,
        help: tr('settings.separateUrlsWithCommasTheServer'),
      },
      {
        name: 'subscribe_path',
        label: tr('settings.subscriptionPath'),
        type: 'text',
        span: 12,
        help: tr('settings.mustStartWith'),
        // 后端 nullable|regex:/^\//：留空可以，填了就必须以 / 开头
        rules: [
          {
            validator: async (_, value) => {
              if (value === undefined || value === null || value === '') return
              if (typeof value !== 'string' || !value.startsWith('/')) {
                throw new Error(tr('settings.invalidSubscriptionPath'))
              }
            },
          },
        ],
      },
      {
        name: 'force_https',
        label: tr('settings.forceHttps'),
        ...BOOL,
        help: tr('settings.httpsHint'),
      },
      {
        name: 'stop_register',
        label: tr('settings.disableRegistration'),
        ...BOOL,
        help: tr('settings.stopAcceptingNewRegistrations'),
        section: { title: tr('settings.registrationAndTrials') },
      },
      {
        name: 'try_out_enable',
        label: tr('settings.enableTrials'),
        ...BOOL,
        writeOnly: true,
        help: tr('settings.theServerAcceptsThisSettingBut'),
      },
      { name: 'try_out_plan_id', label: tr('settings.trialPlanId'), type: 'number', span: 12 },
      { name: 'try_out_hour', label: tr('settings.trialDuration'), type: 'number', span: 12, unit: tr('settings.hours') },
    ],
  },
  {
    key: 'safe',
    title: tr('settings.security'),
    description: tr('settings.loginImpactWarning'),
    descriptionTone: 'warning',
    fields: [
      {
        name: 'secure_path',
        label: tr('settings.adminPath'),
        type: 'text',
        dangerous: true,
        section: { title: tr('settings.accessControl') },
        help: tr('settings.useAtLeast8LettersDigits'),
        // 后端 min:8|regex:/^[\w-]*$/，没有 nullable：清空（空串被 Laravel 转成 null）同样 422
        rules: [
          {
            validator: async (_, value) => {
              // 没改动时 buildPayload 不提交它，也就不必校验：线上现存的路径未必满足 min:8
              // （例如沿用旧版 frontend_admin_path），不能因此卡住其它所有配置的保存
              if (value === undefined || value === securePath) return
              if (typeof value !== 'string' || value.length < 8) {
                throw new Error(tr('settings.minLength8Hint'))
              }
              if (!/^[\w-]*$/.test(value)) {
                throw new Error(tr('settings.allowedCharactersHint'))
              }
            },
          },
        ],
      },
      { name: 'safe_mode_enable', label: tr('settings.secureMode'), ...BOOL, help: tr('settings.onlyAllowAccessThroughTheDomain') },
      {
        name: 'email_verify',
        label: tr('settings.emailVerification'),
        ...BOOL,
        help: tr('settings.emailVerificationHint'),
        section: { title: tr('settings.registrationEmail') },
      },
      {
        name: 'email_whitelist_enable',
        label: tr('settings.emailDomainAllowlist'),
        ...BOOL,
        help: tr('settings.limitRegistrationToTheDomainsListed'),
      },
      {
        name: 'email_gmail_limit_enable',
        label: tr('settings.restrictGmailAliases'),
        ...BOOL,
        help: tr('settings.emailPrefixFilterHint'),
      },
      {
        name: 'email_whitelist_suffix',
        label: tr('settings.allowedEmailDomains'),
        type: 'tags',
        help: tr('settings.omitForExampleGmailCom'),
      },
      {
        name: 'recaptcha_enable',
        label: tr('settings.enableBotProtection'),
        ...BOOL,
        help: tr('settings.thisVersionUsesCloudflareTurnstile'),
        section: { title: tr('settings.botProtection') },
      },
      { name: 'recaptcha_key', label: tr('settings.secretKey'), type: 'password', span: 12 },
      { name: 'recaptcha_site_key', label: tr('settings.siteKey'), type: 'text', span: 12 },
      {
        name: 'register_limit_by_ip_enable',
        label: tr('settings.limitRegistrationsByIp'),
        ...BOOL,
        help: tr('settings.blockFurtherRegistrationsFromAnIp'),
        section: { title: tr('settings.registrationLimits') },
      },
      { name: 'register_limit_count', label: tr('settings.registrationsPerIp'), type: 'number', span: 12, unit: tr('settings.attempts') },
      { name: 'register_limit_expire', label: tr('settings.registrationWindow'), type: 'number', span: 12, unit: tr('settings.minutes') },
      {
        name: 'password_limit_enable',
        label: tr('settings.limitFailedSignInAttempts'),
        ...BOOL,
        help: tr('settings.lockSignInForTheSpecified'),
        section: { title: tr('settings.passwordLockout') },
      },
      { name: 'password_limit_count', label: tr('settings.allowedAttempts'), type: 'number', span: 12, unit: tr('settings.attempts') },
      { name: 'password_limit_expire', label: tr('settings.lockoutDuration'), type: 'number', span: 12, unit: tr('settings.minutes') },
    ],
  },
  {
    key: 'risk',
    title: tr('settings.riskControls'),
    description: tr('settings.ipAndEmailBlocklistsRefreshSeparately'),
    fields: [
      { name: 'ip_risk_blacklist_enable', label: tr('settings.enableIpBlocklist'), ...BOOL,
        section: { title: tr('settings.ipBlocklist'), description: tr('settings.checkTheSourceIpAtRegistration') } },
      { name: 'ip_risk_blacklist_urls', label: tr('settings.ipBlocklistFeedUrls'), type: 'textarea',
        help: tr('settings.oneHttpOrHttpsUrlPer') },
      { name: 'ip_risk_exception_rules', label: tr('settings.ipCidrExceptions'), type: 'textarea',
        help: tr('settings.onePerLineMatchingSourcesBypass') },
      { name: 'email_risk_blacklist_enable', label: tr('settings.enableEmailBlocklist'), ...BOOL,
        section: { title: tr('settings.emailBlocklist'), description: tr('settings.emailCheckHint') } },
      { name: 'email_risk_blacklist_urls', label: tr('settings.emailBlocklistFeedUrls'), type: 'textarea',
        help: tr('settings.oneHttpOrHttpsUrlPerLabel') },
    ],
  },
  {
    key: 'subscribe',
    title: tr('settings.subscriptions'),
    description: tr('settings.subscriptionDescription'),
    fields: [
      {
        name: 'plan_change_enable',
        label: tr('settings.allowPlanChanges'),
        ...BOOL,
        help: tr('settings.letUsersSwitchPlansThemselves'),
        section: { title: tr('settings.plansAndTraffic') },
      },
      {
        name: 'surplus_enable',
        label: tr('settings.creditPreviousOrders'),
        ...BOOL,
        help: tr('settings.prorationHint'),
      },
      {
        name: 'allow_new_period',
        label: tr('settings.allowEarlyResets'),
        ...BOOL,
        help: tr('settings.letUsersStartTheirNextCycle'),
      },
      {
        name: 'reset_traffic_method',
        label: tr('settings.trafficResetSchedule'),
        type: 'select',
        span: 12,
        options: [
          { value: 0, label: tr('plans.firstOfEachMonth') },
          { value: 1, label: tr('plans.onThePurchaseDate') },
          { value: 2, label: tr('plans.neverReset') },
          { value: 3, label: tr('plans.january1EachYear') },
          { value: 4, label: tr('plans.yearlyReset') },
        ],
      },
      {
        name: 'show_subscribe_method',
        label: tr('settings.subscriptionLinkType'),
        type: 'select',
        span: 12,
        section: { title: tr('settings.subscriptionDelivery') },
        // 选项含义见后端 Helper::getSubscribeUrl / Middleware\Client：
        // 1 = 一次性 token（缓存 24 小时、拉取一次即作废），2 = TOTP（按下方有效期滚动）
        options: [
          { value: 0, label: tr('settings.permanent') },
          { value: 1, label: tr('settings.singleUse') },
          { value: 2, label: tr('settings.timeLimited') },
        ],
        helpAs: 'extra',
        help: tr('settings.singleUseLinksAllowOneDownload'),
      },
      {
        // 后端是 (int)show_subscribe_expire * 60 当 TOTP 时间窗口（秒），所以单位是分钟；
        // 和「到期提醒」无关，只在「限时有效」下生效
        name: 'show_subscribe_expire',
        label: tr('settings.linkLifetime'),
        type: 'number',
        span: 12,
        unit: tr('settings.minutes'),
        helpAs: 'extra',
        help: tr('settings.onlyForTimeLimitedLinksDefaults'),
      },
      {
        name: 'show_info_to_server_enable',
        label: tr('settings.showAccountDetailsInNodeList'),
        ...BOOL,
        help: tr('settings.includeRemainingTrafficAndExpiryTime'),
      },
      {
        name: 'new_order_event_id',
        label: tr('settings.newPurchases'),
        ...BOOL,
        section: {
          title: tr('settings.orderEvents'),
          description: tr('settings.resetTrafficUsageWhenAnOrder'),
        },
      },
      { name: 'renew_order_event_id', label: tr('settings.renewals'), ...BOOL },
      { name: 'change_order_event_id', label: tr('settings.planChanges'), ...BOOL },
    ],
  },
  {
    key: 'invite',
    title: tr('settings.referralsCommissions'),
    description: tr('settings.referralsDescription'),
    fields: [
      {
        name: 'invite_force',
        label: tr('settings.requireInvitation'),
        ...BOOL,
        help: tr('settings.inviteRequiredHint'),
        section: { title: tr('settings.invitations') },
      },
      {
        name: 'invite_never_expire',
        label: tr('settings.reusableInviteCodes'),
        ...BOOL,
        help: tr('settings.keepInviteCodesValidAfterUse'),
      },
      { name: 'invite_commission', label: tr('settings.defaultCommissionRate'), type: 'number', span: 12, unit: '%' },
      {
        name: 'invite_gen_limit',
        label: tr('settings.inviteCodesPerUser'),
        type: 'number',
        span: 12,
        // 不加「个」后缀：输入框右侧的「个」在这套字体里像个 ↑ 箭头，会被当成步进按钮
        help: tr('settings.unusedCodesHint'),
      },
      {
        name: 'commission_first_time_enable',
        label: tr('settings.firstPaymentOnly'),
        ...BOOL,
        help: tr('settings.payCommissionOnlyOnTheInvitee'),
        section: { title: tr('settings.commissionsWithdrawals') },
      },
      {
        name: 'commission_auto_check_enable',
        label: tr('settings.autoConfirmCommissions'),
        ...BOOL,
        help: tr('settings.confirmCommissions3DaysAfterOrder'),
      },
      {
        name: 'withdraw_close_enable',
        label: tr('settings.disableWithdrawals'),
        ...BOOL,
        help: tr('settings.payCommissionsDirectlyToTheAccount'),
      },
      { name: 'commission_withdraw_limit', label: tr('settings.minimumWithdrawal'), type: 'number', span: 12, unit: tr('common.cny') },
      {
        name: 'commission_withdraw_method',
        label: tr('settings.withdrawalMethods'),
        type: 'tags',
        span: 12,
        help: tr('settings.forExampleAlipayOrUsdt'),
      },
      {
        name: 'commission_distribution_enable',
        label: tr('settings.enableThreeTierCommissions'),
        ...BOOL,
        help: tr('settings.referralSplitHint'),
        section: { title: tr('settings.threeTierCommissions') },
      },
      { name: 'commission_distribution_l1', label: tr('settings.level1Share'), type: 'number', span: 8, unit: '%' },
      { name: 'commission_distribution_l2', label: tr('settings.level2Share'), type: 'number', span: 8, unit: '%' },
      { name: 'commission_distribution_l3', label: tr('settings.level3Share'), type: 'number', span: 8, unit: '%' },
    ],
  },
  {
    key: 'server',
    title: tr('settings.nodeCommunication'),
    description: tr('settings.connectionSettingsForNodeSoftwareV2bx'),
    fields: [
      {
        name: 'server_token',
        label: tr('settings.communicationKey'),
        type: 'password',
        dangerous: true,
        section: { title: tr('settings.connection') },
        help: tr('settings.useAtLeast16CharactersUpdate'),
        // 后端 nullable|min:16：留空可以，填了就至少 16 位
        rules: [
          {
            validator: async (_, value) => {
              if (value === undefined || value === null || value === '') return
              if (typeof value !== 'string' || [...value].length < 16) {
                throw new Error(tr('settings.minLength16Hint'))
              }
            },
          },
        ],
      },
      { name: 'server_api_url', label: tr('settings.nodeApiUrl'), type: 'text' },
      {
        name: 'server_pull_interval',
        label: tr('settings.pullInterval'),
        type: 'number',
        span: 8,
        unit: tr('settings.seconds'),
        section: { title: tr('settings.syncAndReporting') },
      },
      { name: 'server_push_interval', label: tr('settings.reportInterval'), type: 'number', span: 8, unit: tr('settings.seconds') },
      {
        name: 'device_limit_mode',
        label: tr('settings.deviceLimitMode'),
        type: 'select',
        span: 8,
        options: [
          { value: 0, label: tr('settings.relaxed') },
          { value: 1, label: tr('settings.strict') },
        ],
      },
      // 后端将数值转为整数后原样下发给节点。
      {
        name: 'server_node_report_min_traffic',
        label: tr('settings.minimumReportableTraffic'),
        type: 'number',
        span: 12,
        unit: tr('units.KB'),
        helpAs: 'extra',
        help: tr('settings.trafficThresholdHint'),
      },
      {
        name: 'server_device_online_min_traffic',
        label: tr('settings.minimumTrafficForOnlineDevices'),
        type: 'number',
        span: 12,
        unit: tr('units.KB'),
        helpAs: 'extra',
        help: tr('settings.activeDevicesHint'),
      },
    ],
  },
  {
    key: 'email',
    title: tr('settings.emailSettings'),
    description: tr('settings.smtpDescription'),
    fields: [
      { name: 'email_host', label: tr('settings.smtpHost'), type: 'text', span: 12, section: { title: tr('terms.smtp') } },
      { name: 'email_port', label: tr('settings.smtpPort'), type: 'text', span: 12 },
      { name: 'email_username', label: tr('settings.smtpUsername'), type: 'text', span: 12 },
      { name: 'email_password', label: tr('settings.smtpPassword'), type: 'password', span: 12 },
      {
        name: 'email_encryption',
        label: tr('settings.encryption'),
        type: 'text',
        span: 12,
        help: tr('settings.sslTlsLeaveBlankForNo'),
        placeholder: tr('settings.leaveBlankForNoEncryption'),
      },
      { name: 'email_from_address', label: tr('settings.senderAddress'), type: 'text', span: 12 },
      {
        name: 'email_template',
        label: tr('settings.emailTemplate'),
        type: 'select',
        span: 12,
        help: tr('settings.emailThemeHint'),
        section: { title: tr('settings.template') },
      },
    ],
  },
  {
    key: 'telegram',
    title: tr('terms.telegram'),
    description: tr('settings.telegramBotGroupAndChannel'),
    fields: [
      {
        name: 'telegram_bot_enable',
        label: tr('settings.enableBot'),
        ...BOOL,
        help: tr('settings.letUsersLinkTelegramLinkedAdmins'),
        section: { title: tr('settings.bot') },
      },
      { name: 'telegram_bot_token', label: tr('terms.botToken'), type: 'password' },
      {
        name: 'telegram_discuss_link',
        label: tr('settings.groupLink'),
        type: 'text',
        help: tr('settings.enterAValidUrl'),
        section: { title: tr('settings.groupAndChannel') },
      },
      {
        name: 'telegram_discuss_id',
        label: tr('settings.groupId'),
        type: 'text',
        span: 12,
        writeOnly: true,
        helpAs: 'extra',
        help: tr('settings.writeOnlyTheServerDoesNot'),
      },
      {
        name: 'telegram_channel_id',
        label: tr('settings.channelId'),
        type: 'text',
        span: 12,
        writeOnly: true,
        helpAs: 'extra',
        help: tr('settings.writeOnlyTheServerDoesNot'),
      },
    ],
  },
  {
    key: 'frontend',
    title: tr('settings.portalTheme'),
    description: tr('settings.portalDescription'),
    fields: [
      {
        name: 'frontend_theme',
        label: tr('settings.theme'),
        type: 'select',
        span: 12,
        help: tr('settings.optionsComeFromDirectoriesUnderPublic'),
      },
      { name: 'frontend_background_url', label: tr('settings.backgroundImageUrl'), type: 'text', span: 12, help: tr('settings.enterAValidUrl') },
      {
        name: 'frontend_theme_sidebar',
        label: tr('settings.sidebarTheme'),
        type: 'select',
        span: 8,
        options: [
          { value: 'light', label: tr('settings.light') },
          { value: 'dark', label: tr('settings.dark') },
        ],
      },
      {
        name: 'frontend_theme_header',
        label: tr('settings.headerTheme'),
        type: 'select',
        span: 8,
        options: [
          { value: 'light', label: tr('settings.light') },
          { value: 'dark', label: tr('settings.dark') },
        ],
      },
      {
        name: 'frontend_theme_color',
        label: tr('settings.primaryColor'),
        type: 'select',
        span: 8,
        options: [
          { value: 'default', label: tr('settings.default') },
          { value: 'darkblue', label: tr('settings.navy') },
          { value: 'black', label: tr('settings.black') },
          { value: 'green', label: tr('settings.green') },
        ],
      },
    ],
  },
  {
    key: 'ticket',
    title: tr('settings.supportTickets'),
    description: tr('settings.chooseWhoCanSubmitTickets'),
    fields: [
      {
        name: 'ticket_status',
        label: tr('settings.ticketAccess'),
        type: 'select',
        span: 12,
        options: [
          { value: 0, label: tr('settings.everyone') },
          { value: 1, label: tr('settings.payingUsersOnly') },
          { value: 2, label: tr('settings.disableTickets') },
        ],
        helpAs: 'extra',
        help: tr('settings.payingUsersHaveAtLeastOne'),
      },
    ],
  },
  {
    key: 'deposit',
    title: tr('settings.topUpBonuses'),
    description: tr('settings.awardBonusesBasedOnTheAmount'),
    fields: [
      {
        name: 'deposit_bounus',
        label: tr('settings.topUpBonusTiers'),
        type: 'json',
        placeholder: tr('terms.topUpExample'),
        help: tr('settings.enterAnArrayOfTopUp'),
        rules: [{ validator: validateDepositBounus }],
      },
    ],
  },
  {
    key: 'app',
    title: tr('settings.clientVersions'),
    description: tr('settings.clientVersionsDescription'),
    fields: [
      { name: 'windows_version', label: tr('settings.windowsVersion'), type: 'text', span: 8 },
      { name: 'windows_download_url', label: tr('settings.windowsDownloadUrl'), type: 'text', span: 16 },
      { name: 'macos_version', label: tr('settings.macosVersion'), type: 'text', span: 8 },
      { name: 'macos_download_url', label: tr('settings.macosDownloadUrl'), type: 'text', span: 16 },
      { name: 'android_version', label: tr('settings.androidVersion'), type: 'text', span: 8 },
      { name: 'android_download_url', label: tr('settings.androidDownloadUrl'), type: 'text', span: 16 },
    ],
  },
])

/** 字段名 → 所在分组 key。校验失败时用它切到出错字段所在的标签页 */
export const FIELD_GROUP = new Map(
  getConfigGroups().flatMap((g) => g.fields.map((f) => [f.name, g.key] as const)),
)

/** 所有在 schema 里声明过的字段名，用于找出「后端返回了但界面没管」的字段 */
export const DECLARED_FIELDS = new Set(
  getConfigGroups().flatMap((g) => g.fields.map((f) => f.name)),
)

/** 开关类字段：后端要 0/1，不是 true/false */
export const SWITCH_FIELDS = new Set(
  getConfigGroups().flatMap((g) =>
    g.fields.filter((f) => f.type === 'switch').map((f) => f.name),
  ),
)

/** 数组类字段 */
export const TAG_FIELDS = new Set(
  getConfigGroups().flatMap((g) =>
    g.fields.filter((f) => f.type === 'tags').map((f) => f.name),
  ),
)

/** JSON 类字段 */
export const JSON_FIELDS = new Set(
  getConfigGroups().flatMap((g) =>
    g.fields.filter((f) => f.type === 'json').map((f) => f.name),
  ),
)
