/**
 * 数据层核心：选择器 + 业务动作。
 *
 * 设计约束（契约 §5 / §6）：
 *   - 所有写入走 `commit`：校验权限 → 查回执 → 计算完整下一状态 → 单次落盘 → 成功后才更新内存；
 *   - 选择器同步返回 Result，不做 IO，不抛异常；
 *   - 身份取自会话，调用方传入的作者/权限字段一律忽略；
 *   - 一个动作一个 requestId，重试回放结果，内容不同则 CONFLICT。
 *
 * 尚未实现（依赖 A 的路网或下一阶段）：
 *   - 公告写操作（create/update/end）
 *   - 路线快照与封路边集合
 */

import type {
  AdminFacility,
  Announcement,
  Cmd,
  Correction,
  Err,
  FacilityEdit,
  FacilityQuery,
  FacilityRecord,
  Feedback,
  FeedbackEvent,
  FeedbackInput,
  FeedbackStatus,
  ID,
  ISO,
  Impact,
  Operation,
  PublicFacility,
  PublicNotice,
  PublicVerificationSummary,
  Result,
  ReviewResult,
  Trust,
  User,
  UserID,
  VerificationRecord,
  Write,
} from '../data/contract'
import { snapshotOf } from '../data/legacy'
import { canAdminister, displayNameOf, USERS } from './identity'
import { createId } from './ids'
import { err, isErr, ok, fromUnknown } from './result'
import {
  appendReceipt,
  findReceipt,
  fingerprint,
  load,
  nextRevision,
  save,
  withWriteLock,
  type Envelope,
  type StorageBackend,
} from './storage'
import { initialEnvelope } from '../data/seeds'

export interface DataLayerOptions {
  backend: StorageBackend
  now?: () => ISO
}

/** 所有写操作的统一返回体。 */
type CommitPlan<T> = {
  envelope: Envelope
  value: T
  resultId: string | null
}

export class DataLayer {
  private env: Envelope
  private backend: StorageBackend
  private now: () => ISO
  private readOnly: boolean

  constructor(options: DataLayerOptions) {
    this.backend = options.backend
    this.now = options.now ?? (() => new Date().toISOString())
    const outcome = load(this.backend, this.now())
    switch (outcome.status) {
      case 'ok':
        this.env = outcome.envelope
        this.readOnly = false
        break
      case 'migrated':
        this.env = outcome.envelope
        this.readOnly = false
        // 迁移结果立即落盘，但失败不影响本次可用性
        save(this.backend, this.env)
        break
      case 'empty':
        this.env = initialEnvelope(this.now())
        this.readOnly = false
        save(this.backend, this.env)
        break
      case 'corrupt':
      case 'future':
        // 只读恢复模式：保留原串，装载空状态仅供展示，禁止写入
        this.env = { ...initialEnvelope(this.now()), facilities: [], feedbacks: [] }
        this.readOnly = true
        break
    }
  }

  /* ---------- 基础 ---------- */

  get state(): Envelope {
    return this.env
  }

  get revision(): number {
    return this.env.revision
  }

  isReadOnly(): boolean {
    return this.readOnly
  }

  currentUser(): Result<User> {
    return ok(USERS[this.env.session.userId], this.env.revision)
  }

  /** 演示用身份切换：仅接受注册表中的可登录用户。 */
  switchDemoUser(id: UserID, cmd: Cmd): Write<User> {
    if (!Object.prototype.hasOwnProperty.call(USERS, id)) {
      return Promise.resolve(err('INVALID', '未知的演示身份'))
    }
    return this.commit<User>(cmd, 'session.switch', { id }, (env) =>
      ok({
        envelope: { ...env, session: { ...env.session, userId: id } },
        value: USERS[id],
        resultId: id,
      }),
    )
  }

  private actorId(): UserID {
    return this.env.session.userId
  }

  private requireAdmin(): Result<null> {
    if (!canAdminister(this.actorId())) return err('FORBIDDEN')
    return ok(null, this.env.revision)
  }

