import * as THREE from 'three'
import { edgeGeometry, routeGeometry } from '../map-route/roadGeometry.ts'
import { routeEdgesById, type RouteEdge } from '../map-route/campusRoadGraph.ts'
import type { RouteCandidate } from '../map-route/planRoutes'
import type { MapRouteDisplay, MapRouteRestriction } from '../map-route/RouteOverlay'
import { terrainElevation } from '../map-route/terrainData.ts'
import { PROTOTYPE_FACILITIES, groundHeight, groundedPlanPoints, planToWorld } from './sceneData.ts'
import { createRibbon, createBox, planPointsToWorld, tubeFromWorldPoints } from './geometry.ts'
import type { PrototypeMaterials } from './materials'

export interface FacilityLabel {
  id: string
  name: string
  position: THREE.Vector3
}

export interface RouteVisual {
  routeGroup: THREE.Group
  facilityGroup: THREE.Group
  facilityLabels: FacilityLabel[]
}

export function createRoutes(
  candidates: readonly RouteCandidate[],
  selectedId: string | undefined,
  closedEdgeIds: ReadonlySet<string>,
  materials: PrototypeMaterials,
): RouteVisual {
  const group = new THREE.Group()
  group.name = 'routes'
  const facilityGroup = new THREE.Group()
  facilityGroup.name = 'facilities'

  for (const candidate of candidates) {
    const selected = candidate.id === selectedId
    const points = groundedPlanPoints(routeGeometry(candidate.nodeIds, candidate.edgeIds), 0.28)
    const tube = tubeFromWorldPoints(
      points,
      selected ? 0.075 : 0.042,
      selected ? materials.routeSelected : materials.routeAlternative,
      selected ? 70 : 48,
    )
    if (tube) {
      tube.name = `route-${candidate.meters}`
      tube.renderOrder = selected ? 3 : 2
      group.add(tube)
    }
    if (selected) {
      const start = points[0]
      const end = points[points.length - 1]
      group.add(createRouteEnd(start, materials))
      group.add(createRouteEnd(end, materials, true))
    }
  }

  for (const edgeId of closedEdgeIds) {
    const edge = routeEdgesById.get(edgeId)
    if (!edge) continue
    group.add(createClosedEdge(edge, materials))
  }

  const facilityLabels: FacilityLabel[] = []
  PROTOTYPE_FACILITIES.forEach(({ facility, anchor }, index) => {
    const point = planToWorld(
      anchor.x + (facility.id === 'F-103' ? 12 : facility.id === 'F-101' ? -12 : 0),
      anchor.y,
      anchor.elevation,
    )
    const material = materials.facility[facility.category] ?? materials.facility.entrance
    const pin = new THREE.Group()
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.52, 8), material)
    pole.position.y = 0.26
    pin.add(pole)
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), material)
    head.position.y = 0.62
    pin.add(head)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 6, 24), materials.stoneLight)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.03
    pin.add(ring)
    pin.position.set(point.x, point.y + 0.04, point.z)
    pin.name = `facility-${facility.id}`
    facilityGroup.add(pin)
    facilityLabels.push({
      id: facility.id,
      name: facility.name,
      position: new THREE.Vector3(point.x, point.y + 0.9, point.z),
    })
  })
  return { routeGroup: group, facilityGroup, facilityLabels }
}

function createRouteEnd(point: { x: number; y: number; z: number }, materials: PrototypeMaterials, destination = false) {
  const group = new THREE.Group()
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 6, 20), destination ? materials.routeSelected : materials.routeEnd)
  ring.rotation.x = -Math.PI / 2
  group.add(ring)
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), destination ? materials.routeSelected : materials.routeEnd)
  group.add(dot)
  group.position.set(point.x, point.y + 0.05, point.z)
  return group
}

function createClosedEdge(edge: RouteEdge, materials: PrototypeMaterials) {
  const group = new THREE.Group()
  group.name = `closed-${edge.id}`
  const points = groundedPlanPoints(edgeGeometry(edge), 0.3)
  const tube = tubeFromWorldPoints(points, 0.085, materials.routeClosed, 40)
  if (tube) group.add(tube)
  const middle = points[Math.floor(points.length / 2)]
  const angle = Math.atan2(
    points[points.length - 1].x - points[0].x,
    points[points.length - 1].z - points[0].z,
  )
  const barrier = createBox(1.7, 0.16, 0.1, materials.routeClosed, {
    x: middle.x,
    y: middle.y + 0.48,
    z: middle.z,
  }, angle)
  group.add(barrier)
  group.add(createBox(0.08, 0.9, 0.08, materials.metal, {
    x: middle.x,
    y: middle.y + 0.45,
    z: middle.z,
  }))
  group.add(createBox(1.7, 0.14, 0.1, materials.routeEnd, {
    x: middle.x,
    y: middle.y + 1.05,
    z: middle.z,
  }, angle))
  return group
}


/**
 * 正式地图的业务路线视图：直接消费 MapRouteDisplay 的平面点、封路点，
 * 不再在 Three.js 内部重新规划路线。
 */
