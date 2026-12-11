import { memo, useMemo } from 'react'
import { CAMPUS_VIEWBOX } from '../data/campus'
import { TERRAIN_ZONES, terrainElevation } from './terrainData'
import {
  TERRAIN_GRID, terrainCells, terrainContours, terrainHeightToScene, terrainShadeColor,
  type TerrainCell,
} from './terrainGeometry'

const ZONE_LABEL_IDS = new Set(['library-highland', 'teaching-ridge', 'lab-ridge'])

interface Project3D {
  (x: number, y: number, elevation: number): { x: number; y: number }
}

export function TerrainGround2D({ showLabels = false }: { showLabels?: boolean }) {
  return (
    <g className="terrain-ground terrain-ground--2d" aria-hidden="true" pointerEvents="none">
      {terrainCells.map((cell) => (
        <polygon
          key={`${cell.col}-${cell.row}`}
          points={cell.points.map(({ x, y }) => `${x},${y}`).join(' ')}
          fill={cell.fill}
          stroke={cell.line}
          strokeWidth="0.4"
        />
      ))}
      <g className="terrain-contours">
        {terrainContours.map((contour) => (
          <path
            key={contour.level}
            d={contour.segments.map((segment) =>
              `M${segment.x1.toFixed(1)} ${segment.y1.toFixed(1)}L${segment.x2.toFixed(1)} ${segment.y2.toFixed(1)}`).join(' ')}
            className={contour.level % 2 === 0 ? 'terrain-contour terrain-contour--major' : 'terrain-contour'}
          />
        ))}
      </g>
      {showLabels && <g className="terrain-zone-labels">
        {TERRAIN_ZONES.filter((zone) => ZONE_LABEL_IDS.has(zone.id)).map((zone) => {
          const elevation = terrainElevation(zone.label.x, zone.label.y)
          return (
            <g key={zone.id} transform={`translate(${zone.label.x} ${zone.label.y})`}>
              <rect x="-42" y="-9" width="84" height="18" rx="9" />
              <text textAnchor="middle" y="3.5">{zone.name} · {elevation.toFixed(1)}m</text>
            </g>
          )
        })}
      </g>}
    </g>
  )
}

export const TerrainGround3D = memo(function TerrainGround3D({ project }: { project: Project3D }) {
  const cells = useMemo(() => {
    const items = terrainCells.map((cell) => {
      const cx = (cell.col + 0.5) * (CAMPUS_VIEWBOX.width / TERRAIN_GRID.cols)
      const cy = (cell.row + 0.5) * (CAMPUS_VIEWBOX.height / TERRAIN_GRID.rows)
      const center = project(cx, cy, terrainHeightToScene(cell.elevation))
      return { cell, center }
    })
    return items.sort((a, b) => a.center.y - b.center.y)
  }, [project])

  return (
    <g className="terrain-ground terrain-ground--3d" aria-hidden="true" pointerEvents="none">
      {cells.map(({ cell }) => (
        <TerrainCellPoly key={`${cell.col}-${cell.row}`} cell={cell} project={project} />
      ))}
    </g>
  )
})

function TerrainCellPoly({ cell, project }: { cell: TerrainCell; project: Project3D }) {
  const points = cell.points.map((point) =>
    project(point.x, point.y, terrainHeightToScene(point.elevation)))
  return (
    <polygon
      points={points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}
      fill={terrainShadeColor(cell)}
      stroke={terrainShadeColor(cell)}
      strokeWidth="0.45"
    />
  )
}

export const TerrainContours3D = memo(function TerrainContours3D({ project }: { project: Project3D }) {
  return (
    <g className="terrain-contours terrain-contours--3d" aria-hidden="true" pointerEvents="none">
      {terrainContours.map((contour) => (
        <path
          key={contour.level}
          d={contour.segments.map((segment) => {
            const start = project(segment.x1, segment.y1, terrainHeightToScene(contour.level) + 0.12)
            const end = project(segment.x2, segment.y2, terrainHeightToScene(contour.level) + 0.12)
            return `M${start.x.toFixed(1)} ${start.y.toFixed(1)}L${end.x.toFixed(1)} ${end.y.toFixed(1)}`
          }).join(' ')}
          className="terrain-contour terrain-contour--3d"
        />
      ))}
    </g>
  )
})

export const TerrainZoneLabels3D = memo(function TerrainZoneLabels3D({ project }: { project: Project3D }) {
  const compactZones = TERRAIN_ZONES.filter((zone) => ZONE_LABEL_IDS.has(zone.id))
  return (
    <g className="terrain-zone-labels terrain-zone-labels--3d" aria-hidden="true" pointerEvents="none">
      {compactZones.map((zone) => {
        const elevation = terrainElevation(zone.label.x, zone.label.y)
        const point = project(zone.label.x, zone.label.y, terrainHeightToScene(elevation) + 4)
        return (
          <g key={zone.id} transform={`translate(${point.x.toFixed(1)} ${point.y.toFixed(1)})`}>
            <rect x="-38" y="-8" width="76" height="16" rx="8" />
            <text textAnchor="middle" y="3">{zone.name} · {elevation.toFixed(1)}m</text>
          </g>
        )
      })}
    </g>
  )
})