  /**
   * 统一提交入口。
   * 先查回执：同 requestId + 同指纹 → 回放；同 requestId + 不同指纹 → CONFLICT。
   */
  private async commit<T>(
    cmd: Cmd,
    action: string,
    input: unknown,
    plan: (env: Envelope) => Result<CommitPlan<T>>,
  ): Promise<Result<T>> {
    if (this.readOnly) return err('CORRUPT', '当前处于只读恢复模式，无法写入')
    const actor = this.actorId()
    const print = fingerprint({ action, input })

    return withWriteLock(async () => {
      const existing = findReceipt(this.env, cmd.requestId, actor)
      if (existing) {
        if (existing.fingerprint !== print) {
          return err('CONFLICT', '同一请求标识提交了不同内容，请重新发起操作')
        }
        return ok(existing.result as T, this.env.revision)
      }
      if (cmd.expectedRevision !== this.env.revision) {
        return err('CONFLICT', '数据已更新，请刷新后重试')
      }

      const planned = plan(this.env)
      if (isErr(planned)) return planned

      const withReceipt = appendReceipt(nextRevision(planned.value.envelope), {
        requestId: cmd.requestId,
        actorId: actor,
        fingerprint: print,
        resultId: planned.value.resultId,
        result: planned.value.value,
        at: this.now(),
      })

      const saved = save(this.backend, withReceipt)
      if (isErr(saved)) return saved

      this.env = withReceipt
      return ok(planned.value.value, this.env.revision)
    })
  }

  /* ---------- 设施：投影 ---------- */

  /** 存在未审记录 → pending；否则取基础状态。 */
  private projectionOf(f: FacilityRecord): { status: Trust; pending: number } {
    const pending = this.env.verifications.filter(
      (v) => v.facilityId === f.id && v.status === 'pending',
    ).length
    return { status: pending > 0 ? 'pending' : f.baseVerificationStatus, pending }
  }

  private publicSummary(id: ID): PublicVerificationSummary[] {
    return this.env.verifications
      .filter((v) => v.facilityId === id && v.status === 'reviewed')
      .map((v) => ({
        reviewedAt: v.reviewedAt ?? v.submittedAt ?? this.now(),
        result: v.result ?? 'approved',
        // 受控文案：不含操作者、联系方式与内部备注
        publicSummary:
          v.result === 'approved' ? '信息经管理人员复核确认' : '信息复核未通过，详情以现场为准',
      }))
  }

  private isPublic(f: FacilityRecord): boolean {
    return f.archivedAt === null
  }

  toPublicFacility(f: FacilityRecord): PublicFacility {
    const projection = this.projectionOf(f)
    return {
      id: f.id,
      name: f.name,
      building: f.building,
      floor: f.floor,
      category: f.category,
      x: f.x,
      y: f.y,
      operationalStatus: f.operationalStatus,
      accessibility: f.accessibility,
      statusReason: f.statusReason,
      expectedReopenAt: f.expectedReopenAt,
      lastVerifiedAt: f.lastVerifiedAt,
      hours: f.hours,
      features: [...f.features],
      description: f.description,
      note: f.note,
      updatedAt: f.updatedAt,
      views: f.views,
      rating: f.rating,
      feedbackCount: f.feedbackCount,
      verificationStatus: projection.status,
      verificationHistory: this.publicSummary(f.id),
    }
  }

  toAdminFacility(f: FacilityRecord): AdminFacility {
    return {
      ...f,
      verificationStatus: this.projectionOf(f).status,
      verificationHistory: this.env.verifications.filter((v) => v.facilityId === f.id),
    }
  }

  /* ---------- 设施：选择器 ---------- */

  listFacilities(q: FacilityQuery = {}): Result<readonly PublicFacility[]> {
    const list = this.env.facilities
      .filter((f) => this.isPublic(f))
      .filter((f) => matchQuery(f, q))
      .map((f) => this.toPublicFacility(f))
    return ok(list, this.env.revision)
  }

