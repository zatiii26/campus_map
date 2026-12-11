import * as THREE from 'three'
import type { MapPoint } from '../map-route/campusRoadGraph'
import { CAMPUS_BOUNDS, WORLD_SCALE, ELEVATION_SCALE, groundHeight, planToWorld, worldX, worldZ, type WorldPoint } from './sceneData.ts'

export function shapeFromPlan(points: readonly MapPoint[]) {
  const shape = new THREE.Shape()
  points.forEach((point, index) => {
    const x = worldX(point.x)
    const y = -worldZ(point.y)
    if (index === 0) shape.moveTo(x, y)
    else shape.lineTo(x, y)
  })
  shape.closePath()
  return shape
}

export function extrudePlan(
  points: readonly MapPoint[],
  depth: number,
  material: THREE.Material,
  baseY: number,
  options: { castShadow?: boolean; receiveShadow?: boolean; capMaterial?: THREE.Material } = {},
) {
  const geometry = new THREE.ExtrudeGeometry(shapeFromPlan(points), {
    depth,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 10,
  })
  geometry.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(geometry, options.capMaterial ? [options.capMaterial, material] : material)
  mesh.position.y = baseY
  mesh.castShadow = options.castShadow ?? true
  mesh.receiveShadow = options.receiveShadow ?? true
  return mesh
}

export function flatPlanShape(
  points: readonly MapPoint[],
  material: THREE.Material,
  y: number,
) {
  const geometry = new THREE.ShapeGeometry(shapeFromPlan(points))
  geometry.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = y
  mesh.receiveShadow = true
  return mesh
}

export function planPointToWorld(point: MapPoint, elevation = 0): WorldPoint {
  return planToWorld(point.x, point.y, elevation)
}

export function planPointsToWorld(points: readonly { x: number; y: number; elevation: number }[], lift = 0): WorldPoint[] {
  return points.map((point) => planToWorld(point.x, point.y, point.elevation + lift))
}

export function polylineWorld(points: readonly { x: number; y: number; elevation: number }[], lift = 0) {
  return planPointsToWorld(points, lift)
}

function xzNormal(points: readonly WorldPoint[], index: number) {
  const previous = points[Math.max(0, index - 1)]
  const next = points[Math.min(points.length - 1, index + 1)]
  const dx = next.x - previous.x
  const dz = next.z - previous.z
  const length = Math.hypot(dx, dz) || 1
  return { x: -dz / length, z: dx / length }
}

function surfaceY(x: number, z: number) {
  return groundHeight(x / WORLD_SCALE + CAMPUS_BOUNDS.maxX / 2, z / WORLD_SCALE + CAMPUS_BOUNDS.maxY / 2) * ELEVATION_SCALE
}

export function offsetWorldPoints(points: readonly WorldPoint[], offset: number) {
  return points.map((point, index) => {
    const normal = xzNormal(points, index)
    const x = point.x + normal.x * offset
    const z = point.z + normal.z * offset
    return { x, y: point.y + surfaceY(x, z) - surfaceY(point.x, point.z), z }
  })
}

/**
 * 生成有厚度的三维道路带。顶面沿中心线高程，侧面给道路一点实体厚度。
 * 不使用贴图，因此路缘和铺装变化靠几何与颜色。
 */
