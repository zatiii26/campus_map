import { BUILDING_MAP } from '../data/campus'
import { routeNodesById } from './campusRoadGraph'
import { groundCoordinates, type Projection } from './roadGeometry'
import type { ReachabilityAnalysis, ReachabilityStatus } from './reachability'
import { terrainElevation } from './terrainData'

const STATUS_META: Record<ReachabilityStatus, { label: string; color: string; glyph: string }> = {
  reachable: { label: '可达', color: '#2f8f6a', glyph: 'M-4 0 1 4 5 -4' },
  conditional: { label: '条件可达', color: '#bf8a1d', glyph: 'M0 -5V1M0 4V4.1' },
  unreachable: { label: '不可达', color: '#b74a42', glyph: 'M-4 -4 4 4M4 -4 -4 4' },
  unknown: { label: '未知', color: '#7f8a84', glyph: 'M-3 -3A3 3 0 1 1 1 2V4M1 6V6.1' },
}

export function ReachabilityOverlay({
  analysis,
  project = groundCoordinates,
  markerScale = 1,
  compact = false,
  showReachableLabels = false,
}: {
  analysis?: ReachabilityAnalysis
  project?: Projection
  markerScale?: number
  compact?: boolean
  showReachableLabels?: boolean
}) {
  if (!analysis) return null
  return (
    <g className="reachability-overlay" aria-hidden="true" pointerEvents="none">
      {analysis.statuses.map((target) => {
        const node = target.nodeId ? routeNodesById.get(target.nodeId) : undefined
        const building = !target.nodeId ? BUILDING_MAP[target.id] : undefined
        if (!node && !building) return null
        const x = node?.x ?? (building!.x + building!.w / 2)
        const y = node?.y ?? (building!.y + building!.h / 2)
        const point = project(x, y, node?.elevation ?? terrainElevation(x, y))
        const meta = STATUS_META[target.status]
        const showLabel = !compact && (showReachableLabels || target.changed || target.status !== 'reachable')
        const width = target.name.length * 11.5 + 38
        return (
          <g
            key={target.id}
            className="reachability-badge"
            data-status={target.status}
            data-changed={target.changed || undefined}
            transform={`translate(${point.x.toFixed(1)} ${point.y.toFixed(1)}) scale(${markerScale})`}
          >
            <circle className="reachability-badge__halo" r="17" fill={meta.color} />
            <circle className="reachability-badge__ring" r="12" fill="#fff" stroke={meta.color} strokeWidth="2.4" />
            <path d={meta.glyph} fill="none" stroke={meta.color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            {showLabel && (
              <g transform={`translate(${-width / 2} 18)`}>
                <rect width={width} height="23" rx="7" fill="rgba(17, 31, 27, 0.88)" />
                <text x="9" y="15.5" fill="#fff" fontSize="11" fontWeight="650">
                  {target.name}
                </text>
                <circle cx={width - 9} cy="11.5" r="3" fill={meta.color} />
              </g>
            )}
          </g>
        )
      })}
    </g>
  )
}

export { STATUS_META as REACHABILITY_STATUS_META }