  getFacility(id: ID): Result<PublicFacility> {
    const f = this.env.facilities.find((x) => x.id === id)
    if (!f) return err('NOT_FOUND')
    if (!this.isPublic(f)) return err('ARCHIVED', '该设施已归档，仅历史记录可查')
    return ok(this.toPublicFacility(f), this.env.revision)
  }

  listAdminFacilities(q: FacilityQuery = {}): Result<readonly AdminFacility[]> {
    const guard = this.requireAdmin()
    if (!guard.ok) return guard
    return ok(
      this.env.facilities.filter((f) => matchQuery(f, q)).map((f) => this.toAdminFacility(f)),
      this.env.revision,
    )
  }

  getAdminFacility(id: ID): Result<AdminFacility> {
    const guard = this.requireAdmin()
    if (!guard.ok) return guard
    const f = this.env.facilities.find((x) => x.id === id)
    if (!f) return err('NOT_FOUND')
    return ok(this.toAdminFacility(f), this.env.revision)
  }

  /* ---------- 设施：写 ---------- */

  createFacility(input: FacilityEdit, cmd: Cmd): Write<AdminFacility> {
    const guard = this.requireAdmin()
    if (!guard.ok) return Promise.resolve(guard)

    return this.commit(cmd, 'facility.create', input, (env) => {
      const invalid = validateFacilityEdit(input)
      if (invalid) return invalid
      const id = nextFacilityId(env.facilities)
      const now = this.now()
      const record: FacilityRecord = {
        ...input,
        id,
        baseVerificationStatus: 'unverified',
        archivedAt: null,
        lastVerifiedAt: null,
        updatedAt: now,
        views: 0,
        rating: 0,
        feedbackCount: 0,
      }
      return ok({
        envelope: { ...env, facilities: [record, ...env.facilities] },
        value: this.toAdminFacility(record),
        resultId: id,
      })
    })
  }

  updateFacility(id: ID, patch: Partial<FacilityEdit>, cmd: Cmd): Write<AdminFacility> {
    const guard = this.requireAdmin()
    if (!guard.ok) return Promise.resolve(guard)

    return this.commit(cmd, 'facility.update', { id, patch }, (env) => {
      const index = env.facilities.findIndex((f) => f.id === id)
      if (index < 0) return err('NOT_FOUND')
      const merged: FacilityRecord = {
        ...env.facilities[index],
        ...patch,
        id,
        updatedAt: this.now(),
      }
      const invalid = validateFacilityEdit(merged)
      if (invalid) return invalid
      if (merged.archivedAt) return err('ARCHIVED', '已归档设施不参与编辑')

      const facilities = [...env.facilities]
      facilities[index] = merged
      return ok({ envelope: { ...env, facilities }, value: this.toAdminFacility(merged), resultId: id })
    })
  }

  archiveFacility(id: ID, cmd: Cmd): Write<AdminFacility> {
    const guard = this.requireAdmin()
    if (!guard.ok) return Promise.resolve(guard)

    return this.commit(cmd, 'facility.archive', { id }, (env) => {
      const index = env.facilities.findIndex((f) => f.id === id)
      if (index < 0) return err('NOT_FOUND')
      if (env.facilities[index].archivedAt) return err('TRANSITION', '设施已归档')

      const now = this.now()
      const facilities = [...env.facilities]
      facilities[index] = { ...facilities[index], archivedAt: now, updatedAt: now }
      return ok({ envelope: { ...env, facilities }, value: this.toAdminFacility(facilities[index]), resultId: id })
    })
  }

  /* ---------- 反馈 ---------- */

  listMyFeedback(): Result<readonly Feedback[]> {
    const me = this.actorId()
    return ok(
      this.env.feedbacks.filter((f) => f.authorId === me),
      this.env.revision,
    )
  }

  listAdminFeedback(): Result<readonly Feedback[]> {
    const guard = this.requireAdmin()
    if (!guard.ok) return guard
    return ok(this.env.feedbacks, this.env.revision)
  }

