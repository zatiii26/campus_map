# 部署与运行指南

> 本文面向**要跑起来、要部署、要演示**的同学。照着抄命令即可。
> 项目是**纯前端**：没有后端、没有数据库、不需要任何地图 API Key，
> 所有数据都是本地 Mock 并存在浏览器 `localStorage` 里。

---

## 已经部署好的线上地址

**<https://zatiii26.github.io/campus_map/>** —— 直接点开就能用，不用装任何东西。

管理员视角：<https://zatiii26.github.io/campus_map/?role=admin>

| 项 | 当前状态 |
| --- | --- |
| 托管 | GitHub Pages（Legacy 模式，纯静态文件，不需要在云端 build） |
| 源 | `gh-pages` 分支 / 根目录 |
| 构建基础路径 | `/campus_map/`（见 §3.1，子路径部署必须设置） |
| SPA 回退 | ✅ 已内置 `404.html`，刷新 `/facilities`、`/admin/stats` 不会 404 |
| 自定义域名 | 未配置；如需绑定，在 Settings → Pages → Custom domain 填域名并加 CNAME |

> ⚠️ `gh-pages` 分支里是**构建产物**，不是源码。改完源码要重新发一次（见下）。

### 重新发布到线上

```powershell
# 1) 以子路径构建，并生成 404 回退页
$env:VITE_BASE="/campus_map/"; pnpm build
Copy-Item dist/index.html dist/404.html

# 2) 发布到 gh-pages 分支（需要本机已登录有该仓库权限的 GitHub 账号）
npx gh-pages -d dist --nojekyll
```

```bash
# macOS / Linux
VITE_BASE=/campus_map/ pnpm build && cp dist/index.html dist/404.html
npx gh-pages -d dist --nojekyll
```

等 1–2 分钟，Pages 会自动重新发布。`npx gh-pages` 第一次用会问你装不装包，选 `y`。

---

## 0. 一分钟跑起来

```bash
git clone https://github.com/zatiii26/campus_map.git
cd campus_map
pnpm install        # 没有 pnpm 就用 npm install
pnpm dev            # 浏览器打开 http://127.0.0.1:5188
```

管理员视角：打开 `http://127.0.0.1:5188/?role=admin`，或在页面右上角身份卡片里切换。

---

## 1. 环境要求

| 项 | 要求 | 检查命令 |
| --- | --- | --- |
| Node.js | **≥ 18**（推荐 20 LTS） | `node -v` |
| 包管理器 | pnpm 8+（推荐）或 npm 9+ | `pnpm -v` / `npm -v` |
| 浏览器 | Chrome / Edge 最新版 | — |

不需要安装数据库、不需要改 hosts、不需要申请任何 Key。

---

## 2. 常用命令

| 命令 | 作用 | 地址 |
| --- | --- | --- |
| `pnpm install` | 安装依赖 | — |
| `pnpm dev` | 开发模式（热更新） | `http://127.0.0.1:5188` |
| `pnpm build` | 生产构建，产物在 `dist/` | — |
| `pnpm preview` | 本地预览构建产物 | `http://127.0.0.1:4173` |

换端口：`pnpm dev --port 5000`
给同一 WiFi 下的手机看：`pnpm dev --host`（然后访问 `http://<你的电脑IP>:5188`）

---

## 3. 构建产物说明

```bash
pnpm build      # 输出 dist/ 目录，纯静态文件
```

`dist/` 里就是三个东西：`index.html`、`assets/*.js`、`assets/*.css`，**可以直接丢给任何静态服务器**。

### 3.1 部署在「根路径」还是「子路径」

- 根路径（`https://your-domain.com/`）→ 直接 `pnpm build`
- 子路径（如 GitHub Pages 的 `https://xxx.github.io/campus_map/`）→ 必须指定 base，

  ```powershell
  # PowerShell（Windows）
  $env:VITE_BASE="/campus_map/"; pnpm build
  ```
  ```bash
  # bash / macOS / Linux
  VITE_BASE=/campus_map/ pnpm build
  ```

> 项目里 `vite.config.ts` 的 `base` 和路由的 `basename` 都会自动跟随这个环境变量，
> 不需要手动改任何源码。**base 配错的表现是：页面白屏、控制台里 assets 404。**

