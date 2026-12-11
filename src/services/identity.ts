/**
 * 身份注册表与权限判定。
 *
 * 规则（契约 §2 / §5）：
 *   - 身份由数据层在调用边界获取，客户端输入不得指定作者或权限；
 *   - 历史操作者（legacy-*）只能出现在展示与审计字段，不可登录、不可写入；
 *   - 身份切换属于演示机制，不等同于真实认证。
 */

import type { ActorID, Role, User, UserID } from '../data/contract'

export const USERS: Record<UserID, User> = {
  'user-lin': {
    kind: 'user',
    id: 'user-lin',
    role: 'user',
    displayName: '林知远',
    selectable: true,
  },
  'user-zhou': {
    kind: 'user',
    id: 'user-zhou',
    role: 'user',
    displayName: '周与安',
    selectable: true,
  },
  'admin-wang': {
    kind: 'user',
    id: 'admin-wang',
    role: 'admin',
    displayName: '王砚秋',
    selectable: true,
  },
}

export const USER_IDS = Object.keys(USERS) as UserID[]

/** 历史操作者的展示名。未知身份直接展示去掉命名空间的原文。 */
const LEGACY_DISPLAY: Record<string, string> = {
  'legacy-office': '无障碍环境建设办公室',
  'user-chen': '陈以宁',
  'user-wang': '王奕',
  'legacy:保卫处 · 值班室': '保卫处 · 值班室',
  'legacy:保卫处 · 交通管理': '保卫处 · 交通管理',
  'legacy:后勤保障部': '后勤保障部',
  'legacy:餐饮服务中心': '餐饮服务中心',
  'legacy:图书馆办公室': '图书馆办公室',
}

export function isUserID(value: unknown): value is UserID {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(USERS, value)
}

export function getUser(id: UserID): User {
  return USERS[id]
}

export function roleOf(id: UserID): Role {
  return USERS[id].role
}

export function canAdminister(id: UserID): boolean {
  return USERS[id].role === 'admin'
}

/** 用于 UI 与审计的展示名；找不到时退化为原始 ID。 */
export function displayNameOf(actorId: ActorID | string): string {
  if (isUserID(actorId)) return USERS[actorId].displayName
  return LEGACY_DISPLAY[actorId] ?? actorId.replace(/^legacy:/, '')
}

/** 会话恢复：持久化的 ID 合法才恢复，否则回到默认普通用户。 */
export function resolveSessionUser(raw: unknown): UserID {
  return isUserID(raw) ? raw : 'user-lin'
}