  createFeedback(input: FeedbackInput, cmd: Cmd): Write<Feedback> {
    // 编译期已排除 info；此处防运行时绕过（非 TS 调用或 JSON 注入）
    if ((input as { type: string }).type === 'info') {
      return Promise.resolve(err('INVALID', '信息纠错请通过核验入口提交', { field: 'type' }))
    }
    return this.commit(cmd, 'feedback.create', input, (env) => {
      const invalid = validateFeedbackInput(input)
      if (invalid) return invalid
      const facility = env.facilities.find((f) => f.id === input.facilityId)
      if (!facility) return err('NOT_FOUND', '设施不存在')
      if (facility.archivedAt) return err('ARCHIVED')

      const now = this.now()
      const id = createId('feedback', env.feedbacks.map((f) => f.id))
      const feedback: Feedback = {
        id,
        facilityId: facility.id,
        facilitySnapshot: snapshotOf(facility),
        snapshotSource: { kind: 'at_submission', reference: facility.id },
        authorId: this.actorId(),
        authorName: displayNameOf(this.actorId()),
        type: input.type,
        title: input.title.trim(),
        content: input.content.trim(),
        contact: input.contact.trim(),
        status: 'pending',
        createdAt: now,
        updatedAt: now,
        events: [
          {
            id: createId('event'),
            feedbackId: id,
            type: 'submitted',
            actorId: this.actorId(),
            actorName: displayNameOf(this.actorId()),
            createdAt: now,
            content: '反馈已提交',
            metadata: {},
          },
        ],
      }

      const facilities = env.facilities.map((f) =>
        f.id === facility.id ? { ...f, feedbackCount: f.feedbackCount + 1 } : f,
      )
      return ok({
        envelope: { ...env, facilities, feedbacks: [feedback, ...env.feedbacks] },
        value: feedback,
        resultId: id,
      })
    })
  }

  updateFeedbackStatus(
    id: ID,
    to: FeedbackStatus,
    conclusion: string,
    cmd: Cmd,
  ): Write<Feedback> {
    const guard = this.requireAdmin()
    if (!guard.ok) return Promise.resolve(guard)

    return this.commit(cmd, 'feedback.status', { id, to, conclusion }, (env) => {
      const index = env.feedbacks.findIndex((f) => f.id === id)
      if (index < 0) return err('NOT_FOUND')
      const current = env.feedbacks[index]
      if (!isAllowedTransition(current.status, to)) {
        return err('TRANSITION', `不允许从 ${current.status} 变更为 ${to}`)
      }
      if (to === 'resolved' && conclusion.trim().length < 4) {
        return err('INVALID', '解决时必须填写不少于 4 字的处理结论', { field: 'conclusion' })
      }

      const now = this.now()
      const kind = to === 'processing' ? (current.status === 'resolved' ? 'reopened' : 'accepted') : 'resolved'
      const updated: Feedback = {
        ...current,
        status: to,
        updatedAt: now,
        events: [
          ...current.events,
          {
            id: createId('event'),
            feedbackId: current.id,
            type: kind,
            actorId: this.actorId(),
            actorName: displayNameOf(this.actorId()),
            createdAt: now,
            content: to === 'resolved' ? conclusion.trim() : kind === 'reopened' ? '重新打开' : '已受理',
            metadata: { previousStatus: current.status, nextStatus: to },
          },
        ],
      }
      const feedbacks = [...env.feedbacks]
      feedbacks[index] = updated
      return ok({ envelope: { ...env, feedbacks }, value: updated, resultId: id })
    })
  }

  appendFeedbackEvent(
    id: ID,
    input: { type: 'replied'; content: string },
    cmd: Cmd,
  ): Write<Feedback> {
    const guard = this.requireAdmin()
    if (!guard.ok) return Promise.resolve(guard)

    return this.commit(cmd, 'feedback.reply', { id, input }, (env) => {
      const index = env.feedbacks.findIndex((f) => f.id === id)
      if (index < 0) return err('NOT_FOUND')
      if (input.content.trim().length === 0) {
        return err('INVALID', '回复内容不能为空', { field: 'content' })
      }
      const current = env.feedbacks[index]
      const now = this.now()
      const updated: Feedback = {
        ...current,
        updatedAt: now,
        events: [
          ...current.events,
          {
            id: createId('event'),
            feedbackId: current.id,
            type: 'replied',
            actorId: this.actorId(),
            actorName: displayNameOf(this.actorId()),
            createdAt: now,
            content: input.content.trim(),
            metadata: {},
          },
        ],
      }
      const feedbacks = [...env.feedbacks]
      feedbacks[index] = updated
      return ok({ envelope: { ...env, feedbacks }, value: updated, resultId: id })
    })
  }

