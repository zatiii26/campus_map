import { groundHeight } from './sceneData'
import * as THREE from 'three'
import { buildingLabelPoint, closestEdgeOnPolygon } from '../map-route/campusShapes'
import { routeNodesById } from '../map-route/campusRoadGraph'
import {
  ELEVATION_SCALE,
  WORLD_SCALE,
  planToWorld,
  type PrototypeBuilding,
} from './sceneData'
import { createBox, extrudePlan, flatPlanShape } from './geometry'
import type { PrototypeMaterials } from './materials'

export interface BuildingLabel {
  name: string
  position: THREE.Vector3
}

export interface BuildingVisual {
  group: THREE.Group
  label: BuildingLabel
  entrance?: THREE.Vector3
}

const up = new THREE.Vector3(0, 1, 0)

function xzNormal(points: readonly { x: number; y: number }[], index: number) {
  const previous = points[(index - 1 + points.length) % points.length]
  const next = points[(index + 1) % points.length]
  const dx = next.x - previous.x
  const dy = next.y - previous.y
  const length = Math.hypot(dx, dy) || 1
  return { x: -dy / length, y: dx / length }
}

/** 生成图书馆/食堂这类公共建筑的立面、屋顶、窗、入口和基础。 */
export function createBuilding(proto: PrototypeBuilding, materials: PrototypeMaterials): BuildingVisual {
  const building = proto.building
  const tone = materials.building[building.kind]
  const group = new THREE.Group()
  group.name = `building-${building.id}`

  const footprint = proto.footprint
  const center = footprint.reduce((acc, point) => ({ x: acc.x + point.x, y: acc.y + point.y }), { x: 0, y: 0 })
  center.x /= footprint.length
  center.y /= footprint.length
  const minMeters = proto.foundationMin
  const foundationBottom = (minMeters - 0.1) * ELEVATION_SCALE
  const foundationHeight = Math.max(0.12, proto.baseY - foundationBottom)
  if (building.kind === 'library') {
    // U 形中庭的庭院不能被基础板或 podium 填满：仅做周边基础裙墙。
    for (let index = 0; index < footprint.length; index++) {
      const a = footprint[index]
      const b = footprint[(index + 1) % footprint.length]
      const aw = planToWorld(a.x, a.y)
      const bw = planToWorld(b.x, b.y)
      const dx = bw.x - aw.x
      const dz = bw.z - aw.z
      const length = Math.hypot(dx, dz)
      if (length < 0.2) continue
      group.add(createBox(length, foundationHeight, 0.16, tone.foundation, {
        x: (aw.x + bw.x) / 2,
        y: foundationBottom + foundationHeight / 2,
        z: (aw.z + bw.z) / 2,
      }, Math.atan2(-dz, dx)))
    }
  } else {
    group.add(extrudePlan(footprint, foundationHeight, tone.foundation, foundationBottom, { castShadow: false }))
    group.add(extrudePlan(footprint, 0.16, materials.stoneLight, proto.baseY - 0.16, { castShadow: false }))
  }

  const walls = extrudePlan(footprint, proto.heightWorld, tone.wall, proto.baseY, {
    capMaterial: building.kind === 'library' ? materials.ghost : undefined,
  })
  walls.name = `${building.id}-walls`
  group.add(walls)

  if (building.kind === 'library') {
    const roofY = proto.baseY + proto.heightWorld + 0.012
    const wingPoints = [
      [{ x: 90, y: 60 }, { x: 310, y: 60 }, { x: 310, y: 141.6 }, { x: 90, y: 141.6 }],
      [{ x: 90, y: 141.6 }, { x: 156, y: 141.6 }, { x: 156, y: 230 }, { x: 90, y: 230 }],
      [{ x: 266, y: 141.6 }, { x: 310, y: 141.6 }, { x: 310, y: 230 }, { x: 266, y: 230 }],
    ]
    wingPoints.forEach((points, index) => {
      const roof = flatPlanShape(points, tone.roof, roofY)
      roof.name = `${building.id}-roof-${index}`
      group.add(roof)
    })
  } else {
    const roof = flatPlanShape(footprint, tone.roof, proto.baseY + proto.heightWorld + 0.012)
    roof.name = `${building.id}-roof`
    group.add(roof)
  }

  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const glassMatrices: THREE.Matrix4[] = []
  const mullionMatrices: THREE.Matrix4[] = []
  const parapetMatrices: THREE.Matrix4[] = []
  const floorHeight = proto.heightWorld / Math.max(1, building.floors)
  const publicKinds = new Set(['library', 'canteen', 'gym', 'lab', 'admin', 'studio', 'activity', 'clinic'])

  for (let index = 0; index < footprint.length; index++) {
    const a = footprint[index]
    const b = footprint[(index + 1) % footprint.length]
    const aw = planToWorld(a.x, a.y)
    const bw = planToWorld(b.x, b.y)
    const dx = bw.x - aw.x
    const dz = bw.z - aw.z
    const length = Math.hypot(dx, dz)
    if (length < 0.3) continue
    const normalPlan = xzNormal(footprint, index)
    const midPlan = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    const outwardPlan = (midPlan.x - center.x) * normalPlan.x + (midPlan.y - center.y) * normalPlan.y >= 0
      ? normalPlan
      : { x: -normalPlan.x, y: -normalPlan.y }
    const outward = new THREE.Vector3(outwardPlan.x, 0, outwardPlan.y).normalize()
    const rotation = Math.atan2(dx, dz)
    const quat = new THREE.Quaternion().setFromAxisAngle(up, rotation)
    const mid = new THREE.Vector3((aw.x + bw.x) / 2, 0, (aw.z + bw.z) / 2)
    const bandWidth = Math.max(0.5, length - 0.34)

    for (let floor = 0; floor < building.floors; floor++) {
      const height = floorHeight * 0.38
      const y = proto.baseY + floor * floorHeight + floorHeight * 0.5
      const position = mid.clone().add(outward.clone().multiplyScalar(0.035))
      position.y = y
      glassMatrices.push(new THREE.Matrix4().compose(
        position,
        quat,
        new THREE.Vector3(0.045, height, bandWidth),
      ))
    }

    if (publicKinds.has(building.kind)) {
      const groundHeight = Math.min(floorHeight * 0.58, 0.85)
      const groundPosition = mid.clone().add(outward.clone().multiplyScalar(0.052))
      groundPosition.y = proto.baseY + groundHeight * 0.5 + 0.12
      glassMatrices.push(new THREE.Matrix4().compose(
        groundPosition,
        quat,
        new THREE.Vector3(0.055, groundHeight, bandWidth * 0.82),
      ))
    }

    if (building.kind === 'dorm') {
      for (let floor = 1; floor < building.floors; floor += 2) {
        const balcony = createBox(
          bandWidth * 0.42,
          0.06,
          0.2,
          materials.stoneLight,
          {
            x: mid.x + outward.x * 0.14,
            y: proto.baseY + floor * floorHeight + 0.05,
            z: mid.z + outward.z * 0.14,
          },
          rotation,
        )
        balcony.castShadow = true
        group.add(balcony)
        const rail = createBox(
          bandWidth * 0.42,
          0.16,
          0.035,
          materials.metal,
          {
            x: mid.x + outward.x * 0.23,
            y: proto.baseY + floor * floorHeight + 0.14,
            z: mid.z + outward.z * 0.23,
          },
          rotation,
        )
        rail.castShadow = false
        group.add(rail)
      }
    }

    const parapet = new THREE.Matrix4().compose(
      new THREE.Vector3(mid.x, proto.baseY + proto.heightWorld + 0.13, mid.z),
      quat,
      new THREE.Vector3(0.14, 0.26, length),
    )
    parapetMatrices.push(parapet)

    const divisions = Math.max(2, Math.round(length / 1.25))
    for (let division = 1; division < divisions; division++) {
      const ratio = division / divisions
      const mullionPos = new THREE.Vector3(aw.x + dx * ratio, proto.baseY + proto.heightWorld / 2, aw.z + dz * ratio)
        .add(outward.clone().multiplyScalar(0.04))
      mullionMatrices.push(new THREE.Matrix4().compose(
        mullionPos,
        quat,
        new THREE.Vector3(0.045, proto.heightWorld, 0.045),
      ))
    }
  }

  if (glassMatrices.length) {
    // The SVG façade uses translucent neutral glazing over the building's own colour.
    const glass = new THREE.InstancedMesh(unitBox, tone.wall, glassMatrices.length)
    const tint = new THREE.Color(0.78, 0.83, 0.81)
    glassMatrices.forEach((matrix, index) => {
      glass.setMatrixAt(index, matrix)
      glass.setColorAt(index, tint)
    })
    glass.instanceMatrix.needsUpdate = true
    glass.castShadow = false
    glass.receiveShadow = true
    glass.name = `${building.id}-windows`
    group.add(glass)
  }

  if (mullionMatrices.length) {
    const mullions = new THREE.InstancedMesh(unitBox, tone.trim, mullionMatrices.length)
    mullionMatrices.forEach((matrix, index) => mullions.setMatrixAt(index, matrix))
    mullions.instanceMatrix.needsUpdate = true
    mullions.castShadow = false
    mullions.receiveShadow = true
    group.add(mullions)
  }

  if (parapetMatrices.length) {
    const parapet = new THREE.InstancedMesh(unitBox, tone.trim, parapetMatrices.length)
    parapetMatrices.forEach((matrix, index) => parapet.setMatrixAt(index, matrix))
    parapet.instanceMatrix.needsUpdate = true
    parapet.castShadow = true
    parapet.receiveShadow = true
    group.add(parapet)
  }

  addRoofDetails(proto, group, materials)
  addEntrance(proto, group, materials)
  const labelPoint = buildingLabelPoint(building)
  const labelWorld = planToWorld(labelPoint.x, labelPoint.y)
  const label: BuildingLabel = {
    name: building.name,
    position: new THREE.Vector3(labelWorld.x, proto.baseY + proto.heightWorld + 0.55, labelWorld.z),
  }

  return { group, label, entrance: findEntranceAnchor(proto) }
}

