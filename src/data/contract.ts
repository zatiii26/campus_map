/**
 * 统一数据契约 —— 类型定义（canonical）
 *
 * 依据：《统一数据契约 V1.0》§2–§5；《数据契约变更与字段映射说明书》v0.1
 * 说明：
 *   - 本文件是「存储与业务层」的唯一类型来源；
 *   - 页面过渡期使用的旧形态见 src/data/legacy.ts（阶段⑤ 删除）；
 *   - 现有 src/data/types.ts 暂不改动，避免破坏 main 上可演示的页面。
 */

/* ---------- §2 标识、时间与用户 ---------- */

export type ID = string
/** 统一时钟：UTC ISO 8601（带 Z）。界面按 Asia/Shanghai 显示。 */
export type ISO = string

/** 身份注册表：UserID 与角色一一对应，编译期锁定。 */
export type RoleByUserID = {
  'user-lin': 'user'
  'user-zhou': 'user'
  'admin-wang': 'admin'
}
export type UserID = keyof RoleByUserID
export type Role = RoleByUserID[UserID]

/** actor 外键合法取值；legacy-* 为历史操作者，可展示、不可登录。 */
export type ActorID =
  | UserID
  | 'legacy-office'
  | 'user-chen'
  | 'user-wang'
  | `legacy:${string}`
  | `system:${string}`

export type User = {
  [K in UserID]: {
    kind: 'user'
    id: K
    role: RoleByUserID[K]
    displayName: string
    selectable: true
  }
}[UserID]

export interface LegacyActor {
  kind: 'legacy'
  id: Exclude<ActorID, UserID | `system:${string}`>
  displayName: string
  rawId: string | null
  source: string
  selectable: false
}

export interface SystemActor {
  kind: 'system'
  id: `system:${string}`
  displayName: string
  selectable: false
}

export type Actor = User | LegacyActor | SystemActor

export type Category = 'elevator' | 'ramp' | 'toilet' | 'entrance' | 'parking'
/** 运行状态。与核验状态是两个独立维度，禁止合并。 */
export type Operation = 'open' | 'maintenance' | 'closed'
export type Trust = 'verified' | 'pending' | 'stale' | 'unverified'

export type TextScale = 'md' | 'lg' | 'xl'

/* ---------- §3 设施、反馈与核验 ---------- */

/** 通行属性：没有测量依据一律 null，禁止用 0 / 无穷宽 / true 代替。 */
export interface Accessibility {
  slopePercent: number | null
  clearWidthMeters: number | null
  hasSteps: boolean | null
  hasElevator: boolean | null
}

/** 提交时点的设施快照，用于设施改名/归档后仍能显示历史名称。 */
export interface FacilitySnapshot {
  name: string
  building: string
  floor: string
}

export interface FacilityRecord extends FacilitySnapshot {
  id: ID
  category: Category
  x: number
  y: number
  operationalStatus: Operation
  /** 基础核验状态；存在未审记录时对外投影为 pending */
  baseVerificationStatus: Exclude<Trust, 'pending'>
  accessibility: Accessibility
  statusReason: string | null
  expectedReopenAt: ISO | null
  /** 归档时间；归档替代物理删除 */
  archivedAt: ISO | null
  lastVerifiedAt: ISO | null
  hours: string
  features: string[]
  description: string
  note: string
  updatedAt: ISO
  views: number
  rating: number
  feedbackCount: number
}

/** 公开核验摘要：受控文案，不含操作者、联系方式、内部审核说明。 */
export interface PublicVerificationSummary {
  reviewedAt: ISO
  result: ReviewResult
  publicSummary: string
}

/** 公开投影：白名单组装。 */
export type PublicFacility = Pick<
  FacilityRecord,
  | 'id'
  | 'name'
  | 'building'
  | 'floor'
  | 'category'
  | 'x'
  | 'y'
  | 'operationalStatus'
  | 'accessibility'
  | 'statusReason'
  | 'expectedReopenAt'
  | 'lastVerifiedAt'
  | 'hours'
  | 'features'
  | 'description'
  | 'note'
  | 'updatedAt'
  | 'views'
  | 'rating'
  | 'feedbackCount'
