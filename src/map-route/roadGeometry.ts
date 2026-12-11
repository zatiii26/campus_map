import {
  campusRoadGraph,
  routeEdgesById,
  routeNodesById,
  type EdgeKind,
  type EdgeSurface,
  type MapPoint,
  type RouteEdge,
} from './campusRoadGraph.ts'

export interface RoutePoint extends MapPoint {
  elevation: number
}

export type Projection = (x: number, y: number, elevation?: number) => MapPoint
export const groundCoordinates: Projection = (x, y) => ({ x, y })

function pointsWithElevation(points: readonly MapPoint[], fromElevation: number, toElevation: number): RoutePoint[] {
  const lengths = points.slice(1).map((end, index) => Math.hypot(end.x - points[index].x, end.y - points[index].y))
  const total = lengths.reduce((sum, value) => sum + value, 0) || 1
  let cursor = 0
  return points.map((point, index) => {
    if (index > 0) cursor += lengths[index - 1]
    return {
      ...point,
      elevation: fromElevation + (toElevation - fromElevation) * (cursor / total),
    }
  })
}

export function edgeGeometry(edge: RouteEdge): RoutePoint[] {
  return pointsWithElevation(edge.centerline, edge.fromElevation, edge.toElevation)
}

export function routeGeometry(nodeIds: readonly string[], edgeIds: readonly string[]): RoutePoint[] {
  return edgeIds.flatMap((id, index) => {
    const edge = routeEdgesById.get(id)!
    const points = edgeGeometry(edge)
    if (edge.from !== nodeIds[index]) points.reverse()
    return index === 0 ? points : points.slice(1)
  })
}

export const campusRoadSurfaces = campusRoadGraph.edges.map((edge) => ({
  id: edge.id,
  name: edge.name,
  points: edgeGeometry(edge),
  centerline: edge.centerline,
  width: edge.kind === 'stairs'
    ? 4.2
    : edge.kind === 'elevator'
      ? 3.6
      : edge.main
        ? (edge.width < 2 ? 4.2 : 7.5)
        : Math.min(5.6, Math.max(3.6, edge.width * 1.8)),
  effectiveWidthMeters: edge.width,
  main: edge.main,
  accessible: edge.accessible,
  kind: edge.kind,
  surface: edge.surface,
  slopePercent: edge.slopePercent,
  key: Boolean(edge.key),
}))

export type CampusRoadSurface = (typeof campusRoadSurfaces)[number]

export function pointsAttribute(points: readonly MapPoint[]) {
  return points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
}

export function pathLength(points: readonly MapPoint[]) {
  let total = 0
  for (let index = 1; index < points.length; index++) {
    total += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y)
  }
  return total
}

export function pointAtDistance(points: readonly RoutePoint[], distance: number): RoutePoint {
  let remaining = Math.max(0, distance)
  for (let index = 1; index < points.length; index++) {
    const start = points[index - 1]
    const end = points[index]
    const span = Math.hypot(end.x - start.x, end.y - start.y)
    if (span >= remaining) {
      const ratio = span === 0 ? 0 : remaining / span
      return {
        x: start.x + (end.x - start.x) * ratio,
        y: start.y + (end.y - start.y) * ratio,
        elevation: start.elevation + (end.elevation - start.elevation) * ratio,
      }
    }
    remaining -= span
  }
  return points[points.length - 1]
}

function normalAt(points: readonly RoutePoint[], index: number) {
  const previous = points[Math.max(0, index - 1)]
  const next = points[Math.min(points.length - 1, index + 1)]
  const dx = next.x - previous.x
  const dy = next.y - previous.y
  const length = Math.hypot(dx, dy) || 1
  return { x: -dy / length, y: dx / length }
}

function capPoints(
  point: RoutePoint,
  radius: number,
  startAngle: number,
  endAngle: number,
  project: Projection,
) {
  return Array.from({ length: 7 }, (_, step) => {
    const angle = startAngle + (endAngle - startAngle) * step / 6
    return project(
      point.x + radius * Math.cos(angle),
      point.y + radius * Math.sin(angle),
      point.elevation,
    )
  })
}

/**
 * 连续道路面。与 V4 的逐段圆头拼接不同，这里沿整条中心线生成一条
 * 外轮廓，并用半圆端头收口，因此转弯处不会出现一节一节的凸起。
 */
export function roadRibbon(points: readonly MapPoint[], width: number, project: Projection) {
  const typed = points as readonly RoutePoint[]
  if (typed.length < 2) return ''
  const radius = width / 2
  const left: MapPoint[] = []
  const right: MapPoint[] = []
  typed.forEach((point, index) => {
    const normal = normalAt(typed, index)
    left.push(project(point.x + normal.x * radius, point.y + normal.y * radius, point.elevation))
    right.push(project(point.x - normal.x * radius, point.y - normal.y * radius, point.elevation))
  })

  const startAngle = Math.atan2(typed[1].y - typed[0].y, typed[1].x - typed[0].x)
  const endAngle = Math.atan2(
    typed[typed.length - 1].y - typed[typed.length - 2].y,
    typed[typed.length - 1].x - typed[typed.length - 2].x,
  )
  const leftStart = startAngle + Math.PI / 2
  const rightStart = startAngle - Math.PI / 2
  const leftEnd = endAngle + Math.PI / 2
  const rightEnd = endAngle - Math.PI / 2
  const outline = [
    ...left,
    ...capPoints(typed[typed.length - 1], radius, leftEnd, rightEnd, project),
    ...right.slice().reverse(),
    ...capPoints(typed[0], radius, rightStart, leftStart - Math.PI * 2, project),
  ]
  return `M ${pointsAttribute(outline)} Z`
}

export function roadCenterlinePath(points: readonly MapPoint[], project: Projection, lift = 0.5) {
  const typed = points as readonly RoutePoint[]
  if (typed.length < 2) return ''
  const projected = typed.map((point) => project(point.x, point.y, point.elevation + lift))
  return `M ${pointsAttribute(projected)}`
}

export interface RoadVisualMeta {
  id: string
  kind: EdgeKind
  surface: EdgeSurface
  width: number
}
