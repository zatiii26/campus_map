/**
 * 数据层适配器：把 DataLayer 包装成页面正在使用的 AppContextValue。
 *
 * 目的：页面零改动地跑在新数据层上。
 *   - 对页面：保持同步 Action + OperationResult，字段仍是旧形态；
 *   - 对数据层：调用 DataLayer 的同步接口，写入成功才更新界面。
 *
 * 迁移完成后（页面改用 CampusAPI），本文件整体删除。
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type {
  Announcement as CAnnouncement,
  Category,
  DemoUserId,
  Facility as CFacility,
  FacilityStatus,
  Feedback as CFeedback,
  FeedbackType,
  Role,
  VerificationDecision,
  VerificationRecord as CVerificationRecord,
} from '../data/types'
import type {
  AdminFacility,
  Announcement,
  FacilityEdit,
  Feedback,
  NoticeInput,
  PublicFacility,
  VerificationRecord,
  UserID,
} from '../data/contract'
type TextScale = 'md' | 'lg' | 'xl'

/** 契约用户 ID → 演示身份（B 的页面按 demoUserId 过滤） */
const toDemoUserId = (actorId: string): string =>
  actorId === 'user-lin' ? 'lin-zhiyuan' : actorId === 'user-zhou' ? 'zhou-yuan' : actorId

/** 演示身份 → 契约用户 ID */
const USER_OF: Record<DemoUserId, UserID> = {
  'lin-zhiyuan': 'user-lin',
  'zhou-yuan': 'user-zhou',
}
import { isoToShanghaiText, legacyTimeToIso } from '../data/legacy'
import { DataLayer } from '../services/core'
import { createId } from '../services/ids'
import { browserBackend, STORAGE_KEY } from '../services/storage'
import type { Cmd } from '../data/contract'

export type OperationResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string }

interface ToastItem {
  id: number
  message: string
  tone: 'ok' | 'err'
}

export interface StatusChangeInput {
  reason?: string
  expectedReopenAt?: string
}

interface AppContextValue {
  booted: boolean
  role: Role
  demoUserId: DemoUserId
  textScale: TextScale
  highContrast: boolean
  toasts: ToastItem[]
  facilities: CFacility[]
  publicFacilities: CFacility[]
  feedbacks: CFeedback[]
  announcements: CAnnouncement[]
  activeAnnouncements: CAnnouncement[]
  pendingVerificationCount: number

  setRole: (role: Role) => OperationResult
  setDemoUser: (id: DemoUserId) => OperationResult
  setTextScale: (value: TextScale) => OperationResult
  setHighContrast: (value: boolean) => OperationResult

  addFacility: (facility: CFacility) => OperationResult
  updateFacility: (id: string, patch: Partial<CFacility>) => OperationResult
  setFacilityStatus: (id: string, status: FacilityStatus, input: StatusChangeInput) => OperationResult
  archiveFacility: (id: string) => OperationResult

  addFeedback: (input: {
    facilityId: string
    type: FeedbackType
    title: string
    content: string
    contact: string
  }) => CFeedback
  acceptFeedback: (id: string, content: string) => OperationResult
  replyFeedback: (id: string, content: string) => OperationResult
  resolveFeedback: (id: string, conclusion: string) => OperationResult
  reopenFeedback: (id: string, reason: string) => OperationResult
  reviewVerification: (
    feedbackId: string,
    decision: VerificationDecision,
    summary: string,
  ) => OperationResult

  createAnnouncement: (announcement: CAnnouncement) => OperationResult
  updateAnnouncement: (announcement: CAnnouncement) => OperationResult
  publishAnnouncement: (id: string) => OperationResult
  endAnnouncement: (id: string) => OperationResult

  toast: (message: string, tone?: 'ok' | 'err') => void
  resetDemo: () => void
  nextFacilityId: () => string
  nextAnnouncementId: () => string
}

const AppContext = createContext<AppContextValue | null>(null)

/* ---------- 形态转换：契约 → 旧页面 ---------- */

const asText = (iso: string | null | undefined): string => isoToShanghaiText(iso ?? null)

function toCFacility(f: AdminFacility | PublicFacility): CFacility {
  const verificationHistory = historyOf(f)
  const out: CFacility = {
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
    updatedAt: asText(f.updatedAt),
    views: f.views,
    rating: f.rating,
    feedbackCount: f.feedbackCount,
    statusReason: f.statusReason ?? undefined,
    expectedReopenAt: f.expectedReopenAt ? asText(f.expectedReopenAt) : undefined,
    verificationStatus: f.verificationStatus,
    lastVerifiedAt: f.lastVerifiedAt ? asText(f.lastVerifiedAt) : null,
    verificationHistory,
  }
  if ('archivedAt' in f) out.archivedAt = f.archivedAt ? asText(f.archivedAt) : null
  return out
}

