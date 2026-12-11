import { useMemo, useState } from 'react'
import type { RouteElevationProfile, ElevationProfilePoint } from './elevationProfile'
import { slopeBand } from './terrainData'
import { routeEdgesById } from './campusRoadGraph'

export interface ElevationSeries {
  id: string
  label: string
  profile: RouteElevationProfile
  active?: boolean
}

const W = 720
const H = 236
const PAD = { left: 48, right: 16, top: 24, bottom: 32 }

function buildPath(points: ElevationProfilePoint[], x: (d: number) => number, y: (e: number) => number) {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(point.distance).toFixed(1)} ${y(point.elevation).toFixed(1)}`).join(' ')
}

export function ElevationChart({
  series,
  focusedEdgeId,
  onFocus,
}: {
  series: ElevationSeries[]
  focusedEdgeId?: string | null
  onFocus?: (point: ElevationProfilePoint, edgeId: string) => void
}) {
  const active = series.find((item) => item.active) ?? series[0]
  const [hovered, setHovered] = useState<{ point: ElevationProfilePoint; x: number; y: number } | null>(null)
  const geometry = useMemo(() => {
    const maxDistance = Math.max(1, ...series.map((item) => item.profile.totalMeters))
    const elevations = series.flatMap((item) => item.profile.points.map((point) => point.elevation))
    const minElevation = Math.min(...elevations)
    const maxElevation = Math.max(...elevations)
    const low = Math.floor(minElevation * 2) / 2 - 0.3
    const high = Math.ceil(maxElevation * 2) / 2 + 0.3
    const x = (distance: number) => PAD.left + distance / maxDistance * (W - PAD.left - PAD.right)
    const y = (elevation: number) => PAD.top + (high - elevation) / Math.max(0.4, high - low) * (H - PAD.top - PAD.bottom)
    return { maxDistance, low, high, x, y }
  }, [series])

  if (!active || !active.profile.points.length) {
    return <div className="elevation-chart elevation-chart--empty">当前路线没有可用于高程剖面的数据。</div>
  }

  const activeProfile = active.profile
  const area = `${buildPath(activeProfile.points, geometry.x, geometry.y)} L${geometry.x(activeProfile.totalMeters)} ${H - PAD.bottom} L${PAD.left} ${H - PAD.bottom} Z`
  const keyKinds = new Map<string, ElevationProfilePoint>()
  for (const point of activeProfile.points) {
    if (point.kind !== 'walkway' && !keyKinds.has(point.edgeId)) keyKinds.set(point.edgeId, point)
  }
  const tickCount = 4
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => geometry.low + (geometry.high - geometry.low) * index / tickCount)
  const distanceTicks = Array.from({ length: 5 }, (_, index) => geometry.maxDistance * index / 4)
  const steepest = activeProfile.steepestEdgeId
    ? activeProfile.points.find((point) => point.edgeId === activeProfile.steepestEdgeId)
    : undefined

  function nearestPoint(event: { clientX: number; currentTarget: SVGSVGElement }) {
    const rect = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientX - rect.left) / rect.width * W
    const distance = (ratio - PAD.left) / (W - PAD.left - PAD.right) * geometry.maxDistance
    let best = activeProfile.points[0]
    let bestDelta = Infinity
    for (const point of activeProfile.points) {
      const delta = Math.abs(point.distance - distance)
      if (delta < bestDelta) {
        best = point
        bestDelta = delta
      }
    }
    return best
  }

  return (
    <div className="elevation-chart">
      <div className="elevation-chart__head">
        <div>
          <strong>路线高程剖面 <span>{active.label}</span></strong>
          <p>点击剖面定位地图路段 · 虚线为其他候选路线 · 纵轴为模拟高程</p>
        </div>
        <dl>
          <div><dt>最大坡度</dt><dd>{activeProfile.maxSlopePercent.toFixed(1)}%</dd></div>
          <div><dt>累计爬升</dt><dd>{activeProfile.ascentMeters.toFixed(1)} m</dd></div>
          <div><dt>累计下降</dt><dd>{activeProfile.descentMeters.toFixed(1)} m</dd></div>
          <div><dt>最高点</dt><dd>{activeProfile.highPoint.toFixed(1)} m</dd></div>
        </dl>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="elevation-chart__svg"
        role="img"
        aria-label={`${active.label}高程剖面，总长${activeProfile.totalMeters}米，最大坡度${activeProfile.maxSlopePercent.toFixed(1)}%，累计爬升${activeProfile.ascentMeters.toFixed(1)}米。`}
        onPointerMove={(event) => {
          const point = nearestPoint(event)
          setHovered({ point, x: geometry.x(point.distance), y: geometry.y(point.elevation) })
        }}
        onPointerLeave={() => setHovered(null)}
        onClick={(event) => {
          const point = nearestPoint(event)
          onFocus?.(point, point.edgeId)
        }}
      >
        <defs>
          <linearGradient id="elevation-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0f766e" stopOpacity="0.28" />
            <stop offset="1" stopColor="#0f766e" stopOpacity="0.02" />
          </linearGradient>
          <pattern id="elevation-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#0f766e" strokeOpacity="0.1" strokeWidth="1" />
          </pattern>
        </defs>

        {ticks.map((tick) => (
          <g key={tick}>
            <line className="elevation-grid" x1={PAD.left} x2={W - PAD.right} y1={geometry.y(tick)} y2={geometry.y(tick)} />
            <text className="elevation-axis" x={PAD.left - 9} y={geometry.y(tick) + 3} textAnchor="end">{tick.toFixed(1)}</text>
          </g>
        ))}
        {distanceTicks.map((tick) => (
          <g key={tick}>
            <line className="elevation-tick" x1={geometry.x(tick)} x2={geometry.x(tick)} y1={PAD.top} y2={H - PAD.bottom} />
            <text className="elevation-axis" x={geometry.x(tick)} y={H - PAD.bottom + 18} textAnchor="middle">
              {tick === 0 ? '起点' : `${Math.round(tick)} m`}
            </text>
          </g>
        ))}

        {series.filter((item) => !item.active).map((item) => (
          <path
            key={item.id}
            d={buildPath(item.profile.points, geometry.x, geometry.y)}
            fill="none"
            stroke="#8a9891"
            strokeWidth="1.4"
            strokeDasharray="4 4"
            opacity="0.55"
          />
        ))}

        <path d={area} fill="url(#elevation-fill)" />
        <path d={area} fill="url(#elevation-hatch)" opacity="0.55" />
        {activeProfile.points.slice(1).map((point, index) => {
          const start = activeProfile.points[index]
          const focused = point.edgeId === focusedEdgeId || start.edgeId === focusedEdgeId
          return (
            <line
              key={index}
              x1={geometry.x(start.distance)} y1={geometry.y(start.elevation)}
              x2={geometry.x(point.distance)} y2={geometry.y(point.elevation)}
              stroke={slopeBand(point.slopePercent).color}
              strokeWidth={focused ? 4.6 : 2.8}
              strokeLinecap="round"
            />
          )
        })}

        {steepest && (
          <g transform={`translate(${geometry.x(steepest.distance)} ${geometry.y(steepest.elevation)})`} className="elevation-steepest">
            <circle r="5.5" />
            <text x="9" y="-7">最陡 {steepest.slopePercent.toFixed(1)}%</text>
          </g>
        )}

        {[...keyKinds.values()].map((point) => {
          const label = routeEdgesById.get(point.edgeId)?.name ?? (point.kind === 'stairs' ? '台阶' : '升降梯')
          return (
            <g key={point.edgeId} className="elevation-key" data-kind={point.kind}
              transform={`translate(${geometry.x(point.distance)} ${geometry.y(point.elevation)})`}>
              <circle r="7" />
              <text y="3.2" textAnchor="middle">{point.kind === 'stairs' ? '阶' : '梯'}</text>
              <title>{label}</title>
            </g>
          )
        })}

        {hovered && (
          <g className="elevation-hover" transform={`translate(${hovered.x} ${hovered.y})`}>
            <line x1="0" y1={-hovered.y + PAD.top} x2="0" y2={H - PAD.bottom - hovered.y} />
            <circle r="4.5" />
            <g transform="translate(-64 -42)">
              <rect width="128" height="34" rx="7" />
              <text x="9" y="14">{Math.round(hovered.point.distance)} m · {hovered.point.elevation.toFixed(1)} m</text>
              <text x="9" y="27" className="elevation-hover__sub">
                {routeEdgesById.get(hovered.point.edgeId)?.name ?? ''}
              </text>
            </g>
          </g>
        )}
      </svg>
      <div className="elevation-chart__legend">
        <span><i style={{ background: '#2f9b84' }} />平缓</span>
        <span><i style={{ background: '#78a84b' }} />缓坡</span>
        <span><i style={{ background: '#d2a02c' }} />中坡</span>
        <span><i style={{ background: '#d9772e' }} />陡坡</span>
        <span><i style={{ background: '#b84a45' }} />较陡</span>
        <span className="elevation-chart__hint">点击图表，地图高亮对应路段</span>
      </div>
    </div>
  )
}
