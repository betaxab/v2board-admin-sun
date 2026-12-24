<div align="center">
<table>
  <tr>
    <td align="center">
      <br>
      <sub>广告</sub>
      <h3>☁️ AWS 租机 · 出租 c6in 高配机型</h3>
      <img src="https://img.shields.io/badge/-%E6%9C%BA%E5%9C%BA%E5%85%A5%E5%8F%A3%20%2F%20%E5%87%BA%E5%8F%A3%E9%80%9A%E7%94%A8-FF9900?style=flat-square" alt="机场入口 / 出口通用">
      <img src="https://img.shields.io/badge/-%E8%87%AA%E5%8A%A8%E8%A1%A5%20%C2%B7%20%E8%87%AA%E5%8A%A8%E6%8D%A2%20IP-FF9900?style=flat-square" alt="自动补 · 自动换 IP">
      <img src="https://img.shields.io/badge/-%E6%88%90%E7%86%9F%E7%A8%B3%E5%AE%9A%E6%96%B9%E6%A1%88-FF9900?style=flat-square" alt="成熟稳定方案">
      <br><br>
      <a href="https://t.me/aws2B"><img src="https://img.shields.io/badge/%E8%81%94%E7%B3%BB-%40aws2B-26A5E4?style=flat-square&logo=telegram&logoColor=white" alt="Telegram @aws2B"></a>
      <br>
      <sub><a href="https://t.me/aws2B">https://t.me/aws2B</a></sub>
      <br><br>
    </td>
  </tr>
</table>
</div>

# V2Board Admin

一个用现代技术栈重写的 **V2Board 管理后台前端**，对接 V2Board 现有的
`/api/v1/{secure_path}/*` 管理接口，**沿用现有管理 API**。

V2Board 原版的管理后台只以编译产物形式分发（约 11 MB 的 UmiJS bundle，无
sourcemap，没有公开的前端源码），无法二次开发。本项目照着后端接口重新实现了一份
完全开放、可维护的源码。

> 安全修复与 UI 重做的方案和进度见 [docs/PROGRESS.md](docs/PROGRESS.md)，UI 规范见 [docs/UI-GUIDE.md](docs/UI-GUIDE.md)，本地联调工具见 [dev/README.md](dev/README.md)。

## 特性

- **Vite 8 + React 19 + TypeScript 7 + Ant Design 6**，源码完整
- 入口 `app.js` 约 421 KB（gzip 约 132 KB），React、Ant Design 和图表库单独分包
- 覆盖后端全部 **110 个可用管理接口**（用户、订单、套餐、节点、优惠券、
  礼品卡、工单、支付、统计、系统配置等）
- 节点管理用 **schema 驱动**渲染 8 种协议（Shadowsocks / Trojan / VMess /
  VLESS / TUIC / Hysteria / AnyTLS / V2node）的表单
- 统一设计系统：主题 token、**深浅色模式**（跟随系统，可手动切换）、手机端可用
- 高风险操作有防护：批量封禁 / 删除需手输数量确认、超时后「结果未知」防重复提交、
  编辑表单按最新数据回填、配置读取失败时禁止保存等（见 [docs/PROGRESS.md](docs/PROGRESS.md)）
- 管理后台入口为 `/{secure_path}`

## 当前分支的适配范围

本分支按 V2Board dev 的 `c500fd30` 核对接口。前端使用原有管理 API 前缀。页面入口和静态资源的部署方式见下文。

- 用户管理可多选验证状态、权限组，编辑时保留自定义权限组。最后登录列包含登录 IP，可在表格列设置中打开。
- 「概览 → 节点流量记录」提供节点概览、用户排行、节点排行及每日明细。用户行的「流量记录」直达该用户明细。自定义日期以接口返回的时区为准，最多连续 30 天。旧倍率记录标为「历史汇总」。
- V2node 支持流量显示名称。选择 Shadowsocks 后可在安全设置中配置 ShadowTLS 2 或 3。各协议的计费倍率最多两位小数。
- 套餐可限制新老用户购买和控制可见性。订单区分自动流量重置、提前开启流量周期及购买流量重置包。
- 系统配置的风控页分别管理 IP、邮箱黑名单并显示最近刷新结果。刷新状态只读。

## 界面预览

> 截图由 [`dev/shot/gallery.mjs`](dev/shot/gallery.mjs) 基于自带 mock 后端的假数据生成（桌面端 1440×900），点击可看原图。

<p align="center">
  <a href="docs/screenshots/dashboard.webp"><img src="docs/screenshots/dashboard.webp" alt="仪表盘"></a>
  <br><sub>仪表盘：关键指标、31 天趋势、流量排行</sub>
