/**
 * 持久化层（唯一入口）。
 *
 * 契约 §6 的核心约束：
 *   1. 单一新键 `campus-access-map:unified:v3`；旧键 v1 / v2 只读，迁移后不删除；
 *   2. 一次业务提交 = 算完整下一状态 + 校验 + 单次 setItem，成功后才对外发布；
 *   3. 写入失败（配额/隐私模式/序列化）保留旧状态，返回可重试的 STORAGE；
 *   4. 解析失败或版本未知时保留原串，进入只读恢复模式，绝不用种子覆盖；
 *   5. 同 requestId 重试回放原结果，内容不同则 CONFLICT；
 *   6. 跨标签写入互斥（Web Locks），锁内重读 revision。
 *
 * 本文件不依赖 React，也不依赖浏览器全局即可单测（见 createMemoryBackend）。
 */

import type {
  Announcement,
  FacilityRecord,
  Feedback,
  ISO,
  Result,
  TextScale,
  UserID,
  VerificationRecord,
} from '../data/contract'
import {
  legacyTimeToIso, legacyActorId,
  toFacilityRecord,
  toFeedbackRecord,
  type LegacyFacility,
  type LegacyFeedback,
} from '../data/legacy'
import { err, ok } from './result'

import { isUserID, resolveSessionUser, roleOf } from './identity'
export const SCHEMA_VERSION = 3 as const
export const STORAGE_KEY = 'campus-access-map:unified:v3'
export const LEGACY_KEYS = ['campus-access-map:v2', 'campus-access-map:v1'] as const
export const SEED_VERSION = '2026-12-09.seed1'

/* ---------- 信封 ---------- */

export interface SessionState {
  userId: UserID
  lastUser?: Exclude<UserID,'admin-wang'>
  textScale: TextScale
  highContrast: boolean
}

/** 命令回执：同 requestId 重试时用于回放结果或判定冲突。 */
export interface CommandReceipt {
  requestId: string
  actorId: string
  fingerprint: string
  resultId: string | null
  /** 回放用：成功返回值（JSON 可序列化的纯数据） */
  result?: unknown
  at: ISO
}

type AuditKind = 'actors'|'facilities'|'feedbacks'|'events'|'verifications'|'announcements'
type AuditCount = {source:number; applied:number; duplicate:number; conflict:number; pending:number}
export interface MigrationReceipt {
  audit?: Record<AuditKind,AuditCount>
  source: 'v1' | 'v2' | 'seed' | 'import'
  at: ISO
  counts: {
    facilities: number
    feedbacks: number
    verifications: number
    announcements: number
  }
  status: 'applied' | 'skipped' | 'failed'
  notes: string[]
}

export interface Envelope {
  schemaVersion: typeof SCHEMA_VERSION
  revision: number
  seedVersion: string
  session: SessionState
  facilities: FacilityRecord[]
  feedbacks: Feedback[]
  verifications: VerificationRecord[]
  announcements: Announcement[]
  receipts: CommandReceipt[]
  migrations: MigrationReceipt[]
  evidence?: {key:string; fingerprint:string; raw:string}[]
}

export function emptyEnvelope(now: ISO, userId: UserID = 'user-lin'): Envelope {
  return {
    schemaVersion: SCHEMA_VERSION,
    revision: 0,
    seedVersion: SEED_VERSION,
    session: { userId, textScale: 'md', highContrast: false },
    facilities: [],
    feedbacks: [],
    verifications: [],
    announcements: [],
    receipts: [],
    migrations: [],
  }
}

/** 每次成功提交 revision + 1；用于 CONFLICT 判定与快照固定。 */
export function nextRevision(env: Envelope): Envelope {
  return { ...env, revision: env.revision + 1 }
}

/* ---------- 后端 ---------- */

export interface StorageBackend {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** 内存后端：用于单测与失败注入（fill / failNext）。 */
export interface MemoryBackend extends StorageBackend {
  dump(): Record<string, string>
  failNextWrite(error: unknown): void
}

export function createMemoryBackend(initial: Record<string, string> = {}): MemoryBackend {
  const data = { ...initial }
  let pendingFailure: unknown = null
  return {
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      if (pendingFailure) {
        const e = pendingFailure
        pendingFailure = null
        throw e
      }
      data[key] = value
    },
    removeItem: (key) => {
      delete data[key]
    },
    dump: () => ({ ...data }),
    failNextWrite: (error) => {
      pendingFailure = error
    },
  }
}

