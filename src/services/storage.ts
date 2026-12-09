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
  legacyTimeToIso,
  toFacilityRecord,
  toFeedbackRecord,
  type LegacyFacility,
  type LegacyFeedback,
} from '../data/legacy'
import { err, ok } from './result'

export const SCHEMA_VERSION = 3 as const
export const STORAGE_KEY = 'campus-access-map:unified:v3'
export const LEGACY_KEYS = ['campus-access-map:v2', 'campus-access-map:v1'] as const
export const SEED_VERSION = '2026-12-09.seed1'

/* ---------- 信封 ---------- */

export interface SessionState {
  userId: UserID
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

export interface MigrationReceipt {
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
    const probe = '__campus_probe__'
    window.localStorage.setItem(probe, '1')
    window.localStorage.removeItem(probe)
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

export function load(backend: StorageBackend, now: ISO = new Date().toISOString()): LoadOutcome {
  const raw = backend.getItem(STORAGE_KEY)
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
    if (!isEnvelope(parsed)) {
      return { status: 'corrupt', raw, reason: '信封结构不完整' }
    }
    return { status: 'ok', envelope: parsed }
  }

  const migrated = migrateLegacy(backend, now)
  if (migrated) return { status: 'migrated', envelope: migrated.envelope, receipt: migrated.receipt }
  return { status: 'empty' }
}

function isEnvelope(value: unknown): value is Envelope {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  if (v.schemaVersion !== SCHEMA_VERSION) return false
  if (typeof v.revision !== 'number') return false
  return (
    Array.isArray(v.facilities) &&
    Array.isArray(v.feedbacks) &&
    Array.isArray(v.verifications) &&
    Array.isArray(v.announcements) &&
    Array.isArray(v.receipts) &&
    Array.isArray(v.migrations)
  )
}

/* ---------- 写入 ---------- */

/**
 * 单次 setItem。任何异常都返回 STORAGE，且不修改内存中的旧状态。
 * 调用方必须用返回值判定是否提示成功。
 */
export function save(backend: StorageBackend, envelope: Envelope): Result<Envelope> {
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
  now: ISO,
): { envelope: Envelope; receipt: MigrationReceipt } | null {
  for (const key of LEGACY_KEYS) {
    const raw = backend.getItem(key)
    if (raw === null) continue
    const source = key.endsWith('v2') ? 'v2' : 'v1'
    try {
      const parsed = JSON.parse(raw) as LegacyPayload
      const envelope = convertLegacyPayload(parsed, now)
      const receipt: MigrationReceipt = {
        source,
        at: now,
        counts: {
          facilities: envelope.facilities.length,
          feedbacks: envelope.feedbacks.length,
          verifications: envelope.verifications.length,
          announcements: envelope.announcements.length,
        },
        status: 'applied',
        notes: [`来源键 ${key}`],
      }
      envelope.migrations.push(receipt)
      return { envelope, receipt }
    } catch (e) {
      // 该来源损坏：记录后继续尝试下一个旧键，不覆盖、不删除
      continue
    }
  }
  return null
}

export function convertLegacyPayload(payload: LegacyPayload, now: ISO): Envelope {
  const env = emptyEnvelope(now)
  const facilities = (payload.facilities ?? []).map((f) => toFacilityRecord(f, now))
  const feedbacks = (payload.feedbacks ?? []).map((f) =>
    toFeedbackRecord(f, { facilities, now }),
  )
  const announcements = (payload.announcements ?? []).map((a) =>
    toAnnouncementRecord(a, now),
  )
  return {
    ...env,
    facilities,
    feedbacks,
    announcements,
    session: {
      userId: 'user-lin',
      textScale: payload.textScale ?? 'md',
      highContrast: payload.highContrast ?? false,
    },
  }
}

/**
 * 旧公告迁移：目标不可核实时整条 needs_review 且不产生任何通行限制（契约 §4）。
 * v1/v2 的 affectedEdgeIds 只表达关联，不能据此封路。
 */
function toAnnouncementRecord(raw: Record<string, unknown>, now: ISO): Announcement {
  const edgeIds = Array.isArray(raw.affectedEdgeIds) ? (raw.affectedEdgeIds as string[]) : []
  const facilityIds = Array.isArray(raw.affectedFacilityIds)
    ? (raw.affectedFacilityIds as string[])
    : []
  const statusRaw = String(raw.status ?? 'draft')
  const status = statusRaw === 'active' || statusRaw === 'ended' ? statusRaw : 'draft'
  return {
    id: String(raw.id ?? `AN-legacy-${Math.random().toString(36).slice(2, 8)}`),
    kind: 'notice_only',
    facilityEffects: [],
    edgeEffects: [],
    title: String(raw.title ?? '历史公告'),
    content: String(raw.content ?? ''),
    affectedFacilityIds: facilityIds,
    reason: String(raw.reason ?? '历史数据未记录原因'),
    detourInfo: String(raw.detourInfo ?? ''),
    startsAt: legacyTimeToIso(String(raw.startsAt ?? '')) ?? now,
    endsAt: legacyTimeToIso(String(raw.endsAt ?? '')) ?? now,
    status,
    // 有未核对的道路目标即整条待核，贡献 0 个影响
    targetReview: edgeIds.length > 0 ? 'needs_review' : 'verified',
    createdAt: legacyTimeToIso(String(raw.createdAt ?? '')) ?? now,
    updatedAt: legacyTimeToIso(String(raw.updatedAt ?? '')) ?? now,
    createdBy: 'legacy-office',
    endedAt: status === 'ended' ? (legacyTimeToIso(String(raw.endedAt ?? '')) ?? null) : null,
    endedBy: status === 'ended' ? 'legacy-office' : null,
  }
}
