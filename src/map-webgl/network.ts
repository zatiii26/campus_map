import * as THREE from 'three'
import {
  PROTOTYPE_ELEVATOR_EDGES,
  PROTOTYPE_ROAD_EDGES,
  PROTOTYPE_STAIR_EDGES,
  WORLD_SCALE, groundHeight, ELEVATION_SCALE,
  planToWorld,
  groundedPlanPoints,
  type PrototypeBuilding,
  type WorldPoint,
} from './sceneData'
import { campusRoadSurfaces, edgeGeometry } from '../map-route/roadGeometry'
import { routeNodesById } from '../map-route/campusRoadGraph'
import {
  createBox,
  createRibbon,
  offsetWorldPoints,
  planPointsToWorld,
  sampleWorldPolyline,
  tangentAt,
  tubeFromWorldPoints,
} from './geometry'
import type { PrototypeMaterials } from './materials'

export interface NetworkVisual {
  group: THREE.Group
  elevatorLabel?: { name: string; position: THREE.Vector3 }
  stairLabel?: { name: string; position: THREE.Vector3 }
}

const surfaceById = new Map(campusRoadSurfaces.map((surface) => [surface.id, surface]))
const UP = new THREE.Vector3(0, 1, 0)

export function createNetwork(materials: PrototypeMaterials): NetworkVisual {
  const group = new THREE.Group()
  group.name = 'network'

  for (const edge of PROTOTYPE_ROAD_EDGES) {
    const surface = surfaceById.get(edge.id)
    if (!surface) continue
    const points = groundedPlanPoints(edgeGeometry(edge), 0.88)
    const width = surface.width * WORLD_SCALE * 1.5
    const material = edge.slopePercent >= 3.6
      ? materials.ramp
      : edge.main
        ? materials.roadMain
        : materials.roadSecondary
    const casing = createRibbon(
      points.map((point) => ({ ...point, y: point.y - 0.022 })),
      width + 0.04,
      materials.curb,
      0.045, true, 0, 0.09,
    )
    casing.name = `curb-${edge.id}`
    group.add(casing)
    const mesh = createRibbon(points, width, material, 0.08, true)
    const distances = [0]
    for (let i = 1; i < points.length; i++) {
      distances.push(distances[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z))
    }
    const length = distances[distances.length - 1]
    const pavingEdge = new Float32Array(points.length * 8)
    distances.forEach((distance, i) => {
      const fade = Math.min(1, Math.min(distance, length - distance) / width)
      pavingEdge.set([-1, fade, 1, fade, -1, fade, 1, fade], i * 8)
    })
    mesh.geometry.setAttribute('pavingEdge', new THREE.BufferAttribute(pavingEdge, 2))
    mesh.name = `road-${edge.id}`
    group.add(mesh)
    if (edge.slopePercent >= 4) {
      group.add(createEdgeCurbs(points, width, materials))
      group.add(createGuardrail(points, width, materials))
    }
  }

  let stairLabel: NetworkVisual['stairLabel'] | undefined
  for (const edge of PROTOTYPE_STAIR_EDGES) {
    const points = groundedPlanPoints(edgeGeometry(edge), 0.88)
    const width = Math.max((surfaceById.get(edge.id)?.width ?? 2.2) * WORLD_SCALE, 1.02)
    group.add(createStairs(points, width, edge.meters, materials))
    group.add(createEdgeCurbs(points, width + 0.2, materials))
    group.add(createGuardrail(points, width + 0.24, materials, 0.56))
    if (!stairLabel) {
      const middle = points[Math.floor(points.length / 2)]
      stairLabel = {
        name: '图书馆南侧台阶',
        position: new THREE.Vector3(middle.x, middle.y + 0.85, middle.z),
      }
    }
  }

  let elevatorLabel: NetworkVisual['elevatorLabel'] | undefined
  for (const edge of PROTOTYPE_ELEVATOR_EDGES) {
    const node = routeNodesById.get(edge.from) ?? routeNodesById.get(edge.to)
    if (!node) continue
    const point = planToWorld(node.x, node.y, groundHeight(node.x, node.y))
    const landing = groundedPlanPoints(edgeGeometry(edge), 0.88)
    group.add(createRibbon(landing, 0.54, materials.stoneLight, 0.06, true))
    const tower = createElevatorTower(point, materials, Math.abs(edge.toElevation - edge.fromElevation) * ELEVATION_SCALE + 0.7)
    group.add(tower.group)
    elevatorLabel = { name: '图书馆升降平台', position: tower.labelPosition }
  }

  return { group, elevatorLabel, stairLabel }
}