</p>

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/dashboard-dark.webp"><img src="docs/screenshots/dashboard-dark.webp" alt="仪表盘 · 深色模式"></a>
      <br><sub>仪表盘 · 深色模式</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/login.webp"><img src="docs/screenshots/login.webp" alt="登录页"></a>
      <br><sub>登录页</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/users.webp"><img src="docs/screenshots/users.webp" alt="用户管理"></a>
      <br><sub>用户管理</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/user-edit.webp"><img src="docs/screenshots/user-edit.webp" alt="编辑用户：分组表单、单位后缀、开关行"></a>
      <br><sub>编辑用户：分组表单、单位后缀、开关行</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/user-bulk.webp"><img src="docs/screenshots/user-bulk.webp" alt="批量封禁：影响范围统计 + 手输人数确认"></a>
      <br><sub>批量封禁：影响范围统计 + 手输人数确认</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/orders.webp"><img src="docs/screenshots/orders.webp" alt="订单管理：状态 / 佣金状态一目了然"></a>
      <br><sub>订单管理：状态 / 佣金状态一目了然</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/order-detail.webp"><img src="docs/screenshots/order-detail.webp" alt="订单详情"></a>
      <br><sub>订单详情</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/plans.webp"><img src="docs/screenshots/plans.webp" alt="套餐管理：配额与各周期售价"></a>
      <br><sub>套餐管理：配额与各周期售价</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/plan-edit.webp"><img src="docs/screenshots/plan-edit.webp" alt="编辑套餐"></a>
      <br><sub>编辑套餐</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/coupons.webp"><img src="docs/screenshots/coupons.webp" alt="优惠券：减免比例自动换算折数"></a>
      <br><sub>优惠券：减免比例自动换算折数</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/coupon-edit-dark.webp"><img src="docs/screenshots/coupon-edit-dark.webp" alt="编辑优惠券 · 深色模式"></a>
      <br><sub>编辑优惠券 · 深色模式</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/giftcards.webp"><img src="docs/screenshots/giftcards.webp" alt="礼品卡"></a>
      <br><sub>礼品卡</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/notices.webp"><img src="docs/screenshots/notices.webp" alt="公告管理"></a>
      <br><sub>公告管理</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/knowledge-edit.webp"><img src="docs/screenshots/knowledge-edit.webp" alt="编辑知识库文章"></a>
      <br><sub>编辑知识库文章</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/servers.webp"><img src="docs/screenshots/servers.webp" alt="节点管理：在线状态、协议、倍率"></a>
      <br><sub>节点管理：在线状态、协议、倍率</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/server-edit.webp"><img src="docs/screenshots/server-edit.webp" alt="编辑节点（VLESS / Reality）"></a>
      <br><sub>编辑节点（VLESS / Reality）</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/server-routes.webp"><img src="docs/screenshots/server-routes.webp" alt="路由规则"></a>
      <br><sub>路由规则</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/tickets.webp"><img src="docs/screenshots/tickets.webp" alt="工单管理"></a>
      <br><sub>工单管理</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/ticket-chat.webp"><img src="docs/screenshots/ticket-chat.webp" alt="工单对话"></a>
      <br><sub>工单对话</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/config.webp"><img src="docs/screenshots/config.webp" alt="系统配置：分组导航 + 吸底保存栏"></a>
      <br><sub>系统配置：分组导航 + 吸底保存栏</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/config-dark.webp"><img src="docs/screenshots/config-dark.webp" alt="系统配置 · 深色模式"></a>
      <br><sub>系统配置 · 深色模式</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/payments.webp"><img src="docs/screenshots/payments.webp" alt="支付配置"></a>
      <br><sub>支付配置</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/themes.webp"><img src="docs/screenshots/themes.webp" alt="前台主题配置"></a>
      <br><sub>前台主题配置</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/screenshots/system-dark.webp"><img src="docs/screenshots/system-dark.webp" alt="系统状态 · 深色模式"></a>
      <br><sub>系统状态 · 深色模式</sub>
    </td>
  </tr>
</table>

## 环境要求

- Node.js 22.12 及以上。Vite 8 和 TypeScript 7 依赖平台对应的原生包，安装时请保留可选依赖。
- pnpm `^12.26.0`（12.26.0 及以上的 12.x 版本）。项目通过 `devEngines.packageManager` 声明范围，实际使用的版本记录在 `pnpm-lock.yaml` 中。
- 一个可访问的 V2Board 后端（生产对接用；本地开发可以用自带的 mock 后端代替）

## 快速开始

在仓库根目录安装一次依赖即可。管理面板和 `dev/shot` 截图工具共用根目录的 `pnpm-lock.yaml`。

```bash
pnpm install --frozen-lockfile

# 开发：连接一个真实后端
cp .env.development .env.development.local
# 编辑 .env.development.local，填入你的 secure_path 和后端地址
pnpm run dev
```

打开 `http://localhost:5173/{secure_path}/login`。

`.env.development.local` 需要两个变量（这个文件只在 `vite dev` 时加载，`pnpm run build` 不读）：

```
# 后台的秘密路径（V2Board 后台配置里的 secure_path）
VITE_SECURE_PATH=你的_secure_path
# 后端地址；开发期 /api 会被代理到这里
VITE_API_TARGET=https://你的面板域名
```

