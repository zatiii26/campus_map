import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react'
import { ANNOUNCEMENTS } from '../data/announcements'
import { FACILITIES } from '../data/facilities'
import { FEEDBACKS } from '../data/feedbacks'
import type {
  Announcement,
  DemoUserId,
  Facility,
  FacilityStatus,
  Feedback,
  FeedbackEvent,
  FeedbackStatus,
  FeedbackType,
  Role,
  VerificationDecision,
  VerificationRecord,
} from '../data/types'
import { effectiveAnnouncementState } from '../admin/adminRules'

const STORAGE_KEY = 'campus-access-map:v2'
const LEGACY_STORAGE_KEY = 'campus-access-map:v1'
const STORAGE_VERSION = 2

export type TextScale = 'md' | 'lg' | 'xl'

export interface ToastItem {
  id: number
  message: string
  tone: 'ok' | 'err'
}

export type OperationResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string }

interface PersistedState {
  version: number
  role: Role
  demoUserId: DemoUserId
  facilities: Facility[]
  feedbacks: Feedback[]
  announcements: Announcement[]
  textScale: TextScale
  highContrast: boolean
}

interface AppState extends PersistedState {
  booted: boolean
  toasts: ToastItem[]
}

type Action =
  | { type: 'boot' }
  | { type: 'replace'; state: AppState }
  | { type: 'toast:push'; toast: ToastItem }
  | { type: 'toast:pop'; id: number }

function today() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`
}

function now() {
  const date = new Date()
  const pad = (number: number) => String(number).padStart(2, '0')
  return `${today()} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function authorIdFor(name: string) {
  if (name === '林知远') return 'user-lin'
  if (name === '周与安') return 'user-zhou'
  if (name === '陈以宁') return 'user-chen'
  if (name === '王奕') return 'user-wang'
  return `user-${name}`
}

function verificationSeed(facility: Facility): Pick<
  Facility,
  'verificationStatus' | 'lastVerifiedAt' | 'verificationHistory'
> {
  if (facility.id === 'F-101') {
    return {
      verificationStatus: 'verified',
      lastVerifiedAt: '2026-11-18',
      verificationHistory: [
        {
          id: 'VR-001',
          facilityId: facility.id,
          type: 'initial',
          decision: 'confirmed',
          summary: '课程初始化数据：核对坡道入口与开放时段。',
          actorId: 'admin-wang',
          actorName: '王砚秋',
          createdAt: '2026-11-18 15:20',
        },
      ],
    }
  }
  if (facility.id === 'F-102') {
    return {
      verificationStatus: 'stale',
      lastVerifiedAt: '2026-10-12',
      verificationHistory: [],
    }
  }
  if (facility.id === 'F-105') {
    return {
      verificationStatus: 'pending',
      lastVerifiedAt: '2026-11-23',
      verificationHistory: [],
    }
  }
  return {
    verificationStatus: 'unverified',
    lastVerifiedAt: null,
    verificationHistory: [],
  }
}

function normalizeFacility(facility: Facility): Facility {
  const seed = verificationSeed(facility)
  return {
    ...facility,
    archivedAt: facility.archivedAt ?? null,
    statusReason:
      facility.statusReason ??
      (facility.status === 'open' ? '' : facility.note || '状态变更原因待补充'),
    verificationStatus: facility.verificationStatus ?? seed.verificationStatus,
    lastVerifiedAt:
      facility.lastVerifiedAt === undefined ? seed.lastVerifiedAt : facility.lastVerifiedAt,
    verificationHistory: facility.verificationHistory ?? seed.verificationHistory,
  }
}

