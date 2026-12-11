import type { MapPoint } from './campusRoadGraph'

/**
 * Chaikin 圆角采样：保留首尾点，把折线转角切成连续曲线。
 * 采用向内切的采样方式，不会像样条插值那样越过原折线边界，
 * 因此不会把原本避让建筑的道路推到建筑内部。
 */
export function smoothCenterline(points: readonly MapPoint[], passes = 2): MapPoint[] {
  if (points.length < 3 || passes <= 0) return points.map((point) => ({ ...point }))
  let current = points.map((point) => ({ ...point }))
  for (let pass = 0; pass < passes; pass++) {
    const next: MapPoint[] = [current[0]]
    for (let index = 0; index < current.length - 1; index++) {
      const start = current[index]
      const end = current[index + 1]
      next.push(
        { x: start.x * 0.75 + end.x * 0.25, y: start.y * 0.75 + end.y * 0.25 },
        { x: start.x * 0.25 + end.x * 0.75, y: start.y * 0.25 + end.y * 0.75 },
      )
    }
    next.push(current[current.length - 1])
    current = next
  }
  return current
}

export function polylineLength(points: readonly MapPoint[]): number {
  let total = 0
  for (let index = 1; index < points.length; index++) {
    total += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y)
  }
  return total
}

export function midpointOfPolyline(points: readonly MapPoint[]): MapPoint {
  if (points.length === 0) return { x: 0, y: 0 }
  if (points.length === 1) return { ...points[0] }
  const target = polylineLength(points) / 2
  let traversed = 0
  for (let index = 1; index < points.length; index++) {
    const start = points[index - 1]
    const end = points[index]
    const span = Math.hypot(end.x - start.x, end.y - start.y)
    if (traversed + span >= target) {
      const ratio = span === 0 ? 0 : (target - traversed) / span
      return {
        x: start.x + (end.x - start.x) * ratio,
        y: start.y + (end.y - start.y) * ratio,
      }
    }
    traversed += span
  }
  return points[points.length - 1]
}
