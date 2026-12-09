# 无碍地图 · 校园无障碍设施地图

> 《Web 前端开发技术与 UI 设计》课程项目 · 选题 7「校园无障碍设施地图」
> 纯前端演示版本：不含后端，全部数据为本地 Mock，可直接静态部署。

行动不便的学生、临时受伤的同学、推婴儿车的访客，在校园里找电梯、坡道和无障碍卫生间时，
信息往往是残缺的：哪部电梯能到几层、坡道坡度和开放时间、卫生间是否需要刷卡……
本项目把「设施在哪里、能不能用、怎么用、出问题找谁」收敛到一张图和一条反馈闭环里。

**仓库**：<https://github.com/zatiii26/campus_map>
**在线演示**：<https://zatiii26.github.io/campus_map/>　（管理员视角加 `?role=admin`）
**部署指南**：[DEPLOY.md](DEPLOY.md)（本地运行、Vercel / Netlify / GitHub Pages / Nginx、离线演示包）

---

## 界面预览

| 2D 设施地图 | 3D 立体沙盘 |
| --- | --- |
| ![2D 地图](docs/screenshots/01-map-2d.png) | ![3D 地图](docs/screenshots/02-map-3d.png) |

| 设施清单 | 反馈表单 |
| --- | --- |
| ![设施清单](docs/screenshots/03-facilities.png) | ![反馈表单](docs/screenshots/04-feedback.png) |

| 管理后台 · 运营概览 | 手机端 · 3D 视图 |
| --- | --- |
| ![管理后台](docs/screenshots/05-admin.png) | ![手机端](docs/screenshots/06-mobile-3d.png) |

---

## 1. 快速开始

```bash
git clone https://github.com/zatiii26/campus_map.git
cd campus_map

pnpm install        # 或 npm install（Node ≥ 18）
pnpm dev            # http://127.0.0.1:5188
pnpm build          # 生产构建，产物在 dist/
pnpm preview        # 本地预览构建产物 http://127.0.0.1:4173
```

部署到线上 / 服务器 / 子路径（GitHub Pages）请看 **[DEPLOY.md](DEPLOY.md)**。

技术栈：**React 18 + TypeScript + Vite 5 + React Router 6**，无 UI 组件库、无图表库、
无第三方图标库——地图、图表、图标全部手写 SVG，便于评讲「自己实现了什么」。

---

## 2. 演示身份与权限

页面右上角的身份卡片可切换演示身份，也可用 URL 参数直接进入：

| 身份 | 说明 | 可访问 |
| --- | --- | --- |
| 普通用户（林知远） | 2023 级学生 | 地图、清单、反馈、我的反馈 |
| 管理员（王砚秋） | 无障碍环境建设办公室 | 以上全部 + 管理后台 |

- 直接访问 `http://127.0.0.1:5188/?role=admin` 以管理员身份打开
- 普通用户访问 `/admin` 会看到「没有访问权限」页面，可一键切换身份
- 身份、设施、反馈、字号与对比度偏好都会写入 `localStorage`；
  在浏览器控制台执行 `localStorage.clear()` 或页面「重置演示数据」可恢复初始 Mock 数据

---

## 3. 页面与核心功能

### 用户端（5 个页面）

1. **设施地图 `/`**
   - 手绘 SVG 校园平面图，16 个设施点位按 5 类着色（电梯 / 坡道 / 卫生间 / 出入口 / 车位）
   - **2D / 3D 切换**（右上角胶囊按钮，类似 Apple 地图）：
     - 2D：平面地图，拖拽平移、滚轮缩放、双击放大、`+ / - / 0` 键盘操作
     - 3D：整座校园变成可旋转的立体沙盘——建筑拉伸为体块并区分顶面/南立面/侧立面明暗，
       树有树冠与投影，设施标注浮在屋顶上方并带引线；拖动旋转视角、上下拖动改俯仰、
       Shift + 拖动平移、滚轮缩放，右上角指北针点击可回正北
     - 切换时先抬升/压平俯仰角再交叉换层，避免两个视角的标注重影
   - 点位随缩放反向缩放，始终清晰可点；悬停显示名称气泡，点击打开详情抽屉
   - 侧栏：关键词搜索、类别多选、开放状态单选、排序（默认 / 反馈最多 / 最近更新）
   - 顶部公告条：南门通道临时关闭，直达相关反馈
2. **设施清单 `/facilities`**
   - 卡片列表 + 分页、类别与状态筛选、关键词搜索
   - **导出 CSV**（浏览器端生成 Blob，含 BOM，Excel 直接打开不乱码）
   - 空状态、加载骨架屏、清除筛选入口
3. **问题反馈 `/feedback`**
   - 两步式表单：选择设施（按类别分组）→ 选择问题类型 → 填写标题与描述
   - 完整表单校验：必填、长度、邮箱/手机号格式、真实性承诺勾选；错误提示内联 + 自动聚焦首个错误项
   - 支持 `?facility=F-105` 从详情页带入设施