> ⚠️ 不要把真实 `secure_path` 写进 `.env` 或 `.env.local`——这两个文件在 `pnpm run build`
> 时也会加载。代码里已经只在 dev 模式读取它，但仍建议只用 `.env.development.local`。

**没有后端也能跑**：自带一个假数据 mock 后端（覆盖全部管理接口），任意邮箱密码都能登录：

```bash
pnpm run mock       # 另开一个终端，监听 127.0.0.1:18080
# .env.development.local 写 VITE_SECURE_PATH=admin 和 VITE_API_TARGET=http://127.0.0.1:18080
pnpm run dev        # 打开 http://localhost:5173/admin
```

截图验收工具、README 截图的重新生成方法详见 [dev/README.md](dev/README.md)。

## 构建

```bash
pnpm run build      # 类型检查 + 构建，产物输出到 dist/
```

产物：`app.js`（入口）、`app.css`（样式与字体引用）、`chunk-*.js`（按库分包）、`static/`（字体等资源）。

## 部署（挂到 V2Board 后端）

本前端是纯静态 SPA，部署就是「把 `dist/` 交给一个 HTML 壳，让后端在某个路由返回它」。

1. **放置产物**：把 `dist/` 里的文件放到后端能作为静态资源访问的目录，
   例如 `public/assets/admin-v2/`。
2. **提供 HTML 壳**：用 `/{secure_path}/{path?}` 返回 V2Board Admin 页面，支持直接刷新子页面。页面需要包含以下内容。
   - 引入构建出的样式 `app.css`（主题、布局、字体都在里面，不引入页面会没有样式）
   - 引入构建出的入口脚本，**必须带 `type="module"`**（产物是 ES module，
     用普通 `<script>` 会因顶层 `export` 报错白屏）
   - 注入一个 `window.settings` 对象，至少包含 `secure_path`：

     ```html
     <script>
       window.settings = {
         title: 'V2Board',
         secure_path: '{{ 后端注入的 secure_path }}',
         theme: { sidebar: 'light', header: 'dark', color: 'default' },
         version: '{{ 版本号 }}',
         logo: '', background_url: ''
       }
     </script>
     <link rel="stylesheet" href="/assets/admin-v2/app.css?v={{ 缓存版本 }}" />
     <div id="root"></div>
     <script type="module" src="/assets/admin-v2/app.js?v={{ 缓存版本 }}"></script>
     ```

   仓库根目录的 `index.html` 是开发用的壳，可作为编写这个模板的参考。

3. **缓存刷新**：`app.js` / `app.css` 的 `?v=` 参数建议用产物文件的 mtime 或内容哈希，
   不要用一个不随构建变化的固定版本号，否则更新前端后用户会一直命中旧缓存。
   `chunk-*.js` 和 `static/*` 文件名自带内容 hash，可以设长缓存（immutable）。

产物内部引用都是相对路径（`vite.config.ts` 里 `base: './'`），`dist/` 放在哪个目录都行，
HTML 壳里写对 `app.css` / `app.js` 的地址即可。

`window.settings.secure_path` 同时决定界面路由前缀和 API 前缀，
所以它只能在运行时注入，不能写死在代码里。

## 对接后端时需要知道的约定

这些是 V2Board 后端的既有行为，本前端已按它们实现。二次开发时值得留意：

- **鉴权头放裸 JWT，不加 `Bearer ` 前缀** —— 后端把 header 原值直接解码，
  多了前缀会静默 403。
- **HTTP 500 不一定是故障** —— 后端用 500 + `{message}` 返回业务错误
  （如密码错误）。只有 **403** 才表示未登录 / 登录过期。UI 要展示 `message`。
- **列表分页是 Ant Design Pro 约定**（`current` / `pageSize` / `sort` /
  `sort_type`），响应 `{data, total}`。`pageSize < 10` 会被后端强制成 10。
  例外：系统日志接口的分页大小参数是 `page_size`（下划线）。
- **单位**：用户流量是字节、套餐流量是 GB、金额一律是分、时间是 unix 秒。
- 部分接口有历史遗留的行为差异（`show` 有的是取反有的是设值、若干路由已废弃等），
  详见 `src/api/endpoints.ts` 的注释——那里逐条标注了每个接口的坑。

## 目录结构

```
src/
  api/          接口清单、HTTP 客户端、各业务域的 typed API
  auth/         会话存储与鉴权上下文
  components/   通用组件（过滤条、开关行、表单分组、表格操作列）
  layout/       侧边栏、顶栏与导航
  lib/          单位换算 / 下载 / 提示
  pages/        各功能页面
  styles/       全局样式
  theme/        设计 token 与深浅色模式
  settings.ts   运行时配置（读 window.settings）
dev/
  mock/         本地 mock 后端（零依赖）
  shot/         截图验收工具（puppeteer-core）
docs/           改造方案与进度、UI 设计规范
```

## 许可

见 [LICENSE](LICENSE)。
