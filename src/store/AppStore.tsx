import { campusRoadGraph } from '../map-route/campusRoadGraph'
import { facilityRouteAccess } from '../map-route/routeAccess'
import { effectiveFacilityStates } from '../services/routeSnapshot'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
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
} from '../data/contract'
type TextScale = 'md' | 'lg' | 'xl'

import { isoToShanghaiText, legacyTimeToIso } from '../data/legacy'
import { DataLayer } from '../services/core'
import { createId } from '../services/ids'
import { browserBackend, withWriteLock, STORAGE_KEY } from '../services/storage'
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

interface View {
  snapshot: import('../data/contract').RouteSnapshot
  booted: boolean
  role: Role
  demoUserId: DemoUserId
  textScale: TextScale
  highContrast: boolean
  toasts: ToastItem[]
  facilities: CFacility[]
  publicFacilities: CFacility[]
  isArchived: (id:string)=>boolean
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

  submitVerification: (input: import('../data/contract').Correction) => CFeedback
  createFeedback: (input: {
    facilityId: string
    type: Exclude<FeedbackType, "info">
    title: string
    content: string
    contact: string
  }) => CFeedback
  acceptFeedback: (id: string, content: string) => OperationResult
  replyFeedback: (id: string, content: string) => OperationResult
  resolveFeedback: (id: string, conclusion: string) => OperationResult
  reopenFeedback: (id: string, reason: string) => OperationResult
  reviewRecord: (id:string, result:VerificationDecision, summary:string) => OperationResult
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
}
type AppContextValue = {
  [K in keyof View]: K extends 'toast' | 'isArchived' ? View[K] : View[K] extends (...args: infer A) => infer R ? (...args: A) => Promise<R> : View[K]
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
    accessibility: f.accessibility,
    views: f.views,
    rating: f.rating,
    feedbackCount: f.feedbackCount,
    statusReason: f.statusReason ?? undefined,
    expectedReopenAt: f.expectedReopenAt ? asText(f.expectedReopenAt).replace(' ', 'T') : undefined,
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
    decision: !reviewed ? null : v.result === 'rejected' ? 'rejected' : 'confirmed',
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
    authorId: f.authorId,
    updatedAt: asText(f.updatedAt),
    events: f.events.map((e) => ({
      id: e.id,
      type: e.type,
      actorId: e.actorId,
      actorName: e.actorName,
      createdAt: asText(e.createdAt),
      content: e.content,
    })),
    replies: f.events
      .filter((e) => e.type === 'replied')
      .map((e) => ({ by: e.actorName, at: asText(e.createdAt), content: e.content })),
    facilitySnapshot: f.facilitySnapshot ?? undefined,
  }
}

