import { createDrapedEllipse, createDrapedPaving } from './campusFeatures'
import * as THREE from 'three'
import { LAWNS } from '../data/campus'
import {
  GRID_X as SEGMENTS_X, GRID_Z as SEGMENTS_Z, groundHeight,
  ELEVATION_SCALE,
  PROTOTYPE_BOUNDS,
  WORLD_SCALE,
  localCourtyards,
  localPlazas,
  localRetainingWalls,
  planToWorld,
  worldX,
  worldZ,
} from './sceneData'
import { createBox, flatPlanShape } from './geometry'
import type { PrototypeMaterials } from './materials'

import { campusPalette, type VisualPalette } from './visualPalette'

function terrainColor(elevation: number, dx: number, dz: number, [low, mid, high]: THREE.Color[]) {
  const t = THREE.MathUtils.clamp(elevation / 11, 0, 1)
  const base = t < 0.55 ? low.clone().lerp(mid, t / 0.55) : mid.clone().lerp(high, (t - 0.55) / 0.45)
  const shade = THREE.MathUtils.clamp(1 + (dx - dz) * 0.70 - Math.hypot(dx, dz) * 0.22, 0.86, 1.07)
  base.multiplyScalar(shade)
  return base
}

export function createTerrain(materials: PrototypeMaterials, palette: VisualPalette = campusPalette) {
  const meadow = new THREE.Color('#c5d7af')
  const lawnGreen = new THREE.Color('#9ebc8d')
  const gradient = palette.terrain.map(color => new THREE.Color(color))
  const group = new THREE.Group()
  group.name = 'terrain'

  const minX = PROTOTYPE_BOUNDS.minX
  const maxX = PROTOTYPE_BOUNDS.maxX
  const minY = PROTOTYPE_BOUNDS.minY
  const maxY = PROTOTYPE_BOUNDS.maxY
  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  let lowest = Infinity

  for (let j = 0; j <= SEGMENTS_Z; j++) {
    const y = minY + (maxY - minY) * j / SEGMENTS_Z
    for (let i = 0; i <= SEGMENTS_X; i++) {
      const x = minX + (maxX - minX) * i / SEGMENTS_X
      const elevation = groundHeight(x, y)
      lowest = Math.min(lowest, elevation)
      const point = planToWorld(x, y, elevation)
      positions.push(point.x, point.y, point.z)
      const dx = (groundHeight(x + 3, y) - groundHeight(x - 3, y)) / 6
      const dz = (groundHeight(x, y + 3) - groundHeight(x, y - 3)) / 6
      const color = terrainColor(elevation, dx, dz, gradient)
      // Tint the existing survey-plan lawns without changing any ground samples.
      for (const lawn of LAWNS) {
        const inset = Math.min(x - lawn.x, y - lawn.y, lawn.x + lawn.w - x, lawn.y + lawn.h - y)
        if (inset <= 0) continue
        color.lerp(lawn.alt ? meadow : lawnGreen, 0.23 * THREE.MathUtils.smoothstep(inset, 0, 5))
        break
      }
      colors.push(color.r, color.g, color.b)
    }
  }

  for (let j = 0; j < SEGMENTS_Z; j++) {
    for (let i = 0; i < SEGMENTS_X; i++) {
      const a = j * (SEGMENTS_X + 1) + i
      const b = a + 1
      const c = a + SEGMENTS_X + 1
      const d = c + 1
      indices.push(a, c, b, b, c, d)
    }
  }

  // Close the sand-table sides along the actual outer row of terrain vertices.
  const perimeter: number[] = []
  const stride = SEGMENTS_X + 1
  for (let i = 0; i < SEGMENTS_X; i++) perimeter.push(i)
  for (let j = 0; j < SEGMENTS_Z; j++) perimeter.push(j * stride + SEGMENTS_X)
  for (let i = SEGMENTS_X; i > 0; i--) perimeter.push(SEGMENTS_Z * stride + i)
  for (let j = SEGMENTS_Z; j > 0; j--) perimeter.push(j * stride)
  const skirt = positions.length / 3
  perimeter.forEach((vertex, i) => {
    const [x, y, z] = positions.slice(vertex * 3, vertex * 3 + 3)
    positions.push(x, y, z, x, lowest * ELEVATION_SCALE - 0.06, z)
    colors.push(0.42, 0.43, 0.29, 0.29, 0.30, 0.22)
    const a = skirt + 2 * i, b = skirt + 2 * ((i + 1) % perimeter.length)
    indices.push(a, b, a + 1, b, b + 1, a + 1)
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const terrain = new THREE.Mesh(geometry, materials.terrain)
  terrain.receiveShadow = true
  group.add(terrain)

  const width = (maxX - minX) * WORLD_SCALE
  const depth = (maxY - minY) * WORLD_SCALE
  const baseBottom = lowest * ELEVATION_SCALE - 0.15
  const baseTop = lowest * ELEVATION_SCALE - 0.045
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(width + 1.4, baseTop - baseBottom, depth + 1.4),
    materials.base,
  )
  plinth.position.set(0, (baseTop + baseBottom) / 2, 0)
  plinth.receiveShadow = true
  plinth.castShadow = true
  group.add(plinth)

  const rim = createBox(width + 1.6, 0.08, depth + 1.6, materials.baseSide, { x: 0, y: baseTop, z: 0 })
  rim.castShadow = false
  group.add(rim)

  createRetainingWalls(group, materials)
  createPlazas(group, materials)
  createCourtyards(group, materials)
  return group
}

function createRetainingWalls(group: THREE.Group, materials: PrototypeMaterials) {
  for (const wall of localRetainingWalls()) {
    const positions: number[] = []
    const indices: number[] = []
    let offset = 0
    for (let index = 1; index < wall.top.length; index++) {
      const a = wall.top[index - 1]
      const b = wall.top[index]
      const aw = planToWorld(a.x, a.y)
      const bw = planToWorld(b.x, b.y)
      const topA = groundHeight(a.x, a.y) * ELEVATION_SCALE + 0.04
      const topB = groundHeight(b.x, b.y) * ELEVATION_SCALE + 0.04
      const bottomA = topA - wall.drop * ELEVATION_SCALE
      const bottomB = topB - wall.drop * ELEVATION_SCALE
      positions.push(
        aw.x, topA, aw.z, bw.x, topB, bw.z,
        aw.x, bottomA, aw.z, bw.x, bottomB, bw.z,
      )
      const start = offset
      indices.push(start, start + 2, start + 1, start + 1, start + 2, start + 3)
      offset += 4

      const length = Math.hypot(bw.x - aw.x, bw.z - aw.z)
      const rotation = Math.atan2(bw.x - aw.x, bw.z - aw.z)
      const cap = createBox(0.18, 0.1, Math.hypot(length, topB - topA), materials.stoneLight, {
        x: (aw.x + bw.x) / 2,
        y: (topA + topB) / 2 + 0.03,
        z: (aw.z + bw.z) / 2,
      }, rotation)
      cap.rotateX(-Math.atan2(topB - topA, length))
      cap.castShadow = false
      group.add(cap)
    }
    if (!positions.length) continue
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, materials.stone)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.name = wall.id
    group.add(mesh)
  }
}