function addRoofDetails(proto: PrototypeBuilding, group: THREE.Group, materials: PrototypeMaterials) {
  const building = proto.building
  const top = proto.baseY + proto.heightWorld + 0.025
  const tone = materials.building[building.kind]
  if (building.kind === 'library') {
    const green = planToWorld(building.x + building.w * 0.18, building.y + building.h * 0.16)
    const greenRoof = createBox(
      building.w * WORLD_SCALE * 0.56,
      0.12,
      building.h * WORLD_SCALE * 0.28,
      materials.grass,
      { x: green.x, y: top + 0.04, z: green.z },
    )
    greenRoof.castShadow = false
    group.add(greenRoof)
    const sky = planToWorld(building.x + building.w * 0.58, building.y + building.h * 0.18)
    group.add(createBox(1.6, 0.18, 0.7, tone.glass, { x: sky.x, y: top + 0.12, z: sky.z }))
    const plant = planToWorld(building.x + building.w * 0.82, building.y + building.h * 0.16)
    group.add(createBox(0.8, 0.5, 0.65, tone.trim, { x: plant.x, y: top + 0.25, z: plant.z }))
    const stairHead = planToWorld(building.x + building.w * 0.14, building.y + building.h * 0.12)
    group.add(createBox(1.2, 0.7, 1.3, tone.trim, { x: stairHead.x, y: top + 0.35, z: stairHead.z }))
  } else if (building.kind === 'canteen') {
    for (const offset of [0.28, 0.68]) {
      const point = planToWorld(building.x + building.w * offset, building.y + building.h * 0.28)
      group.add(createBox(1.2, 0.1, 0.7, tone.glass, { x: point.x, y: top + 0.08, z: point.z }))
    }
    const kitchen = planToWorld(building.x + building.w * 0.5, building.y + building.h * 0.1)
    group.add(createBox(1.8, 0.45, 0.8, tone.trim, { x: kitchen.x, y: top + 0.22, z: kitchen.z }))
  } else if (building.kind === 'activity') {
    const point = planToWorld(building.x + building.w * 0.56, building.y + building.h * 0.25)
    group.add(createBox(1.1, 0.45, 0.8, tone.trim, { x: point.x, y: top + 0.22, z: point.z }))
    const skylight = planToWorld(building.x + building.w * 0.5, building.y + building.h * 0.58)
    group.add(createBox(1.6, 0.08, 0.45, tone.glass, { x: skylight.x, y: top + 0.07, z: skylight.z }))
  } else if (building.kind === 'teaching') {
    const point = planToWorld(building.x + building.w * 0.25, building.y + building.h * 0.18)
    group.add(createBox(0.9, 0.38, 0.8, tone.trim, { x: point.x, y: top + 0.19, z: point.z }))
    const skylight = planToWorld(building.x + building.w * 0.68, building.y + building.h * 0.2)
    group.add(createBox(1.1, 0.08, 0.4, tone.glass, { x: skylight.x, y: top + 0.07, z: skylight.z }))
  } else if (building.kind === 'lab') {
    const skylight = planToWorld(building.x + building.w * 0.45, building.y + building.h * 0.34)
    group.add(createBox(2.2, 0.07, 1.1, tone.glass, { x: skylight.x, y: top + 0.07, z: skylight.z }))
    for (const offset of [0.2, 0.72]) {
      const vent = planToWorld(building.x + building.w * offset, building.y + building.h * 0.12)
      group.add(createBox(0.8, 0.55, 0.65, tone.trim, { x: vent.x, y: top + 0.27, z: vent.z }))
    }
  } else if (building.kind === 'gym') {
    const center = planToWorld(building.x + building.w * 0.5, building.y + building.h * 0.5)
    const span = building.h * WORLD_SCALE / 2
    const rise = Math.min(1.1, span * 0.32)
    const panelDepth = Math.hypot(span, rise)
    const angle = Math.atan2(rise, span)
    for (const sign of [-1, 1]) {
      const panel = createBox(
        building.w * WORLD_SCALE * 0.92,
        0.12,
        panelDepth,
        tone.roof,
        { x: center.x, y: top + rise * 0.5, z: center.z + sign * span / 2 },
      )
      panel.rotation.x = sign * angle
      panel.castShadow = true
      group.add(panel)
    }
    group.add(createBox(building.w * WORLD_SCALE * 0.94, 0.15, 0.14, tone.trim, {
      x: center.x, y: top + rise, z: center.z,
    }))
    const endGlass = planToWorld(building.x + building.w * 0.5, building.y + building.h * 0.06)
    group.add(createBox(building.w * WORLD_SCALE * 0.44, 0.58, 0.06, tone.glass, { x: endGlass.x, y: top + 0.3, z: endGlass.z }))
    const skylight = planToWorld(building.x + building.w * 0.5, building.y + building.h * 0.74)
    group.add(createBox(1.4, 0.06, 0.45, tone.glass, { x: skylight.x, y: top + rise + 0.05, z: skylight.z }))
  } else if (building.kind === 'dorm') {
    const water = planToWorld(building.x + building.w * 0.2, building.y + building.h * 0.18)
    group.add(createBox(0.75, 0.4, 0.75, tone.trim, { x: water.x, y: top + 0.2, z: water.z }))
    const skylight = planToWorld(building.x + building.w * 0.7, building.y + building.h * 0.25)
    group.add(createBox(0.8, 0.06, 0.35, tone.glass, { x: skylight.x, y: top + 0.05, z: skylight.z }))
  } else if (building.kind === 'clinic') {
    const vent = planToWorld(building.x + building.w * 0.58, building.y + building.h * 0.2)
    group.add(createBox(0.75, 0.35, 0.6, tone.trim, { x: vent.x, y: top + 0.17, z: vent.z }))
  } else if (building.kind === 'admin' || building.kind === 'studio') {
    const skylight = planToWorld(building.x + building.w * 0.52, building.y + building.h * 0.35)
    group.add(createBox(1.3, 0.07, 0.55, tone.glass, { x: skylight.x, y: top + 0.06, z: skylight.z }))
    const unit = planToWorld(building.x + building.w * 0.28, building.y + building.h * 0.16)
    group.add(createBox(0.8, 0.4, 0.65, tone.trim, { x: unit.x, y: top + 0.2, z: unit.z }))
  }
}

