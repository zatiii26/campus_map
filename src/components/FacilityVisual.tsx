import { CATEGORY_MAP, type Category } from '../data/types'
import { Icon } from './Icon'

const PALETTE: Record<Category, { a: string; b: string; line: string; soft: string }> = {
  elevator: { a: '#e8effd', b: '#ffffff', line: '#2f6bed', soft: '#dbe6fd' },
  ramp: { a: '#e3f5ee', b: '#ffffff', line: '#1a8f6a', soft: '#d3efe4' },
  toilet: { a: '#efe9fb', b: '#ffffff', line: '#7c5cd6', soft: '#e5dbfa' },
  entrance: { a: '#fbf0d9', b: '#ffffff', line: '#c2740f', soft: '#f8e6c6' },
  parking: { a: '#e2f4f6', b: '#ffffff', line: '#0e8fa0', soft: '#d0edf1' },
}

interface Props {
  category: Category
  name: string
  meta: string
}

/**
 * 设施示意图：纯 SVG 绘制的“实景占位图”，
 * 不引用任何外部图片，同时保证详情抽屉的视觉完整。
 */
export function FacilityVisual({ category, name, meta }: Props) {
  const c = CATEGORY_MAP[category]
  const p = PALETTE[category]

  return (
    <svg className="fac-visual" viewBox="0 0 400 196" role="img" aria-label={`${name} 示意图`}>
      <defs>
        <linearGradient id={`fv-${category}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={p.a} />
          <stop offset="0.62" stopColor={p.b} />
          <stop offset="1" stopColor={p.b} />
        </linearGradient>
        <pattern id={`fv-grid-${category}`} width="22" height="22" patternUnits="userSpaceOnUse">
          <path d="M22 0H0V22" fill="none" stroke={p.line} strokeOpacity="0.08" />
        </pattern>
      </defs>

      <rect width="400" height="196" fill={`url(#fv-${category})`} />
      <rect width="400" height="196" fill={`url(#fv-grid-${category})`} />

      {/* 平面示意线 */}
      <g stroke={p.line} strokeOpacity="0.22" strokeWidth="1.6" fill="none" strokeLinejoin="round">
        <path d="M0 152h132V96h96v56h172" />
        <path d="M262 196V152" />
        <path d="M132 152v44" />
        <path d="M0 176h400" strokeOpacity="0.12" />
      </g>

      {/* 主图标 */}
      <circle cx="316" cy="104" r="74" fill={p.line} fillOpacity="0.08" />
      <circle cx="316" cy="104" r="52" fill="#ffffff" fillOpacity="0.72" />
      <circle cx="316" cy="104" r="52" fill="none" stroke={p.line} strokeOpacity="0.16" />
      <g transform="translate(284 72)" color={p.line}>
        <Icon name={c.icon} size={64} strokeWidth={1.3} />
      </g>

      {/* 文案 */}
      <g transform="translate(24 26)">
        <rect width="96" height="24" rx="12" fill={p.soft} />
        <text x="12" y="16" fontSize="11.5" fontWeight="650" fill={p.line} fontFamily="inherit">
          {c.label}
        </text>
      </g>
      <text
        x="24"
        y="82"
        fontSize="17"
        fontWeight="650"
        fill="#101a18"
        fontFamily="inherit"
        letterSpacing="-0.2"
      >
        {name.length > 15 ? `${name.slice(0, 15)}…` : name}
      </text>
      <text x="24" y="104" fontSize="11.5" fill="#66756f" fontFamily="inherit">
        {meta}
      </text>
      <text x="24" y="130" fontSize="10" fill={p.line} fillOpacity="0.7" fontFamily="inherit">
        示意图 · 仅用于位置与类型说明
      </text>
    </svg>
  )
}