/** 浏览器后端：隐私模式下 localStorage 可能不可用，返回 null 由调用方进入只读模式。 */
export function browserBackend(): StorageBackend | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null
  }
}

/* ---------- 读取 ---------- */

export type LoadOutcome =
  | { status: 'empty' }
  | { status: 'ok'; envelope: Envelope }
  | { status: 'migrated'; envelope: Envelope; receipt: MigrationReceipt }
  | { status: 'corrupt'; raw: string; reason: string }
  | { status: 'future'; raw: string; version: number }

export function load(backend: StorageBackend, now: ISO = new Date().toISOString(), known?: ReadonlySet<string>): LoadOutcome {
  let raw: string | null
  try { raw = backend.getItem(STORAGE_KEY) } catch { return {status:'corrupt', raw:'',reason:'无法读取存储'} }
  if (raw !== null) {
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return { status: 'corrupt', raw, reason: 'JSON 解析失败' }
    }
    const version = (parsed as { schemaVersion?: unknown })?.schemaVersion
    if (typeof version === 'number' && version > SCHEMA_VERSION) {
      return { status: 'future', raw, version }
    }
    if (isEnvelope(parsed) && known) {
      for (const a of parsed.announcements) {
        if (a.edgeEffects.some(e=>!known.has(e.edgeId)) || a.affectedFacilityIds.some(id=>!parsed.facilities.some(f=>f.id===id))) a.targetReview='needs_review'
      }
    }
    if (!isEnvelope(parsed)) {
      return { status: 'corrupt', raw, reason: '信封结构不完整' }
    }
    return { status: 'ok', envelope: parsed }
  }

  try {
    const migrated = migrateLegacy(backend, now, known)
    if (migrated) return { status: 'migrated', ...migrated }
    return { status: 'empty' }
  } catch {
    return {status:'corrupt', raw:'', reason:'旧数据异常，原键保留'}
  }
}

function isEnvelope(value: unknown): value is Envelope {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  if (v.schemaVersion !== SCHEMA_VERSION) return false
  const env = value as Envelope
  const unique = (rows: {id:string}[]) => Array.isArray(rows) && rows.every(r=>typeof r?.id==='string' && !!r.id)
    && new Set(rows.map(r=>r.id)).size===rows.length
  try {
    if (!Number.isSafeInteger(env.revision) || env.revision < 0 || !isUserID(env.session.userId) ||
      ('role' in env.session && env.session.role!==roleOf(env.session.userId)) ||
      (env.session.lastUser !== undefined && !['user-lin','user-zhou'].includes(env.session.lastUser)) ||
      !Array.isArray(env.receipts) || !Array.isArray(env.migrations) ||
      !unique(env.facilities) || !unique(env.feedbacks) || !unique(env.verifications) || !unique(env.announcements)) return false
    const ids = new Set(env.facilities.map(f=>f.id))
    return env.facilities.every(f=>Array.isArray(f.features) && typeof f.name==='string' && typeof f.building==='string' && typeof f.floor==='string' &&
      Number.isFinite(f.x) && Number.isFinite(f.y) && ['open','closed','maintenance'].includes(f.operationalStatus)
      && ['ramp','elevator','parking','entrance','toilet'].includes(f.category)) &&
      env.feedbacks.every(f=>typeof f.authorId==='string' && typeof f.title==='string' && typeof f.content==='string' && Array.isArray(f.events) && f.events.every(e=>e.feedbackId===f.id) &&
        ['pending','processing','resolved'].includes(f.status) && ['damage','blocked','info','suggestion'].includes(f.type)) &&
      env.verifications.every(v=>ids.has(v.facilityId) && Array.isArray(v.history) &&
        (v.feedbackId===null || env.feedbacks.some(f=>f.id===v.feedbackId && f.facilityId===v.facilityId))) &&
      env.announcements.every(a=>Array.isArray(a.edgeEffects) && Array.isArray(a.affectedFacilityIds) &&
        Array.isArray(a.facilityEffects) && a.facilityEffects.every(e=>ids.has(e.facilityId)) &&
        [...a.edgeEffects,...a.facilityEffects].every(e=>['maintenance','closed'].includes(e.status)) &&
        ['draft','active','ended'].includes(a.status) && typeof a.title==='string' &&
        (a.kind==='access_restriction' || (a.kind==='notice_only' && !a.edgeEffects.length && !a.facilityEffects.length)))
  } catch { return false }
}

