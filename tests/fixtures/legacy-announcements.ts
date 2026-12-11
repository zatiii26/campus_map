import type { Announcement } from '../../src/data/types'

/**
 * 成员 C 的旧版迁移测试样本，不用于初始化。日期与对象均用于本课程项目，不代表真实校园通行信息。
 * 当前种子公告覆盖成员 C 的“关闭南门通道并给出绕行建议”演示场景。
 */
export const ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'AN-2026-001',
    title: '南门无障碍通道临时关闭',
    content:
      '南门东侧加宽闸机通道因闸机改造暂停使用。请改走西南侧人行门，现场已设置绕行指引。',
    affectedFacilityIds: ['F-116'],
    affectedEdgeIds: ['E-SOUTH-ENTRY', 'E-SOUTH-PLAZA'],
    reason: '闸机改造施工',
    detourInfo: '向西约 260 米改走西南侧人行门，再经中心广场进入校园。',
    startsAt: '2026-12-04T08:00',
    endsAt: '2026-12-06T20:00',
    status: 'active',
    createdAt: '2026-12-03T16:20',
    updatedAt: '2026-12-04T08:00',
    createdBy: '王砚秋',
  },
  {
    id: 'AN-2026-002',
    title: '二教东侧坡道夜间维护（待发布）',
    content: '计划对坡道防滑面层做局部修补，夜间施工期间将暂时封闭东侧入口。',
    affectedFacilityIds: ['F-106'],
    affectedEdgeIds: ['E-TEACHING2-EAST'],
    reason: '防滑面层局部修补',
    detourInfo: '改走第二教学楼北侧无障碍入口。',
    startsAt: '2026-12-08T22:00',
    endsAt: '2026-12-09T06:00',
    status: 'draft',
    createdAt: '2026-12-04T09:30',
    updatedAt: '2026-12-04T09:30',
    createdBy: '王砚秋',
  },
]
