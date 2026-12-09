/**
 * Result / Code 辅助。所有 Action 的返回值都由这里构造，保证错误码与文案一致。
 */

import type { Code, Err, Ok, Result } from '../data/contract'

export const ERROR_TEXT: Record<Code, string> = {
  INVALID: '输入不合法，请检查后重试',
  NOT_FOUND: '记录不存在或已被移除',
  ARCHIVED: '该设施已归档，不能用于新的反馈',
  FORBIDDEN: '当前身份没有执行该操作的权限',
  TRANSITION: '当前状态不允许该操作',
  CONFLICT: '数据已被其他操作更新，请刷新后重试',
  UNKNOWN_EDGE: '道路不存在，无法计算通行状态',
  STORAGE: '本地存储写入失败，请检查隐私模式或存储空间',
  CORRUPT: '本地数据损坏，已进入只读恢复模式',
  UNAVAILABLE: '数据层尚未就绪，请稍后重试',
}

export function ok<T>(value: T, revision = 0): Ok<T> {
  return { ok: true, value, revision }
}

export function err(
  code: Code,
  message?: string,
  opts: { retryable?: boolean; field?: string } = {},
): Err {
  const out: Err = {
    ok: false,
    code,
    message: message ?? ERROR_TEXT[code],
    retryable: opts.retryable ?? (code === 'STORAGE' || code === 'CONFLICT'),
  }
  if (opts.field) out.field = opts.field
  return out
}

export function isOk<T>(r: Result<T>): r is Ok<T> {
  return r.ok
}

export function isErr<T>(r: Result<T>): r is Err {
  return !r.ok
}

/** 把未知异常收敛成可展示的 Err，避免页面出现「静默失败」。 */
export function fromUnknown(e: unknown, fallback: Code = 'STORAGE'): Err {
  const message = e instanceof Error ? e.message : ''
  return err(fallback, message || undefined)
}