  /* ---------- 核验 ---------- */

  listVerificationHistory(facilityId: ID): Result<readonly VerificationRecord[]> {
    const guard = this.requireAdmin()
    if (!guard.ok) return guard
    return ok(
      this.env.verifications.filter((v) => v.facilityId === facilityId),
      this.env.revision,
    )
  }

  /**
   * 提交纠错：一次事务内建立「反馈 + submitted + verification_requested + 待审记录」。
   * 任一步失败则整体不写。
   */
  submitVerification(input: Correction, cmd: Cmd): Write<VerificationRecord> {
    return this.commit(cmd, 'verification.submit', input, (env) => {
      const invalid = validateFeedbackInput(input)
      if (invalid) return invalid
      const facility = env.facilities.find((f) => f.id === input.facilityId)
      if (!facility) return err('NOT_FOUND', '设施不存在')
      if (facility.archivedAt) return err('ARCHIVED')

      const now = this.now()
      const feedbackId = createId('feedback', env.feedbacks.map((f) => f.id))
      const verificationId = createId('verification', env.verifications.map((v) => v.id))
      const author = this.actorId()

      const feedback: Feedback = {
        id: feedbackId,
        facilityId: facility.id,
        facilitySnapshot: snapshotOf(facility),
        snapshotSource: { kind: 'at_submission', reference: facility.id },
        authorId: author,
        authorName: displayNameOf(author),
        type: 'info',
        title: input.title.trim(),
        content: input.content.trim(),
        contact: input.contact.trim(),
        status: 'pending',
        createdAt: now,
        updatedAt: now,
        events: [
          {
            id: createId('event'),
            feedbackId,
            type: 'submitted',
            actorId: author,
            actorName: displayNameOf(author),
            createdAt: now,
            content: '纠错已提交',
            metadata: {},
          },
          {
            id: createId('event'),
            feedbackId,
            type: 'verification_requested',
            actorId: author,
            actorName: displayNameOf(author),
            createdAt: now,
            content: input.title.trim(),
            metadata: { verificationId, previousStatus: 'pending', nextStatus: 'pending' },
          },
        ],
      }

      const record: VerificationRecord = {
        id: verificationId,
        facilityId: facility.id,
        feedbackId,
        submittedBy: author,
        submittedAt: now,
        statement: input.content.trim(),
        status: 'pending',
        reviewedBy: null,
        reviewedAt: null,
        result: null,
        reviewComment: null,
        history: [
          { id: createId('event'), type: 'submitted', actorId: author, at: now, content: input.content.trim() },
        ],
      }

      return ok({
        envelope: {
          ...env,
          feedbacks: [feedback, ...env.feedbacks],
          verifications: [record, ...env.verifications],
        },
        value: record,
        resultId: verificationId,
      })
    })
  }

