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
import { FACILITIES } from '../data/facilities'
import { FEEDBACKS } from '../data/feedbacks'
import type {
  Facility,
  FacilityStatus,
  Feedback,
  FeedbackStatus,
  Role,
  FeedbackType,
  DemoUserId,
} from '../data/types'

const STORAGE_KEY = 'campus-access-map:v1'

export type TextScale = 'md' | 'lg' | 'xl'

export interface ToastItem {
  id: number
  message: string
  tone: 'ok' | 'err'
}

interface AppState {
  booted: boolean
  role: Role
  demoUserId: DemoUserId
  facilities: Facility[]
  feedbacks: Feedback[]
  textScale: TextScale
  highContrast: boolean
  toasts: ToastItem[]
}

type Action =
  | { type: 'boot' }
  | { type: 'role'; role: Role }
  | { type: 'demoUser'; userId: DemoUserId }
  | { type: 'textScale'; value: TextScale }
  | { type: 'contrast'; value: boolean }
  | { type: 'facility:add'; facility: Facility }
  | { type: 'facility:update'; id: string; patch: Partial<Facility> }
  | { type: 'facility:status'; id: string; status: FacilityStatus }
  | { type: 'facility:remove'; id: string }
  | { type: 'feedback:add'; feedback: Feedback }
  | { type: 'feedback:status'; id: string; status: FeedbackStatus }
  | { type: 'feedback:reply'; id: string; by: string; content: string }
  | { type: 'feedback:remove'; id: string }
  | { type: 'toast:push'; toast: ToastItem }
  | { type: 'toast:pop'; id: number }

function loadPersisted(): Partial<AppState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Partial<AppState>
    return parsed ?? {}
  } catch {
    return {}
  }
}