### 3.2 SPA 路由回退（很重要）

本项目用 `BrowserRouter`，地址是 `/facilities`、`/admin/stats` 这种真实路径。
静态服务器默认找不到文件就返回 404，所以要配置「找不到就返回 index.html」：

| 平台 | 做法 |
| --- | --- |
| GitHub Pages | 把 `index.html` 复制一份叫 `404.html` |
| Nginx | `try_files $uri $uri/ /index.html;` |
| IIS | 加 `web.config` 的 rewrite 规则 |
| Vercel / Netlify | 用下文配置文件 |

> **别被 404 状态码吓到**：GitHub Pages 的 404.html 回退是「**返回 index.html 的内容，但 HTTP 状态码仍是 404**」。
> 浏览器里打开完全正常（本项目线上已验证），但用 `curl` / 接口测试工具检查深链会看到 404 —— 这是 Pages 的机制，不是配置错了。
> 如果确实需要「状态码也必须是 200」，只有两种办法：改用 `HashRouter`（地址会变成 `/#/facilities`），或换 Vercel/Netlify/Nginx 这类支持真回退的托管。

---

## 4. 部署方案（按上手难度排序）

### 方案 A：Vercel —— 最省事，推荐

1. 打开 <https://vercel.com>，用 GitHub 账号登录
2. **Add New → Project**，选中 `campus_map` 仓库，Import
3. Framework 会自动识别为 **Vite**，确认：
   - Build Command：`pnpm build`（或 `npm run build`）
   - Output Directory：`dist`
4. Deploy，等 30 秒，拿到 `https://campus-map-xxx.vercel.app`

如果刷新子页面出现 404，在仓库根目录加一个 `vercel.json`：

