import type { BuildingShape } from '../data/campus'
import type { MapPoint } from './campusRoadGraph'

export interface PolygonBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

const p = (x: number, y: number): MapPoint => ({ x, y })

/**
 * 建筑平面轮廓。
 *
 * 所有轮廓仍严格位于原建筑包围盒内，因此既有的道路避让、设施坐标和
 * 无障碍入口映射不需要因为建筑细化而失效。轮廓采用凹多边形，避免
 * V4 中“所有建筑都是同尺寸矩形盒子”的观感。
 */
export function buildingFootprint(building: BuildingShape): MapPoint[] {
  const { x, y, w, h, kind, id } = building
  switch (kind) {
    case 'library':
      return [
        p(x, y), p(x + w, y), p(x + w, y + h),
        p(x + w * 0.8, y + h), p(x + w * 0.8, y + h * 0.48),
        p(x + w * 0.3, y + h * 0.48), p(x + w * 0.3, y + h),
        p(x, y + h),
      ]
    case 'teaching':
      if (id === 't2') {
        return [
          p(x, y), p(x + w, y), p(x + w, y + h),
          p(x + w * 0.42, y + h), p(x + w * 0.42, y + h * 0.54),
          p(x, y + h * 0.54),
        ]
      }
      return [
        p(x, y), p(x + w, y), p(x + w, y + h * 0.54),
        p(x + w * 0.56, y + h * 0.54), p(x + w * 0.56, y + h),
        p(x, y + h),
      ]
    case 'lab':
      return [
        p(x, y), p(x + w, y), p(x + w, y + h * 0.64),
        p(x + w * 0.68, y + h * 0.64), p(x + w * 0.68, y + h),
        p(x, y + h),
      ]
    case 'activity':
      return [
        p(x, y), p(x + w, y), p(x + w, y + h * 0.62),
        p(x + w * 0.62, y + h * 0.62), p(x + w * 0.62, y + h),
        p(x, y + h),
      ]
    case 'canteen': {
      const c = Math.min(18, w * 0.12)
      return [
        p(x + c, y), p(x + w, y), p(x + w, y + h - c),
        p(x + w - c, y + h), p(x, y + h), p(x, y + c),
      ]
    }
    case 'gym': {
      const c = Math.min(w, h) * 0.18
      return [
        p(x + c, y), p(x + w - c, y), p(x + w, y + c),
        p(x + w, y + h - c), p(x + w - c, y + h),
        p(x + c, y + h), p(x, y + h - c), p(x, y + c),
      ]
    }
    case 'clinic':
      return [
        p(x, y), p(x + w, y), p(x + w, y + h * 0.7),
        p(x + w * 0.78, y + h), p(x, y + h),
      ]
    case 'dorm':
      return [
        p(x, y), p(x + w, y), p(x + w, y + h),
        p(x + w * 0.78, y + h), p(x + w * 0.78, y + h * 0.6),
        p(x + w * 0.26, y + h * 0.6), p(x + w * 0.26, y + h),
        p(x, y + h),
      ]
    case 'admin':
      return [
        p(x, y), p(x + w, y), p(x + w, y + h * 0.7),
        p(x + w * 0.72, y + h), p(x + w * 0.3, y + h),
        p(x + w * 0.3, y + h * 0.62), p(x, y + h * 0.62),
      ]
    case 'studio':
      return [
        p(x + 8, y), p(x + w, y), p(x + w, y + h - 10),
        p(x + w - 12, y + h), p(x, y + h), p(x, y + 12),
      ]
    default:
      return [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)]
  }
}

export function buildingLabelPoint(building: BuildingShape): MapPoint {
  const { x, y, w, h, kind } = building
  if (kind === 'library') return { x: x + w * 0.5, y: y + h * 0.22 }
  if (kind === 'dorm') return { x: x + w * 0.5, y: y + h * 0.22 }
  if (kind === 'activity' || kind === 'admin') return { x: x + w * 0.42, y: y + h * 0.3 }
  if (kind === 'teaching') return { x: x + w * 0.42, y: y + h * 0.3 }
  return { x: x + w / 2, y: y + h / 2 }
}