> & {
  verificationStatus: Trust
  verificationHistory: readonly PublicVerificationSummary[]
}

/** 管理投影：含归档与完整核验历史。 */
export type AdminFacility = FacilityRecord & {
  verificationStatus: Trust
  verificationHistory: readonly VerificationRecord[]
}

export type FeedbackType = 'damage' | 'blocked' | 'info' | 'suggestion'
export type FeedbackStatus = 'pending' | 'processing' | 'resolved'

export type EventKind =
  | 'submitted'
  | 'accepted'
  | 'replied'
  | 'resolved'
  | 'reopened'
  | 'verification_requested'
  | 'verification_approved'
  | 'verification_rejected'

/** 追加式时间线；已提交事件不可编辑。 */
export interface FeedbackEvent {
  id: ID
  feedbackId: ID
  type: EventKind
  actorId: ActorID
  actorName: string
  createdAt: ISO
  content: string
  metadata: {
    verificationId?: ID
    previousStatus?: FeedbackStatus
    nextStatus?: FeedbackStatus
    source?: string
  }
}

export interface Feedback {
  id: ID
  facilityId: ID
  facilitySnapshot: FacilitySnapshot | null
  snapshotSource: { kind: 'at_submission' | 'historical'; reference: ID } | null
  authorId: ActorID
  authorName: string
  type: FeedbackType
  title: string
  content: string
  contact: string
  status: FeedbackStatus
  createdAt: ISO
  updatedAt: ISO
  events: readonly FeedbackEvent[]
}

export type ReviewResult = 'approved' | 'rejected'

export interface VerificationStep {
  id: ID
  type: 'submitted' | 'approved' | 'rejected' | 'legacy'
  actorId: ActorID
  at: ISO
  content: string
}

export interface VerificationRecord {
  id: ID
  facilityId: ID
  feedbackId: ID | null
  submittedBy: ActorID | null
  submittedAt: ISO | null
  statement: string
  status: 'pending' | 'reviewed'
  reviewedBy: ActorID | null
  reviewedAt: ISO | null
  result: ReviewResult | null
  reviewComment: string | null
  history: readonly VerificationStep[]
}

/* ---------- §4 公告、道路与规划快照 ---------- */

export interface FacilityEffect {
  facilityId: ID
  status: 'maintenance' | 'closed'
}
export interface EdgeEffect {
  edgeId: ID
  status: 'maintenance' | 'closed'
}

/** 公告分型：通知类不得产生通行限制。 */
export type NoticeEffects =
  | { kind: 'notice_only'; facilityEffects: readonly []; edgeEffects: readonly [] }
  | {
      kind: 'access_restriction'
      facilityEffects: readonly FacilityEffect[]
      edgeEffects: readonly EdgeEffect[]
    }

export type Announcement = NoticeEffects & {
  id: ID
  title: string
  content: string
  affectedFacilityIds: readonly ID[]
  reason: string
  detourInfo: string
  startsAt: ISO
  endsAt: ISO
  status: 'draft' | 'active' | 'ended'
  /** 影响范围是否已核实；页面不可写，由数据层根据校验设置。 */
  targetReview: 'verified' | 'needs_review'
  createdAt: ISO
  updatedAt: ISO
  createdBy: ActorID
  endedAt: ISO | null
  endedBy: ActorID | null
}

/** 历史公告原始证据：与新规则分开保存，仅管理员/迁移可见。 */
export interface LegacyNoticeEvidence {
  source: string
  announcementId: ID
  rawAffectedEdgeIds: readonly ID[]
  rawAffectedFacilityIds: readonly ID[]
  rawStatus: string
  originalPayload: string
}

export interface Point {
  x: number
  y: number
}