function createPlazas(group: THREE.Group, materials: PrototypeMaterials) {
  for (const plaza of localPlazas()) {
    const mesh = createDrapedEllipse(plaza.cx, plaza.cy, plaza.rx, plaza.ry, materials.stoneLight, 0.2, 32)
    group.add(mesh)
  }
}

function createCourtyards(group: THREE.Group, materials: PrototypeMaterials) {
  for (const courtyard of localCourtyards()) {
    const mesh = createDrapedPaving(courtyard.points, courtyard.paving === 'garden' ? materials.grass : materials.stoneLight, 0.12)
    mesh.name = courtyard.id
    mesh.receiveShadow = true
    group.add(mesh)
  }
}


export function localWorldExtent() {
  return {
    width: (PROTOTYPE_BOUNDS.maxX - PROTOTYPE_BOUNDS.minX) * WORLD_SCALE,
    depth: (PROTOTYPE_BOUNDS.maxY - PROTOTYPE_BOUNDS.minY) * WORLD_SCALE,
    center: { x: worldX((PROTOTYPE_BOUNDS.minX + PROTOTYPE_BOUNDS.maxX) / 2), z: worldZ((PROTOTYPE_BOUNDS.minY + PROTOTYPE_BOUNDS.maxY) / 2) },
  }
}
