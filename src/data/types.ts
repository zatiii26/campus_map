export type Category = 'elevator' | 'ramp' | 'toilet' | 'entrance' | 'parking'

export type FacilityStatus = 'open' | 'maintenance' | 'closed'

export type DemoUserId = 'user-lin' | 'user-zhou'
export type Role = 'user' | 'admin'

export type VerificationStatus = 'verified' | 'pending' | 'stale' | 'unverified'

export type VerificationDecision = 'confirmed' | 'rejected'

export interface VerificationRecord {
  id: string
  facilityId: string
  type: 'user_correction' | 'admin_review' | 'initial'
  decision: VerificationDecision | null
  history?: { type: string; actorId: string; at: string; content: string }[]
  summary: string
  actorId: string
  actorName: string
  createdAt: string
  feedbackId?: string
  snapshot?: {
    name: string
    building: string
    floor: string
    status: FacilityStatus
  }
}

export interface Facility {
  id: string
  name: string
  category: Category
  building: string
  floor: string
  x: number
  y: number
  status: FacilityStatus
  hours: string
  features: string[]
  description: string
  note: string
  updatedAt: string
  accessibility?: import('./contract').FacilityRecord['accessibility']
  views: number
  rating: number
  feedbackCount: number
  statusReason?: string
  expectedReopenAt?: string
  archivedAt?: string | null
  verificationStatus?: VerificationStatus
  baseVerificationStatus?: Exclude<VerificationStatus, 'pending'>
  lastVerifiedAt?: string | null
  verificationHistory?: VerificationRecord[]
}

export type FeedbackStatus = 'pending' | 'processing' | 'resolved'

export type FeedbackType = 'damage' | 'blocked' | 'info' | 'suggestion'

export interface FeedbackReply {
  by: string
  at: string
  content: string
}

export type FeedbackEventType =
  | 'submitted'
  | 'accepted'
  | 'replied'
  | 'resolved'
  | 'reopened'
  | 'verification_requested'
  | 'verification_confirmed' // 兼容 C 历史记录
  | 'verification_approved'
  | 'verification_rejected'

export interface FeedbackEvent {
  id: string
  type: FeedbackEventType
  actorId: string
  actorName: string
  createdAt: string
  content: string
}

export interface Feedback {
  id: string
  facilityId: string
  type: FeedbackType
  title: string
  content: string
  contact: string
  createdAt: string
  status: FeedbackStatus
  author: string
  replies: FeedbackReply[]
  authorId?: string
  updatedAt?: string
  events?: FeedbackEvent[]
  facilitySnapshot?: {
    name: string
    building: string
    floor: string
  }
}

export type AnnouncementStatus = 'draft' | 'active' | 'ended'

export interface Announcement {
  id: string
  title: string
  content: string
  affectedFacilityIds: string[]
  affectedEdgeIds: string[] // 旧公告原始目标；新规则由 effects 表达
  kind?: 'notice_only' | 'access_restriction'
  targetReview?: 'verified' | 'needs_review'
  edgeEffects?: { edgeId: string; status: 'maintenance' | 'closed' }[]
  facilityEffects?: { facilityId: string; status: 'maintenance' | 'closed' }[]
  reason: string
  detourInfo: string
  startsAt: string
  endsAt: string
  status: AnnouncementStatus
  createdAt: string
  updatedAt: string
  createdBy?: string
}

export type EffectiveAnnouncementState = 'draft' | 'scheduled' | 'active' | 'expired' | 'ended'

export interface CategoryMeta {
  key: Category
  label: string
  short: string
  icon: string
  hint: string
}

export const CATEGORIES: CategoryMeta[] = [
  {
    key: 'elevator',
    label: '无障碍电梯',
    short: '电梯',
    icon: 'elevator',
    hint: '低位按钮 · 语音报层 · 轿厢扶手',
  },
  {
    key: 'ramp',
    label: '无障碍坡道',
    short: '坡道',
    icon: 'ramp',
    hint: '坡度 ≤ 1:12 · 双侧扶手 · 防滑面层',
  },
  {
    key: 'toilet',
    label: '无障碍卫生间',
    short: '卫生间',
    icon: 'toilet',
    hint: '轮椅回转 1.5m · 紧急呼叫 · 助力扶手',
  },
  {
    key: 'entrance',
    label: '无障碍出入口',
    short: '出入口',
    icon: 'entrance',
    hint: '自动门 · 无门槛 · 引导标识',
  },
  {
    key: 'parking',
    label: '无障碍车位',
    short: '车位',
    icon: 'parking',
    hint: '就近停放 · 1.2m 下车区 · 地面标识',
  },
]

export const CATEGORY_MAP: Record<Category, CategoryMeta> = CATEGORIES.reduce(
  (acc, cur) => ({ ...acc, [cur.key]: cur }),
  {} as Record<Category, CategoryMeta>,
)

export const STATUS_META: Record<
  FacilityStatus,
  { label: string; tone: string; desc: string; color: string }
> = {
  open: { label: '正常开放', tone: 'ok', desc: '设施当前可正常使用', color: '#1a8f6a' },
  maintenance: { label: '维护中', tone: 'warn', desc: '设施正在检修，可能无法使用', color: '#b57312' },
  closed: { label: '已关闭', tone: 'danger', desc: '设施已停用，请前往替代设施', color: '#bb3f3d' },
}

export const FEEDBACK_TYPE_META: Record<
  FeedbackType,
  { label: string; tone: string; desc: string }
> = {
  damage: { label: '设施损坏', tone: 'danger', desc: '扶手松动、呼叫器失灵等' },
  blocked: { label: '通道被占用', tone: 'warn', desc: '坡道堆物、车位被占用等' },
  info: { label: '信息有误', tone: 'info', desc: '位置、开放时间与实际不符' },
  suggestion: { label: '改进建议', tone: 'neutral', desc: '希望新增或优化的设施' },
}

export const FEEDBACK_STATUS_META: Record<
  FeedbackStatus,
  { label: string; tone: string; desc: string }
> = {
  pending: { label: '待处理', tone: 'warn', desc: '已提交，等待管理员受理' },
  processing: { label: '处理中', tone: 'info', desc: '管理员已受理，等待处理结果' },
  resolved: { label: '已解决', tone: 'ok', desc: '处理已完成' },
}

export const ROLE_META: Record<Role, { label: string; name: string; sub: string; initial: string }> = {
  user: {
    label: '普通用户',
    name: '林知远',
    sub: '2023 级 · 化学与材料学院',
    initial: '林',
  },
  admin: {
    label: '管理员',
    name: '王砚秋',
    sub: '无障碍环境建设办公室',
    initial: '王',
  },
}
