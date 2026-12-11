/**
 * 旧数据形态与转换（过渡层）
 *
 * 两种用法：
 *   1. 迁移：把 v1/v2 的旧存储与现有种子数据，转换成契约形态；
 *   2. 适配：把契约形态投影回旧页面正在读的字段（阶段④，阶段⑤ 删除）。
 *
 * 注意：本文件不做业务校验，只做形态转换；转换中丢失的信息必须显式记为 null/'unverified'。
 */

import type {
  ActorID,
  AdminFacility,
  FacilityRecord,
  Feedback,
  FeedbackEvent,
  FeedbackStatus,
  FeedbackType,
  PublicFacility,
} from './contract'

/* ---------- 旧形态 ---------- */

export interface LegacyVerificationRecord {
  type?: 'initial'|'user_correction'|'admin_review'
  feedbackId?: string
  actorId?: string
  summary?: string
  decision?: 'confirmed'|'rejected'|null
  id: string
  facilityId: string
  status: 'confirmed' | 'rejected'
  reviewerId: string
  reviewerName: string
  createdAt: string
  content: string
}

export interface LegacyFacility {
  id: string
  name: string
  category: 'elevator' | 'ramp' | 'toilet' | 'entrance' | 'parking'
  building: string
  floor: string
  x: number
  y: number
  status: 'open' | 'maintenance' | 'closed'
  hours: string
  features: string[]
  description: string
  note: string
  updatedAt: string
  views: number
  rating: number
  feedbackCount: number
  statusReason?: string
  expectedReopenAt?: string
  archivedAt?: string | null
  baseVerificationStatus?: FacilityRecord["baseVerificationStatus"]
  verificationStatus?: 'verified' | 'pending' | 'stale' | 'unverified'
  lastVerifiedAt?: string | null
  verificationHistory?: LegacyVerificationRecord[]
}

export interface LegacyFeedbackEvent {
  id?: string
  type: 'verification_confirmed' | 'verification_approved' | 'verification_rejected' | 'submitted' | 'accepted' | 'replied' | 'resolved' | 'reopened' | 'verification_requested'
  actorId: string
  actorName: string
  createdAt: string
  content: string
}

export interface LegacyFeedback {
  id: string
  facilityId: string
  type: FeedbackType
  title: string
  content: string
  contact: string
  createdAt: string
  status: FeedbackStatus
  author: string
  authorId?: string
  updatedAt?: string
  events?: LegacyFeedbackEvent[]
  replies: { by: string; at: string; content: string }[]
  facilitySnapshot?: { name: string; building: string; floor: string }
}

/* ---------- 时间 ---------- */

const SHANGHAI_OFFSET = '+08:00'

/**
 * 旧数据的时间是「2026-11-24 16:42」形式（无时区），按 Asia/Shanghai 解释。
 * 已是带 Z 的 ISO 则原样返回；无法解析返回 null，由调用方进入待核对清单。
 */
export function legacyTimeToIso(raw: string | null | undefined): string | null {
  if (!raw) return null
  const text = raw.trim()
  if (/T.*(Z|[+-]\d{2}:\d{2})$/.test(text)) {
    const d = new Date(text)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/)
  if (!m) return null
  const [, y, mo, d, h = '00', mi = '00', s = '00'] = m
  const parsed = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}${SHANGHAI_OFFSET}`)
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

/** 界面展示用：ISO →「2026-11-24 16:42」（Asia/Shanghai）。 */
export function isoToShanghaiText(iso: string | null): string {
  if (!iso) return '未知'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未知'
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`
}

/* ---------- 身份 ---------- */

/** 旧数据里的姓名/部门 → 统一 actorId。未知身份以 legacy: 命名空间保留，不冒认。 */
export function legacyActorId(nameOrId: string | null | undefined): ActorID {
  const raw = (nameOrId ?? '').trim()
  switch (raw) {
    case '林知远':
    case 'lin-zhiyuan':
    case 'user-lin':
      return 'user-lin'
    case '周与安':
    case 'zhou-yuan':
    case 'user-zhou':
      return 'user-zhou'
    case '王砚秋':
    case 'admin-wang':
      return 'admin-wang'
    case '陈以宁':
      return 'user-chen'
    case '王奕':
    case 'wangyi':
    case 'user-wang':
      return 'user-wang'
    case '无障碍环境建设办公室':
    case 'admin-office':
      return 'legacy-office'
    default:
      return raw ? (`legacy:${raw}` as ActorID) : 'legacy:unknown'
  }
}

/* ---------- 设施 ---------- */

export function toFacilityRecord(f: LegacyFacility, now: string): FacilityRecord {
  const needsReason = f.status !== 'open'
  return {
    id: f.id,
    name: f.name,
    category: f.category,
    building: f.building,
    floor: f.floor,
    x: f.x,
    y: f.y,
    operationalStatus: f.status,
    baseVerificationStatus: f.baseVerificationStatus ?? (f.verificationStatus === 'verified' || f.verificationStatus === 'stale' ? f.verificationStatus : 'unverified'),
    accessibility: {
      slopePercent: null,
      clearWidthMeters: null,
      hasSteps: null,
      hasElevator: null,
    },
    // 维护/关闭必须有原因：旧数据没有独立字段，取 note 作为历史依据，同时保留 note 原文
    statusReason: needsReason ? (f.statusReason ?? f.note ?? '历史数据未记录原因') : null,
    expectedReopenAt: legacyTimeToIso(f.expectedReopenAt ?? null),
    archivedAt: legacyTimeToIso(f.archivedAt ?? null),
    lastVerifiedAt: legacyTimeToIso(f.lastVerifiedAt ?? null),
    hours: f.hours,
    features: [...f.features],
    description: f.description,
    note: f.note,
    updatedAt: legacyTimeToIso(f.updatedAt) ?? now,
    views: f.views,
    rating: f.rating,
    feedbackCount: f.feedbackCount,
  }
}

