import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * 静态场景合批：V6 原型有大量单独的墙体、路缘和细部 mesh。
 * 保留 InstancedMesh / 透明材质 / 多材质对象，其余按材质与阴影标志合批，
 * 减少 draw calls，同时不改变几何位置和外观。
 */
export function mergeStaticMeshes(root: THREE.Group) {
  root.updateMatrixWorld(true)
  const buckets = new Map<string, {
    material: THREE.Material
    castShadow: boolean
    receiveShadow: boolean
    meshes: THREE.Mesh[]
  }>()

  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh) return
    if (object instanceof THREE.SkinnedMesh || object instanceof THREE.Points) return
    if (Array.isArray(object.material)) return
    const material = object.material
    if (material.transparent || material instanceof THREE.MeshBasicMaterial && material.map) return
    const key = `${material.uuid}:${object.castShadow ? 1 : 0}:${object.receiveShadow ? 1 : 0}`
    const bucket: {
      material: THREE.Material
      castShadow: boolean
      receiveShadow: boolean
      meshes: THREE.Mesh[]
    } = buckets.get(key) ?? {
      material,
      castShadow: object.castShadow,
      receiveShadow: object.receiveShadow,
      meshes: [],
    }
    bucket.meshes.push(object)
    buckets.set(key, bucket)
  })

  buckets.forEach((bucket) => {
    if (bucket.meshes.length < 2) return
    const geometries: THREE.BufferGeometry[] = []
    for (const mesh of bucket.meshes) {
      const geometry = mesh.geometry.clone()
      geometry.deleteAttribute('uv')
      geometry.deleteAttribute('uv1')
      geometry.applyMatrix4(mesh.matrixWorld)
      if (geometry.index) {
        const flat = geometry.toNonIndexed()
        geometry.dispose()
        geometries.push(flat)
      } else {
        geometries.push(geometry)
      }
    }
    const merged = mergeGeometries(geometries, false)
    geometries.forEach((geometry) => geometry.dispose())
    if (!merged) return
    const mesh = new THREE.Mesh(merged, bucket.material)
    mesh.castShadow = bucket.castShadow
    mesh.receiveShadow = bucket.receiveShadow
    root.add(mesh)
    bucket.meshes.forEach((source) => {
      source.geometry.dispose()
      source.removeFromParent()
    })
  })
}
