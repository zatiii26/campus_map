import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * 部署到子路径（如 GitHub Pages 的 /campus_map/）时，
 * 用环境变量指定基础路径，例如：
 *   PowerShell:  $env:VITE_BASE="/campus_map/"; pnpm build
 *   bash:        VITE_BASE=/campus_map/ pnpm build
 * 不设置时默认部署在根路径 /。
 */
const base = process.env.VITE_BASE || '/'

export default defineConfig({
  base,
  plugins: [react(), {
    name: 'pages-deep-links',
    apply: 'build',
    writeBundle(options) {
      // 静态托管没有 SPA 重写规则时，用同一入口解析二维码携带的路径与查询参数。
      if (options.dir) copyFileSync(join(options.dir, 'index.html'), join(options.dir, '404.html'))
    },
  }],
  server: {
    port: 5188,
    host: '127.0.0.1',
    watch: {
      // 编辑器/工具的原子写会生成临时目录，避免 watcher 因占用而崩溃
      ignored: ['**/node_modules/**', '**/dist/**', '**/_shots/**', '**/.tmp/**', '**/*.tmpdir/**'],
    },
  },
})
