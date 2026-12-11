/**
 * V6 正式版 Three.js 场景的数据适配层。
 *
 * 场景覆盖 V5 完整校园范围，但空间来源仍然只有一套：
 * BUILDINGS / campusRoadGraph / terrainData / facilities / route planner。
 * 本文件保持纯 TypeScript，不依赖 Three.js，便于单独测试。
 */

import {
  BUILDING_MAP,
  BUILDINGS,
  CAMPUS_BOUNDARY,
  CAMPUS_VIEWBOX,
  COURTYARDS,
  ENTRY_PLAZAS,
  GARDEN_BEDS,
  RETAINING_WALLS,
  TREES,
  type BuildingShape,
  type CampusCourtyard,
  type EntryPlaza,
  type RetainingWall,
  type TreeShape,
} from '../data/campus.ts'
import type { Relief } from './relief.ts'
import { FACILITIES } from '../data/facilities.ts'
import type { Facility } from '../data/types.ts'
import { buildingFootprint, distanceToPolygon, type PolygonBounds } from '../map-route/campusShapes.ts'
import { campusRoadGraph, type RouteEdge, type RouteNode } from '../map-route/campusRoadGraph.ts'
import { defaultPreferences, planRoutes, type RouteCandidate, type RoutePreferences } from '../map-route/planRoutes.ts'
import { facilityRouteAccess } from '../map-route/routeAccess.ts'
import { edgeGeometry } from '../map-route/roadGeometry.ts'
import { terrainElevation } from '../map-route/terrainData.ts'

export interface PlanBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** 完整 V5 校园边界（包含外围绿化与道路）。 */
export const CAMPUS_BOUNDS: PlanBounds = {
  minX: 0,
  maxX: CAMPUS_VIEWBOX.width,
  minY: 0,
  maxY: CAMPUS_VIEWBOX.height,
}

/** 兼容原型代码与测试的旧名称。 */
export const PROTOTYPE_BOUNDS = CAMPUS_BOUNDS

/**
 * 大场景使用略小的平面倍率，让 13 栋建筑与完整道路在统一底座上保持
 * 微缩模型比例；高程倍率控制在山地感和可读性之间。
 */
export const WORLD_SCALE = 0.075
// Datum is zero metres in the existing campus model. Only rendered elevations
// use this scale. Mesh thickness, building height and map coordinates use WORLD_SCALE.
export let ELEVATION_SCALE = WORLD_SCALE
export function setRenderRelief(factor: Relief) {
  ELEVATION_SCALE = WORLD_SCALE * factor
}

const CENTER_X = (CAMPUS_BOUNDS.minX + CAMPUS_BOUNDS.maxX) / 2
const CENTER_Y = (CAMPUS_BOUNDS.minY + CAMPUS_BOUNDS.maxY) / 2

export const PROTOTYPE_BUILDING_IDS = BUILDINGS.map((building) => building.id)

export interface WorldPoint {
  x: number
  y: number
  z: number
}

/** 校园平面坐标 → Three.js 世界坐标；y 为高程。 */
export function planToWorld(x: number, y: number, elevationMeters = 0): WorldPoint {
  return {
    x: (x - CENTER_X) * WORLD_SCALE,
    y: elevationMeters * ELEVATION_SCALE,
    z: (y - CENTER_Y) * WORLD_SCALE,
  }
}

export function worldX(x: number) {
  return (x - CENTER_X) * WORLD_SCALE
}

export function worldZ(y: number) {
  return (y - CENTER_Y) * WORLD_SCALE
}

export function elevationY(elevationMeters: number) {
  return elevationMeters * ELEVATION_SCALE
}

export function terrainWorldY(x: number, y: number) {
  return elevationY(terrainElevation(x, y))
}

// Sample the same triangulation used by the terrain mesh. Near a walkway,
// blend the terrain towards its modelled longitudinal profile.
export const GRID_X = 150
export const GRID_Z = 110
const cellX = CAMPUS_VIEWBOX.width / GRID_X
const cellZ = CAMPUS_VIEWBOX.height / GRID_Z
const stride = GRID_X + 1
const heights = Float64Array.from({ length: stride * (GRID_Z + 1) }, (_, i) =>
  terrainElevation((i % stride) * cellX, Math.floor(i / stride) * cellZ))
function smoothFraction(value: number) {
  const t = Math.max(0, Math.min(1, value))
  return t * t * (3 - 2 * t)
}