const initialState: AppState = {
  booted: false,
  role: 'user',
  demoUserId: 'lin-zhiyuan',
  facilities: FACILITIES,
  feedbacks: FEEDBACKS,
  textScale: 'md',
  highContrast: false,
  toasts: [],
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'boot':
      return { ...state, booted: true }
    case 'role':
      return { ...state, role: action.role }
    case 'demoUser':
      return { ...state, demoUserId: action.userId }
    case 'textScale':
      return { ...state, textScale: action.value }
    case 'contrast':
      return { ...state, highContrast: action.value }
    case 'facility:add':
      return { ...state, facilities: [action.facility, ...state.facilities] }
    case 'facility:update':
      return {
        ...state,
        facilities: state.facilities.map((f) => (f.id === action.id ? { ...f, ...action.patch } : f)),
      }
    case 'facility:status':
      return {
        ...state,
        facilities: state.facilities.map((f) =>
          f.id === action.id ? { ...f, status: action.status, updatedAt: today() } : f,
        ),
      }
    case 'facility:remove':
      return { ...state, facilities: state.facilities.filter((f) => f.id !== action.id) }
    case 'feedback:add':
      return { ...state, feedbacks: [action.feedback, ...state.feedbacks] }
    case 'feedback:status':
      return {
        ...state,
        feedbacks: state.feedbacks.map((f) =>
          f.id === action.id
            ? {
                ...f,
                status: action.status,
                updatedAt: now(),
                events: [
                  ...(f.events ?? []),
                  {
                    type: action.status === 'resolved'
                      ? 'resolved'
                      : action.status === 'pending'
                        ? 'reopened'
                        : 'accepted',
                    actorId: 'admin-office',
                    actorName: '无障碍环境建设办公室',
                    createdAt: now(),
                    content: action.status === 'resolved'
                      ? '反馈已由管理员标记为已解决'
                      : action.status === 'pending'
                        ? '反馈已重新打开'
                        : '反馈已受理',
                  },
                ],
              }
            : f,
        ),
      }
    case 'feedback:reply':
      return {
        ...state,
        feedbacks: state.feedbacks.map((f) =>
          f.id === action.id
            ? {
                ...f,
                status: f.status === 'pending' ? 'processing' : f.status,
                replies: [...f.replies, { by: action.by, at: now(), content: action.content }],
                events: [
                  ...(f.events ?? []),
                  {
                    type: 'replied',
                    actorId: 'admin-office',
                    actorName: action.by,
                    createdAt: now(),
                    content: action.content,
                  },
                ],
              }
            : f,
        ),
      }
    case 'feedback:remove':
      return { ...state, feedbacks: state.feedbacks.filter((f) => f.id !== action.id) }
    case 'toast:push':
      return { ...state, toasts: [...state.toasts, action.toast].slice(-3) }
    case 'toast:pop':
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) }
    default:
      return state
  }
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`
}

function now() {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${today()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function nextId(prefix: string, list: { id: string }[], width = 3) {
  const nums = list
    .map((item) => Number(item.id.replace(/\D/g, '').slice(-width)))
    .filter((n) => !Number.isNaN(n))
  const max = nums.length ? Math.max(...nums) : 0
  return `${prefix}-${String(max + 1).padStart(width, '0')}`
}

interface AppContextValue extends AppState {
  setRole: (role: Role) => void
  setDemoUser: (userId: DemoUserId) => void
  setTextScale: (value: TextScale) => void
  setHighContrast: (value: boolean) => void
  addFacility: (facility: Facility) => void
  updateFacility: (id: string, patch: Partial<Facility>) => void
  setFacilityStatus: (id: string, status: FacilityStatus) => void
  removeFacility: (id: string) => void
  addFeedback: (input: {
    facilityId: string
    type: FeedbackType
    title: string
    content: string
    contact: string
  }) => Feedback
  setFeedbackStatus: (id: string, status: FeedbackStatus) => void
  replyFeedback: (id: string, content: string) => void
  removeFeedback: (id: string) => void
  toast: (message: string, tone?: 'ok' | 'err') => void
  resetDemo: () => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const persisted = useRef(loadPersisted())
  /** 演示用：允许通过 ?role=admin 直接以管理员身份打开（首次加载生效） */
  const urlRole = useRef(new URLSearchParams(window.location.search).get('role'))
  const initialRole: Role =
    urlRole.current === 'admin' || urlRole.current === 'user'
      ? urlRole.current
      : (persisted.current.role ?? 'user')
  const [state, dispatch] = useReducer(reducer, {
    ...initialState,
    role: initialRole,
    demoUserId: persisted.current.demoUserId ?? 'lin-zhiyuan',
    facilities: persisted.current.facilities ?? FACILITIES,
    feedbacks: persisted.current.feedbacks ?? FEEDBACKS,
    textScale: persisted.current.textScale ?? 'md',
    highContrast: persisted.current.highContrast ?? false,
  })

  /* 首屏模拟接口加载，用于演示“加载中”状态 */
  useEffect(() => {
    const timer = window.setTimeout(() => dispatch({ type: 'boot' }), 520)
    return () => window.clearTimeout(timer)
  }, [])

  /* 无障碍偏好写入 <html> */
  useEffect(() => {
    const root = document.documentElement
    root.dataset.textScale = state.textScale
    if (state.highContrast) root.dataset.contrast = 'high'
    else delete root.dataset.contrast
  }, [state.textScale, state.highContrast])

  /* 本地持久化 */
  useEffect(() => {
    if (!state.booted) return
    const snapshot = {
      role: state.role,
      demoUserId: state.demoUserId,
      facilities: state.facilities,
      feedbacks: state.feedbacks,
      textScale: state.textScale,
      highContrast: state.highContrast,
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
    } catch {
      /* 隐私模式下忽略 */
    }
  }, [
    state.booted,
    state.role,
    state.demoUserId,
    state.facilities,
    state.feedbacks,
    state.textScale,
    state.highContrast,
  ])

  const toast = useCallback((message: string, tone: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random()
    dispatch({ type: 'toast:push', toast: { id, message, tone } })
    window.setTimeout(() => dispatch({ type: 'toast:pop', id }), 3200)
  }, [])

  const value = useMemo<AppContextValue>(() => {
    return {
      ...state,
      setRole: (role) => dispatch({ type: 'role', role }),
      setDemoUser: (userId) => {
        dispatch({ type: 'demoUser', userId })
        if (userId === 'lin-zhiyuan') dispatch({ type: 'role', role: 'user' })
        if (userId === 'zhou-yuan') dispatch({ type: 'role', role: 'user' })
      },
      setTextScale: (value) => dispatch({ type: 'textScale', value }),
      setHighContrast: (value) => dispatch({ type: 'contrast', value }),
      addFacility: (facility) => dispatch({ type: 'facility:add', facility }),
      updateFacility: (id, patch) => dispatch({ type: 'facility:update', id, patch }),
      setFacilityStatus: (id, status) => dispatch({ type: 'facility:status', id, status }),
      removeFacility: (id) => dispatch({ type: 'facility:remove', id }),
      addFeedback: (input) => {
        const isLin = state.demoUserId === 'lin-zhiyuan'
        const authorId = state.role === 'admin' ? 'admin-office' : state.demoUserId
        const author = state.role === 'admin'
          ? '王砚秋'
          : isLin
            ? '林知远'
            : '周与安'
        const feedback: Feedback = {
          id: nextId('FB-2026', state.feedbacks, 4),
          facilityId: input.facilityId,
          type: input.type,
          title: input.title,
          content: input.content,
          contact: input.contact,
          createdAt: now(),
          updatedAt: now(),
          status: 'pending',
          author,
          authorId,
          events: [
            {
              type: 'submitted',
              actorId: authorId,
              actorName: author,
              createdAt: now(),
              content: '反馈已提交',
            },
          ],
          replies: [],
        }
        const nextFacilities = state.facilities.map((facility) =>
          facility.id === input.facilityId
            ? { ...facility, feedbackCount: facility.feedbackCount + 1 }
            : facility,
        )
        try {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              role: state.role,
              demoUserId: state.demoUserId,
              facilities: nextFacilities,
              feedbacks: [feedback, ...state.feedbacks],
              textScale: state.textScale,
              highContrast: state.highContrast,
            }),
          )
        } catch {
          throw new Error('浏览器本地存储写入失败，请检查隐私或存储权限后重试')
        }
        dispatch({ type: 'feedback:add', feedback })
        dispatch({
          type: 'facility:update',
          id: input.facilityId,
          patch: { feedbackCount: (state.facilities.find((f) => f.id === input.facilityId)?.feedbackCount ?? 0) + 1 },
        })
        return feedback
      },
      setFeedbackStatus: (id, status) => dispatch({ type: 'feedback:status', id, status }),
      replyFeedback: (id, content) =>
        dispatch({ type: 'feedback:reply', id, by: '无障碍环境建设办公室', content }),
      removeFeedback: (id) => dispatch({ type: 'feedback:remove', id }),
      toast,
      resetDemo: () => {
        localStorage.removeItem(STORAGE_KEY)
        window.location.reload()
      },
    }
  }, [state, toast])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp 必须在 AppProvider 内使用')
  return ctx
}