/* ---------- 写入 ---------- */

/**
 * 单次 setItem。任何异常都返回 STORAGE，且不修改内存中的旧状态。
 * 调用方必须用返回值判定是否提示成功。
 */
export function save(backend: StorageBackend, envelope: Envelope): Result<Envelope> {
  if (!isEnvelope(envelope)) return err('CORRUPT','数据引用校验失败，未写入')
  let payload: string
  try {
    payload = JSON.stringify(envelope)
  } catch {
    return err('STORAGE', '数据序列化失败，已保留原数据')
  }
  try {
    backend.setItem(STORAGE_KEY, payload)
  } catch (e) {
    const name = e instanceof Error ? e.name : ''
    const hint =
      name === 'QuotaExceededError'
        ? '本地存储空间不足'
        : name === 'SecurityError'
          ? '浏览器禁止了本地存储（可能处于隐私模式）'
          : '本地存储写入失败'
    return err('STORAGE', `${hint}，请清理后重试`, { retryable: true })
  }
  return ok(envelope, envelope.revision)
}

/* ---------- 跨标签互斥 ---------- */

let localChain: Promise<unknown> = Promise.resolve()

const LOCK_NAME = 'campus-access-map:write'

/**
 * 串行化写入：优先 Web Locks（跨标签），不可用时退化为同标签内队列。
 * 退化模式不保证跨标签安全，因此调用方应在 UI 上避免多标签同时写入。
 */
export async function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = (globalThis as { navigator?: { locks?: LockManager } }).navigator?.locks
  if (locks && typeof locks.request === 'function') {
    return locks.request(LOCK_NAME, fn)
  }
  const run = localChain.then(fn, fn)
  localChain = run.catch(() => undefined)
  return run
}

/* ---------- 命令回执 ---------- */