  reviewVerification(
    id: ID,
    result: ReviewResult,
    comment: string,
    patch: Partial<FacilityEdit> | null,
    cmd: Cmd,
  ): Write<VerificationRecord> {
    const guard = this.requireAdmin()
    if (!guard.ok) return Promise.resolve(guard)

    return this.commit(cmd, 'verification.review', { id, result, comment, patch }, (env) => {
      const vIndex = env.verifications.findIndex((v) => v.id === id)
      if (vIndex < 0) return err('NOT_FOUND')
      const record = env.verifications[vIndex]
      if (record.status !== 'pending') return err('TRANSITION', '该请求已终审，不能重复审核')
      if (result === 'rejected' && comment.trim().length < 4) {
        return err('INVALID', '驳回时必须填写不少于 4 字的说明', { field: 'comment' })
      }
      if (result === 'rejected' && patch) {
        return err('INVALID', '驳回时不得同时修改设施属性')
      }
      if (result === 'approved' && patch) {
        const invalid = validateFacilityEdit(patch)
        if (invalid) return invalid
      }

      const now = this.now()
      const reviewer = this.actorId()
      const reviewed: VerificationRecord = {
        ...record,
        status: 'reviewed',
        reviewedBy: reviewer,
        reviewedAt: now,
        result,
        reviewComment: comment.trim() || null,
        history: [
          ...record.history,
          {
            id: createId('event'),
            type: result === 'approved' ? 'approved' : 'rejected',
            actorId: reviewer,
            at: now,
            content: comment.trim() || (result === 'approved' ? '审核通过' : '审核驳回'),
          },
        ],
      }

      const facilities = env.facilities.map((f) => {
        if (f.id !== record.facilityId) return f
        if (result === 'rejected') return f
        return {
          ...f,
          ...patch,
          baseVerificationStatus: 'verified' as const,
          lastVerifiedAt: now,
          updatedAt: now,
          id: f.id,
        }
      })

      // 原子结束关联的未解决反馈（契约 §3）
      const feedbacks: Feedback[] = env.feedbacks.map((f) => {
        if (f.id !== record.feedbackId || f.status === 'resolved') return f
        const verificationEvent: FeedbackEvent = {
          id: createId('event'),
          feedbackId: f.id,
          type: result === 'approved' ? 'verification_approved' : 'verification_rejected',
          actorId: reviewer,
          actorName: displayNameOf(reviewer),
          createdAt: now,
          content: comment.trim() || (result === 'approved' ? '信息已核实' : '信息未通过核实'),
          metadata: { verificationId: record.id, previousStatus: f.status, nextStatus: 'resolved' },
        }
        const resolvedEvent: FeedbackEvent = {
          id: createId('event'),
          feedbackId: f.id,
          type: 'resolved',
          actorId: reviewer,
          actorName: displayNameOf(reviewer),
          createdAt: now,
          content: comment.trim() || '核验完成',
          metadata: { previousStatus: f.status, nextStatus: 'resolved' },
        }
        return {
          ...f,
          status: 'resolved',
          updatedAt: now,
          events: [...f.events, verificationEvent, resolvedEvent],
        }
      })

      const verifications = [...env.verifications]
      verifications[vIndex] = reviewed
      return ok({
        envelope: { ...env, verifications, facilities, feedbacks },
        value: reviewed,
        resultId: id,
      })
    })
  }

  /* ---------- 公告（只读部分） ---------- */

  /** 生效区间为 [startsAt, endsAt)；结束或未发布的公告不生效。 */
  listActiveAnnouncements(at: ISO = this.now()): Result<readonly PublicNotice[]> {
    const list = this.env.announcements
      .filter((a) => isEffective(a, at))
      .map(({ createdBy: _c, endedBy: _e, ...rest }) => rest)
    return ok(list, this.env.revision)
  }

  listAnnouncementsForAdmin(): Result<readonly Announcement[]> {
    const guard = this.requireAdmin()
    if (!guard.ok) return guard
    return ok(this.env.announcements, this.env.revision)
  }

  /**
   * 设施有效状态 = 基础状态 + 生效公告中的设施影响。
   * 只有 targetReview=verified 的 access_restriction 才贡献影响。
   */
  getEffectiveFacilityState(
    id: ID,
    at: ISO = this.now(),
  ): Result<{ status: Operation; impacts: readonly Impact[] }> {
    const facility = this.env.facilities.find((f) => f.id === id)
    if (!facility) return err('NOT_FOUND')
    if (facility.archivedAt) return ok({ status: 'closed', impacts: [] }, this.env.revision)

    const impacts: Impact[] = []
    let status: Operation = facility.operationalStatus

    for (const a of this.env.announcements) {
      if (!isEffective(a, at) || a.targetReview !== 'verified' || a.kind !== 'access_restriction') continue
      for (const effect of a.facilityEffects) {
        if (effect.facilityId !== id) continue
        impacts.push({
          source: 'announcement',
          sourceId: a.id,
          via: 'facility',
          status: effect.status,
          facilityId: id,
          title: a.title,
          reason: a.reason,
          detourInfo: a.detourInfo,
          edgeIds: [],
          nodeIds: [],
        })
        status = worse(status, effect.status)
      }
    }

    return ok({ status, impacts }, this.env.revision)
  }
}

