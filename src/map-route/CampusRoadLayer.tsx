import { memo } from 'react'
import { slopeBand } from './terrainData'
import {
  campusRoadSurfaces, groundCoordinates, pointsAttribute, roadCenterlinePath, roadRibbon, type Projection, type RoutePoint,
} from './roadGeometry'
import type { ReachabilityAnalysis } from './reachability'
import './mapVisual.css'

export type MapAnalysisMode = 'facilities' | 'route' | 'slope' | 'access'

interface Props {
  project?: Projection
  mode?: MapAnalysisMode
  reachability?: ReachabilityAnalysis
  focusedEdgeId?: string | null
  slopeLimit?: number | null
}

function midpoint(points: readonly RoutePoint[]) {
  const total = points.slice(1).reduce((sum, point, index) =>
    sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0)
  let remaining = total / 2
  for (let index = 1; index < points.length; index++) {
    const start = points[index - 1]
    const end = points[index]
    const span = Math.hypot(end.x - start.x, end.y - start.y)
    if (span >= remaining) {
      const ratio = span ? remaining / span : 0
      return {
        x: start.x + (end.x - start.x) * ratio,
        y: start.y + (end.y - start.y) * ratio,
        elevation: start.elevation + (end.elevation - start.elevation) * ratio,
        angle: Math.atan2(end.y - start.y, end.x - start.x),
        uphill: end.elevation > start.elevation,
      }
    }
    remaining -= span
  }
  const last = points[points.length - 1]
  return { ...last, angle: 0, uphill: true }
}

export const CampusRoadLayer = memo(function CampusRoadLayer({
  project = groundCoordinates,
  mode = 'facilities',
  reachability,
  focusedEdgeId,
  slopeLimit = null,
}: Props) {
  // 普通浏览把中心广场表达为完整铺装面；内部算法连接仍保留给路线与分析专题。
  const displayedSurfaces = mode === 'facilities'
    ? campusRoadSurfaces.filter(({ id }) => id === 'plaza-ramp' || !id.startsWith('plaza-'))
    : campusRoadSurfaces
  return (
    <g className="campus-road-layer" data-mode={mode} aria-hidden="true" pointerEvents="none">
      {displayedSurfaces.map(({ id, points, width }) => (
        <path key={`edge-${id}`} className="campus-road__edge" d={roadRibbon(points, width + 3, project)} />
      ))}
      {displayedSurfaces.map(({ id, points, width, main, kind, slopePercent, key, effectiveWidthMeters }) => {
        const band = slopeBand(slopePercent)
        const accessState = mode === 'access' && reachability
          ? reachability.reachableEdgeIds.has(id)
            ? 'reachable'
            : reachability.keyLimitationEdgeIds.has(id)
              ? 'limitation'
              : reachability.restrictedEdgeIds.has(id)
                ? 'restricted'
                : 'unreachable'
          : undefined
        const overLimit = mode === 'slope' && slopeLimit !== null && kind === 'walkway' && slopePercent > slopeLimit
        const style = mode === 'slope' || mode === 'access' ? {
          fill: mode === 'slope'
            ? band.color
            : accessState === 'reachable' ? '#8fb99b'
              : accessState === 'limitation' ? '#c34c42'
                : accessState === 'restricted' ? '#a94b47'
                  : '#c4c9c2',
          opacity: overLimit ? 0.42 : undefined,
        } : undefined
        return (
          <path
            key={`surface-${id}`}
            className="campus-road__surface"
            data-main={main}
            data-road-id={id}
            data-kind={kind}
            data-narrow={effectiveWidthMeters < 1.2 || undefined}
            data-band={mode === 'slope' ? band.id : undefined}
            data-access={accessState}
            data-key={key || undefined}
            data-focused={focusedEdgeId === id || undefined}
            data-over-limit={overLimit || undefined}
            style={style}
            d={roadRibbon(points, width, project)}
          />
        )
      })}
      {displayedSurfaces.filter(({ accessible }) => accessible).map(({ id, points, width }) => (
        <path key={`access-${id}`} className="campus-road__access" d={roadRibbon(points, width * 0.2, project)} />
      ))}
      {displayedSurfaces.filter(({ main, kind }) => main && kind === 'walkway').map(({ id, points }) => (
        <path key={`center-${id}`} className="campus-road__centerline" d={roadCenterlinePath(points, project, 0.75)} />
      ))}
      {displayedSurfaces.filter(({ kind }) => kind === 'stairs').map(({ id, points, width }) => (
        <StairTreads key={`treads-${id}`} points={points} width={width} project={project} />
      ))}
      {displayedSurfaces.filter(({ kind, slopePercent }) =>
        (kind === 'walkway' && slopePercent >= 3.4) || kind === 'stairs').map(({ id, points, width, kind }) => (
        <RampRails key={`rails-${id}`} points={points} width={width} project={project} stairs={kind === 'stairs'} />
      ))}
      {mode === 'slope' && <SlopeAnnotations project={project} focusedEdgeId={focusedEdgeId} slopeLimit={slopeLimit} />}
      {mode === 'facilities' && <RoadKindMarkers project={project} />}
    </g>
  )
})

