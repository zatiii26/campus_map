import type { EdgeKind, MapPoint, RouteEdge } from './campusRoadGraph.ts'
import { routeEdgesById, routeNodesById } from './campusRoadGraph.ts'

export interface ElevationProfilePoint extends MapPoint {
  /** 从路线起点开始的累计距离（米） */
  distance: number
  /** 模拟高程（米） */
  elevation: number
  edgeId: string
  kind: EdgeKind
  /** 当前路段坡度百分比 */
  slopePercent: number
}

export interface RouteMetrics {
  maxSlopePercent: number
  ascentMeters: number
  descentMeters: number
  highPoint: number
  lowPoint: number
  steepestEdgeId?: string
  walkingMinutes: number
}

export interface RouteElevationProfile extends RouteMetrics {
  points: ElevationProfilePoint[]
  totalMeters: number
}

function orderedPoints(edge: RouteEdge, fromId: string) {
  return edge.from === fromId ? [...edge.centerline] : [...edge.centerline].reverse()
}

function elevationPoint(
  point: MapPoint,
  distance: number,
  base: { fromElevation: number; toElevation: number; edgeId: string; kind: EdgeKind; slopePercent: number },
  ratio: number,
): ElevationProfilePoint {
  return {
    ...point,
    distance,
    elevation: base.fromElevation + (base.toElevation - base.fromElevation) * ratio,
    edgeId: base.edgeId,
    kind: base.kind,
    slopePercent: base.slopePercent,
  }
}

/**
 * 计算一条候选路线的高程剖面。
 * 高差按每条路段的实际几何长度均摊，via 折点保留各自的位置与距离。
 */
export function buildRouteProfile(
  nodeIds: readonly string[],
  edgeIds: readonly string[],
  edges: ReadonlyMap<string, RouteEdge> = routeEdgesById,
): RouteElevationProfile {
  const points: ElevationProfilePoint[] = []
  let total = 0
  let ascent = 0
  let descent = 0
  let high = -Infinity
  let low = Infinity
  let steepest = 0
  let steepestEdgeId: string | undefined

  for (const [index, edgeId] of edgeIds.entries()) {
    const edge = edges.get(edgeId)
    if (!edge) continue
    const fromId = nodeIds[index]
    const geometry = orderedPoints(edge, fromId)
    const fromElevation = fromId === edge.from ? edge.fromElevation : edge.toElevation
    const toElevation = fromId === edge.from ? edge.toElevation : edge.fromElevation
    const length = edge.meters
    const geometryLength = pathLength(geometry)
    const distanceScale = geometryLength ? length / geometryLength : 0
    let cursor = 0
    for (let pointIndex = 0; pointIndex < geometry.length; pointIndex++) {
      const point = geometry[pointIndex]
      if (pointIndex > 0) {
        const previous = geometry[pointIndex - 1]
        cursor += Math.hypot(point.x - previous.x, point.y - previous.y)
      }
      const ratio = geometryLength ? cursor / geometryLength : pointIndex / Math.max(1, geometry.length - 1)
      const item = elevationPoint(point, total + (geometryLength ? cursor * distanceScale : ratio * length), {
        fromElevation,
        toElevation,
        edgeId,
        kind: edge.kind,
        slopePercent: edge.slopePercent,
      }, ratio)
      points.push(item)
      high = Math.max(high, item.elevation)
      low = Math.min(low, item.elevation)
    }

    const change = toElevation - fromElevation
    if (change > 0) ascent += change
    else descent += -change
    if (edge.kind === 'walkway' && edge.slopePercent >= steepest) {
      steepest = edge.slopePercent
      steepestEdgeId = edge.id
    }
    total += length
  }

  const deduped = points.filter((point, index) => {
    const next = points[index + 1]
    return !next || Math.abs(next.distance - point.distance) > 0.01 ||
      Math.abs(next.x - point.x) > 0.01 || Math.abs(next.y - point.y) > 0.01
  })

  // 在长路段中插入采样点，让图表和地图联动更细腻。
  const sampled: ElevationProfilePoint[] = []
  for (let index = 1; index < deduped.length; index++) {
    const start = deduped[index - 1]
    const end = deduped[index]
    if (sampled.length === 0) sampled.push(start)
    const span = end.distance - start.distance
    const steps = Math.max(1, Math.ceil(span / 12))
    for (let step = 1; step <= steps; step++) {
      const ratio = step / steps
      sampled.push({
        x: start.x + (end.x - start.x) * ratio,
        y: start.y + (end.y - start.y) * ratio,
        distance: start.distance + span * ratio,
        elevation: start.elevation + (end.elevation - start.elevation) * ratio,
        edgeId: end.edgeId,
        kind: end.kind,
        slopePercent: end.slopePercent,
      })
    }
  }

  const maxSlopePercent = edgeIds.reduce((max, id) => {
    const edge = edges.get(id)
    return edge?.kind === 'walkway' ? Math.max(max, edge.slopePercent) : max
  }, 0)

  return {
    points: sampled.length ? sampled : deduped,
    totalMeters: total,
    maxSlopePercent,
    ascentMeters: Math.round(ascent * 10) / 10,
    descentMeters: Math.round(descent * 10) / 10,
    highPoint: Number.isFinite(high) ? high : 0,
    lowPoint: Number.isFinite(low) ? low : 0,
    steepestEdgeId,
    walkingMinutes: Math.max(1, Math.round(total / 74)),
  }
}

function pathLength(points: readonly MapPoint[]) {
  let total = 0
  for (let index = 1; index < points.length; index++) {
    total += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y)
  }
  return total
}

export interface NavigationStep {
  index: number
  edgeId: string
  name: string
  from: string
  to: string
  kind: EdgeKind
  meters: number
  slopePercent: number
  elevationChange: number
  startDistance: number
  endDistance: number
  points: MapPoint[]
}

export function navigationSteps(nodeIds: readonly string[], edgeIds: readonly string[]): NavigationStep[] {
  let distance = 0
  return edgeIds.map((edgeId, index) => {
    const edge = routeEdgesById.get(edgeId)!
    const fromId = nodeIds[index]
    const toId = nodeIds[index + 1]
    const from = routeNodesById.get(fromId)
    const to = routeNodesById.get(toId)
    const startDistance = distance
    distance += edge.meters
    const change = (to?.elevation ?? 0) - (from?.elevation ?? 0)
    return {
      index,
      edgeId,
      name: edge.name,
      from: from?.label ?? from?.name ?? '校园步道',
      to: to?.label ?? to?.name ?? '校园步道',
      kind: edge.kind,
      meters: edge.meters,
      slopePercent: edge.slopePercent,
      elevationChange: Math.round(change * 10) / 10,
      startDistance,
      endDistance: distance,
      points: orderedPoints(edge, fromId),
    }
  })
}
