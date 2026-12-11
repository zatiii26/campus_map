import type { ReactNode } from 'react'
import {
  CATEGORY_MAP,
  FEEDBACK_STATUS_META,
  FEEDBACK_TYPE_META,
  STATUS_META,
  type Category,
  type FacilityStatus,
  type FeedbackStatus,
  type FeedbackType,
} from '../data/types'
import { Icon } from './Icon'

export function CatTag({ category, short }: { category: Category; short?: boolean }) {
  const meta = CATEGORY_MAP[category]
  return (
    <span className="cat" data-cat={category}>
      <Icon name={meta.icon} size={13} strokeWidth={2} />
      {short ? meta.short : meta.label}
    </span>
  )
}

export function StatusBadge({ status }: { status: FacilityStatus }) {
  const meta = STATUS_META[status]
  return (
    <span className={`badge badge--${meta.tone}`}>
      <Icon name={meta.tone === "ok" ? "check" : meta.tone === "warn" ? "clock" : meta.tone === "danger" ? "close" : "refresh"} size={13} />
      {meta.label}
    </span>
  )
}

export function FeedbackStatusBadge({ status }: { status: FeedbackStatus }) {
  const meta = FEEDBACK_STATUS_META[status]
  return (
    <span className={`badge badge--${meta.tone}`}>
      <Icon name={meta.tone === "ok" ? "check" : meta.tone === "warn" ? "clock" : meta.tone === "danger" ? "close" : "refresh"} size={13} />
      {meta.label}
    </span>
  )
}

export function FeedbackTypeBadge({ type }: { type: FeedbackType }) {
  const meta = FEEDBACK_TYPE_META[type]
  return <span className={`badge badge--${meta.tone}`}>{meta.label}</span>
}

export function EmptyState({
  icon = 'search',
  title,
  desc,
  action,
}: {
  icon?: string
  title: string
  desc: string
  action?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty__icon">
        <Icon name={icon} size={22} />
      </div>
      <div className="empty__title">{title}</div>
      <p className="empty__desc">{desc}</p>
      {action}
    </div>
  )
}

export function SkeletonLine({ width = '100%', height = 12 }: { width?: string; height?: number }) {
  return <div className="skeleton" style={{ width, height }} />
}

export function Sparkline({
  values,
  color = 'var(--brand)',
}: {
  values: number[]
  color?: string
}) {
  const max = Math.max(...values)
  const min = Math.min(...values)
  const span = max - min || 1
  const w = 108
  const h = 40
  const step = w / (values.length - 1 || 1)
  const points = values.map((v, i) => [i * step, h - ((v - min) / span) * (h - 8) - 4] as const)
  const line = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const area = `${line} L${w} ${h} L0 ${h} Z`
  const id = `spark-${values.join('-')}`
  return (
    <svg className="stat__spark" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}