function toCAnnouncement(a: Announcement | import("../data/contract").PublicNotice): CAnnouncement {
  return {
    id: a.id,
    title: a.title,
    content: a.content,
    affectedFacilityIds: [...a.affectedFacilityIds],
    affectedEdgeIds: [],
    reason: a.reason,
    detourInfo: a.detourInfo,
    startsAt: asText(a.startsAt).replace(' ', 'T'),
    endsAt: asText(a.endsAt).replace(' ', 'T'),
    status: a.status,
    createdAt: asText(a.createdAt),
    updatedAt: asText(a.updatedAt),
    createdBy: 'createdBy' in a ? a.createdBy : undefined,
    kind: a.kind, targetReview: a.targetReview,
    edgeEffects: [...a.edgeEffects], facilityEffects: [...a.facilityEffects],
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
  if ('expectedReopenAt' in f) {
    patch.expectedReopenAt = f.expectedReopenAt ? legacyTimeToIso(f.expectedReopenAt) : null
  }
  if (f.hours !== undefined) patch.hours = f.hours
  if (f.features !== undefined) patch.features = f.features
  if (f.description !== undefined) patch.description = f.description
  if (f.note !== undefined) patch.note = f.note
  return patch
}

function toNoticeInput(a: CAnnouncement): NoticeInput {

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
  if (a.kind !== 'access_restriction') {
    return { ...base, kind: 'notice_only', facilityEffects: [], edgeEffects: [] }
  }
  return {
    ...base,
    kind: 'access_restriction',
    facilityEffects: a.facilityEffects ?? [],
    edgeEffects: a.edgeEffects ?? [],
  }
}

/* ---------- Provider ---------- */

export function AppProvider({ children }: { children: ReactNode }) {
  const [revision, setRevision] = useState(0)
  const [layer, setLayer] = useState(makeLayer)
  const {userId, textScale, highContrast} = layer.state.session
  const role = userId === 'admin-wang' ? 'admin' : 'user'
  const lastUser = layer.state.session.lastUser ?? 'user-lin'
  const demoUserId = userId === 'admin-wang' ? lastUser : userId
  const [booted, setBooted] = useState(false)
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || !e.key) setLayer(makeLayer())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  const snapshot = useMemo(() => {
    const r = layer.getRouteSnapshot()
    if (!r.ok) throw Error(r.message)
    return r.value
  }, [layer, revision])

  useEffect(() => {
    const boundary = snapshot.nextBoundary ? Date.parse(snapshot.nextBoundary) : null
    if (!boundary) return
    const timer = setTimeout(() => setRevision(v=>v+1), Math.min(2147483647,boundary-Date.now()+10))
    return () => clearTimeout(timer)
  }, [snapshot])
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

  const retry = useRef<{signature:string; command:Cmd} | null>(null)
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
    const states = effectiveFacilityStates(env.facilities,env.announcements,snapshot.at)
    const publics = publicFacilities().map(toCFacility).map(f => {
      const state = states.get(f.id)
      if (!state?.impacts.length) return f
      return {...f, status:state.status, statusReason:[f.statusReason,...state.impacts.map(i=>i.reason)].filter(Boolean).join('、')}
    })
    const facilities = role === 'admin' ? adminFacilities().map(toCFacility) : publics
    const feed = role === 'admin' ? layer.listAdminFeedback() : layer.listMyFeedback()
    const feedbacks = feed.ok ? feed.value.map(toCFeedback) : []
    const notices = layer.listAnnouncementsForAdmin()
    const announcements = notices.ok ? notices.value.map(toCAnnouncement) : []
    const live = layer.listActiveAnnouncements(snapshot.at)
    const active = live.ok ? live.value.map(toCAnnouncement) : []
    const expected = layer.revision
    const done = <T,>(result: { ok: true; value: T } | { ok: false; message: string }) => {
      if (!result.ok) {
        toast(result.message, 'err')
        return { ok: false as const, error: result.message }
      }
      fresh()
      return { ok: true as const, data: undefined }
    }

    function submission(input:unknown) {
      const signature = JSON.stringify([userId,expected,input])
      if (retry.current?.signature !== signature) retry.current = {signature,command:cmd()}
      return retry.current.command
    }
    const view: View = {
      snapshot, booted,
      role,
      demoUserId,
      textScale,
      highContrast,
      toasts,
      facilities,
      publicFacilities: publics,
      isArchived: id => {
        const r = layer.getFacility(id)
        return !r.ok && r.code==='ARCHIVED'
      },
      feedbacks,
      announcements,
      activeAnnouncements: active,
      pendingVerificationCount: role === 'admin' ? env.verifications.filter((v) => v.status === 'pending').length : 0,

      setRole: next => {
        return done(layer.switchDemoUser(next === 'admin' ? 'admin-wang' : demoUserId, cmd()))
      },
      setDemoUser: id => done(layer.switchDemoUser(id, cmd())),
      setTextScale: textScale => done(layer.preferences({textScale}, cmd())),
      setHighContrast: highContrast => done(layer.preferences({highContrast}, cmd())),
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

      createFeedback: input => {
        const r = layer.createFeedback(input, submission(['feedback',input]))
        if (!r.ok) throw new Error(r.message)
        retry.current = null
        fresh()
        return toCFeedback(r.value)
      },
      submitVerification: input => {
        const r = layer.submitVerification(input, submission(['verification',input]))
        if (!r.ok) throw new Error(r.message)
        retry.current = null
        fresh()
        return toCFeedback(layer.state.feedbacks.find(f=>f.id === r.value.feedbackId)!)
      },
      acceptFeedback: (id, content) =>
        done(layer.updateFeedbackStatus(id, 'processing', content, cmd())),
      replyFeedback: (id, content) =>
        done(layer.appendFeedbackEvent(id, { type: 'replied', content }, cmd())),
      resolveFeedback: (id, conclusion) =>
        done(layer.updateFeedbackStatus(id, 'resolved', conclusion, cmd())),
      reopenFeedback: (id, reason) =>
        done(layer.updateFeedbackStatus(id, 'processing', reason, cmd())),
      reviewRecord: (id, decision, summary) => done(layer.reviewVerification(id, decision==='confirmed'?'approved':'rejected',summary,null,cmd())),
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
    }
    // 捕获界面读取的版本，排队期间发生变更时拒绝旧操作。
    function locked<A extends unknown[],R>(action: (...args:A)=>R, throws=false) {
      return (...args:A) => withWriteLock(async () => {
        if (layer.revision !== expected) {
          if (throws) throw new Error('数据已变化，请重试')
          toast('数据已变化，请重试','err')
          return {ok:false,error:'数据已变化，请重试'} as R
        }
        return action(...args)
      })
    }
    return {...view,
      setRole: locked(view.setRole),
      setDemoUser: locked(view.setDemoUser),
      setTextScale: locked(view.setTextScale),
      setHighContrast: locked(view.setHighContrast),
      addFacility: locked(view.addFacility),
      updateFacility: locked(view.updateFacility),
      setFacilityStatus: locked(view.setFacilityStatus),
      archiveFacility: locked(view.archiveFacility),
      submitVerification: locked(view.submitVerification,true),
      createFeedback: locked(view.createFeedback,true),
      acceptFeedback: locked(view.acceptFeedback),
      replyFeedback: locked(view.replyFeedback),
      resolveFeedback: locked(view.resolveFeedback),
      reopenFeedback: locked(view.reopenFeedback),
      reviewRecord: locked(view.reviewRecord),
      reviewVerification: locked(view.reviewVerification),
      createAnnouncement: locked(view.createAnnouncement),
      updateAnnouncement: locked(view.updateAnnouncement),
      publishAnnouncement: locked(view.publishAnnouncement),
      endAnnouncement: locked(view.endAnnouncement),
    }
  }, [snapshot, revision, booted, role, demoUserId, textScale, highContrast, toasts, layer, cmd, toast, fresh])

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
          存储不可用、数据异常或浏览器缺少跨标签互斥支持，已进入<strong>只读恢复模式</strong>：可以浏览现有内容，但修改不会被保存。
          请先导出原始数据留存。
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

function makeLayer() {
  const backend = browserBackend()
  return new DataLayer({readOnly:!navigator.locks, graph:campusRoadGraph,
    access:Object.entries(facilityRouteAccess).map(([facilityId,access])=>({
      facilityId, edgeIds:access?.affectedEdgeIds, nodeIds:access?.affectedNodeIds
    })), backend: backend ?? {
    getItem: () => '', setItem: () => { throw Error('无法持久化') }, removeItem: () => {}
  }})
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