function historyOf(f: AdminFacility | PublicFacility): CVerificationRecord[] {
  if (!('archivedAt' in f)) {
    // 公开投影只有摘要，转成只读展示记录
    return f.verificationHistory.map((v, index) => ({
      id: `VF-pub-${index}`,
      facilityId: f.id,
      type: 'admin_review',
      decision: v.result === 'approved' ? 'confirmed' : 'rejected',
      summary: v.publicSummary,
      actorId: 'legacy-office',
      actorName: '无障碍环境建设办公室',
      createdAt: asText(v.reviewedAt),
    }))
  }
  return f.verificationHistory.map(toCVerification)
}

function toCVerification(v: VerificationRecord): CVerificationRecord {
  const reviewed = v.status === 'reviewed'
  return {
    id: v.id,
    facilityId: v.facilityId,
    type: reviewed ? 'admin_review' : 'user_correction',
    decision: v.result === 'rejected' ? 'rejected' : 'confirmed',
    summary: v.reviewComment ?? v.statement,
    actorId: (v.reviewedBy ?? v.submittedBy ?? 'system:unknown') as string,
    actorName: '',
    createdAt: asText(v.reviewedAt ?? v.submittedAt),
    feedbackId: v.feedbackId ?? undefined,
  }
}

function toCFeedback(f: Feedback): CFeedback {
  return {
    id: f.id,
    facilityId: f.facilityId,
    type: f.type,
    title: f.title,
    content: f.content,
    contact: f.contact,
    createdAt: asText(f.createdAt),
    status: f.status,
    author: f.authorName,
    authorId: toDemoUserId(f.authorId),
    updatedAt: asText(f.updatedAt),
    events: f.events.map((e) => ({
      id: e.id,
      type: e.type as CFeedback['events'] extends (infer T)[] | undefined ? T extends { type: infer K } ? K : never : never,
      actorId: e.actorId,
      actorName: e.actorName,
      createdAt: asText(e.createdAt),
      content: e.content,
    })) as CFeedback['events'],
    replies: f.events
      .filter((e) => e.type === 'replied')
      .map((e) => ({ by: e.actorName, at: asText(e.createdAt), content: e.content })),
    facilitySnapshot: f.facilitySnapshot ?? undefined,
  }
}

function toCAnnouncement(a: Announcement): CAnnouncement {
  return {
    id: a.id,
    title: a.title,
    content: a.content,
    affectedFacilityIds: [...a.affectedFacilityIds],
    affectedEdgeIds: a.edgeEffects.map((e) => e.edgeId),
    reason: a.reason,
    detourInfo: a.detourInfo,
    startsAt: asText(a.startsAt),
    endsAt: asText(a.endsAt),
    status: a.status,
    createdAt: asText(a.createdAt),
    updatedAt: asText(a.updatedAt),
    createdBy: a.createdBy,
  }
}

/* ---------- 形态转换：旧页面 → 契约 ---------- */

function toFacilityEdit(f: Partial<CFacility>): Partial<FacilityEdit> {
  const patch: Partial<FacilityEdit> = {}
  if (f.name !== undefined) patch.name = f.name
  if (f.category !== undefined) patch.category = f.category as Category
  if (f.building !== undefined) patch.building = f.building
  if (f.floor !== undefined) patch.floor = f.floor
  if (f.x !== undefined) patch.x = f.x
  if (f.y !== undefined) patch.y = f.y
  if (f.status !== undefined) patch.operationalStatus = f.status
  if (f.statusReason !== undefined) patch.statusReason = f.statusReason ?? null
  if (f.expectedReopenAt !== undefined) {
    patch.expectedReopenAt = f.expectedReopenAt ? legacyTimeToIso(f.expectedReopenAt) : null
  }
  if (f.hours !== undefined) patch.hours = f.hours
  if (f.features !== undefined) patch.features = f.features
  if (f.description !== undefined) patch.description = f.description
  if (f.note !== undefined) patch.note = f.note
  return patch
}

function toNoticeInput(a: CAnnouncement): NoticeInput {
  const edges = a.affectedEdgeIds ?? []
  const base = {
    title: a.title,
    content: a.content,
    affectedFacilityIds: a.affectedFacilityIds ?? [],
    reason: a.reason,
    detourInfo: a.detourInfo,
    startsAt: legacyTimeToIso(a.startsAt) ?? new Date().toISOString(),
    endsAt: legacyTimeToIso(a.endsAt) ?? new Date().toISOString(),
    status: (a.status === 'ended' ? 'active' : a.status) as 'draft' | 'active',
  }
  if (edges.length === 0) {
    return { ...base, kind: 'notice_only', facilityEffects: [], edgeEffects: [] }
  }
  return {
    ...base,
    kind: 'access_restriction',
    facilityEffects: [],
    edgeEffects: edges.map((edgeId) => ({ edgeId, status: 'closed' as const })),
  }
}