/** 稳定指纹：同一次操作的输入应得到相同字符串。 */
export function fingerprint(input: unknown): string {
  const text = stableStringify(input)
  let hash = 5381
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
  }
  return `${(hash >>> 0).toString(36)}:${text.length}`
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`
}

export function findReceipt(
  env: Envelope,
  requestId: string,
  actorId: string,
): CommandReceipt | undefined {
  return env.receipts.find((r) => r.requestId === requestId && r.actorId === actorId)
}

export function appendReceipt(env: Envelope, receipt: CommandReceipt): Envelope {
  // 只保留最近 200 条，避免信封无限增长
  const receipts = [...env.receipts, receipt].slice(-200)
  return { ...env, receipts }
}

/* ---------- 迁移（v1 / v2 → v3） ---------- */

interface LegacyPayload {
  facilities?: LegacyFacility[]
  feedbacks?: LegacyFeedback[]
  announcements?: Array<Record<string, unknown>>
  textScale?: TextScale
  highContrast?: boolean
  demoUserId?: string
  role?: string
}

export function migrateLegacy(
  backend: StorageBackend,
  now: ISO, known?: ReadonlySet<string>,
): { envelope: Envelope; receipt: MigrationReceipt } | null {
  let merged: Envelope | undefined
  const seen = new Map<string,string>()
  for (const key of LEGACY_KEYS) {
    const raw = backend.getItem(key)
    if (raw === null) continue
    const payload = JSON.parse(raw) as LegacyPayload
    if (!Array.isArray(payload.facilities) || !Array.isArray(payload.feedbacks)) throw Error('旧数据缺少集合')
    if (new Set(payload.feedbacks.map(f=>f.id)).size !== payload.feedbacks.length ||
      new Set(payload.facilities.map(f=>f.id)).size !== payload.facilities.length) throw Error('单来源主键重复，需核对')
    const part = convertLegacyPayload(payload, now, known)
    const notes = [key, fingerprint(raw)]
    const empty = () => ({source:0,applied:0,duplicate:0,conflict:0,pending:0})
    const audit = {actors:empty(),facilities:empty(),feedbacks:empty(),events:empty(),verifications:empty(),announcements:empty()}
    function count(kind:AuditKind,id:string,value:unknown,pending=false) {
      const stat=audit[kind]
      stat.source++
      const name=kind+'/'+id
      if (pending) { stat.pending++; return }
      const text=stableStringify(value)
      if (!seen.has(name)) {seen.set(name,text);stat.applied++}
      else if (seen.get(name)===text) stat.duplicate++
      else stat.conflict++
    }
    const actors = new Set<string>()
    for (const f of part.feedbacks) {
      actors.add(f.authorId)
      const prior=merged?.feedbacks.find(other=>other.id===f.id)
      const conflict=prior && stableStringify(prior)!==stableStringify(f)
      for (const e of f.events) {
        actors.add(e.actorId)
        count('events',e.id,e,conflict)
      }
    }
    for (const f of part.facilities) count('facilities',f.id,f)
    for (const f of part.feedbacks) count('feedbacks',f.id,f,f.authorId.startsWith('legacy:conflict-'))
    for (const a of part.announcements) {
      actors.add(a.createdBy)
      count('announcements',a.id,a,a.targetReview==='needs_review')
    }
    for (const f of payload.facilities) for (const v of f.verificationHistory ?? []) {
      const actor=legacyActorId(v.actorId ?? v.reviewerId ?? v.reviewerName)
      actors.add(actor)
      const item=part.verifications.find(r=>r.id===v.id || (!!v.feedbackId && r.feedbackId===v.feedbackId))
      count('verifications',v.id ?? fingerprint(v),v,!item)
    }
    for (const id of actors) count('actors',id,id,id.startsWith('legacy:'))
    for (const [kind,stat] of Object.entries(audit)) {
      if (stat.pending || stat.conflict) notes.push(kind+' 待核 '+stat.pending+' 冲突 '+stat.conflict)
    }
    if (!merged) merged = {...emptyEnvelope(now),session:part.session,evidence:[]}
    merged.evidence?.push({key, fingerprint:fingerprint(raw),raw})
    function combine<T extends {id:string}>(target:T[], rows:T[], name:string) {
      for (const row of rows) {
        const other = target.find(t=>t.id===row.id)
        if (!other) target.push(row)
        else notes.push(name + '/' + row.id + (stableStringify(other)===stableStringify(row) ? ' 重复' : ' 冲突，保留来源原文待核'))
      }
    }
    combine(merged.facilities,part.facilities,'设施')
    combine(merged.feedbacks,part.feedbacks,'反馈')
    combine(merged.announcements,part.announcements,'公告')
    combine(merged.verifications,part.verifications.filter(v=>{
      if (!v.feedbackId || merged?.feedbacks.find(f=>f.id===v.feedbackId)===part.feedbacks.find(f=>f.id===v.feedbackId)) return true
      notes.push(v.id+' 关联反馈同号，核验待核')
      return false
    }),'核验')
    merged.migrations.push({
      source:key.endsWith('v2')?'v2':'v1', at:now, status:'applied', notes, audit,
      counts:{facilities:part.facilities.length,feedbacks:part.feedbacks.length,
        verifications:part.verifications.length,announcements:part.announcements.length},
    })
  }
  if (!merged) return null
  if (!isEnvelope(merged)) throw Error('迁移外键异常')
  return {envelope:merged,receipt:merged.migrations[0]}
}

export function convertLegacyPayload(payload: LegacyPayload, now: ISO, known?: ReadonlySet<string>): Envelope {
  const env = emptyEnvelope(now)
  const facilities = (payload.facilities ?? []).map((f) => toFacilityRecord(f, now))
  const feedbacks = (payload.feedbacks ?? []).map(f=>{
    const entry = toFeedbackRecord(f,{facilities,now})
    const byName = legacyActorId(f.author)
    if (f.authorId && isUserID(byName) && entry.authorId !== byName)
      entry.authorId = `legacy:conflict-${f.id}`
    return entry
  })
  const verifications: VerificationRecord[] = []
  for (const facility of payload.facilities ?? []) {
    for (const v of facility.verificationHistory ?? []) {
      const link = feedbacks.find(f=>f.id===v.feedbackId && f.facilityId===facility.id)
      const request = v.type==='user_correction'
      const decision = request ? null : v.decision ?? v.status
      const at = legacyTimeToIso(v.createdAt)
      if (!at || (!request && !['confirmed','rejected'].includes(decision ?? ''))) continue
      const actorId = legacyActorId(v.actorId ?? v.reviewerId ?? v.reviewerName)
      const content = v.summary ?? v.content ?? ''
      const result: VerificationRecord['result'] = decision==='confirmed'?'approved':decision==='rejected'?'rejected':null
      const id = v.id || 'VF-'+fingerprint(v)
      const earlier = link && verifications.find(x=>x.feedbackId===link.id)
      const record: VerificationRecord = earlier || {
        id, facilityId:facility.id, feedbackId:link?.id ?? null,
        submittedBy:null,submittedAt:null,statement:content,status:'pending',
        reviewedBy:null,reviewedAt:null,result:null,reviewComment:null,history:[],
      }
      if (request) Object.assign(record,{submittedBy:actorId,submittedAt:at,statement:content})
      else Object.assign(record,{reviewedBy:actorId,reviewedAt:at,result,reviewComment:content,status:'reviewed'})
      record.history = [...record.history,{id:'VS-'+id,type:result ?? 'submitted',actorId,at,content} as const].sort((a,b)=>a.at.localeCompare(b.at))
      if (!earlier) verifications.push(record)
    }
  }
  const announcements = (payload.announcements ?? []).map((a) =>
    toAnnouncementRecord(a, now, known, facilities),
  )
  return {
    ...env,
    facilities,
    feedbacks,
    announcements, verifications,
    session: {
      userId: resolveSessionUser(legacyActorId(payload.demoUserId)),
      textScale: payload.textScale ?? 'md',
      highContrast: payload.highContrast ?? false,
    },
  }
}

/**
 * 旧公告迁移：目标不可核实时整条 needs_review 且不产生任何通行限制（契约 §4）。
 * v1/v2 的 affectedEdgeIds 只表达关联，不能据此封路。
 */
function toAnnouncementRecord(raw: Record<string, unknown>, now: ISO, known: ReadonlySet<string> | undefined, facilities: FacilityRecord[]): Announcement {
  const edgeIds = Array.isArray(raw.affectedEdgeIds) ? (raw.affectedEdgeIds as string[]) : []
  const facilityIds = Array.isArray(raw.affectedFacilityIds)
    ? (raw.affectedFacilityIds as string[])
    : []
  const edgeEffects = (Array.isArray(raw.edgeEffects) ? raw.edgeEffects : []) as Announcement['edgeEffects']
  const facilityEffects = (Array.isArray(raw.facilityEffects) ? raw.facilityEffects : []) as Announcement['facilityEffects']
  const explicit = raw.kind === 'access_restriction' && raw.targetReview === 'verified' &&
    !edgeIds.length && (edgeEffects.length + facilityEffects.length > 0) &&
    edgeEffects.every(e => known?.has(e.edgeId)) &&
    [...edgeEffects,...facilityEffects].every(e => ['closed','maintenance'].includes(e.status)) &&
    [...facilityIds,...facilityEffects.map(e=>e.facilityId)].every(id=>facilities.some(f=>f.id===id))
  const effects: import('../data/contract').NoticeEffects = explicit
    ? {kind:'access_restriction', edgeEffects,facilityEffects}
    : {kind:'notice_only', edgeEffects:[],facilityEffects:[]}
  const statusRaw = String(raw.status ?? 'draft')
  const status = statusRaw === 'active' || statusRaw === 'ended' ? statusRaw : 'draft'
  return {
    id: String(raw.id ?? `AN-legacy-${fingerprint(raw)}`),
    ...effects,
    title: String(raw.title ?? '历史公告'),
    content: String(raw.content ?? ''),
    affectedFacilityIds: facilityIds,
    reason: String(raw.reason ?? '历史数据未记录原因'),
    detourInfo: String(raw.detourInfo ?? ''),
    startsAt: legacyTimeToIso(String(raw.startsAt ?? '')) ?? now,
    endsAt: legacyTimeToIso(String(raw.endsAt ?? '')) ?? now,
    status,
    // 有未核对的道路目标即整条待核，贡献 0 个影响
    targetReview: !explicit && (edgeIds.length > 0 || raw.kind === 'access_restriction' || raw.targetReview === 'needs_review' || facilityIds.some(id=>!facilities.some(f=>f.id===id))) ? 'needs_review' : 'verified',
    createdAt: legacyTimeToIso(String(raw.createdAt ?? '')) ?? now,
    updatedAt: legacyTimeToIso(String(raw.updatedAt ?? '')) ?? now,
    createdBy: legacyActorId(String(raw.createdBy ?? 'admin-office')),
    endedAt: status === 'ended' ? (legacyTimeToIso(String(raw.endedAt ?? '')) ?? null) : null,
    endedBy: status === 'ended' && raw.endedBy ? legacyActorId(String(raw.endedBy)) : null,
  }
}