function normalizeFeedback(feedback: Feedback, facilities: Facility[]): Feedback {
  const facility = facilities.find((item) => item.id === feedback.facilityId)
  const lastReply = feedback.replies[feedback.replies.length - 1]
  const events: FeedbackEvent[] =
    feedback.events ??
    [
      {
        id: `${feedback.id}-submitted`,
        type: feedback.type === 'info' ? ('verification_requested' as const) : ('submitted' as const),
        actorId: authorIdFor(feedback.author),
        actorName: feedback.author,
        createdAt: feedback.createdAt,
        content:
          feedback.type === 'info'
            ? '用户提交设施信息纠错，等待管理员审核'
            : '提交问题反馈',
      },
      ...(feedback.status !== 'pending'
        ? [
            {
              id: `${feedback.id}-accepted`,
              type: 'accepted' as const,
              actorId: 'admin-wang',
              actorName: '王砚秋',
              createdAt: feedback.replies[0]?.at ?? feedback.createdAt,
              content: '管理员已受理',
            },
          ]
        : []),
      ...feedback.replies.map((reply, index) => ({
        id: `${feedback.id}-reply-${index}`,
        type: 'replied' as const,
        actorId: 'admin-wang',
        actorName: reply.by,
        createdAt: reply.at,
        content: reply.content,
      })),
      ...(feedback.status === 'resolved'
        ? [
            {
              id: `${feedback.id}-resolved`,
              type: 'resolved' as const,
              actorId: 'admin-wang',
              actorName: '王砚秋',
              createdAt: lastReply?.at ?? feedback.createdAt,
              content: lastReply?.content ?? '初始化数据标记为已解决',
            },
          ]
        : []),
    ]

  return {
    ...feedback,
    authorId: feedback.authorId ?? authorIdFor(feedback.author),
    updatedAt: feedback.updatedAt ?? lastReply?.at ?? feedback.createdAt,
    facilitySnapshot:
      feedback.facilitySnapshot ??
      (facility
        ? {
            name: facility.name,
            building: facility.building,
            floor: facility.floor,
          }
        : undefined),
    events,
  }
}

function normalizePersisted(raw: Partial<PersistedState> | null): PersistedState | null {
  if (!raw) return null
  const facilities = (raw.facilities ?? FACILITIES).map(normalizeFacility)
  const feedbacks = (raw.feedbacks ?? FEEDBACKS).map((item) =>
    normalizeFeedback(item, facilities),
  )
  const pendingCorrectionFacilityIds = new Set(
    feedbacks
      .filter((feedback) => feedback.type === 'info' && feedback.status !== 'resolved')
      .map((feedback) => feedback.facilityId),
  )
  return {
    version: STORAGE_VERSION,
    role: raw.role ?? 'user',
    demoUserId: raw.demoUserId ?? 'lin-zhiyuan',
    facilities: facilities.map((facility) =>
      pendingCorrectionFacilityIds.has(facility.id)
        ? { ...facility, verificationStatus: 'pending' }
        : facility,
    ),
    feedbacks,
    announcements: raw.announcements ?? ANNOUNCEMENTS,
    textScale: raw.textScale ?? 'md',
    highContrast: raw.highContrast ?? false,
  }
}

function loadPersisted(): PersistedState {
  for (const key of [STORAGE_KEY, LEGACY_STORAGE_KEY]) {
    try {
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const normalized = normalizePersisted(JSON.parse(raw) as Partial<PersistedState>)
      if (normalized) return normalized
    } catch {
      // 损坏数据回退到种子数据；用户仍可通过“重置演示数据”恢复。
    }
  }
  return normalizePersisted({ version: STORAGE_VERSION })!
}

const initialState = (persisted: PersistedState): AppState => ({
  ...persisted,
  booted: false,
  toasts: [],
})

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'boot':
      return { ...state, booted: true }
    case 'replace':
      return action.state
    case 'toast:push':
      return { ...state, toasts: [...state.toasts, action.toast].slice(-3) }
    case 'toast:pop':
      return { ...state, toasts: state.toasts.filter((item) => item.id !== action.id) }
    default:
      return state
  }
}

function persistedSnapshot(state: AppState): PersistedState {
  return {
    version: STORAGE_VERSION,
    role: state.role,
    demoUserId: state.demoUserId,
    facilities: state.facilities,
    feedbacks: state.feedbacks,
    announcements: state.announcements,
    textScale: state.textScale,
    highContrast: state.highContrast,
  }
}

function nextId(prefix: string, list: { id: string }[], width = 3) {
  const numbers = list
    .map((item) => Number(item.id.replace(/\D/g, '').slice(-width)))
    .filter((number) => !Number.isNaN(number))
  const max = numbers.length ? Math.max(...numbers) : 0
  return `${prefix}-${String(max + 1).padStart(width, '0')}`
}

function feedbackEvent(
  feedbackId: string,
  type: FeedbackEvent['type'],
  content: string,
): FeedbackEvent {
  return {
    id: `${feedbackId}-${type}-${Date.now()}`,
    type,
    actorId: 'admin-wang',
    actorName: '王砚秋',
    createdAt: now(),
    content,
  }
}

function succeed(): OperationResult
function succeed<T>(data: T): OperationResult<T>
function succeed<T>(data?: T): OperationResult<T | undefined> {
  return { ok: true, data }
}