export function ribbonGeometry(points: readonly WorldPoint[], width: number, thickness = 0.08, drape = false, dash = 0, shoulder = 0) {
  let distance = 0
  const positions: number[] = []
  const indices: number[] = []
  const half = width / 2
  const stride = 4

  points.forEach((point, index) => {
    const normal = xzNormal(points, index)
    const left = { x: point.x + normal.x * half, z: point.z + normal.z * half }
    const right = { x: point.x - normal.x * half, z: point.z - normal.z * half }
    const height = (side: { x: number; z: number }) => drape ? point.y + surfaceY(side.x, side.z) - surfaceY(point.x, point.z) : point.y
    const ly = height(left), ry = height(right)
    const toeLeft = { x: left.x + normal.x * shoulder, z: left.z + normal.z * shoulder }
    const toeRight = { x: right.x - normal.x * shoulder, z: right.z - normal.z * shoulder }
    positions.push(
      left.x, ly, left.z,
      right.x, ry, right.z,
      toeLeft.x, shoulder ? surfaceY(toeLeft.x, toeLeft.z) - 0.003 : ly - thickness, toeLeft.z,
      toeRight.x, shoulder ? surfaceY(toeRight.x, toeRight.z) - 0.003 : ry - thickness, toeRight.z,
    )
    if (index === 0) return
    const last = points[index - 1]
    const length = Math.hypot(point.x - last.x, point.z - last.z)
    distance += length
    if (dash && Math.floor((distance - length / 2) / dash) % 2) return
    const previous = (index - 1) * stride
    const current = index * stride
    // 顶面
    indices.push(previous, current, previous + 1, previous + 1, current, current + 1)
    // 左、右侧面（厚度只用于让道路边缘有一点实体感）
    indices.push(previous + 2, previous, current, previous + 2, current, current + 2)
    indices.push(previous + 1, previous + 3, current + 3, previous + 1, current + 3, current + 1)
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

export function createRibbon(
  points: readonly WorldPoint[],
  width: number,
  material: THREE.Material,
  thickness = 0.08,
  drape = false,
  dash = 0,
  shoulder = 0,
) {
  const mesh = new THREE.Mesh(ribbonGeometry(points, width, thickness, drape, dash, shoulder), material)
  mesh.castShadow = false
  mesh.receiveShadow = true
  return mesh
}

export function tubeFromWorldPoints(points: readonly WorldPoint[], radius: number, material: THREE.Material, segments = 56) {
  if (points.length < 2) return undefined
  const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(point.x, point.y, point.z)))
  const geometry = new THREE.TubeGeometry(curve, Math.max(segments, points.length * 3), radius, 4, false)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = false
  mesh.receiveShadow = false
  return mesh
}

export function createBox(
  width: number,
  height: number,
  depth: number,
  material: THREE.Material,
  position: { x: number; y: number; z: number },
  rotationY = 0,
) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
  mesh.position.set(position.x, position.y, position.z)
  mesh.rotation.y = rotationY
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** 对折线做等距采样，保留高程。用于台阶踏步。 */
export function sampleWorldPolyline(points: readonly WorldPoint[], count: number) {
  if (points.length < 2) return []
  const lengths = points.slice(1).map((point, index) =>
    Math.hypot(point.x - points[index].x, point.y - points[index].y, point.z - points[index].z))
  const total = lengths.reduce((sum, value) => sum + value, 0)
  if (total === 0) return []
  const result: WorldPoint[] = []
  for (let step = 0; step <= count; step++) {
    const target = total * step / count
    let travelled = 0
    let index = 0
    while (index < lengths.length - 1 && travelled + lengths[index] < target) {
      travelled += lengths[index]
      index++
    }
    const ratio = Math.min(1, Math.max(0, (target - travelled) / (lengths[index] || 1)))
    const start = points[index]
    const end = points[index + 1]
    result.push({
      x: start.x + (end.x - start.x) * ratio,
      y: start.y + (end.y - start.y) * ratio,
      z: start.z + (end.z - start.z) * ratio,
    })
  }
  return result
}

export function tangentAt(points: readonly WorldPoint[], index: number) {
  const previous = points[Math.max(0, index - 1)]
  const next = points[Math.min(points.length - 1, index + 1)]
  return Math.atan2(next.x - previous.x, next.z - previous.z)
}

export function disposeGeometryOnly(object: THREE.Object3D) {
  object.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments || child instanceof THREE.Line) {
      child.geometry.dispose()
    }
  })
  object.removeFromParent()
}
