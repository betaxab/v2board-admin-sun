import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * 构建产物输出到 dist/。
 *
 * 部署时把 dist/ 交给后端作为静态资源，并由后端在某个路由返回一个引用
 * dist/app.js 的 HTML 壳（见 README「部署」一节）。
 *
 * 两个刻意的选择，都是为了让后端那个 HTML 壳能静态引用产物：
 *   - 入口固定命名 app.js（不带内容 hash）——壳可以写死 <script src=".../app.js">，
 *     缓存刷新交给 ?v= 查询参数（用 mtime / 版本号）。
 *   - 产物是 ES module，壳里必须用 <script type="module"> 加载。
 *
 * `base: './'`（相对路径）：产物里 app.css 引用字体、app.js 引用 chunk 都是相对自身的路径，
 * 所以 dist/ 放在任何目录（例如 public/assets/admin-v2/）都能用，不用再在构建时传 --base。
 * 以前是 '/'，引入 app.css（含 Inter 字体）后，挂在子路径下字体会 404。
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')

  return {
    base: './',
    plugins: [react()],
    resolve: {
      // 开发、构建和类型检查共用 tsconfig.json 中的路径别名。
      tsconfigPaths: true,
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      cssCodeSplit: false,
      // 沿用 Vite 6 的浏览器目标，避免升级构建工具后提高后台的浏览器要求。
      target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
      rolldownOptions: {
        // 以 tsx 为入口，不产出 index.html —— 生产用的 HTML 壳由后端提供
        // （构建出的 index.html 带的是 dev 用的假 window.settings，留着会误导）。
        // dev 模式仍然用根目录的 index.html，本配置只作用于 build。
        input: 'src/main.tsx',
        output: {
          format: 'es',
          // Rolldown 按顺序分配共享依赖，先提取 React 和 antd，再处理依赖它们的组件。
          codeSplitting: {
            groups: [
              { name: 'i18n', test: /(?:src[\\/]i18n[\\/]locales[\\/]|node_modules[\\/]i18next[\\/])/ },
              { name: 'react', test: /node_modules[\\/](react|react-dom|react-router-dom)[\\/]/ },
              { name: 'antd', test: /node_modules[\\/](antd|@ant-design[\\/]icons)[\\/]/ },
              {
                name: 'protable',
                test: /node_modules[\\/]@ant-design[\\/]pro-components[\\/]/,
                // 只合并首屏用到的模块，保留各类表单字段的按需加载。
                tags: ['$initial'],
              },
              { name: 'charts', test: /node_modules[\\/]recharts[\\/]/ },
            ],
          },
          entryFileNames: 'app.js',
          // 入口的版本参数不会传递给分包，分包用内容哈希刷新缓存。
          chunkFileNames: 'chunk-[name]-[hash].js',
          assetFileNames: ({ names }) =>
            names.some((name) => name.endsWith('.css')) ? 'app.css' : 'static/[name]-[hash][extname]',
        },
      },
    },
    server: {
      port: 5173,
      // 开发期把 /api 代理到你的后端；用 .env.development.local 的 VITE_API_TARGET 覆盖
      proxy: {
        '/api': {
          target: env.VITE_API_TARGET || 'http://127.0.0.1:8080',
          changeOrigin: true,
        },
      },
    },
  }
})
