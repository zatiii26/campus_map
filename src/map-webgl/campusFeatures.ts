import * as THREE from 'three'
import { COURTS, GATES, PLAZA, SKYBRIDGES } from '../data/campus.ts'
import { createBox, flatPlanShape } from './geometry.ts'
import { CAMPUS_BOUNDS, GRID_X, GRID_Z, groundHeight, ELEVATION_SCALE, WORLD_SCALE, planToWorld } from './sceneData.ts'
import type { PrototypeMaterials } from './materials.ts'

/** 完整的校园公共空间：中心广场、运动场、水面、校门和空中连桥。 */
export function createCampusFeatures(materials: PrototypeMaterials) {
  const group = new THREE.Group()
  group.name = 'campus-features'

  const plaza = createDrapedEllipse(
    PLAZA.cx,
    PLAZA.cy,
    PLAZA.outer,
    PLAZA.outer * 0.78,
    materials.plazaPaving,
    0.026,
    64,
  )
  group.add(plaza)
  const inner = createDrapedEllipse(
    PLAZA.cx,
    PLAZA.cy,
    PLAZA.r,
    PLAZA.r * 0.74,
    materials.plazaLawn,
    0.04,
    56,
  )
  group.add(inner)

  for (const court of COURTS) {
    const points = ellipse(
      court.x + court.w / 2,
      court.y + court.h / 2,
      court.w / 2,
      court.h / 2,
      40,
    )
    const y = groundHeight(court.x + court.w / 2, court.y + court.h / 2) * ELEVATION_SCALE + 0.04
    group.add(flatPlanShape(points, court.type === 'water' ? materials.water : materials.track, y))
  }

  for (const gate of GATES) {
    const world = planToWorld(gate.x, gate.y, groundHeight(gate.x, gate.y))
    const half = gate.width * WORLD_SCALE / 2
    const horizontal = gate.axis === 'x'
    const pylon = 0.24
    for (const sign of [-1, 1]) {
      const x = world.x + (horizontal ? half * sign : 0)
      const z = world.z + (horizontal ? 0 : half * sign)
      group.add(createBox(pylon, 1.1, pylon, materials.stone, {
        x, y: world.y + 0.55, z,
      }))
    }
    const beam = createBox(
      horizontal ? half * 2 : 0.18,
      0.18,
      horizontal ? 0.18 : half * 2,
      materials.metal,
      { x: world.x, y: world.y + 1.14, z: world.z },
    )
    group.add(beam)
  }

  for (const bridge of SKYBRIDGES) {
    const from = planToWorld(bridge.from.x, bridge.from.y, groundHeight(bridge.from.x, bridge.from.y))
    const to = planToWorld(bridge.to.x, bridge.to.y, groundHeight(bridge.to.x, bridge.to.y))
    const dx = to.x - from.x
    const dz = to.z - from.z
    const length = Math.hypot(dx, dz)
    if (length < 0.2) continue
    const angle = Math.atan2(dx, dz)
    const height = Math.max(from.y, to.y) + bridge.deckHeight * WORLD_SCALE
    const deck = createBox(bridge.width * WORLD_SCALE, 0.22, length, materials.stoneLight, {
      x: (from.x + to.x) / 2,
      y: height,
      z: (from.z + to.z) / 2,
    }, angle)
    deck.castShadow = true
    group.add(deck)
    const rail = createBox(bridge.width * WORLD_SCALE, 0.8, 0.1, materials.glass, {
      x: (from.x + to.x) / 2,
      y: height + 0.44,
      z: (from.z + to.z) / 2 + 0.25,
    }, angle)
    rail.castShadow = false
    group.add(rail)
  }

  return group
}

/**
 * 广场不能是悬在路口上的平面圆盘。这里把椭圆网格的每个顶点
 * 采样到同一地形高程函数，保证主路、路线和广场铺装连续。
 */
export function createDrapedEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  material: THREE.Material,
  lift: number,
  segments = 64,
) {
  return createDrapedPaving(ellipse(cx, cy, rx, ry, segments), material, lift)
}

// The courtyard outlines and ellipse rings use convex, counterclockwise polygons.
export function createDrapedPaving(boundary: readonly {x: number; y: number}[], material: THREE.Material, lift: number) {
  const positions: number[] = []
  const xs = boundary.map(p => p.x), ys = boundary.map(p => p.y)
  const minX = Math.min(...xs), maxX = Math.max(...xs)
  const minY = Math.min(...ys), maxY = Math.max(...ys)
  const width = CAMPUS_BOUNDS.maxX / GRID_X
  const depth = CAMPUS_BOUNDS.maxY / GRID_Z
  // Clip each terrain triangle to the plaza outline. All new vertices stay
  // on that triangle's plane, including where the two ground gradients meet.
  type Point = { x: number; y: number }
  function addTriangle(triangle: Point[]) {
    let polygon = triangle
    for (let k = 0; k < boundary.length && polygon.length; k++) {
      const a = boundary[k], b = boundary[(k + 1) % boundary.length]
      const side = (p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
      const clipped: Point[] = []
      for (let n = 0; n < polygon.length; n++) {
        const p = polygon[n], q = polygon[(n + 1) % polygon.length]
        const first = side(p), second = side(q)
        if (first >= 0) clipped.push(p)
        if ((first >= 0) !== (second >= 0)) {
          const t = first / (first - second)
          clipped.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) })
        }
      }
      polygon = clipped
    }
    for (let n = 2; n < polygon.length; n++) {
      for (const p of [polygon[0], polygon[n - 1], polygon[n]]) {
        const v = planToWorld(p.x, p.y, groundHeight(p.x, p.y))
        v.y += lift * WORLD_SCALE
        positions.push(v.x, v.y, v.z)
      }
    }
  }
  for (let j = Math.floor(minY / depth); j < maxY / depth; j++) {
    for (let i = Math.floor(minX / width); i < maxX / width; i++) {
      const a = { x: i * width, y: j * depth }, d = { x: a.x + width, y: a.y + depth }
      const b = { x: d.x, y: a.y }, c = { x: a.x, y: d.y }
      addTriangle([a, b, c])
      addTriangle([b, d, c])
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  return mesh
}

function ellipse(cx: number, cy: number, rx: number, ry: number, count: number) {
  return Array.from({ length: count }, (_, index) => {
    const angle = index / count * Math.PI * 2
    return { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry }
  })
}