/* ---------- 纯函数 ---------- */

function matchQuery(f: FacilityRecord, q: FacilityQuery): boolean {
  if (q.category && f.category !== q.category) return false
  if (q.status && f.operationalStatus !== q.status) return false
  if (q.keyword) {
    const k = q.keyword.trim().toLowerCase()
    if (!k) return true
    const haystack = `${f.name} ${f.building} ${f.floor} ${f.description}`.toLowerCase()
    if (!haystack.includes(k)) return false
  }
  return true
}

const TRANSITIONS: Record<FeedbackStatus, FeedbackStatus[]> = {
  pending: ['processing'],
  processing: ['resolved'],
  resolved: ['processing'],
}

function isAllowedTransition(from: FeedbackStatus, to: FeedbackStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

function worse(a: Operation, b: Operation): Operation {
  const rank: Record<Operation, number> = { open: 0, maintenance: 1, closed: 2 }
  return rank[b] > rank[a] ? b : a
}

export function isEffective(a: Announcement, at: ISO): boolean {
  if (a.status !== 'active') return false
  const t = Date.parse(at)
  if (Number.isNaN(t)) return false
  return Date.parse(a.startsAt) <= t && t < Date.parse(a.endsAt)
}

function validateQty(n: unknown): boolean {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0
}

function validateFacilityEdit(input: Partial<FacilityEdit>): Err | null {
  if (input.x !== undefined && (typeof input.x !== 'number' || input.x < 0 || input.x > 1120)) {
    return err('INVALID', 'x 坐标需在 0–1120 之间', { field: 'x' })
  }
  if (input.y !== undefined && (typeof input.y !== 'number' || input.y < 0 || input.y > 760)) {
    return err('INVALID', 'y 坐标需在 0–760 之间', { field: 'y' })
  }
  if (input.name !== undefined && input.name.trim().length === 0) {
    return err('INVALID', '设施名称不能为空', { field: 'name' })
  }
  if (input.operationalStatus && input.operationalStatus !== 'open' && !input.statusReason?.trim()) {
    return err('INVALID', '维护或关闭状态必须填写原因', { field: 'statusReason' })
  }
  if (input.accessibility) {
    const a = input.accessibility
    if (a.slopePercent !== null && !validateQty(a.slopePercent)) {
      return err('INVALID', '坡度必须是非负数或留空', { field: 'slopePercent' })
    }
    if (a.clearWidthMeters !== null && !validateQty(a.clearWidthMeters)) {
      return err('INVALID', '净宽必须是非负数或留空', { field: 'clearWidthMeters' })
    }
  }
  return null
}

function validateFeedbackInput(input: Correction): Err | null {
  if (!input.facilityId) return err('INVALID', '请选择设施', { field: 'facilityId' })
  if (!input.title.trim() || input.title.trim().length < 4) {
    return err('INVALID', '标题不少于 4 个字', { field: 'title' })
  }
  if (!input.content.trim() || input.content.trim().length < 10) {
    return err('INVALID', '描述不少于 10 个字', { field: 'content' })
  }
  return null
}

/** F-101 形式的稳定编号：取最大编号 +1，并跳过已归档占用的号。 */
function nextFacilityId(list: readonly FacilityRecord[]): ID {
  let max = 100
  for (const f of list) {
    const m = /^F-(\d+)$/.exec(f.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `F-${max + 1}`
}

export function fromUnknownError(e: unknown): ReturnType<typeof fromUnknown> {
  return fromUnknown(e)
}
