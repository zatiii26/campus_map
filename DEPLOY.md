# 运行与部署

> 纯前端项目：没有后端、没有数据库、不需要任何 API Key。
> 按课程要求「不要把大量时间花在复杂的服务器部署上」，本文只讲三件事：**怎么跑、怎么打开线上、改完怎么更新**。

---

## 1. 线上地址（已经部署好）

| | 地址 |
| --- | --- |
| 普通用户 | <https://zatiii26.github.io/campus_map/> |
| 管理员视角 | <https://zatiii26.github.io/campus_map/?role=admin> |

浏览器直接打开，不用注册、不用装任何东西。

---

## 2. 本地运行

```bash
git clone https://github.com/zatiii26/campus_map.git
cd campus_map
pnpm install        # 没有 pnpm 就用 npm install
pnpm dev            # 打开 http://127.0.0.1:5188
```

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 开发模式，热更新，`127.0.0.1:5188` |
| `pnpm build` | 构建，产物在 `dist/`（纯静态文件） |
| `pnpm preview` | 本地预览构建产物，`127.0.0.1:4173` |

环境要求：Node ≥ 18。

---

## 3. 改完代码怎么更新线上

线上托管在 GitHub Pages 的 `gh-pages` 分支（放的是构建产物，不是源码）。

```powershell
# Windows
$env:VITE_BASE="/campus_map/"; pnpm build
Copy-Item dist/index.html dist/404.html
npx gh-pages -d dist --nojekyll
```

```bash
# macOS / Linux
VITE_BASE=/campus_map/ pnpm build && cp dist/index.html dist/404.html
npx gh-pages -d dist --nojekyll
```

等 1–2 分钟自动生效。

> 两个必需的细节：
> **`VITE_BASE`** 是子路径（`/campus_map/`），漏了会白屏；
> **`404.html`** 是 SPA 路由回退，漏了刷新子页面会 404。

---

## 4. 离线演示包（答辩现场没网用）

```bash
pnpm build                          # 不加 VITE_BASE，用根路径
cd dist && npx serve .              # 或 python -m http.server 8080
```

**不要双击 `dist/index.html`** —— `file://` 协议不支持 ES Module，会白屏，必须起本地服务器。

---

## 5. 常见问题

| 问题 | 解决 |
| --- | --- |
| 端口被占用 | `pnpm dev --port 5000` |
| `pnpm` 提示"禁止运行脚本"（Windows） | 用 `pnpm.cmd dev` |
| `pnpm install` 报 store 冲突 | 改用 `npm install` |
| 部署后白屏、控制台资源 404 | `VITE_BASE` 配错或漏了结尾的 `/` |
| 刷新子页面 404 | 检查有没有 `dist/404.html` |
| 我改的数据别人看不到 | 正常，数据存在各自浏览器的 `localStorage` 里；点右上角「重置演示数据」恢复 |
| 手机打不开电脑的地址 | `pnpm dev --host`，手机访问 `http://电脑IP:5188` |

---

## 6. 为什么没有更复杂的部署方案

课程要求只写了「启动说明 + 部署地址或演示包」，并明确说明**不要把时间花在复杂部署上**。
所以本项目只保留：**一个在线地址 + 三条本地命令 + 一个离线包**，没有再去做 CI 流水线、
多平台适配或服务器配置——这些时间投在了地图、无障碍和反馈闭环的功能与文档上。

如果确实要换托管（Vercel / Nginx / 内网服务器），只需要记住两点：
**构建时设置 `VITE_BASE`**，**配置 SPA 回退到 `index.html`**。
