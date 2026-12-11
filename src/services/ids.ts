/**
 * ID 生成。
 *
 * 规则（契约 §2）：
 *   - 反馈/事件/核验/公告等新实体使用「前缀 + 唯一串」，创建时再次查重；
 *   - 不使用「记录条数」或「单毫秒时间」做主键；
 *   - 设施沿用 F-101 这类稳定编号，不受本文件影响。
 */

import type { ID } from '../data/contract'

export type EntityKind = 'feedback' | 'event' | 'verification' | 'announcement' | 'command'

const PREFIX: Record<EntityKind, string> = {
  feedback: 'FB',
  event: 'EV',
  verification: 'VF',
  announcement: 'AN',
  command: 'CMD',
}

function randomPart(): string {
  const c = globalThis.crypto
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()
  }
  return Math.random().toString(36).slice(2, 8).toUpperCase()
}

/** 生成一个尚未出现在 existing 中的 ID。 */
export function createId(kind: EntityKind, existing: Iterable<string> = []): ID {
  const taken = new Set(existing)
  const year = new Date().getFullYear()
  for (let i = 0; i < 8; i += 1) {
    const candidate =
      kind === 'feedback' || kind === 'announcement'
        ? `${PREFIX[kind]}-${year}-${randomPart()}`
        : `${PREFIX[kind]}-${randomPart()}`
    if (!taken.has(candidate)) return candidate
  }
  // 理论上不会走到这里；仍返回带随机段的唯一串，避免抛错中断业务
  return `${PREFIX[kind]}-${year}-${randomPart()}${randomPart()}`
}

/** 命令唯一标识：一次业务操作一个，失败重试沿用同一个。 */
export function requestId(): ID {
  return createId('command')
}

/** 创建时查重：重复即视为冲突，不静默覆盖。 */
export function isUnique(id: ID, existing: Iterable<string>): boolean {
  for (const x of existing) if (x === id) return false
  return true
}
