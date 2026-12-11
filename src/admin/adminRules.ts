import { edgeNames } from './routeEdgeCatalog.ts'
import type {
  Announcement,
  Category,
  EffectiveAnnouncementState,
  FacilityStatus,
  FeedbackStatus,
} from '../data/types.ts'

export interface ValidationResult {
  ok: boolean
  errors: Record<string, string>
}

export interface FacilityInput {
  id: string
  name: string
  category: Category
  building: string
  floor: string
  x: number
  y: number
  status: FacilityStatus
  statusReason?: string
  expectedReopenAt?: string
}

export function validateFacility(input: FacilityInput): ValidationResult {
  const errors: Record<string, string> = {}
  if (!input.id.trim()) errors.id = '请填写设施编号'
  if (!/^[A-Z]+-\d+$/i.test(input.id.trim())) errors.id = '编号格式应为 F-101'
  if (!input.name.trim()) errors.name = '请填写设施名称'
  if (input.name.trim().length > 24) errors.name = '名称请控制在 24 字以内'
  if (!input.building.trim()) errors.building = '请选择所在建筑'
  if (!input.floor.trim()) errors.floor = '请填写楼层与位置'
  if (!Number.isFinite(input.x) || input.x < 0 || input.x > 1120) {
    errors.x = '横坐标应在 0–1120 之间'
  }
  if (!Number.isFinite(input.y) || input.y < 0 || input.y > 760) {
    errors.y = '纵坐标应在 0–760 之间'
  }
  if (input.status !== 'open' && !input.statusReason?.trim()) {
    errors.statusReason = '维护或关闭状态必须填写原因'
  }
  return { ok: Object.keys(errors).length === 0, errors }
}

export function canTransitionFeedback(
  from: FeedbackStatus | undefined,
  to: FeedbackStatus,
  conclusion = '',
): boolean {
  if (!from) return false
  if (from === to) return false
  if (from === 'pending' && to === 'processing') return true
  if (from === 'processing' && to === 'resolved') return conclusion.trim().length >= 4
  if (from === 'resolved' && to === 'processing') return true
  return false
}

export function validateAnnouncement(input: Announcement): ValidationResult {
  const errors: Record<string, string> = {}
  if (!input.title.trim()) errors.title = '请填写公告标题'
  if (!input.content.trim()) errors.content = '请填写公告说明'
  if (!input.reason.trim()) errors.reason = '请填写关闭或维护原因'
  if (!input.startsAt) errors.startsAt = '请填写生效时间'
  if (!input.endsAt) errors.endsAt = '请填写预计结束时间'
  if (needsReview(input)) errors.targets = '公告目标未核实或包含未知道路，请创建使用目录目标的新公告'
  const effects = [...input.edgeEffects ?? [], ...input.facilityEffects ?? []]
  if (!input.kind || (input.kind === 'notice_only' ? effects.length !== 0 : effects.length === 0)) {
    errors.targets = '普通通知不能设置限制；通行限制至少选择一项明确的影响'
  }
  if (effects.some(e => e.status !== 'closed' && e.status !== 'maintenance')) errors.targets = '未知影响状态'
  if (!Number.isFinite(Date.parse(input.startsAt)) || !Number.isFinite(Date.parse(input.endsAt)) || Date.parse(input.startsAt) >= Date.parse(input.endsAt)) {
    errors.timeRange = '结束时间必须晚于开始时间'
  }
  return { ok: Object.keys(errors).length === 0, errors }
}

export interface AnnouncementConflict {
  conflictingAnnouncementId: string
  sharedTargetId: string
}

export function detectAnnouncementConflict(
  candidate: Pick<
    Announcement,
    'id' | 'affectedFacilityIds' | 'affectedEdgeIds' | 'startsAt' | 'endsAt' | 'status'
  >,
  announcements: Announcement[],
): AnnouncementConflict | null {
  const candidateStart = new Date(candidate.startsAt).getTime()
  const candidateEnd = new Date(candidate.endsAt).getTime()
  const candidateTargets = new Set([
    ...candidate.affectedFacilityIds,
    ...candidate.affectedEdgeIds,
  ])

  for (const current of announcements) {
    if (current.id === candidate.id || current.status === 'ended') continue
    const startsAt = new Date(current.startsAt).getTime()
    const endsAt = new Date(current.endsAt).getTime()
    const overlaps = candidateStart < endsAt && candidateEnd > startsAt
    if (!overlaps) continue
    const sharedTargetId = [...current.affectedFacilityIds, ...current.affectedEdgeIds].find(
      (target) => candidateTargets.has(target),
    )
    if (sharedTargetId) {
      return { conflictingAnnouncementId: current.id, sharedTargetId }
    }
  }
  return null
}

export function effectiveAnnouncementState(
  announcement: Pick<Announcement, 'status' | 'startsAt' | 'endsAt'>,
  now: Date,
): EffectiveAnnouncementState {
  if (announcement.status === 'draft') return 'draft'
  if (announcement.status === 'ended') return 'ended'
  const current = now.getTime()
  if (current < new Date(announcement.startsAt).getTime()) return 'scheduled'
  if (current >= new Date(announcement.endsAt).getTime()) return 'expired'
  return 'active'
}

export function needsReview(a: Announcement) {
  return a.targetReview === 'needs_review' || !a.kind ||
    a.affectedEdgeIds.some(id=>!edgeNames.has(id)) || a.edgeEffects?.some(e=>!edgeNames.has(e.edgeId)) === true
}

export function nextBoundary(announcements: Announcement[], now: number): number | null {
  const future = announcements.filter(a=>a.status==='active')
    .flatMap(a=>[Date.parse(a.startsAt),Date.parse(a.endsAt)]).filter(t=>t>now)
  return future.length ? Math.min(...future) : null
}

export function activeRestrictions(announcements: Announcement[], now: Date) {
  return announcements.filter(a=>!needsReview(a) && a.kind==='access_restriction' &&
    effectiveAnnouncementState(a,now)==='active')
}

export function effectiveRoadStatus(edgeId:string, announcements:Announcement[], now:Date) {
  const effects = activeRestrictions(announcements,now).flatMap(a=>a.edgeEffects ?? []).filter(e=>e.edgeId===edgeId)
  return effects.some(e=>e.status==='closed') ? 'closed' : effects.length ? 'maintenance' : 'open'
}