export function createDisplayRoutes(
  display: MapRouteDisplay | undefined,
  materials: PrototypeMaterials,
) {
  const group = new THREE.Group()
  group.name = 'business-routes'
  function overlay(name: string, points: MapRouteDisplay['selected'], width: number, material: THREE.Material, lift: number, dash = 0) {
    if (!points || points.length < 2) return
    const world = groundedPlanPoints(points, lift)
    const mesh = createRibbon(world, width, material, 0.012, true, dash)
    if (name === 'selected-route' || name === 'focused-route-segment') {
      const positions = mesh.geometry.getAttribute('position')
      const offsets = new Float32Array(positions.count * 3)
      const sides = new Float32Array(positions.count)
      // Each road sample has a left/right top pair followed by its two side vertices.
      for (let i = 0; i < positions.count; i++) {
        const pair = i - i % 2
        const sign = i % 2 === 0 ? 1 : -1
        offsets[i * 3] = sign * (positions.getX(pair) - positions.getX(pair + 1)) / 2
        offsets[i * 3 + 1] = sign * (positions.getY(pair) - positions.getY(pair + 1)) / 2
        offsets[i * 3 + 2] = sign * (positions.getZ(pair) - positions.getZ(pair + 1)) / 2
        sides[i] = sign
      }
      mesh.geometry.setAttribute('laneOffset', new THREE.BufferAttribute(offsets, 3))
      mesh.geometry.setAttribute('laneSide', new THREE.BufferAttribute(sides, 1))
    }
    mesh.name = name
    group.add(mesh)
  }
  display?.alternatives.forEach((points, i) => overlay(`alternative-${i}`, points, 0.22, materials.routeAlternative, 1.12, 0.62))
  overlay('previous-route', display?.previous, 0.16, materials.routeMaintenance, 1.08, 0.8)
  for (const limit of display?.restricted ?? []) {
    overlay(`limited-${limit.id}`, limit.points, 0.18, materials.routeLimited, 1.16, 0.42)
  }
  overlay('selected-route', display?.selected, 0.36, materials.routeInk, 1.55)
  overlay('focused-route-segment', display?.focused?.points, 0.42, materials.routeInk, 1.75)
  for (const endpoint of display?.endpoints ?? []) {
    const point = groundedPlanPoints([endpoint.point], 1.7)[0]
    const pin = createRouteEnd(point, materials, endpoint.kind === 'destination')
    pin.name = endpoint.kind
    group.add(pin)
  }
  for (const restriction of display?.closed ?? []) {
    group.add(createRestriction(restriction, materials))
  }

  return group
}

export function createDisplayFacilities(
  facilities: readonly { id: string; name: string; category: string; status: string }[],
  activeFacilityId: string | null,
  materials: PrototypeMaterials,
) {
  const facilityGroup = new THREE.Group()
  facilityGroup.name = 'facilities'
  const facilityList = facilities
    ? PROTOTYPE_FACILITIES.filter(({ facility }) => facilities.some((item) => item.id === facility.id))
    : PROTOTYPE_FACILITIES
  const liveFacilities = new Map((facilities ?? []).map((item) => [item.id, item]))
  facilityList.forEach(({ facility, anchor, point }, facilityIndex) => {
    const live = liveFacilities.get(facility.id)
    const current = live ? { ...facility, name: live.name, category: live.category as typeof facility.category, status: live.status as typeof facility.status } : facility
    const material = materials.facility[current.category] ?? materials.facility.entrance
    const active = current.id === activeFacilityId
    const pin = new THREE.Group()
    pin.name = `facility-${current.id}`
    pin.userData.facilityId = current.id
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(active ? 0.045 : 0.035, active ? 0.055 : 0.045, 0.52, 8), material)
    pole.position.y = 0.26
    pin.add(pole)
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(active ? 0.19 : 0.15, 1), material)
    head.position.y = 0.62
    pin.add(head)
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(active ? 0.34 : 0.27, active ? 0.035 : 0.025, 6, 24),
      active ? materials.routeSelected : current.status === 'maintenance' ? materials.routeMaintenance : materials.stoneLight,
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.03
    pin.add(ring)
    const anchorPoint = planToWorld(
      anchor.x + ((facilityIndex % 3) - 1) * 0.55,
      anchor.y,
      groundHeight(anchor.x, anchor.y) + 0.06,
    )
    pin.position.set(anchorPoint.x, anchorPoint.y, anchorPoint.z)
    pin.scale.setScalar(active ? 1.25 : 1)
    pin.traverse((child) => { child.userData.facilityId = current.id })
    facilityGroup.add(pin)
  })
  return facilityGroup
}

function createRestriction(restriction: MapRouteRestriction, materials: PrototypeMaterials) {
  const group = new THREE.Group()
  group.name = `restriction-${restriction.id}`
  const points = groundedPlanPoints(restriction.points, 1.35)
  const statusMaterial = restriction.facility ? materials.routeFacility : restriction.status === 'maintenance' ? materials.routeMaintenance : materials.routeClosed
  const tube = createRibbon(points, 0.28, statusMaterial, 0.016, true, 0.55)
  if (tube) group.add(tube)
  if (points.length > 1) {
    const middle = points[Math.floor(points.length / 2)]
    const angle = Math.atan2(points[points.length - 1].x - points[0].x, points[points.length - 1].z - points[0].z)
    group.add(createBox(1.5, 0.14, 0.09, statusMaterial, {
      x: middle.x, y: middle.y + 0.44, z: middle.z,
    }, angle))
    group.add(createBox(0.07, 0.84, 0.07, materials.metal, {
      x: middle.x, y: middle.y + 0.42, z: middle.z,
    }))
  }
  return group
}