export function toLegacyFacility(f: AdminFacility | PublicFacility): LegacyFacility {
  const out: LegacyFacility = {
    id: f.id,
    name: f.name,
    category: f.category,
    building: f.building,
    floor: f.floor,
    x: f.x,
    y: f.y,
    status: f.operationalStatus,
    hours: f.hours,
    features: [...f.features],
    description: f.description,
    note: f.note,
    updatedAt: f.updatedAt,
    views: f.views,
    rating: f.rating,
    feedbackCount: f.feedbackCount,
    statusReason: f.statusReason ?? undefined,
    expectedReopenAt: f.expectedReopenAt ?? undefined,
    verificationStatus: f.verificationStatus,
    lastVerifiedAt: f.lastVerifiedAt,
  }
  if ('archivedAt' in f) out.archivedAt = f.archivedAt
  return out
}

/* ---------- 反馈 ---------- */

export interface FeedbackConvertContext {
  facilities: readonly FacilityRecord[]
  now: string
}

export function toFeedbackRecord(f: LegacyFeedback, ctx: FeedbackConvertContext): Feedback {
  const createdAt = legacyTimeToIso(f.createdAt) ?? ctx.now
  const authorId = legacyActorId(f.authorId ?? f.author)
  const authorName = f.author


  const events: FeedbackEvent[] = []
  const push = (
    type: FeedbackEvent['type'],
    at: string,
    actorId: ActorID,
    actorNameText: string,
    content: string,
  ) => {
    events.push({
      id: `EV-${f.id}-${String(events.length + 1).padStart(2, '0')}`,
      feedbackId: f.id,
      type,
      actorId,
      actorName: actorNameText,
      createdAt: at,
      content,
      metadata: {},
    })
  }

  // 旧数据若已带结构化事件，直接沿用（B/C 分支迁移时）
  if (f.events?.length) {
    f.events.forEach((e, i) => {
      events.push({
        id: e.id || `EV-${f.id}-${String(i + 1).padStart(2, '0')}`,
        feedbackId: f.id,
        type: e.type === 'verification_confirmed' ? 'verification_approved' : e.type,
        actorId: legacyActorId(e.actorId ?? e.actorName),
        actorName: e.actorName,
        createdAt: legacyTimeToIso(e.createdAt) ?? createdAt,
        content: e.content,
        metadata: {},
      })
    })
  } else {
    push('submitted', createdAt, authorId, authorName, '反馈已提交')
    f.replies?.forEach((reply) => {
      push(
        'replied',
        legacyTimeToIso(reply.at) ?? createdAt,
        legacyActorId(reply.by),
        reply.by,
        reply.content,
      )
    })
    if (f.status === 'resolved' && f.replies?.length) {
      const last = f.replies[f.replies.length - 1]
      push(
        'resolved',
        legacyTimeToIso(last?.at ?? null) ?? createdAt,
        'legacy-office',
        '无障碍环境建设办公室',
        last?.content ?? '历史记录未留存解决说明',
      )
    }
  }

  const lastEventAt = events[events.length - 1]?.createdAt ?? createdAt

  return {
    id: f.id,
    facilityId: f.facilityId,
    facilitySnapshot: f.facilitySnapshot ?? null,
    snapshotSource: f.facilitySnapshot ? { kind: 'historical', reference: f.facilityId } : null,
    authorId,
    authorName,
    type: f.type,
    title: f.title,
    content: f.content,
    contact: f.contact,
    status: f.status,
    createdAt,
    updatedAt: legacyTimeToIso(f.updatedAt ?? null) ?? lastEventAt,
    events,
  }
}

export function snapshotOf(f: FacilityRecord): { name: string; building: string; floor: string } {
  return { name: f.name, building: f.building, floor: f.floor }
}

export function toLegacyFeedback(f: Feedback): LegacyFeedback {
  return {
    id: f.id,
    facilityId: f.facilityId,
    type: f.type,
    title: f.title,
    content: f.content,
    contact: f.contact,
    createdAt: f.createdAt,
    status: f.status,
    author: f.authorName,
    authorId: f.authorId,
    updatedAt: f.updatedAt,
    events: f.events.map((e) => ({
      type: e.type as LegacyFeedbackEvent['type'],
      actorId: e.actorId,
      actorName: e.actorName,
      createdAt: e.createdAt,
      content: e.content,
    })),
    replies: f.events
      .filter((e) => e.type === 'replied')
      .map((e) => ({ by: e.actorName, at: e.createdAt, content: e.content })),
    facilitySnapshot: f.facilitySnapshot ?? undefined,
  }
}
