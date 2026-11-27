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
  plugins: [react()],
  server: {
    port: 5188,
    host: '127.0.0.1',
    watch: {
      // 编辑器/工具的原子写会生成临时目录，避免 watcher 因占用而崩溃
      ignored: ['**/node_modules/**', '**/dist/**', '**/_shots/**', '**/.tmp/**', '**/*.tmpdir/**'],
    },
  },
})