function createEdgeCurbs(points: readonly WorldPoint[], width: number, materials: PrototypeMaterials) {
  const group = new THREE.Group()
  group.name = 'edge-curbs'
  for (const offset of [width / 2 + 0.03, -width / 2 - 0.03]) {
    const side = offsetWorldPoints(points, offset).map((point) => ({ ...point, y: point.y + 0.06 }))
    const curb = createRibbon(side, 0.2, materials.stone, 0.08, true)
    group.add(curb)
  }
  return group
}

function createGuardrail(
  points: readonly WorldPoint[],
  width: number,
  materials: PrototypeMaterials,
  height = 0.72,
) {
  const group = new THREE.Group()
  group.name = 'guardrail'
  const offsets = [width / 2 - 0.04, -width / 2 + 0.04]
  for (const offset of offsets) {
    const sidePoints = offsetWorldPoints(points, offset)
    const railPoints = sidePoints.map((point) => ({
      ...point,
      y: point.y + height,
    }))
    const rail = tubeFromWorldPoints(railPoints, 0.035, materials.metal, 42)
    if (rail) group.add(rail)
    const sampled = sampleWorldPolyline(sidePoints, Math.max(2, Math.ceil(points.reduce((length, p, i) => i ? length + Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) : 0, 0) / 1.8)))
    for (const point of sampled) {
      const post = createBox(0.055, height, 0.055, materials.metal, {
        x: point.x,
        y: point.y + height / 2,
        z: point.z,
      })
      post.castShadow = false
      group.add(post)
    }
  }
  return group
}

function createStairs(points: readonly WorldPoint[], width: number, meters: number, materials: PrototypeMaterials) {
  const group = new THREE.Group()
  group.name = 'stairs'
  const count = Math.max(3, Math.round(meters / 2.6))
  const samples = sampleWorldPolyline(points, count)
  for (let index = 0; index < samples.length - 1; index++) {
    const start = samples[index]
    const end = samples[index + 1]
    const run = Math.hypot(end.x - start.x, end.z - start.z)
    const riser = Math.max(0.09, Math.abs(end.y - start.y))
    const angle = Math.atan2(end.x - start.x, end.z - start.z)
    const step = createBox(width, riser + 0.025, Math.max(0.18, run + 0.02), materials.stoneLight, {
      x: (start.x + end.x) / 2,
      y: Math.max(start.y, end.y) - riser / 2,
      z: (start.z + end.z) / 2,
    }, angle)
    group.add(step)
  }
  return group
}

function createElevatorTower(point: WorldPoint, materials: PrototypeMaterials, height: number) {
  const group = new THREE.Group()
  group.name = 'elevator-tower'
  const side = 0.95
  const base = point.y
  const glass = materials.elevatorGlass
  const metal = materials.metal
  const top = base + height
  for (const x of [-side / 2, side / 2]) {
    for (const z of [-side / 2, side / 2]) {
      group.add(createBox(0.1, height, 0.1, metal, { x: point.x + x, y: base + height / 2, z: point.z + z }))
    }
  }
  const panels = [
    { x: point.x, z: point.z + side / 2, w: side, d: 0.04 },
    { x: point.x, z: point.z - side / 2, w: side, d: 0.04 },
    { x: point.x + side / 2, z: point.z, w: 0.04, d: side },
    { x: point.x - side / 2, z: point.z, w: 0.04, d: side },
  ]
  for (const panel of panels) {
    group.add(createBox(panel.w, height - 0.2, panel.d, glass, { x: panel.x, y: base + height / 2, z: panel.z }))
  }
  group.add(createBox(side + 0.16, 0.12, side + 0.16, materials.stoneLight, { x: point.x, y: top + 0.06, z: point.z }))
  group.add(createBox(side + 0.22, 0.16, side + 0.22, materials.stone, { x: point.x, y: base + 0.08, z: point.z }))
  group.add(createBox(side * 0.64, 0.07, side * 0.64, materials.metal, { x: point.x, y: top - 0.1, z: point.z }))
  // 内部升降平台
  group.add(createBox(side * 0.58, 0.09, side * 0.58, materials.stoneLight, { x: point.x, y: base + 0.9, z: point.z }))
  const labelPosition = new THREE.Vector3(point.x, top + 0.4, point.z)
  return { group, labelPosition }
}