export function polygonCentroid(points: readonly MapPoint[]): MapPoint {
  const total = points.reduce((acc, point) => ({ x: acc.x + point.x, y: acc.y + point.y }), { x: 0, y: 0 })
  return { x: total.x / points.length, y: total.y / points.length }
}

/** 向质心收缩，用于屋顶檐口、铺装内圈等视觉构造。 */
export function insetPolygon(points: readonly MapPoint[], inset: number): MapPoint[] {
  const center = polygonCentroid(points)
  return points.map((point) => {
    const dx = point.x - center.x
    const dy = point.y - center.y
    const length = Math.hypot(dx, dy) || 1
    const amount = Math.min(inset, length * 0.38)
    return { x: point.x - dx / length * amount, y: point.y - dy / length * amount }
  })
}

export function polygonArea(points: readonly MapPoint[]): number {
  let area = 0
  for (let index = 0; index < points.length; index++) {
    const a = points[index]
    const b = points[(index + 1) % points.length]
    area += a.x * b.y - b.x * a.y
  }
  return Math.abs(area) / 2
}

export function polygonBounds(points: readonly MapPoint[]): PolygonBounds {
  return {
    minX: Math.min(...points.map((point) => point.x)),
    minY: Math.min(...points.map((point) => point.y)),
    maxX: Math.max(...points.map((point) => point.x)),
    maxY: Math.max(...points.map((point) => point.y)),
  }
}

export function pointInPolygon(point: MapPoint, polygon: readonly MapPoint[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if ((a.y > point.y) !== (b.y > point.y) &&
      point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) {
      inside = !inside
    }
  }
  return inside
}

function distanceToSegment(point: MapPoint, a: MapPoint, b: MapPoint) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(point.x - a.x, point.y - a.y)
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq))
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t))
}

export function distanceToPolygon(point: MapPoint, polygon: readonly MapPoint[]): number {
  if (pointInPolygon(point, polygon)) return 0
  return Math.min(...polygon.map((vertex, index) =>
    distanceToSegment(point, vertex, polygon[(index + 1) % polygon.length])))
}

export function closestPointOnPolygon(point: MapPoint, polygon: readonly MapPoint[]): MapPoint {
  return closestEdgeOnPolygon(point, polygon).point
}

export function closestEdgeOnPolygon(point: MapPoint, polygon: readonly MapPoint[]): {
  point: MapPoint
  normal: MapPoint
  edgeIndex: number
} {
  let best = { point: polygon[0], normal: { x: 0, y: -1 }, edgeIndex: 0 }
  let bestDistance = Infinity
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index]
    const b = polygon[(index + 1) % polygon.length]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lengthSq = dx * dx + dy * dy
    const length = Math.sqrt(lengthSq) || 1
    const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1,
      ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq))
    const candidate = { x: a.x + dx * t, y: a.y + dy * t }
    const distance = Math.hypot(point.x - candidate.x, point.y - candidate.y)
    if (distance < bestDistance) {
      bestDistance = distance
      // 顺时针轮廓的右侧法线朝外。
      best = { point: candidate, normal: { x: dy / length, y: -dx / length }, edgeIndex: index }
    }
  }
  return best
}

/** 建筑入口与道路落点之间的短接驳，避免入口停在建筑墙面外。 */
export function entranceLink(building: BuildingShape, entrance: MapPoint) {
  const footprint = buildingFootprint(building)
  const target = closestPointOnPolygon(entrance, footprint)
  return { from: { x: entrance.x, y: entrance.y }, to: target }
}

export function polygonPointsAttribute(points: readonly MapPoint[]) {
  return points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
}
