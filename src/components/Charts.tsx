import { useId } from 'react'

/* ---------------------------------------------------------------
   手绘 SVG 图表：折线/面积、横向条形、环形。全部无第三方依赖。
   --------------------------------------------------------------- */

export function AreaChart({
  labels,
  series,
  height = 200,
}: {
  labels: string[]
  series: { label: string; color: string; values: number[] }[]
  height?: number
}) {
  const gid = useId().replace(/:/g, '')
  const w = 640
  const h = height
  const padX = 34
  const padY = 18
  const rawMax = Math.max(1, ...series.flatMap((s) => s.values))
  // 取整到便于阅读的刻度（4 的倍数）
  const max = Math.max(4, Math.ceil((rawMax * 1.12) / 4) * 4)
  const innerW = w - padX * 2
  const innerH = h - padY * 2 - 12
  const step = innerW / Math.max(1, labels.length - 1)
  const yOf = (v: number) => padY + innerH - (v / max) * innerH
  const xOf = (i: number) => padX + i * step

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    y: padY + innerH - t * innerH,
    value: Math.round(max * t),
  }))

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="chart" role="img" aria-label="反馈数量趋势折线图">
      {gridLines.map((g) => (
        <g key={g.y}>
          <line x1={padX} x2={w - padX} y1={g.y} y2={g.y} stroke="rgba(16,26,24,0.07)" />
          <text x={padX - 8} y={g.y + 3.5} textAnchor="end" className="chart__tick">
            {g.value}
          </text>
        </g>
      ))}
      {labels.map((label, i) =>
        i % 2 === 0 ? (
          <text key={label} x={xOf(i)} y={h - 4} textAnchor="middle" className="chart__tick">
            {label}
          </text>
        ) : null,
      )}
      {series.map((s) => {
        const line = s.values
          .map((v, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)} ${yOf(v).toFixed(1)}`)
          .join(' ')
        const area = `${line} L${xOf(s.values.length - 1)} ${padY + innerH} L${padX} ${
          padY + innerH
        } Z`
        return (
          <g key={s.label}>
            <defs>
              <linearGradient id={`${gid}-${s.label}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={s.color} stopOpacity="0.24" />
                <stop offset="1" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={area} fill={`url(#${gid}-${s.label})`} />
            <path
              d={line}
              fill="none"
              stroke={s.color}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {s.values.map((v, i) => (
              <circle
                key={i}
                cx={xOf(i)}
                cy={yOf(v)}
                r="3"
                fill="#fff"
                stroke={s.color}
                strokeWidth="2"
              >
                <title>{`${s.label} · ${labels[i]}：${v}`}</title>
              </circle>
            ))}
          </g>
        )
      })}
    </svg>
  )
}

export function BarList({
  items,
  unit = '',
}: {
  items: { label: string; value: number; color?: string }[]
  unit?: string
}) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <ul className="barlist">
      {items.map((item) => (
        <li className="barlist__row" key={item.label}>
          <span className="barlist__label" title={item.label}>
            {item.label}
          </span>
          <span className="barlist__track">
            <span
              className="barlist__fill"
              style={{
                width: `${Math.max(3, (item.value / max) * 100)}%`,
                background: item.color ?? 'var(--brand)',
              }}
            />
          </span>
          <span className="barlist__value t-num">
            {item.value}
            {unit}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function Donut({
  segments,
  total,
  centerLabel,
  centerValue,
  size = 168,
}: {
  segments: { label: string; value: number; color: string }[]
  total?: number
  centerLabel: string
  centerValue: string
  size?: number
}) {
  const sum = total ?? segments.reduce((acc, s) => acc + s.value, 0)
  const r = 54
  const c = 2 * Math.PI * r
  let offset = 0
  return (
    <div className="donut" style={{ width: size }}>
      <svg viewBox="0 0 140 140" role="img" aria-label={`${centerLabel} ${centerValue}`}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="18" />
        {segments.map((s) => {
          const len = sum ? (s.value / sum) * c : 0
          const el = (
            <circle
              key={s.label}
              cx="70"
              cy="70"
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth="18"
              strokeDasharray={`${len} ${c - len}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
              strokeLinecap="butt"
            >
              <title>{`${s.label}：${s.value}`}</title>
            </circle>
          )
          offset += len
          return el
        })}
        <text x="70" y="66" textAnchor="middle" className="donut__value">
          {centerValue}
        </text>
        <text x="70" y="84" textAnchor="middle" className="donut__label">
          {centerLabel}
        </text>
      </svg>
    </div>
  )
}

export function Legend({
  items,
}: {
  items: { label: string; value?: number; color: string }[]
}) {
  return (
    <ul className="legend">
      {items.map((item) => (
        <li key={item.label}>
          <span className="legend__swatch" style={{ background: item.color }} />
          <span className="legend__label">{item.label}</span>
          {item.value !== undefined && <span className="legend__value t-num">{item.value}</span>}
        </li>
      ))}
    </ul>
  )
}