// Grade only the immediate building surround. Use its own perimeter as datum;
// cap cut/fill in model metres and fade it out before the next open space.
for (const building of BUILDINGS) {
  const footprint = buildingFootprint(building)
  const perimeter = groundedPlanPoints([...footprint, footprint[0]], 0)
  const samples = perimeter.map(p => p.y / ELEVATION_SCALE).sort((a, b) => a - b)
  const datum = samples[Math.floor(samples.length / 2)]
  const reach = 18
  const xs = footprint.map(p => p.x), ys = footprint.map(p => p.y)
  const lastI = Math.min(GRID_X - 1, Math.floor((Math.max(...xs) + reach) / cellX))
  const lastJ = Math.min(GRID_Z - 1, Math.floor((Math.max(...ys) + reach) / cellZ))
  for (let j = Math.max(1, Math.ceil((Math.min(...ys) - reach) / cellZ)); j <= lastJ; j++) {
    for (let i = Math.max(1, Math.ceil((Math.min(...xs) - reach) / cellX)); i <= lastI; i++) {
      const d = distanceToPolygon({ x: i * cellX, y: j * cellZ }, footprint)
      const index = j * stride + i
      heights[index] += (1 - smoothFraction(d / reach)) * Math.max(-0.65, Math.min(0.65, datum - heights[index]))
    }
  }
}

const profileSum = new Float64Array(heights.length)
const weightSum = new Float64Array(heights.length)
const roadMix = new Float64Array(heights.length)
for (const edge of campusRoadGraph.edges) {
  if (edge.kind !== 'walkway') continue
  const points = edgeGeometry(edge)
  const nearby = new Map<number, { distance: number; elevation: number }>()
  const reach = 18
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1], b = points[k]
    const dx = b.x - a.x, dz = b.y - a.y
    for (let j = Math.max(0, Math.ceil((Math.min(a.y, b.y) - reach) / cellZ)); j <= Math.min(GRID_Z, (Math.max(a.y, b.y) + reach) / cellZ); j++) {
      for (let i = Math.max(0, Math.ceil((Math.min(a.x, b.x) - reach) / cellX)); i <= Math.min(GRID_X, (Math.max(a.x, b.x) + reach) / cellX); i++) {
        const x = i * cellX - a.x, z = j * cellZ - a.y
        const t = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz || 1)))
        const d = Math.hypot(x - t * dx, z - t * dz)
        const index = j * stride + i
        if (d >= reach || d >= (nearby.get(index)?.distance ?? Infinity)) continue
        nearby.set(index, { distance: d, elevation: a.elevation + t * (b.elevation - a.elevation) })
      }
    }
  }
  for (const [index, sample] of nearby) {
    const mix = 1 - smoothFraction((sample.distance - 4) / (reach - 4))
    const weight = mix / (1 + sample.distance * sample.distance)
    profileSum[index] += sample.elevation * weight
    weightSum[index] += weight
    roadMix[index] = Math.max(roadMix[index], mix)
  }
}
for (let index = 0; index < heights.length; index++) {
  if (weightSum[index]) heights[index] += roadMix[index] * (profileSum[index] / weightSum[index] - heights[index])
}

export function groundHeight(x: number, y: number) {
  const u = Math.max(0, Math.min(GRID_X, x / cellX))
  const v = Math.max(0, Math.min(GRID_Z, y / cellZ))
  const i = Math.min(GRID_X - 1, Math.floor(u)), j = Math.min(GRID_Z - 1, Math.floor(v))
  const a = j * stride + i, fx = u - i, fz = v - j
  return fx + fz <= 1
    ? heights[a] * (1 - fx - fz) + heights[a + 1] * fx + heights[a + stride] * fz
    : heights[a + stride + 1] * (fx + fz - 1) + heights[a + 1] * (1 - fz) + heights[a + stride] * (1 - fx)
}

export function groundedPlanPoints(
  points: readonly { x: number; y: number; elevation?: number }[],
  liftMeters: number,
): WorldPoint[] {
  const result: WorldPoint[] = []
  for (let i = 0; i < points.length; i++) {
    const end = points[i], start = points[i - 1] ?? end
    const steps = i ? Math.ceil(Math.hypot(end.x - start.x, end.y - start.y) / 4) : 1
    for (let n = 1; n <= steps; n++) {
      const x = start.x + (end.x - start.x) * n / steps
      const y = start.y + (end.y - start.y) * n / steps
      const point = planToWorld(x, y, groundHeight(x, y))
      point.y += liftMeters * WORLD_SCALE
      result.push(point)
    }
  }
  return result
}

export function inPrototypeBounds(point: { x: number; y: number }, margin = 0) {
  return point.x >= CAMPUS_BOUNDS.minX - margin &&
    point.x <= CAMPUS_BOUNDS.maxX + margin &&
    point.y >= CAMPUS_BOUNDS.minY - margin &&
    point.y <= CAMPUS_BOUNDS.maxY + margin
}

export interface PrototypeBuilding {
  building: BuildingShape
  footprint: { x: number; y: number }[]
  foundationMin: number
  baseMeters: number
  baseY: number
  heightWorld: number
}

export interface PrototypeFacility {
  facility: Facility
  /** 选中的真实入口节点；部分设施没有显式入口映射时使用最近节点。 */
  anchor: RouteNode
  accessNodeId: string
  /** 设施自身在 V5 平面数据中的落点，用于 pin 和标签。 */
  point: WorldPoint
  elevationMeters: number
}