export interface RouteNode extends Point {
  id: ID
  elevation: number
  label?: string
  name?: string
  buildingId?: ID
  kind?: 'entrance' | 'junction' | 'gate' | 'platform'
}

/** distance→meters，slope→slopePercent，hasSteps→kind==='stairs' */
export interface RouteEdge {
  id: ID
  name: string
  from: ID
  to: ID
  via?: readonly Point[]
  centerline: readonly Point[]
  meters: number
  slopePercent: number | null
  averageSlopePercent: number | null
  fromElevation: number
  toElevation: number
  kind: 'walkway' | 'stairs' | 'elevator'
  wheelchair: boolean | null
  width: number | null
  surface: 'paved' | 'boardwalk' | 'concrete' | 'steps' | 'lift'
  main: boolean
  accessible: boolean
  key?: boolean
}

/** 一条具体影响，保留全部来源，用于解释「为什么这条不能走」。 */
export interface Impact {
  source: 'announcement' | 'facility' | 'demo'
  sourceId: ID
  via: 'road' | 'facility'
  status: 'maintenance' | 'closed'
  facilityId?: ID
  title: string
  reason: string
  detourInfo: string
  edgeIds: readonly ID[]
  nodeIds: readonly ID[]
}

export interface EffectiveEdge {
  edge: RouteEdge
  status: Operation
  facilityDependencies: readonly ID[]
  impacts: readonly Impact[]
}

/** 一次规划消费的只读快照。 */
export interface RouteSnapshot {
  revision: number
  at: ISO
  nextBoundary: ISO | null
  graph: { nodes: readonly RouteNode[]; edges: readonly RouteEdge[] }
  blockedEdgeIds: ReadonlySet<ID>
  unavailableFacilityIds: ReadonlySet<ID>
  unavailableNodeIds: ReadonlySet<ID>
  edgeImpacts: ReadonlyMap<ID, readonly Impact[]>
  impacts: readonly Impact[]
  /** 因属性缺失被数值规划器跳过的边；独立于状态限制。 */
  unknownAttributeEdgeIds: ReadonlySet<ID>
}

/* ---------- §5 结果、命令与输入 ---------- */

export type Code =
  | 'INVALID'
  | 'NOT_FOUND'
  | 'ARCHIVED'
  | 'FORBIDDEN'
  | 'TRANSITION'
  | 'CONFLICT'
  | 'UNKNOWN_EDGE'
  | 'STORAGE'
  | 'CORRUPT'
  | 'UNAVAILABLE'

export type Ok<T> = { ok: true; value: T; revision: number }
export type Err = { ok: false; code: Code; message: string; retryable: boolean; field?: string }
export type Result<T> = Ok<T> | Err
/** 只有持久化提交成功后才 resolve。 */
export type Write<T> = Promise<Result<T>>
/** 每个业务操作一个 requestId；失败重试沿用同一个。 */
export type Cmd = { requestId: ID; expectedRevision: number }

export type FacilityEdit = Pick<
  FacilityRecord,
  | 'name'
  | 'category'
  | 'building'
  | 'floor'
  | 'x'
  | 'y'
  | 'operationalStatus'
  | 'statusReason'
  | 'expectedReopenAt'
  | 'accessibility'
  | 'hours'
  | 'features'
  | 'description'
  | 'note'
>

export type Correction = Pick<Feedback, 'facilityId' | 'title' | 'content' | 'contact'>
/** 普通反馈不得写 info；纠错只走 submitVerification。 */
export type FeedbackInput = Correction & { type: Exclude<FeedbackType, 'info'> }

export type NoticeInput = NoticeEffects &
  Pick<
    Announcement,
    'title' | 'content' | 'affectedFacilityIds' | 'reason' | 'detourInfo' | 'startsAt' | 'endsAt'
  > & { status: 'draft' | 'active' }

export type PublicNotice = Omit<Announcement, 'createdBy' | 'endedBy'>

export interface FacilityQuery {
  keyword?: string
  category?: Category
  status?: Operation
}