/* ---------- Provider ---------- */

export function AppProvider({ children }: { children: ReactNode }) {
  const layerRef = useRef<DataLayer | null>(null)
  if (!layerRef.current) {
    const backend = browserBackend()
    layerRef.current = new DataLayer({ backend: backend ?? memoryFallback() })
  }
  const layer = layerRef.current

  const [revision, setRevision] = useState(0)
  const [booted, setBooted] = useState(false)
  const [role, setRoleState] = useState<Role>(() => {
    const url = new URLSearchParams(window.location.search).get('role')
    return url === 'admin' || url === 'user' ? url : 'user'
  })
  const [demoUserId, setDemoUserIdState] = useState<DemoUserId>('lin-zhiyuan')
  const [textScale, setTextScaleState] = useState<TextScale>('md')
  const [highContrast, setHighContrastState] = useState(false)
  const [toasts, setToasts] = useState<ToastItem[]>([])

  useEffect(() => {
    const timer = window.setTimeout(() => setBooted(true), 520)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.textScale = textScale
    if (highContrast) root.dataset.contrast = 'high'
    else delete root.dataset.contrast
  }, [textScale, highContrast])

  const fresh = useCallback(() => setRevision((v) => v + 1), [])

  const toast = useCallback((message: string, tone: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random()
    setToasts((list) => [...list, { id, message, tone }].slice(-3))
    window.setTimeout(() => setToasts((list) => list.filter((item) => item.id !== id)), 3200)
  }, [])

  const cmd = useCallback(
    (): Cmd => ({ requestId: createId('command'), expectedRevision: layer.revision }),
    [layer],
  )

  const value = useMemo<AppContextValue>(() => {
    void revision // 依赖 revision 触发重算
    const env = layer.state
    const adminFacilities = () => {
      const r = layer.listAdminFacilities()
      return r.ok ? r.value : []
    }
    const publicFacilities = () => {
      const r = layer.listFacilities()
      return r.ok ? r.value : []
    }

    // 管理员看到全量（含归档）；普通用户只看到公开投影，否则反馈页选不到设施
    const publics = publicFacilities().map(toCFacility)
    const facilities = role === 'admin' ? adminFacilities().map(toCFacility) : publics
    const feedbacks = env.feedbacks.map(toCFeedback)
    const announcements = env.announcements.map(toCAnnouncement)
    const active = announcements.filter((a) => isActiveNow(a))

    const done = <T,>(result: { ok: true; value: T } | { ok: false; message: string }) => {
      if (!result.ok) {
        toast(result.message, 'err')
        return { ok: false as const, error: result.message }
      }
      fresh()
      return { ok: true as const, data: undefined }
    }

    return {
      booted,
      role,
      demoUserId,
      textScale,
      highContrast,
      toasts,
      facilities,
      publicFacilities: publics,
      feedbacks,
      announcements,
      activeAnnouncements: active,
      pendingVerificationCount: env.verifications.filter((v) => v.status === 'pending').length,

      setRole: (next) => {
        if (next === 'admin') {
          const r = layer.switchDemoUser('admin-wang', cmd())
          if (!r.ok) return done(r)
        } else {
          const r = layer.switchDemoUser(USER_OF[demoUserId], cmd())
          if (!r.ok) return done(r)
        }
        setRoleState(next)
        fresh()
        return { ok: true, data: undefined }
      },
      setDemoUser: (id) => {
        const r = layer.switchDemoUser(USER_OF[id], cmd())
        if (!r.ok) return done(r)
        setDemoUserIdState(id)
        setRoleState('user')
        fresh()
        return { ok: true, data: undefined }
      },
      setTextScale: (next) => {
        setTextScaleState(next)
        return { ok: true, data: undefined }
      },
      setHighContrast: (next) => {
        setHighContrastState(next)
        return { ok: true, data: undefined }
      },

      addFacility: (facility) => {
        const r = layer.createFacility({ ...ensureFacilityEdit(facility) }, cmd())
        return done(r)
      },
      updateFacility: (id, patch) => done(layer.updateFacility(id, toFacilityEdit(patch), cmd())),
      setFacilityStatus: (id, status, input) =>
        done(
          layer.updateFacility(
            id,
            {
              operationalStatus: status,
              statusReason: input.reason ?? null,
              expectedReopenAt: input.expectedReopenAt
                ? legacyTimeToIso(input.expectedReopenAt)
                : null,
            },
            cmd(),
          ),
        ),
      archiveFacility: (id) => done(layer.archiveFacility(id, cmd())),

      addFeedback: (input) => {
        const r = layer.createFeedback(
          {
            facilityId: input.facilityId,
            type: input.type === 'info' ? 'damage' : input.type,
            title: input.title,
            content: input.content,
            contact: input.contact,
          },
          cmd(),
        )
        if (!r.ok) throw new Error(r.message)
        fresh()
        return toCFeedback(r.value)
      },
      acceptFeedback: (id, content) =>
        done(layer.updateFeedbackStatus(id, 'processing', content, cmd())),
      replyFeedback: (id, content) =>
        done(layer.appendFeedbackEvent(id, { type: 'replied', content }, cmd())),
      resolveFeedback: (id, conclusion) =>
        done(layer.updateFeedbackStatus(id, 'resolved', conclusion, cmd())),
      reopenFeedback: (id, reason) =>
        done(layer.updateFeedbackStatus(id, 'processing', reason, cmd())),
      reviewVerification: (feedbackId, decision, summary) => {
        const record = env.verifications.find((v) => v.feedbackId === feedbackId && v.status === 'pending')
        if (!record) {
          toast('没有待审核的核验请求', 'err')
          return { ok: false, error: '没有待审核的核验请求' }
        }
        return done(
          layer.reviewVerification(
            record.id,
            decision === 'confirmed' ? 'approved' : 'rejected',
            summary,
            null,
            cmd(),
          ),
        )
      },

      createAnnouncement: (announcement) => done(layer.createAnnouncement(toNoticeInput(announcement), cmd())),
      updateAnnouncement: (announcement) =>
        done(layer.updateAnnouncement(announcement.id, toNoticeInput(announcement), cmd())),
      publishAnnouncement: (id) => {
        const current = env.announcements.find((a) => a.id === id)
        if (!current) return { ok: false, error: '公告不存在' }
        const input: NoticeInput = { ...toNoticeInput(toCAnnouncement(current)), status: 'active' }
        return done(layer.updateAnnouncement(id, input, cmd()))
      },
      endAnnouncement: (id) => done(layer.endAnnouncement(id, cmd())),

      toast,
      resetDemo: () => {
        localStorage.removeItem(STORAGE_KEY)
        localStorage.removeItem('campus-access-map:v1')
        localStorage.removeItem('campus-access-map:v2')
        window.location.reload()
      },
      nextFacilityId: () => {
        const max = env.facilities.reduce((acc, f) => {
          const m = /^F-(\d+)$/.exec(f.id)
          return m ? Math.max(acc, Number(m[1])) : acc
        }, 100)
        return `F-${max + 1}`
      },
      nextAnnouncementId: () => `AN-${new Date().getFullYear()}-${String(env.announcements.length + 1).padStart(3, '0')}`,
    }
  }, [revision, booted, role, demoUserId, textScale, highContrast, toasts, layer, cmd, toast, fresh])

  return (
    <AppContext.Provider value={value}>
      {layer.isReadOnly() ? (
        <div
          role="alert"
          style={{
            padding: '10px 16px',
            background: '#fff4e5',
            borderBottom: '1px solid #f0c48a',
            color: '#7a4a00',
            fontSize: 13,
            lineHeight: 1.6,
          }}
        >
          本地数据无法读取，已进入<strong>只读恢复模式</strong>：可以浏览现有内容，但修改不会被保存。
          请先导出或清除浏览器数据后重试（右上角「重置演示数据」可恢复初始状态）。
        </div>
      ) : null}
      {children}
    </AppContext.Provider>
  )
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用')
  return ctx
}

/* ---------- 工具 ---------- */

function isActiveNow(a: CAnnouncement): boolean {
  const now = Date.now()
  const start = Date.parse(a.startsAt.replace(' ', 'T') + '+08:00')
  const end = Date.parse(a.endsAt.replace(' ', 'T') + '+08:00')
  return (
    a.status === 'active' &&
    !Number.isNaN(start) &&
    !Number.isNaN(end) &&
    start <= now &&
    now < end
  )
}

function ensureFacilityEdit(f: CFacility): FacilityEdit {
  return {
    name: f.name,
    category: f.category,
    building: f.building,
    floor: f.floor,
    x: f.x,
    y: f.y,
    operationalStatus: f.status,
    statusReason: f.statusReason ?? null,
    expectedReopenAt: f.expectedReopenAt ? legacyTimeToIso(f.expectedReopenAt) : null,
    accessibility: { slopePercent: null, clearWidthMeters: null, hasSteps: null, hasElevator: null },
    hours: f.hours,
    features: f.features,
    description: f.description,
    note: f.note,
  }
}

function memoryFallback() {
  const data: Record<string, string> = {}
  return {
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v
    },
    removeItem: (k: string) => {
      delete data[k]
    },
  }
}