function fail(error: string): OperationResult {
  return { ok: false, error }
}

interface StatusChangeInput {
  reason: string
  expectedReopenAt?: string
}

interface AppContextValue extends AppState {
  facilities: Facility[]
  publicFacilities: Facility[]
  activeAnnouncements: Announcement[]
  pendingVerificationCount: number
  setRole: (role: Role) => OperationResult
  setDemoUser: (id: DemoUserId) => OperationResult
  setTextScale: (value: TextScale) => OperationResult
  setHighContrast: (value: boolean) => OperationResult
  addFacility: (facility: Facility) => OperationResult
  updateFacility: (id: string, patch: Partial<Facility>) => OperationResult
  setFacilityStatus: (
    id: string,
    status: FacilityStatus,
    input: StatusChangeInput,
  ) => OperationResult
  archiveFacility: (id: string) => OperationResult
  addFeedback: (input: {
    facilityId: string
    type: FeedbackType
    title: string
    content: string
    contact: string
  }) => Feedback
  acceptFeedback: (id: string, content: string) => OperationResult
  replyFeedback: (id: string, content: string) => OperationResult
  resolveFeedback: (id: string, conclusion: string) => OperationResult
  reopenFeedback: (id: string, reason: string) => OperationResult
  reviewVerification: (
    feedbackId: string,
    decision: VerificationDecision,
    summary: string,
  ) => OperationResult
  createAnnouncement: (announcement: Announcement) => OperationResult
  updateAnnouncement: (announcement: Announcement) => OperationResult
  publishAnnouncement: (id: string) => OperationResult
  endAnnouncement: (id: string) => OperationResult
  toast: (message: string, tone?: 'ok' | 'err') => void
  resetDemo: () => void
  nextFacilityId: () => string
  nextAnnouncementId: () => string
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const persisted = useRef(loadPersisted())
  const urlRole = useRef(new URLSearchParams(window.location.search).get('role'))
  const persistedRole =
    urlRole.current === 'admin' || urlRole.current === 'user'
      ? urlRole.current
      : persisted.current.role
  const [state, dispatch] = useReducer(reducer, {
    ...initialState(persisted.current),
    role: persistedRole,
  })

  useEffect(() => {
    const timer = window.setTimeout(() => dispatch({ type: 'boot' }), 520)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.textScale = state.textScale
    if (state.highContrast) root.dataset.contrast = 'high'
    else delete root.dataset.contrast
  }, [state.textScale, state.highContrast])

