/**
 * 演示种子数据：由现有 v1 数据转换而来，保持单一数据源。
 *
 * 约定：
 *   - 设施沿用 src/data/facilities.ts 的 16 条；通行属性没有任何测量依据，一律 null；
 *   - 反馈沿用 src/data/feedbacks.ts 的 9 条；作者按真实姓名映射，历史作者不可登录；
 *   - 核验与公告按契约附表准备三条边界样例：已核验 / 待审 / 待核公告。
 */

import type {
  Announcement,
  FacilityRecord,
  Feedback,
  ISO,
  UserID,
  VerificationRecord,
} from './contract'
import { FACILITIES } from './facilities'
import { FEEDBACKS } from './feedbacks'
import {
  legacyTimeToIso,
  toFacilityRecord,
  toFeedbackRecord, snapshotOf,
  type LegacyFacility,
  type LegacyFeedback,
} from './legacy'
import { emptyEnvelope, SEED_VERSION, type Envelope } from '../services/storage'

export interface SeedData {
  facilities: FacilityRecord[]
  feedbacks: Feedback[]
  verifications: VerificationRecord[]
  announcements: Announcement[]
}

const at = (text: string): ISO => legacyTimeToIso(text) ?? new Date().toISOString()

/** 已核验样例：F-101 图书馆主入口坡道（历史复核记录） */
function verifiedSample(): VerificationRecord {
  return {
    id: 'VF-2026-0001',
    facilityId: 'F-101',
    feedbackId: null,
    submittedBy: 'legacy-office',
    submittedAt: at('2026-11-08 16:00'),
    statement: '防滑条加装后现场复核，坡道面层与扶手状态正常',
    status: 'reviewed',
    reviewedBy: 'legacy-office',
    reviewedAt: at('2026-11-09 09:30'),
    result: 'approved',
    reviewComment: '现场复核通过',
    history: [
      { id: 'VS-2026-0001', type: 'submitted', actorId: 'legacy-office', at: at('2026-11-08 16:00'), content: '提交复核记录' },
      { id: 'VS-2026-0002', type: 'approved', actorId: 'legacy-office', at: at('2026-11-09 09:30'), content: '现场复核通过' },
    ],
  }
}

/** 待审样例：F-105 一教无障碍卫生间（学生报修后待管理员确认） */
function pendingSample(): VerificationRecord {
  return {
    id: 'VF-2026-0002',
    facilityId: 'F-105',
    feedbackId: null,
    submittedBy: 'user-lin',
    submittedAt: at('2026-11-23 10:05'),
    statement: '呼叫按钮按下无反应，服务台应答灯不亮',
    status: 'pending',
    reviewedBy: null,
    reviewedAt: null,
    result: null,
    reviewComment: null,
    history: [
      { id: 'VS-2026-0003', type: 'submitted', actorId: 'user-lin', at: at('2026-11-23 10:05'), content: '提交纠错' },
    ],
  }
}

/** 被驳回样例：F-116 南门通道（信息不足以确认） */
function rejectedSample(): VerificationRecord {
  return {
    id: 'VF-2026-0003',
    facilityId: 'F-116',
    feedbackId: null,
    submittedBy: 'user-zhou',
    submittedAt: at('2026-11-25 08:20'),
    statement: '闸机通道已恢复，页面仍显示关闭',
    status: 'reviewed',
    reviewedBy: 'admin-wang',
    reviewedAt: at('2026-11-26 14:10'),
    result: 'rejected',
    reviewComment: '现场仍在施工，需补充施工结束后的照片',
    history: [
      { id: 'VS-2026-0004', type: 'submitted', actorId: 'user-zhou', at: at('2026-11-25 08:20'), content: '提交纠错' },
      { id: 'VS-2026-0005', type: 'rejected', actorId: 'admin-wang', at: at('2026-11-26 14:10'), content: '现场仍在施工，需补充现场照片' },
    ],
  }
}