function findEntranceAnchor(proto: PrototypeBuilding) {
  const entrance = [...routeNodesById.values()].find((node) => node.buildingId === proto.building.id)
  if (!entrance) return undefined
  const point = planToWorld(entrance.x, entrance.y, groundHeight(entrance.x, entrance.y))
  return new THREE.Vector3(point.x, point.y, point.z)
}

function addEntrance(proto: PrototypeBuilding, group: THREE.Group, materials: PrototypeMaterials) {
  const building = proto.building
  const entrance = [...routeNodesById.values()].find((node) => node.buildingId === building.id)
  if (!entrance) return
  const edge = closestEdgeOnPolygon({ x: entrance.x, y: entrance.y }, proto.footprint)
  const planNormal = edge.normal
  const planTangent = { x: -planNormal.y, y: planNormal.x }
  const edgeWorld = planToWorld(edge.point.x, edge.point.y)
  const outward = new THREE.Vector3(planNormal.x, 0, planNormal.y).normalize()
  const tangent = new THREE.Vector3(planTangent.x, 0, planTangent.y).normalize()
  const rotation = Math.atan2(tangent.x, tangent.z)
  const canopyWidth = building.kind === 'library' ? 3.2 : 2.5
  const canopyDepth = 1.15
  const canopyY = proto.baseY + Math.min(2.4, proto.heightWorld * 0.48)
  const tone = materials.building[building.kind]
  const canopy = createBox(canopyDepth, 0.12, canopyWidth, tone.canopy, {
    x: edgeWorld.x + outward.x * (canopyDepth / 2 + 0.03),
    y: canopyY,
    z: edgeWorld.z + outward.z * (canopyDepth / 2 + 0.03),
  }, rotation)
  group.add(canopy)
  for (const sign of [-1, 1]) {
    const side = new THREE.Vector3(
      edgeWorld.x + tangent.x * canopyWidth * 0.42 * sign + outward.x * 0.18,
      0,
      edgeWorld.z + tangent.z * canopyWidth * 0.42 * sign + outward.z * 0.18,
    )
    const foot = groundHeight(edge.point.x + (side.x - edgeWorld.x) / WORLD_SCALE, edge.point.y + (side.z - edgeWorld.z) / WORLD_SCALE) * ELEVATION_SCALE
    const columnHeight = Math.max(0.3, canopyY - foot)
    side.y = canopyY - columnHeight / 2
    group.add(createBox(0.1, columnHeight, 0.1, materials.metal, { x: side.x, y: side.y, z: side.z }))
  }
  const doorHeight = Math.min(1.9, proto.heightWorld * 0.38)
  const door = createBox(0.06, doorHeight, canopyWidth * 0.66, tone.glass, {
    x: edgeWorld.x + outward.x * 0.08,
    y: proto.baseY + doorHeight / 2,
    z: edgeWorld.z + outward.z * 0.08,
  }, rotation)
  group.add(door)
}