4. **我的反馈 `/my-feedback`**
   - 状态统计卡（累计 / 待受理 / 处理中 / 已解决）
   - 按状态筛选，单条反馈含「提交 → 管理员回复 → 处理完成」时间线
5. **设施详情抽屉**
   - 由地图点位或列表卡片打开，含示意图、位置、开放时间、浏览与评分、设施亮点、使用说明、
     维护提示、该设施的历史反馈
   - 焦点锁定、`Esc` 关闭、关闭后焦点回到触发元素

### 管理后台（5 个页面，`/admin`）

1. **运营概览**：公开设施、待受理反馈、待审核核验、生效公告；所有指标从统一 Store 实时计算
2. **设施管理**：新增/编辑名称、类别、楼层、显式 x/y 坐标和通行说明；运行状态变更填写原因与预计恢复时间；归档替代删除
3. **反馈处理**：合法状态流转、受理说明、回复、解决结论、重新打开、信息纠错审核与核验历史
4. **通行公告**：草稿、发布、结束、设施/道路边关联、有效时间、绕行建议与重叠冲突校验
5. **数据统计**：7/14/30 天真实反馈事件趋势、状态与类别分布、楼栋排名、核验覆盖和指标口径

### 完整业务闭环

```
浏览地图/清单 → 打开设施详情 → 提交反馈（表单校验）
      → 管理后台受理并填写说明（状态 待受理 → 处理中）
      → 回复并填写处理结论后解决（处理中 → 已解决）
      → 「我的反馈」看到时间线与结论（状态、计数实时同步）
```

---

## 4. 前端工程要点

| 关注点 | 实现 |
| --- | --- |
| 组件化 | `components/` 拆分 Icon、MapCanvas、Map3DScene、Drawer、FacilityVisual、Charts、ui 原子组件；页面只负责组合 |
| 手写 3D | 自实现「偏航旋转 + 俯仰压缩 + 透视缩放」投影：建筑按法线剔除背面、按进深排序绘制，瓦片式配色区分顶面与立面，底座/投影/天空渐变全部用 SVG |
| 类型约束 | 全量 TypeScript，`Facility / Feedback / Category / Role` 等业务类型集中在 `data/types.ts`，`tsc --noEmit` 通过 |
| 状态管理 | `useReducer + Context`（`store/AppStore.tsx`），导出细粒度 action（改状态、加反馈、回复…），`localStorage` 持久化 |
| 路由与权限 | React Router 嵌套路由；`AdminLayout` 做角色守卫，未授权渲染无权限页 |
| 表单与校验 | 受控组件 + 自校验函数，`aria-invalid` / `aria-describedby` 关联错误文案 |
| 加载与异常状态 | 首屏骨架屏（模拟接口 520ms）、空状态、删除二次确认、Toast 反馈 |
| 性能 | 地图绘制静态分离、列表 `useMemo` 过滤、点位按 `viewBox` 反向缩放避免重绘、CSV 用 Blob 流式导出 |
| 无障碍 | 见下节 |
| 响应式 | 1180 / 1024 / 820 / 640 四档断点：地图 + 侧栏 → 上下堆叠，导航 → 底部 Tab，抽屉 → 全宽 |

### 无障碍设计清单

- 跳到主内容链接（键盘可见）、`lang="zh-CN"`、语义化标题层级
- 地图主体 `role="application"`，点位为可聚焦元素，`Tab` 逐个浏览、回车打开详情、方向键平移、`+/-` 缩放
- 所有图标按钮带 `aria-label`，筛选按钮使用 `aria-pressed`，单选组使用 `role="radio"` + `aria-checked`
- 全局 `:focus-visible` 焦点环（仅键盘导航时出现）；抽屉内 `Tab` 循环与焦点回收
- 字号三档（标准 / 大 / 特大）与高对比度模式，偏好持久化
- `prefers-reduced-motion` 下关闭动画；正文对比度满足 WCAG AA，颜色不单独承载信息（状态同时有文字）

---

## 5. 目录结构

