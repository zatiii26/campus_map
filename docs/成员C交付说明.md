# 成员 C 交付说明

## 1. 交付范围

本分支实现《校园无障碍出行辅助与设施可信管理系统》中成员 C 的管理端业务，覆盖 F3、F6、F7、F8 的管理侧能力，并将公告状态与用户端地图、路线数据契约接通。

| 需求 | 已实现内容 |
| --- | --- |
| F7 设施管理 | 新增、编辑、显式 x/y 坐标维护、地图预览选点、运行状态变更、原因与预计恢复时间、归档替代物理删除 |
| F6 核验审核 | 用户纠错进入待审核；管理员确认或驳回；写入核验历史；运行状态与核验状态独立展示 |
| F8 反馈管理 | 待受理 → 处理中 → 已解决；解决必须填写结论；已解决可重开；回复、受理、解决、重开均写结构化事件 |
| F8 公告管理 | 草稿、发布、等待生效、生效中、到期、手动结束；关联设施与道路边；填写原因和绕行建议；冲突公告拦截 |
| F3 状态联动 | 用户端地图读取当前有效公告；提供 `effectiveRoadStatus(edgeId, announcements, now)` 供路线模块读取道路边状态 |
| 管理概览与统计 | 指标从当前 Store 实时计算；反馈趋势按真实提交与解决事件回算；不维护独立统计副本 |

## 2. 关键业务规则

- 设施编号格式为 `F-101`，x 坐标范围为 0–1120，y 坐标范围为 0–760。
- 维护中或关闭状态必须填写原因；设施公开入口以 `archivedAt` 为空为准。
- 归档设施不出现在用户端地图与设施清单，历史反馈和核验记录继续保留。
- 反馈状态只允许待受理 → 处理中 → 已解决；解决必须填写至少 4 个字的处理结论；重开后回到处理中。
- 公告必须有标题、说明、原因、有效时间，并至少关联一个设施或道路边。
- 相同设施或道路边在重叠有效期内禁止发布冲突公告。
- 公告仅在 `status=active` 且当前时间位于 `[startsAt, endsAt)` 内生效。
- 路线模块应调用 `effectiveRoadStatus`，不得自行复制公告时间判断。

## 3. 接口交接

### D / 数据层

- 持久化键升级为 `campus-access-map:v2`，保留 `campus-access-map:v1` 迁移读取。
- 页面写操作通过 Store Action 完成，并在 `localStorage.setItem` 成功后才更新界面和提示成功。
- 管理写入统一校验 `role === 'admin'`。

### A / 路线规划

```ts
import { effectiveRoadStatus } from '../admin/adminRules'

const status = effectiveRoadStatus(edgeId, activeAnnouncements, new Date())
// 'closed' 的路由边必须在硬约束过滤阶段排除
```

Store 已暴露 `activeAnnouncements`；每条公告提供 `affectedEdgeIds` 和 `affectedFacilityIds`。

### B / 用户核验交互

- 用户提交 `type=info` 后，关联设施进入 `verificationStatus=pending`。
- 管理员通过 `reviewVerification(feedbackId, decision, summary)` 审核。
- `confirmed` 将核验状态置为 `verified`；`rejected` 将核验状态置为 `stale`。
- 每次审核都写入 `VerificationRecord` 和结构化反馈事件。

## 4. 独立演示步骤

1. 使用 `?role=admin` 打开管理后台。
2. 在“反馈处理”受理一条待受理反馈，并填写受理说明。
3. 在“设施管理”将一条坡道改为“维护中”，填写原因和预计恢复时间。
4. 在“通行公告”创建或发布公告，关联该设施和对应道路边，填写绕行建议。
5. 以普通用户返回地图，确认顶部出现生效公告。
6. 在“反馈处理”为处理中反馈填写结论并解决，确认事件时间线新增记录。
7. 对信息纠错反馈执行“审核核验”，确认设施显示已核验并保留审核记录。
8. 归档一个设施，确认公开清单隐藏、历史反馈仍可查询。

## 5. 自动验证

```bash
pnpm test
pnpm build
```

业务规则测试覆盖设施坐标校验、反馈状态机、公告必填项、公告冲突、公告生效时间与道路边关闭状态。

## 6. 页面截图

- [管理概览](../docs/screenshots/07-admin-overview-c.png)
- [设施管理](../docs/screenshots/08-admin-facilities-c.png)
- [设施编辑与坐标选点](../docs/screenshots/09-admin-facility-editor-c.png)
- [反馈处理](../docs/screenshots/10-admin-feedback-c.png)
- [通行公告](../docs/screenshots/11-admin-announcements-c.png)
- [数据统计](../docs/screenshots/12-admin-stats-c.png)
- [用户端公告联动](../docs/screenshots/13-map-announcement-c.png)
- [手机端通行公告](../docs/screenshots/14-admin-announcements-mobile-c.png)
- [手机端管理概览](../docs/screenshots/15-admin-overview-mobile-c.png)

## 7. 边界说明

- 本项目仍为纯前端演示，权限校验不能替代真实服务端鉴权。
- 当前仓库基线没有成员 A 的路线规划页面和 `routes.ts`，因此成员 C 提供道路边状态选择器与公告数据契约，未重复实现路线算法。
- 所有地图、设施、道路边和公告均为课程演示数据，不代表真实校园测绘或现场核验结果。