const ANNOUNCEMENTS: Announcement[] = [
  {
    id: 'AN-2026-001',
    kind: 'notice_only',
    facilityEffects: [],
    edgeEffects: [],
    title: '南门闸机改造期间通行调整',
    content: '南门东侧加宽闸机自 11-24 起改造，期间请改走西南侧人行门。',
    affectedFacilityIds: ['F-116'],
    reason: '闸机设备更换施工',
    detourInfo: '改走西南侧人行门，绕行约 400 米',
    startsAt: at('2026-11-24 08:00'),
    endsAt: at('2026-12-06 20:00'),
    status: 'active',
    // 历史公告的 affectedEdgeIds 在路网中不存在，整条待核且不封路
    targetReview: 'needs_review',
    createdAt: at('2026-11-23 18:00'),
    updatedAt: at('2026-11-23 18:00'),
    createdBy: 'legacy-office',
    endedAt: null,
    endedBy: null,
  },
  {
    id: 'AN-2026-002',
    kind: 'notice_only',
    facilityEffects: [],
    edgeEffects: [],
    title: '二教东侧台阶夜间照明检修',
    content: '台阶照明检修已完成，公告结束。',
    affectedFacilityIds: ['F-106'],
    reason: '照明线路检修',
    detourInfo: '检修期间改走东侧坡道',
    startsAt: at('2026-11-10 18:00'),
    endsAt: at('2026-11-12 22:00'),
    status: 'ended',
    targetReview: 'needs_review',
    createdAt: at('2026-11-10 09:00'),
    updatedAt: at('2026-11-12 21:00'),
    createdBy: 'legacy-office',
    endedAt: at('2026-11-12 21:00'),
    endedBy: 'legacy-office',
  },
  {
    id: 'AN-2026-003',
    kind: 'notice_only',
    facilityEffects: [],
    edgeEffects: [],
    title: '图书馆坡道防滑施工提示',
    content: '图书馆主入口坡道已加铺防滑条，雨天仍建议减速通行。',
    affectedFacilityIds: ['F-101'],
    reason: '防滑改造收尾',
    detourInfo: '无需绕行',
    startsAt: at('2026-12-01 08:00'),
    endsAt: at('2026-12-31 20:00'),
    status: 'active',
    targetReview: 'verified',
    createdAt: at('2026-11-30 17:00'),
    updatedAt: at('2026-11-30 17:00'),
    createdBy: 'admin-wang',
    endedAt: null,
    endedBy: null,
  },
  {
    id: 'AN-2026-DEMO-01',
    kind: 'access_restriction',
    facilityEffects: [],
    edgeEffects: [{ edgeId: 'gate-entry', status: 'maintenance' }],
    title: '南门加宽闸机连接道维护',
    content: '连接道地面返工，维护期间禁止通行。',
    affectedFacilityIds: ['F-116'],
    reason: '地面返工',
    detourInfo: '改走 south-approach → south-gate → south-boulevard-1',
    startsAt: at('2026-12-08 08:00'),
    endsAt: at('2026-12-18 20:00'),
    status: 'active',
    targetReview: 'verified',
    createdAt: at('2026-12-07 16:00'),
    updatedAt: at('2026-12-07 16:00'),
    createdBy: 'admin-wang',
    endedAt: null,
    endedBy: null,
  },
]

export function buildSeedData(now: ISO): SeedData {
  const facilities = (FACILITIES as unknown as LegacyFacility[]).map((f) =>
    toFacilityRecord(f, now),
  )
  // F-101 有历史复核记录，基础核验状态置为 verified
  for (const f of facilities) {
    if (f.id === 'F-101') {
      f.baseVerificationStatus = 'verified'
      f.lastVerifiedAt = at('2026-11-09 09:30')
    }
  }
  const verifications = [verifiedSample(), pendingSample(), rejectedSample()]
  const feedbacks = (FEEDBACKS as unknown as LegacyFeedback[]).map((f) =>
    toFeedbackRecord({...f, facilitySnapshot:snapshotOf(facilities.find(x=>x.id===f.facilityId)!)}, { facilities, now }),
  )
  return { facilities, feedbacks, verifications, announcements: ANNOUNCEMENTS }
}

/** 首次启动（无任何旧数据）时装载的完整信封。 */
export function initialEnvelope(now: ISO, userId: UserID = 'user-lin'): Envelope {
  const seed = buildSeedData(now)
  const env = emptyEnvelope(now, userId)
  return {
    ...env,
    seedVersion: SEED_VERSION,
    facilities: seed.facilities,
    feedbacks: seed.feedbacks,
    verifications: seed.verifications,
    announcements: seed.announcements,
    migrations: [
      {
        source: 'seed',
        at: now,
        counts: {
          facilities: seed.facilities.length,
          feedbacks: seed.feedbacks.length,
          verifications: seed.verifications.length,
          announcements: seed.announcements.length,
        },
        status: 'applied',
        notes: [`种子版本 ${SEED_VERSION}`],
      },
    ],
  }
}