```
campus-access-map/
├── index.html
├── vite.config.ts
├── src/
│   ├── main.tsx                # 入口：Router + Store + 全局样式
│   ├── App.tsx                 # 路由表
│   ├── data/
│   │   ├── types.ts            # 业务类型与分类/状态元信息
│   │   ├── campus.ts           # 校园平面几何（建筑、道路、绿化、体块高度）
│   │   ├── facilities.ts       # 16 条设施 Mock 数据
│   │   └── feedbacks.ts        # 9 条反馈 Mock 数据
│   ├── store/AppStore.tsx      # 全局状态、持久化、Toast
│   ├── components/
│   │   ├── AppShell.tsx        # 页头、导航、身份切换、无障碍工具、页脚、底部 Tab
│   │   ├── MapCanvas.tsx       # 地图外壳：2D/3D 切换、手势、控件、图例
│   │   ├── Map3DScene.tsx      # 立体沙盘：投影、体块、投影阴影、悬浮标注
│   │   ├── FacilityDrawer.tsx  # 设施详情抽屉
│   │   ├── Drawer.tsx          # 通用抽屉（焦点管理）
│   │   ├── FacilityVisual.tsx  # 设施示意图（纯 SVG 占位）
│   │   ├── Charts.tsx          # 面积图 / 条形图 / 环形图 / 图例
│   │   ├── Icon.tsx            # 自绘图标集
│   │   └── ui.tsx              # 徽标、空状态、骨架屏、迷你走势
│   └── pages/
│       ├── MapPage.tsx         ├── FacilitiesPage.tsx
│       ├── FeedbackPage.tsx    ├── MyFeedbackPage.tsx
│       ├── AdminLayout.tsx     ├── AdminOverview.tsx
│       ├── AdminFacilities.tsx ├── AdminFeedback.tsx
│       ├── AdminAnnouncements.tsx ├── AdminStats.tsx
│       └── NotFound.tsx
└── tools/shot.mjs              # 开发辅助：CDP 截图脚本
```

## 6. 数据结构

```ts
interface Facility {
  id: string                 // F-101
  name: string
  category: 'elevator' | 'ramp' | 'toilet' | 'entrance' | 'parking'
  building: string; floor: string
  x: number; y: number       // 地图坐标系（1120×760）
  status: 'open' | 'maintenance' | 'closed'
  statusReason?: string
  expectedReopenAt?: string
  archivedAt?: string | null
  verificationStatus: 'verified' | 'pending' | 'stale' | 'unverified'
  lastVerifiedAt?: string | null
  verificationHistory: VerificationRecord[]
  hours: string
  features: string[]         // 设施亮点
  description: string; note: string
  updatedAt: string; views: number; rating: number; feedbackCount: number
}

interface Feedback {
  id: string                 // FB-2026-0118
  facilityId: string
  type: 'damage' | 'blocked' | 'info' | 'suggestion'
  title: string; content: string; contact: string
  createdAt: string
  status: 'pending' | 'processing' | 'resolved'
  author: string
  authorId: string
  updatedAt: string
  events: FeedbackEvent[]
  facilitySnapshot?: { name: string; building: string; floor: string }
  replies: { by: string; at: string; content: string }[]
}

interface Announcement {
  id: string
  title: string
  content: string
  affectedFacilityIds: string[]
  affectedEdgeIds: string[]
  reason: string
  detourInfo: string
  startsAt: string
  endsAt: string
  status: 'draft' | 'active' | 'ended'
}
```

## 7. 说明与取舍

- **地图为示意平面图**，坐标基于虚构的「青松大学 · 云谷校区」，非真实测绘数据；不接入高德/腾讯地图，
  以免依赖需要 Key 的商业接口（符合选题「数据可获得」原则）。
- **3D 为示意立体沙盘**，不是实景倾斜摄影（flyover）：建筑高度按观感做了夸张，用于表达「楼在哪儿、
  有多大体量」，不代表真实层数；若接入真实三维瓦片，可替换 `Map3DScene` 的渲染层而不动业务代码。
- **无后端**：所有增删改查都在前端完成并持久化到 `localStorage`，刷新不丢失，演示可复现。
  真实项目中这些 action 应替换为接口请求，权限判断放在服务端。
- 设施示意图为纯 SVG 占位插画，不引用网络图片。
- 统计页的趋势数据为演示模拟值，页面已标注；明细以「反馈处理」列表为准。

成员 C 的公告数据已通过 `activeAnnouncements` 和 `effectiveRoadStatus()` 暴露给路线模块；
成员 A 接入后可把生效公告影响的道路边纳入硬约束过滤。后续还可扩展二维码扫码上报、离线 PWA
缓存和真实地图底图。

## 8. 数据层与测试

- **类型契约**：src/data/contract.ts，对应《统一数据契约 V1.0》；字段变更依据见 [docs/数据契约变更与字段映射说明书.md](docs/数据契约变更与字段映射说明书.md)
- **持久化**：src/services/storage.ts，单键 campus-access-map:unified:v3，写入失败保留旧状态；v1 / v2 数据首次启动自动迁移
- **业务规则**：src/services/core.ts（权限校验、反馈状态机、核验原子写入、公告生效与冲突）
- **路线快照**：src/services/routeSnapshot.ts，路网由地图模块注入，未知属性边单列
- **测试**：pnpm test 运行 71 项数据层检查；pnpm test:all 额外运行成员 C 的原生测试（需 Node ≥ 22.6）
- **接入方式**：页面通过 src/store/AppStore.adapter.tsx 使用数据层；该适配层为过渡形态，页面迁移到 CampusAPI 后删除