```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

> 之后每次 `git push`，Vercel 都会自动重新部署。

---

### 方案 B：Netlify

1. 打开 <https://app.netlify.com>，**Add new site → Import an existing project**
2. 选择 GitHub 仓库，Build command 填 `pnpm build`，Publish directory 填 `dist`
3. 仓库根目录加一个 `public/_redirects`（会被复制进 `dist/`）：

```
/*    /index.html   200
```

---

### 方案 C：GitHub Pages —— 免费，但有两个坑

**坑 1：必须用子路径 base**（`/campus_map/`），否则白屏。
**坑 2：必须准备 `404.html`**，否则刷新子页面 404。

#### C-1 手动部署（不用配 CI，5 分钟）

```powershell
# 1) 以子路径构建，并生成 404 回退页
$env:VITE_BASE="/campus_map/"; pnpm build
Copy-Item dist/index.html dist/404.html

# 2) 把 dist 推到 gh-pages 分支
npx gh-pages -d dist
```

```bash
# macOS / Linux 版本
VITE_BASE=/campus_map/ pnpm build && cp dist/index.html dist/404.html
npx gh-pages -d dist
```

然后到仓库 **Settings → Pages**，Source 选 `Deploy from a branch`，分支选 `gh-pages` / 根目录。
一两分钟后访问 `https://zatiii26.github.io/campus_map/`。

#### C-2 自动部署（推荐给长期维护）

仓库里新建 `.github/workflows/deploy.yml`：

```yaml
name: Deploy to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
        with:
          version: 9
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm build
        env:
          VITE_BASE: /campus_map/
      - run: cp dist/index.html dist/404.html
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

再到 **Settings → Pages → Build and deployment**，Source 选 **GitHub Actions**。
之后 push 到 `main` 就会自动发布。

---

### 方案 D：学校内网服务器 / 云服务器（Nginx、IIS）

把 `dist/` 整个上传到服务器目录，然后：

**Nginx**

```nginx
server {
    listen 80;
    server_name your.server.com;
    root /var/www/campus_map;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;   # SPA 回退，关键
    }

    # 静态资源强缓存（可选）
    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }
}
```

如果放在子目录 `http://your.server.com/campus_map/`：
构建时加 `VITE_BASE=/campus_map/`，并把 `root` 指到父目录、`location /campus_map/ { try_files $uri $uri/ /campus_map/index.html; }`。

**IIS**（`dist/web.config`）

```xml
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <system.webServer>
    <rewrite>
      <rules>
        <rule name="SPA" stopProcessing="true">
          <match url=".*" />
          <conditions logicalGrouping="MatchAll">
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
            <add input="{REQUEST_FILENAME}" matchType="IsDirectory" negate="true" />
          </conditions>
          <action type="Rewrite" url="/index.html" />
        </rule>
      </rules>
    </rewrite>
  </system.webServer>
</configuration>
```

---

### 方案 E：离线演示包（答辩现场没有网也能用）

```bash
pnpm build
# 把 dist 打成压缩包
```

现场解压后，在 `dist` 目录里起一个静态服务器（**双击 index.html 是不行的**，原因见 FAQ-5）：

```bash
npx serve dist          # 或 npx http-server dist
# 或者
python -m http.server 8080 --directory dist
```

然后打开 `http://localhost:8080`。注意这种方式 **不要** 加 `VITE_BASE`，用默认根路径构建。

---

## 5. 常见问题（FAQ）

**Q1：`pnpm install` 报 `ERR_PNPM_UNEXPECTED_STORE` / store 冲突？**
两个人机器上的 pnpm store 位置不同导致的。任选其一：

```bash
pnpm install --store-dir ./.pnpm-store     # 用项目内 store
# 或
npm install                                # 直接用 npm 也行
```

**Q2：`pnpm dev` 报端口被占用？**

```bash
pnpm dev --port 5000
```

**Q3：`pnpm` 命令提示「无法加载文件 …pnpm.ps1，因为在此系统上禁止运行脚本」？**
Windows PowerShell 执行策略限制。用 `pnpm.cmd dev`，或临时放开：

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

**Q4：部署后页面白屏，控制台 assets 404？**
`base` 配错了。子路径部署必须 `VITE_BASE=/仓库名/` 重新构建（注意结尾的 `/`）。

**Q5：直接双击 `dist/index.html` 打开，页面空白？**
本地文件协议（`file://`）不支持 ES Module 和 history 路由。必须起 HTTP 服务器（见方案 E）。

**Q6：部署后能进首页，刷新 `/facilities` 就 404？**
缺 SPA 回退，按「3.2 SPA 路由回退」配置。

**Q7：我在页面上改了数据，别人打开看不到？**
正常。这是纯前端演示，数据存在**你自己浏览器**的 `localStorage` 里。
想恢复初始 Mock 数据：右上角身份菜单 → **重置演示数据**，或控制台执行 `localStorage.clear()` 后刷新。

**Q8：换电脑 / 换浏览器后状态不对？**
同上，状态不跨设备同步。演示前建议先点一次「重置演示数据」。

**Q9：为什么手机打不开我的电脑地址？**
`vite.config.ts` 里 `server.host` 固定为 `127.0.0.1`，改成 `pnpm dev --host` 启动，
手机访问 `http://<电脑局域网IP>:5188`（Windows 需允许防火墙）。

---

## 6. 演示前检查清单

- [ ] `node -v` ≥ 18
- [ ] `pnpm install` 无报错
- [ ] `pnpm dev` 能打开 5188
- [ ] 地图 **2D / 3D 都能切换**，3D 能拖动旋转
- [ ] 点地图标注能打开详情抽屉
- [ ] 反馈表单：不填直接提交能看到红色校验提示
- [ ] 右上角能切换到**管理员**，`/admin` 四个页面都正常
- [ ] 点过「重置演示数据」，回到初始 16 个设施 / 9 条反馈

---

## 7. 目录速查

```
campus_map/
├── src/
│   ├── pages/          # 9 个页面（用户端 5 + 管理端 4）
│   ├── components/     # 地图（2D/3D）、抽屉、图表、图标等
│   ├── data/           # Mock 数据 + 校园几何
│   ├── store/          # 全局状态（useReducer + localStorage）
│   └── styles/         # 设计令牌与样式分层
├── public/             # favicon 等静态资源
├── docs/screenshots/   # 界面截图
├── tools/shot.mjs      # 可选：CDP 截图脚本
├── vite.config.ts      # 端口 / base 配置
└── README.md           # 项目说明与功能清单
```
