import * as THREE from 'three'
import { terrainElevation } from '../map-route/terrainData'
import {
  WORLD_SCALE, groundHeight,
  localGardenBeds,
  localTrees,
  planToWorld,
} from './sceneData'
import { createBox } from './geometry'
import type { PrototypeMaterials } from './materials'

export function createLandscape(materials: PrototypeMaterials) {
  const group = new THREE.Group()
  group.name = 'landscape'
  addTrees(group, materials)
  addGardenBeds(group, materials)
  addBenches(group, materials)
  return group
}

function addTrees(group: THREE.Group, materials: PrototypeMaterials) {
  const trees = localTrees()
  if (!trees.length) return
  const deep = trees.filter((tree) => tree.tone === 'deep')
  const light = trees.filter((tree) => tree.tone !== 'deep')
  const trunkGeometry = new THREE.CylinderGeometry(1, 1.25, 1, 6)
  const crownGeometry = new THREE.IcosahedronGeometry(1, 1)
  const trunks = new THREE.InstancedMesh(trunkGeometry, materials.treeTrunk, trees.length)
  const crowns = deep.length ? new THREE.InstancedMesh(crownGeometry, materials.treeCanopy, deep.length) : undefined
  const lightCrowns = light.length ? new THREE.InstancedMesh(crownGeometry, materials.treeCanopyLight, light.length) : undefined
  const matrix = new THREE.Matrix4()
  const trunkHeight = 0.34
  const writeCrown = (tree: typeof trees[number], index: number, target: THREE.InstancedMesh) => {
    const point = planToWorld(tree.x, tree.y, groundHeight(tree.x, tree.y))
    const radius = Math.max(0.18, tree.r * WORLD_SCALE * 0.64)
    matrix.compose(
      new THREE.Vector3(point.x, point.y + trunkHeight + 0.55, point.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2 * index, 0.5 * index, 0)),
      new THREE.Vector3(radius, radius * 0.82, radius),
    )
    target.setMatrixAt(index, matrix)
  }
  trees.forEach((tree, index) => {
    const point = planToWorld(tree.x, tree.y, groundHeight(tree.x, tree.y))
    matrix.compose(
      new THREE.Vector3(point.x, point.y + trunkHeight / 2, point.z),
      new THREE.Quaternion(),
      new THREE.Vector3(0.035, trunkHeight, 0.035),
    )
    trunks.setMatrixAt(index, matrix)
  })
  if (crowns) deep.forEach((tree, index) => writeCrown(tree, index, crowns))
  if (lightCrowns) light.forEach((tree, index) => writeCrown(tree, index, lightCrowns))
  const meshes: THREE.InstancedMesh[] = [trunks]
  if (crowns) meshes.push(crowns)
  if (lightCrowns) meshes.push(lightCrowns)
  meshes.forEach((mesh) => {
    mesh.instanceMatrix.needsUpdate = true
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  })
}

function addGardenBeds(group: THREE.Group, materials: PrototypeMaterials) {
  for (const bed of localGardenBeds()) {
    const point = planToWorld(bed.cx, bed.cy, groundHeight(bed.cx, bed.cy) + 0.025)
    const outer = new THREE.Mesh(new THREE.CircleGeometry(1, 28), materials.stone)
    outer.rotation.x = -Math.PI / 2
    outer.scale.set(bed.rx * WORLD_SCALE, bed.ry * WORLD_SCALE, 1)
    outer.position.set(point.x, point.y, point.z)
    outer.receiveShadow = true
    group.add(outer)
    const inner = new THREE.Mesh(new THREE.CircleGeometry(1, 28), materials.grass)
    inner.rotation.x = -Math.PI / 2
    inner.scale.set(bed.rx * WORLD_SCALE * 0.86, bed.ry * WORLD_SCALE * 0.8, 1)
    inner.position.set(point.x, point.y + 0.01, point.z)
    inner.receiveShadow = true
    group.add(inner)
  }
}

function addBenches(group: THREE.Group, materials: PrototypeMaterials) {
  const library = planToWorld(198, 248, groundHeight(198, 248) + 0.08)
  for (const offset of [-1.2, 1.2]) {
    const seat = createBox(0.9, 0.08, 0.28, materials.wood, {
      x: library.x + offset,
      y: library.y + 0.22,
      z: library.z,
    })
    group.add(seat)
    for (const dx of [-0.3, 0.3]) {
      group.add(createBox(0.06, 0.2, 0.24, materials.metal, {
        x: library.x + offset + dx,
        y: library.y + 0.11,
        z: library.z,
      }))
    }
  }
}
