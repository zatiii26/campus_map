import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BUILDING_MAP } from '../data/campus.ts'
import { edgeGeometry } from '../map-route/roadGeometry.ts'
import type { MapAnalysisMode } from '../map-route/CampusRoadLayer.tsx'
import type { ReachabilityAnalysis, ReachabilityStatus } from '../map-route/reachability.ts'
import { terrainElevation } from '../map-route/terrainData.ts'
import { routeNodesById } from '../map-route/campusRoadGraph.ts'
import { ribbonGeometry } from './geometry.ts'
import { WORLD_SCALE, groundHeight, groundedPlanPoints, planToWorld, PROTOTYPE_EDGES } from './sceneData.ts'
import type { PrototypeMaterials } from './materials.ts'

export interface AnalysisEntryLabel {
  id: string
  name: string
  status: ReachabilityStatus
  position: THREE.Vector3
  reason: string
}

export interface AnalysisVisual {
  group: THREE.Group
  materials: THREE.Material[]
  entryLabels: AnalysisEntryLabel[]
}

export const REACHABILITY_COLORS: Record<ReachabilityStatus, string> = {
  reachable: '#4f9b75',
  conditional: '#d3a449',
  unreachable: '#bd6255',
  unknown: '#9aa6a0',
}

export function createAnalysisVisual(
  mode: MapAnalysisMode,
  reachability: ReachabilityAnalysis | undefined,
  slopeLimit: number | null | undefined,
  materials: PrototypeMaterials,
): AnalysisVisual {
  const group = new THREE.Group()
  group.name = 'analysis-overlay'
  const owned: THREE.Material[] = []
  const buckets = new Map<string, { material: THREE.Material; geometries: THREE.BufferGeometry[] }>()
  const entryLabels: AnalysisEntryLabel[] = []

  const addEdge = (edgeId: string, key: string, color: string, opacity = 0.72) => {
    const edge = PROTOTYPE_EDGES.find((item) => item.id === edgeId)
    if (!edge) return
    const points = groundedPlanPoints(edgeGeometry(edge), 1.2)
    if (points.length < 2) return
    const width = Math.max(0.38, (edge.width ?? 2.2) * WORLD_SCALE * 1.15)
    const geometry = ribbonGeometry(points, width, 0.02, true).toNonIndexed()
    const bucket = buckets.get(key) ?? {
      material: new THREE.MeshBasicMaterial({
        color,
        transparent: false,
        opacity: 1,
        depthWrite: false,
        depthTest: true,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      geometries: [],
    }
    bucket.geometries.push(geometry)
    buckets.set(key, bucket)
  }

  if (mode === 'slope') {
    for (const edge of PROTOTYPE_EDGES) {
      if (edge.kind === 'stairs') {
        addEdge(edge.id, 'stairs', '#8d5bb3', 0.82)
        continue
      }
      if (edge.kind === 'elevator') {
        addEdge(edge.id, 'elevator', '#2d8eb7', 0.82)
        continue
      }
      const over = slopeLimit != null && edge.slopePercent > slopeLimit
      if (over) addEdge(edge.id, 'over', '#c0392b', 0.86)
      else if (edge.slopePercent < 2) addEdge(edge.id, 'flat', '#2f9d86', 0.7)
      else if (edge.slopePercent < 4) addEdge(edge.id, 'gentle', '#7cb85a', 0.7)
      else if (edge.slopePercent < 6) addEdge(edge.id, 'moderate', '#e0a435', 0.72)
      else addEdge(edge.id, 'steep', '#cd693f', 0.78)
    }
  } else if (mode === 'access' && reachability) {
    for (const edge of PROTOTYPE_EDGES) {
      if (reachability.restrictedEdgeIds.has(edge.id)) addEdge(edge.id, 'restricted', '#d1a150', 0.88)
      else if (reachability.unreachableEdgeIds.has(edge.id)) addEdge(edge.id, 'unreachable', '#c16a5e', 0.78)
      else if (reachability.reachableEdgeIds.has(edge.id)) addEdge(edge.id, 'reachable', '#548f73', 0.52)
    }

    for (const status of reachability.statuses) {
      const building = BUILDING_MAP[status.id]
      if (!building) continue
      const node = status.nodeId
      let point
      if (node) {
        const entry = findNode(node)
        point = entry
          ? planToWorld(entry.x, entry.y, groundHeight(entry.x, entry.y) + 0.22)
          : planToWorld(building.x + building.w / 2, building.y + building.h / 2, groundHeight(building.x + building.w / 2, building.y + building.h / 2))
      } else {
        const x = building.x + building.w / 2
        const y = building.y + building.h / 2
        point = planToWorld(x, y, groundHeight(x, y))
      }
      const color = REACHABILITY_COLORS[status.status]
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.055, 6, 24), new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        depthTest: false,
      }))
      ring.rotation.x = -Math.PI / 2
      ring.position.set(point.x, point.y + 0.08, point.z)
      ring.userData.entryId = status.id
      ring.userData.reachabilityStatus = status.status
      ring.renderOrder = 5
      group.add(ring)
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color, depthTest: false }))
      dot.renderOrder = 6
      dot.position.set(point.x, point.y + 0.2, point.z)
      group.add(dot)
      entryLabels.push({
        id: status.id,
        name: building.name,
        status: status.status,
        reason: status.reason,
        position: new THREE.Vector3(point.x, point.y + 0.8, point.z),
      })
    }
  }

  for (const bucket of buckets.values()) {
    if (!bucket.geometries.length) continue
    const merged = mergeGeometries(bucket.geometries, false)
    bucket.geometries.forEach((geometry) => geometry.dispose())
    if (!merged) continue
    const mesh = new THREE.Mesh(merged, bucket.material)
    mesh.renderOrder = 2
    mesh.receiveShadow = false
    mesh.castShadow = false
    group.add(mesh)
    owned.push(bucket.material)
  }

  return { group, materials: owned, entryLabels }
}

function findNode(id: string) {
  const node = routeNodesById.get(id)
  if (!node) return undefined
  return { x: node.x, y: node.y, elevation: node.elevation ?? terrainElevation(node.x, node.y) }
}

export function disposeAnalysisVisual(visual: AnalysisVisual | undefined) {
  if (!visual) return
  visual.group.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose()
      const material = object.material
      if (Array.isArray(material)) material.forEach((item) => item.dispose())
      else if (!visual.materials.includes(material)) material.dispose()
    }
  })
  visual.materials.forEach((material) => material.dispose())
}