function SlopeAnnotations({ project, focusedEdgeId, slopeLimit }: { project: Projection; focusedEdgeId?: string | null; slopeLimit?: number | null }) {
  const candidates = campusRoadSurfaces
    .filter(({ kind, slopePercent }) => kind === 'walkway' && slopePercent >= 4)
    .sort((a, b) => b.slopePercent - a.slopePercent)
    .slice(0, 7)
  return (
    <g className="slope-annotations">
      {candidates.map(({ id, points, slopePercent, key }) => {
        const middle = midpoint(points)
        const projected = project(middle.x, middle.y, middle.elevation)
        const band = slopeBand(slopePercent)
        return (
          <g
            key={id}
            className="slope-tag"
            data-band={band.id}
            data-key={key || undefined}
            data-focused={focusedEdgeId === id || undefined}
            data-over-limit={slopeLimit !== null && slopeLimit !== undefined && slopePercent > slopeLimit || undefined}
            transform={`translate(${projected.x} ${projected.y})`}
          >
            <rect x="-27" y="-11" width="54" height="22" rx="7" />
            <text textAnchor="middle" y="4">{slopePercent.toFixed(1)}%</text>
            <path
              d="M31 -4 37 0 31 4"
              transform={middle.uphill ? '' : 'rotate(180)'}
            />
          </g>
        )
      })}
    </g>
  )
}

function offsetPath(points: readonly RoutePoint[], offset: number, project: Projection, lift: number) {
  const projected = points.map((point, index) => {
    const previous = points[Math.max(0, index - 1)]
    const next = points[Math.min(points.length - 1, index + 1)]
    const dx = next.x - previous.x
    const dy = next.y - previous.y
    const length = Math.hypot(dx, dy) || 1
    const nx = -dy / length
    const ny = dx / length
    return project(point.x + nx * offset, point.y + ny * offset, point.elevation + lift)
  })
  return `M ${pointsAttribute(projected)}`
}

function RampRails({ points, width, project, stairs = false }: {
  points: readonly RoutePoint[]
  width: number
  project: Projection
  stairs?: boolean
}) {
  const offset = width / 2 + (stairs ? 1 : 2.2)
  return (
    <g className="ramp-rails" data-stairs={stairs || undefined}>
      <path d={offsetPath(points, offset, project, stairs ? 1.2 : 2)} />
      <path d={offsetPath(points, -offset, project, stairs ? 1.2 : 2)} />
    </g>
  )
}

function StairTreads({ points, width, project }: { points: readonly RoutePoint[]; width: number; project: Projection }) {
  const treads: { x1: number; y1: number; x2: number; y2: number }[] = []
  let traversed = 0
  let nextTread = 4
  for (let index = 1; index < points.length; index++) {
    const start = points[index - 1]
    const end = points[index]
    const dx = end.x - start.x
    const dy = end.y - start.y
    const length = Math.hypot(dx, dy)
    if (length < 0.01) continue
    const nx = -dy / length
    const ny = dx / length
    while (nextTread <= traversed + length) {
      const ratio = (nextTread - traversed) / length
      const x = start.x + dx * ratio
      const y = start.y + dy * ratio
      const elevation = start.elevation + (end.elevation - start.elevation) * ratio
      const half = Math.max(2.2, width * 0.32)
      const a = project(x + nx * half, y + ny * half, elevation + 0.35)
      const b = project(x - nx * half, y - ny * half, elevation + 0.35)
      treads.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y })
      nextTread += 4
    }
    traversed += length
  }
  return (
    <g className="stair-treads">
      {treads.map((tread, index) => (
        <line key={index} x1={tread.x1} y1={tread.y1} x2={tread.x2} y2={tread.y2} />
      ))}
    </g>
  )
}

function RoadKindMarkers({ project }: { project: Projection }) {
  return (
    <g className="road-kind-markers">
      {campusRoadSurfaces.filter(({ kind }) => kind !== 'walkway').map(({ id, points, kind }) => {
        const middle = midpoint(points)
        const projected = project(middle.x, middle.y, middle.elevation + 0.6)
        return (
          <g key={id} className="road-kind" data-kind={kind} transform={`translate(${projected.x} ${projected.y})`}>
            {kind === 'stairs' ? (
              <>
                <path d="M-7 5h4v-4h4v-4h4v-4h4" />
                <path d="M-7 8h16" opacity="0.5" />
              </>
            ) : (
              <>
                <rect x="-7" y="-7" width="14" height="14" rx="3" />
                <path d="M0 4V-4M-3.5 -0.5 0 -4 3.5 -0.5M-3.5 2 0 5 3.5 2" />
              </>
            )}
          </g>
        )
      })}
    </g>
  )
}