export interface PrototypeRoute {
  candidate: RouteCandidate
  selected: boolean
}

const buildingCache = new Map<string, PrototypeBuilding>()

export function prototypeBuilding(id: string): PrototypeBuilding | undefined {
  if (buildingCache.has(id)) return buildingCache.get(id)
  const building = BUILDING_MAP[id]
  if (!building) return undefined
  const footprint = buildingFootprint(building)
  const perimeter = groundedPlanPoints([...footprint, footprint[0]], 0)
  const samples = perimeter.map(point => point.y / ELEVATION_SCALE)
  const maxMeters = Math.max(...samples)
  const minMeters = Math.min(...samples)
  // Level floor slab above the perimeter, with a foundation down to its lowest sample.
  const baseMeters = maxMeters
  const floorOffset = (0.08 + (building.plinth ?? 0)) * WORLD_SCALE
  const result: PrototypeBuilding = {
    building,
    footprint,
    baseMeters,
    foundationMin: minMeters,
    get baseY() { return elevationY(baseMeters) + floorOffset },
    heightWorld: building.height * WORLD_SCALE,
  }
  buildingCache.set(id, result)
  return result
}

export const PROTOTYPE_BUILDINGS: PrototypeBuilding[] = PROTOTYPE_BUILDING_IDS
  .map((id) => prototypeBuilding(id))
  .filter((value): value is PrototypeBuilding => Boolean(value))

const nodeById = new Map(campusRoadGraph.nodes.map((node) => [node.id, node]))

export function prototypeNode(id: string): RouteNode | undefined {
  return nodeById.get(id)
}

/** 完整 V5 路网；端点全部位于校园边界内。 */
export const PROTOTYPE_EDGES: typeof campusRoadGraph.edges = campusRoadGraph.edges.filter((edge) => {
  const from = nodeById.get(edge.from)
  const to = nodeById.get(edge.to)
  return Boolean(from && to && inPrototypeBounds(from, 4) && inPrototypeBounds(to, 4))
})

export const PROTOTYPE_ROAD_EDGES: RouteEdge[] = PROTOTYPE_EDGES.filter(
  (edge) => edge.kind === 'walkway',
)

export const PROTOTYPE_STAIR_EDGES: RouteEdge[] = PROTOTYPE_EDGES.filter(
  (edge) => edge.kind === 'stairs',
)

export const PROTOTYPE_ELEVATOR_EDGES: RouteEdge[] = PROTOTYPE_EDGES.filter(
  (edge) => edge.kind === 'elevator',
)

function nearestNode(x: number, y: number) {
  let best: RouteNode | undefined
  let bestDistance = Infinity
  for (const node of campusRoadGraph.nodes) {
    const distance = (node.x - x) ** 2 + (node.y - y) ** 2
    if (distance < bestDistance) {
      best = node
      bestDistance = distance
    }
  }
  return best
}

export const PROTOTYPE_FACILITIES: PrototypeFacility[] = FACILITIES
  .map((facility) => {
    const access = facilityRouteAccess[facility.id]
    const anchor = (access ? nodeById.get(access.nodeId) : undefined) ?? nearestNode(facility.x, facility.y)
    if (!anchor) return undefined
    const elevationMeters = terrainElevation(facility.x, facility.y)
    return {
      facility,
      anchor,
      accessNodeId: anchor.id,
      elevationMeters,
      get point() { return planToWorld(anchor.x, anchor.y, groundHeight(anchor.x, anchor.y)) },
    }
  })
  .filter((value): value is PrototypeFacility => Boolean(value))

export function planPrototypeRoutes(
  closedEdgeIds: ReadonlySet<string> = new Set(),
  preferences: RoutePreferences = defaultPreferences,
): RouteCandidate[] {
  const result = planRoutes(campusRoadGraph, 'south-out', 'library', preferences, closedEdgeIds)
  return result.status === 'ok' ? result.candidates : []
}

export function localRetainingWalls(): RetainingWall[] {
  return RETAINING_WALLS.filter((wall) => wall.top.some((point) => inPrototypeBounds(point, 0)))
}

export function localCourtyards(): CampusCourtyard[] {
  return COURTYARDS
}

export function localPlazas(): EntryPlaza[] {
  return ENTRY_PLAZAS
}

export function localTrees(): TreeShape[] {
  return TREES
}

export function localGardenBeds(): (typeof GARDEN_BEDS)[number][] {
  return GARDEN_BEDS
}

export function localBounds2D(): PolygonBounds {
  return {
    minX: CAMPUS_BOUNDS.minX,
    maxX: CAMPUS_BOUNDS.maxX,
    minY: CAMPUS_BOUNDS.minY,
    maxY: CAMPUS_BOUNDS.maxY,
  }
}

export const PROTOTYPE_CLOSED_RAMP = new Set(['library-ramp'])