  const commit = useCallback((next: AppState): OperationResult => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistedSnapshot(next)))
      dispatch({ type: 'replace', state: next })
      return succeed()
    } catch {
      return fail('保存失败，请检查浏览器存储权限后重试')
    }
  }, [])

  const ensureAdmin = useCallback((): OperationResult | null => {
    if (state.role !== 'admin') return fail('当前身份无管理权限，请切换为管理员后重试')
    return null
  }, [state.role])

  const update = useCallback(
    (recipe: (current: AppState) => AppState): OperationResult => {
      const denied = ensureAdmin()
      if (denied) return denied
      return commit({ ...recipe(state), booted: state.booted })
    },
    [commit, ensureAdmin, state],
  )

  const toast = useCallback((message: string, tone: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random()
    dispatch({ type: 'toast:push', toast: { id, message, tone } })
    window.setTimeout(() => dispatch({ type: 'toast:pop', id }), 3200)
  }, [])

  const value = useMemo<AppContextValue>(() => {
    const publicFacilities = state.facilities.filter((facility) => !facility.archivedAt)
    const activeAnnouncements = state.announcements.filter(
      (announcement) => effectiveAnnouncementState(announcement, new Date()) === 'active',
    )

    const setSimple = <K extends 'role' | 'textScale' | 'highContrast'>(
      key: K,
      nextValue: AppState[K],
    ) => commit({ ...state, [key]: nextValue })

    return {
      ...state,
      publicFacilities,
      activeAnnouncements,
      pendingVerificationCount: state.facilities.filter(
        (facility) => !facility.archivedAt && facility.verificationStatus === 'pending',
      ).length,
      setRole: (role) => setSimple('role', role),
      setDemoUser: (id) => commit({ ...state, demoUserId: id, role: 'user' }),
      setTextScale: (textScale) => setSimple('textScale', textScale),
      setHighContrast: (highContrast) => setSimple('highContrast', highContrast),
      addFacility: (facility) => {
        if (state.facilities.some((item) => item.id === facility.id)) {
          return fail(`设施编号 ${facility.id} 已存在`)
        }
        return update((current) => ({
          ...current,
          facilities: [
            {
              ...facility,
              archivedAt: null,
              verificationStatus: facility.verificationStatus ?? 'unverified',
              lastVerifiedAt: facility.lastVerifiedAt ?? null,
              verificationHistory: facility.verificationHistory ?? [],
            },
            ...current.facilities,
          ],
        }))
      },
      updateFacility: (id, patch) =>
        update((current) => ({
          ...current,
          facilities: current.facilities.map((facility) =>
            facility.id === id
              ? { ...facility, ...patch, updatedAt: today() }
              : facility,
          ),
        })),
      setFacilityStatus: (id, status, input) => {
        if (!input.reason.trim()) return fail('请填写状态变更原因')
        return update((current) => ({
          ...current,
          facilities: current.facilities.map((facility) =>
            facility.id === id
              ? {
                  ...facility,
                  status,
                  statusReason: input.reason.trim(),
                  expectedReopenAt: input.expectedReopenAt,
                  updatedAt: today(),
                }
              : facility,
          ),
          announcements: current.announcements.map((announcement) =>
            announcement.status === 'active' &&
            announcement.affectedFacilityIds.includes(id)
              ? { ...announcement, updatedAt: now() }
              : announcement,
          ),
        }))
      },
      archiveFacility: (id) =>
        update((current) => ({
          ...current,
          facilities: current.facilities.map((facility) =>
            facility.id === id
              ? { ...facility, archivedAt: now(), updatedAt: today() }
              : facility,
          ),
        })),
      addFeedback: (input) => {
        const facility = state.facilities.find((item) => item.id === input.facilityId)
        if (!facility || facility.archivedAt) {
          throw new Error('设施不存在或已归档')
        }
        const submittedAt = now()
        const feedback: Feedback = {
          id: nextId('FB-2026', state.feedbacks, 4),
          facilityId: input.facilityId,
          type: input.type,
          title: input.title,
          content: input.content,
          contact: input.contact,
          createdAt: submittedAt,
          updatedAt: submittedAt,
          status: 'pending',
          author: state.role === 'admin' ? '王砚秋' : '林知远',
          authorId: state.role === 'admin' ? 'admin-wang' : 'user-lin',
          replies: [],
          facilitySnapshot: {
            name: facility.name,
            building: facility.building,
            floor: facility.floor,
          },
          events: [
            {
              id: `submitted-${Date.now()}`,
              type: input.type === 'info' ? 'verification_requested' : 'submitted',
              actorId: state.role === 'admin' ? 'admin-wang' : 'user-lin',
              actorName: state.role === 'admin' ? '王砚秋' : '林知远',
              createdAt: submittedAt,
              content:
                input.type === 'info'
                  ? '用户提交设施信息纠错，等待管理员审核'
                  : '提交问题反馈',
            },
          ],
        }
        const result = commit({
          ...state,
          feedbacks: [feedback, ...state.feedbacks],
          facilities: state.facilities.map((item) =>
            item.id === input.facilityId
              ? {
                  ...item,
                  feedbackCount: item.feedbackCount + 1,
                  verificationStatus:
                    input.type === 'info' ? 'pending' : item.verificationStatus,
                }
              : item,
          ),
        })
        if (!result.ok) throw new Error(result.error)
        return feedback
      },
      acceptFeedback: (id, content) => {
        if (!content.trim()) return fail('请填写受理说明')
        return update((current) => ({
          ...current,
          feedbacks: current.feedbacks.map((feedback) =>
            feedback.id === id && feedback.status === 'pending'
              ? {
                  ...feedback,
                  status: 'processing',
                  updatedAt: now(),
                  events: [
                    ...(feedback.events ?? []),
                    feedbackEvent(id, 'accepted', content.trim()),
                  ],
                }
              : feedback,
          ),
        }))
      },
      replyFeedback: (id, content) => {
        if (content.trim().length < 4) return fail('回复内容至少写 4 个字')
        return update((current) => ({
          ...current,
          feedbacks: current.feedbacks.map((feedback) =>
            feedback.id === id
              ? {
                  ...feedback,
                  status: feedback.status === 'pending' ? 'processing' : feedback.status,
                  updatedAt: now(),
                  replies: [
                    ...feedback.replies,
                    { by: '无障碍环境建设办公室', at: now(), content: content.trim() },
                  ],
                  events: [
                    ...(feedback.events ?? []),
                    feedbackEvent(id, 'replied', content.trim()),
                  ],
                }
              : feedback,
          ),
        }))
      },
      resolveFeedback: (id, conclusion) => {
        if (conclusion.trim().length < 4) return fail('解决反馈必须填写处理结论')
        return update((current) => ({
          ...current,
          feedbacks: current.feedbacks.map((feedback) =>
            feedback.id === id && feedback.status === 'processing'
              ? {
                  ...feedback,
                  status: 'resolved',
                  updatedAt: now(),
                  events: [
                    ...(feedback.events ?? []),
                    feedbackEvent(id, 'resolved', conclusion.trim()),
                  ],
                }
              : feedback,
          ),
        }))
      },
      reopenFeedback: (id, reason) => {
        if (reason.trim().length < 4) return fail('重新打开必须填写原因')
        return update((current) => ({
          ...current,
          feedbacks: current.feedbacks.map((feedback) =>
            feedback.id === id && feedback.status === 'resolved'
              ? {
                  ...feedback,
                  status: 'processing',
                  updatedAt: now(),
                  events: [
                    ...(feedback.events ?? []),
                    feedbackEvent(id, 'reopened', reason.trim()),
                  ],
                }
              : feedback,
          ),
        }))
      },
      reviewVerification: (feedbackId, decision, summary) => {
        if (summary.trim().length < 4) return fail('审核结论至少写 4 个字')
        const feedback = state.feedbacks.find((item) => item.id === feedbackId)
        if (!feedback) return fail('未找到对应反馈')
        const facility = state.facilities.find((item) => item.id === feedback.facilityId)
        if (!facility) return fail('关联设施不存在')
        const record: VerificationRecord = {
          id: `VR-${Date.now()}`,
          facilityId: facility.id,
          type: 'admin_review',
          decision,
          summary: summary.trim(),
          actorId: 'admin-wang',
          actorName: '王砚秋',
          createdAt: now(),
          feedbackId,
          snapshot: {
            name: facility.name,
            building: facility.building,
            floor: facility.floor,
            status: facility.status,
          },
        }
        return update((current) => ({
          ...current,
          facilities: current.facilities.map((item) =>
            item.id === facility.id
              ? {
                  ...item,
                  verificationStatus: decision === 'confirmed' ? 'verified' : 'stale',
                  lastVerifiedAt: now(),
                  verificationHistory: [...(item.verificationHistory ?? []), record],
                }
              : item,
          ),
          feedbacks: current.feedbacks.map((item) =>
            item.id === feedbackId
              ? {
                  ...item,
                  status: 'resolved',
                  updatedAt: now(),
                  events: [
                    ...(item.events ?? []),
                    feedbackEvent(
                      feedbackId,
                      decision === 'confirmed'
                        ? 'verification_confirmed'
                        : 'verification_rejected',
                      `管理员审核：${summary.trim()}`,
                    ),
                  ],
                }
              : item,
          ),
        }))
      },
      createAnnouncement: (announcement) =>
        update((current) => ({
          ...current,
          announcements: [announcement, ...current.announcements],
        })),
      updateAnnouncement: (announcement) =>
        update((current) => ({
          ...current,
          announcements: current.announcements.map((item) =>
            item.id === announcement.id
              ? { ...announcement, updatedAt: now() }
              : item,
          ),
        })),
      publishAnnouncement: (id) =>
        update((current) => ({
          ...current,
          announcements: current.announcements.map((announcement) =>
            announcement.id === id
              ? { ...announcement, status: 'active', updatedAt: now() }
              : announcement,
          ),
        })),
      endAnnouncement: (id) =>
        update((current) => ({
          ...current,
          announcements: current.announcements.map((announcement) =>
            announcement.id === id
              ? { ...announcement, status: 'ended', updatedAt: now() }
              : announcement,
          ),
        })),
      toast,
      resetDemo: () => {
        localStorage.removeItem(STORAGE_KEY)
        localStorage.removeItem(LEGACY_STORAGE_KEY)
        window.location.reload()
      },
      nextFacilityId: () => nextId('F-', state.facilities),
      nextAnnouncementId: () => nextId('AN-2026', state.announcements),
    }
  }, [commit, state, toast, update])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp 必须在 AppProvider 内使用')
  return context
}
