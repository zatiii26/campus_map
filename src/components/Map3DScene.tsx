import { useMemo } from 'react'
import {
  BUILDING_BY_NAME,
  BUILDING_MAP,
  BUILDINGS,
  BUILDING_TONES,
  CAMPUS_VIEWBOX,
  COURTYARDS,
  COURTS,
  ENTRY_PLAZAS,
  GARDEN_BEDS,
  GATES,
  LAWNS,
  PLAZA,
  RETAINING_WALLS,
  SKYBRIDGES,
  TREES,
  type BuildingShape,
  type GateShape,
} from '../data/campus'
import { CATEGORY_MAP, type Facility } from '../data/types'
import { ICON_PATHS } from './Icon'
import { CampusRoadLayer, type MapAnalysisMode } from '../map-route/CampusRoadLayer'
import { RouteMapTargets, RouteOverlay, type MapRouteDisplay, type MapRoutePicking } from '../map-route/RouteOverlay'
import { TerrainContours3D, TerrainGround3D, TerrainZoneLabels3D } from '../map-route/TerrainLayer'
import { projectScene, terrainSceneZ, type Cam3D, type SceneSize } from '../map-route/sceneProjection'
import { TERRAIN_VISUAL_SCALE, terrainElevation } from '../map-route/terrainData'
import { ReachabilityOverlay } from '../map-route/ReachabilityOverlay'
import type { ReachabilityAnalysis } from '../map-route/reachability'
import { buildingFootprint, buildingLabelPoint, insetPolygon, polygonCentroid, closestEdgeOnPolygon } from '../map-route/campusShapes'
import { routeNodesById } from '../map-route/campusRoadGraph'
import { facilityRouteAccess } from '../map-route/routeAccess'

export type { Cam3D } from '../map-route/sceneProjection'

interface Props {
  facilities: Facility[]
  activeId: string | null
  hovered: string | null
  cam: Cam3D
  size: SceneSize
  compact: boolean
  mode: MapAnalysisMode
  onSelect: (id: string) => void
  onOpenDetail: (id: string) => void
  onHover: (id: string | null) => void
  routeDisplay?: MapRouteDisplay
  routePicking?: MapRoutePicking
  routeTargetsActive?: boolean
  reachability?: ReachabilityAnalysis
  focusedEdgeId?: string | null
  slopeLimit?: number | null
}

interface P {
  x: number
  y: number
  ry: number
  s: number
}

const BUILDING_RELIEF = 0.78
const BASE_PLATE_Z = -9
const TREE_TRUNK = 3.2

interface ScenePoint extends P {
  elevation?: number
}

export function Map3DScene({
  facilities,
  activeId,
  hovered,
  cam,
  size,
  compact,
  mode,
  onSelect,
  onOpenDetail,
  onHover,
  routeDisplay,
  routePicking,
  routeTargetsActive,
  reachability,
  focusedEdgeId,
  slopeLimit = null,
}: Props) {
  const W = Math.max(size.w, 1)
  const H = Math.max(size.h, 1)

  const scene = useMemo(() => {
    const project = (x: number, y: number, z = 0): ScenePoint =>
      projectScene(cam, size, x, y, z)
    const ground = (x: number, y: number, extra = 0) =>
      project(x, y, terrainSceneZ(x, y, extra))
    const poly = (pts: { x: number; y: number }[]) =>
      pts.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')
    const rectPoints = (x: number, y: number, w: number, h: number, z = 0): ScenePoint[] => [
      project(x, y, z), project(x + w, y, z), project(x + w, y + h, z), project(x, y + h, z),
    ]

    const drapePolygon = (points: { x: number; y: number }[], extra = 0.35) => {
      return poly(points.map((point) => ground(point.x, point.y, extra)))
    }

    const ellipsePlan = (cx: number, cy: number, rx: number, ry: number, count = 36) =>
      Array.from({ length: count }, (_, index) => {
        const angle = index / count * Math.PI * 2
        return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) }
      })

    const drapeRect = (shape: { x: number; y: number; w: number; h: number }, extra = 0.35, steps = 6) => {
      const points: ScenePoint[] = []
      const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
        for (let step = 0; step < steps; step++) {
          const t = step / steps
          const x = x1 + (x2 - x1) * t
          const y = y1 + (y2 - y1) * t
          points.push(ground(x, y, extra))
        }
      }
      addEdge(shape.x, shape.y, shape.x + shape.w, shape.y)
      addEdge(shape.x + shape.w, shape.y, shape.x + shape.w, shape.y + shape.h)
      addEdge(shape.x + shape.w, shape.y + shape.h, shape.x, shape.y + shape.h)
      addEdge(shape.x, shape.y + shape.h, shape.x, shape.y)
      return poly(points)
    }

    /* 沙盘底板与四周坡面 */
    const plate = rectPoints(0, 0, CAMPUS_VIEWBOX.width, CAMPUS_VIEWBOX.height, BASE_PLATE_Z)
    const skirt: string[] = []
    const edgeSteps = 36
    const edgePoints: [number, number][] = []
    for (let index = 0; index <= edgeSteps; index++) edgePoints.push([index / edgeSteps * CAMPUS_VIEWBOX.width, 0])
    for (let index = 1; index <= edgeSteps; index++) edgePoints.push([CAMPUS_VIEWBOX.width, index / edgeSteps * CAMPUS_VIEWBOX.height])
    for (let index = 1; index <= edgeSteps; index++) edgePoints.push([CAMPUS_VIEWBOX.width - index / edgeSteps * CAMPUS_VIEWBOX.width, CAMPUS_VIEWBOX.height])
    for (let index = 1; index <= edgeSteps; index++) edgePoints.push([0, CAMPUS_VIEWBOX.height - index / edgeSteps * CAMPUS_VIEWBOX.height])
    for (let index = 0; index < edgePoints.length; index += 3) {
      const [x, y] = edgePoints[index]
      const [nx, ny] = edgePoints[(index + 3) % edgePoints.length]
      const topA = ground(x, y)
      const topB = ground(nx, ny)
      const bottomA = project(x, y, BASE_PLATE_Z)
      const bottomB = project(nx, ny, BASE_PLATE_Z)
      skirt.push(poly([topA, topB, bottomB, bottomA]))
    }

    const lawns = LAWNS.map((lawn, index) => ({
      key: `lawn-${index}`,
      points: drapeRect(lawn, 0.45),
      alt: Boolean(lawn.alt),
    }))

    const trees = TREES.map((tree) => {
      const base = ground(tree.x, tree.y, 0.7)
      const crown = ground(tree.x, tree.y, TREE_TRUNK + tree.r * 1.35)
      return {
        key: `${tree.x}-${tree.y}`,
        ry: base.ry,
        shadow: { cx: base.x + 2.5, cy: base.y + 2.5, rx: tree.r * base.s * 1.25, ry: tree.r * base.s * 0.48 },
        trunk: { x1: base.x, y1: base.y, x2: crown.x, y2: crown.y },
        crown: { cx: crown.x, cy: crown.y, r: tree.r * base.s * 1.08 },
        tone: tree.tone,
      }
    })

    /* 建筑：凹多边形平面、基础裙墙、檐口、楼层线和入口雨棚 */
    const buildings = BUILDINGS.map((building) => {
      const footprint = buildingFootprint(building)
      const samples = [...footprint, polygonCentroid(footprint)]
        .map((point) => terrainElevation(point.x, point.y))
      const baseZ = Math.max(...samples) * TERRAIN_VISUAL_SCALE + 0.55 +
        (building.plinth ?? 0) * TERRAIN_VISUAL_SCALE
      const minZ = Math.min(...samples) * TERRAIN_VISUAL_SCALE - 0.25
      const height = building.height * BUILDING_RELIEF
      const base = footprint.map((point) => project(point.x, point.y, baseZ))
      const top = footprint.map((point) => project(point.x, point.y, baseZ + height))
      const tone = BUILDING_TONES[building.kind]
      const sinY = Math.sin(cam.yaw)
      const cosY = Math.cos(cam.yaw)
      const walls: {
        key: string
        points: string
        parapet: string
        shade: 'front' | 'side'
        glass: string[]
        lines: { x1: number; y1: number; x2: number; y2: number; width: number; opacity: number }[]
      }[] = []
      const foundation: string[] = []
      footprint.forEach((point, index) => {
        const next = (index + 1) % footprint.length
        const nextPoint = footprint[next]
        const dx = nextPoint.x - point.x
        const dy = nextPoint.y - point.y
        const length = Math.hypot(dx, dy) || 1
        const nx = dy / length
        const ny = -dx / length
        const ry = nx * sinY + ny * cosY
        if (ry > 0.02) {
          const lines: { x1: number; y1: number; x2: number; y2: number; width: number; opacity: number }[] = []
          const glass: string[] = []
          const floors = Math.max(2, building.floors)
          const pointAt = (corner: number, ratio: number) => ({
            x: base[corner].x + (top[corner].x - base[corner].x) * ratio,
            y: base[corner].y + (top[corner].y - base[corner].y) * ratio,
          })
          for (let floor = 0; floor < floors; floor++) {
            const start = (floor + 0.3) / floors
            const end = (floor + 0.66) / floors
            glass.push(poly([
              pointAt(index, start), pointAt(next, start), pointAt(next, end), pointAt(index, end),
            ]))
          }
          for (let floor = 1; floor < floors; floor++) {
            const ratio = floor / floors
            lines.push({
              x1: base[index].x + (top[index].x - base[index].x) * ratio,
              y1: base[index].y + (top[index].y - base[index].y) * ratio,
              x2: base[next].x + (top[next].x - base[next].x) * ratio,
              y2: base[next].y + (top[next].y - base[next].y) * ratio,
              width: 0.9,
              opacity: 0.1,
            })
            if (floor < floors - 1) {
              const windowRatio = (floor + 0.24) / floors
              lines.push({
                x1: base[index].x + (top[index].x - base[index].x) * windowRatio,
                y1: base[index].y + (top[index].y - base[index].y) * windowRatio,
                x2: base[next].x + (top[next].x - base[next].x) * windowRatio,
                y2: base[next].y + (top[next].y - base[next].y) * windowRatio,
                width: 1.7,
                opacity: 0.075,
              })
            }
          }
          const parapetTop = [
            project(footprint[index].x, footprint[index].y, baseZ + height + 2.4),
            project(nextPoint.x, nextPoint.y, baseZ + height + 2.4),
          ]
          walls.push({
            key: `${building.id}-${index}`,
            points: poly([base[index], base[next], top[next], top[index]]),
            parapet: poly([top[index], top[next], parapetTop[1], parapetTop[0]]),
            shade: ry > 0.86 ? 'front' : 'side',
            glass,
            lines,
          })
        }
        foundation.push(poly([
          project(point.x, point.y, minZ),
          project(nextPoint.x, nextPoint.y, minZ),
          base[next],
          base[index],
        ]))
      })

      const roofPoints = footprint.map((point) => project(point.x, point.y, baseZ + height + 0.3))
      const inset = Math.min(10, building.w * 0.055)
      const innerFootprint = insetPolygon(footprint, inset)
      const roofInset = innerFootprint.map((point) => project(point.x, point.y, baseZ + height + 1.2))
      const labelPlan = buildingLabelPoint(building)
      const centroid = project(labelPlan.x, labelPlan.y, baseZ + height)
      const shadow = drapePolygon(footprint, 0.22)
      const entrances = [...routeNodesById.values()]
        .filter((node) => node.buildingId === building.id)
        .map((node) => {
          const edge = closestEdgeOnPolygon({ x: node.x, y: node.y }, footprint)
          const tangent = { x: -edge.normal.y, y: edge.normal.x }
          const canopyHeight = baseZ + 4.2
          const half = 9
          const depth = 12
          const roof = [
            { x: edge.point.x + tangent.x * half, y: edge.point.y + tangent.y * half },
            { x: edge.point.x - tangent.x * half, y: edge.point.y - tangent.y * half },
            { x: edge.point.x - tangent.x * half + edge.normal.x * depth, y: edge.point.y - tangent.y * half + edge.normal.y * depth },
            { x: edge.point.x + tangent.x * half + edge.normal.x * depth, y: edge.point.y + tangent.y * half + edge.normal.y * depth },
          ].map((point) => project(point.x, point.y, canopyHeight))
          const approach = [ground(node.x, node.y, 0.5), project(edge.point.x, edge.point.y, baseZ + 0.4)]
          return { node, roof: poly(roof), approach }
        })

      return {
        building,
        footprint,
        key: building.id,
        name: building.name,
        major: Boolean(building.major),
        ry: centroid.ry,
        walls,
        foundation,
        roof: poly(roofPoints),
        roofPolyPoints: roofPoints,
        roofInset: poly(roofInset),
        baseZ,
        minZ,
        height,
        label: { x: centroid.x, y: centroid.y + 4 },
        shadowPts: shadow,
        tone,
        entrances,
      }
    })

    const courtyards = COURTYARDS.map((courtyard) => ({
      key: courtyard.id,
      paving: courtyard.paving,
      points: drapePolygon(courtyard.points, 0.5),
    }))

    const entryPlazas = ENTRY_PLAZAS.map((plaza) => ({
      key: `entry-${plaza.id}`,
      points: drapePolygon(ellipsePlan(plaza.cx, plaza.cy, plaza.rx, plaza.ry), 0.4),
      inner: drapePolygon(ellipsePlan(plaza.cx, plaza.cy, Math.max(4, plaza.rx - 6), Math.max(4, plaza.ry - 6)), 0.5),
    }))

    const gardenBeds = GARDEN_BEDS.map((bed, index) => ({
      key: `bed-${index}`,
      points: drapePolygon(ellipsePlan(bed.cx, bed.cy, bed.rx, bed.ry, 28), 0.45),
      tone: bed.tone,
    }))

    const retainingWalls = RETAINING_WALLS.flatMap((wall) => {
      const pieces: { key: string; points: string; cap: string; courses: { x1: number; y1: number; x2: number; y2: number }[]; ry: number }[] = []
      for (let index = 0; index < wall.top.length - 1; index++) {
        const a = wall.top[index]
        const b = wall.top[index + 1]
        const aTop = ground(a.x, a.y, 0.2)
        const bTop = ground(b.x, b.y, 0.2)
        const aLow = project(a.x, a.y, terrainElevation(a.x, a.y) * TERRAIN_VISUAL_SCALE - wall.drop * TERRAIN_VISUAL_SCALE)
        const bLow = project(b.x, b.y, terrainElevation(b.x, b.y) * TERRAIN_VISUAL_SCALE - wall.drop * TERRAIN_VISUAL_SCALE)
        const course = (ratio: number) => [
          { x: aTop.x + (aLow.x - aTop.x) * ratio, y: aTop.y + (aLow.y - aTop.y) * ratio },
          { x: bTop.x + (bLow.x - bTop.x) * ratio, y: bTop.y + (bLow.y - bTop.y) * ratio },
        ]
        pieces.push({
          key: `${wall.id}-${index}`,
          points: poly([aLow, bLow, bTop, aTop]),
          cap: poly([aTop, bTop]),
          courses: [0.32, 0.64].map((ratio) => {
            const [start, end] = course(ratio)
            return { x1: start.x, y1: start.y, x2: end.x, y2: end.y }
          }),
          ry: (aTop.ry + bTop.ry) / 2,
        })
      }
      return pieces
    })

    const liftTowers = (() => {
      const node = routeNodesById.get('lift')
      if (!node) return []
      const half = 8
      const base = ground(node.x, node.y, 0.4)
      const baseZ = terrainElevation(node.x, node.y) * TERRAIN_VISUAL_SCALE + 0.7
      const topZ = baseZ + 21
      const corners = [
        { x: node.x - half, y: node.y - half },
        { x: node.x + half, y: node.y - half },
        { x: node.x + half, y: node.y + half },
        { x: node.x - half, y: node.y + half },
      ]
      const bottom = corners.map((point) => project(point.x, point.y, baseZ))
      const top = corners.map((point) => project(point.x, point.y, topZ))
      return [{
        key: 'library-lift-tower',
        ry: base.ry,
        bottom,
        top,
        roof: poly([top[0], top[1], top[2], top[3]]),
      }]
    })()

    const skybridges = SKYBRIDGES.map((bridge) => {
      const dx = bridge.to.x - bridge.from.x
      const dy = bridge.to.y - bridge.from.y
      const length = Math.hypot(dx, dy) || 1
      const tx = dx / length
      const ty = dy / length
      const nx = -ty
      const ny = tx
      const groundZ = Math.max(
        terrainElevation(bridge.from.x, bridge.from.y),
        terrainElevation(bridge.to.x, bridge.to.y),
      ) * TERRAIN_VISUAL_SCALE + bridge.deckHeight * 1.8
      const half = bridge.width / 2
      const corners = [
        { x: bridge.from.x + nx * half, y: bridge.from.y + ny * half },
        { x: bridge.to.x + nx * half, y: bridge.to.y + ny * half },
        { x: bridge.to.x - nx * half, y: bridge.to.y - ny * half },
        { x: bridge.from.x - nx * half, y: bridge.from.y - ny * half },
      ]
      const deck = corners.map((point) => project(point.x, point.y, groundZ))
      const glass = corners.map((point) => project(point.x, point.y, groundZ + 8))
      return {
        key: bridge.id,
        deck: poly(deck),
        glass: poly([deck[0], deck[1], glass[1], glass[0]]),
        glass2: poly([deck[3], deck[2], glass[2], glass[3]]),
        ry: (deck[0].ry + deck[2].ry) / 2,
      }
    })

    const gates = GATES.map((gate) => {
      const { x, y, width, axis } = gate
      const half = width / 2
      const p1 = axis === 'x' ? { x: x - half, y } : { x, y: y - half }
      const p2 = axis === 'x' ? { x: x + half, y } : { x, y: y + half }
      const base1 = ground(p1.x, p1.y, 0.2)
      const base2 = ground(p2.x, p2.y, 0.2)
      const top1 = ground(p1.x, p1.y, 14)
      const top2 = ground(p2.x, p2.y, 14)
      return { gate, key: `gate-${gate.name}`, ry: (base1.ry + base2.ry) / 2, base1, base2, top1, top2 }
    })

    const plazaPoints = Array.from({ length: 52 }, (_, index) => {
      const angle = index * 2 * Math.PI / 52
      return ground(PLAZA.cx + PLAZA.r * Math.cos(angle), PLAZA.cy + PLAZA.r * Math.sin(angle), 0.35)
    })

    const courts = COURTS.map((court) => {
      const shape = { x: court.x, y: court.y, w: court.w, h: court.h }
      if (court.type === 'track') {
        return {
          ...court,
          key: `court-${court.type}-${court.x}`,
          points: drapePolygon(ellipsePlan(court.x + court.w / 2, court.y + court.h / 2, court.w / 2, court.h / 2), 0.4),
          inner: drapePolygon(ellipsePlan(court.x + court.w / 2, court.y + court.h / 2, court.w * 0.32, court.h * 0.3), 0.45),
        }
      }
      return { ...court, key: `court-${court.type}-${court.x}`, points: drapeRect(shape, 0.4, 6), inner: '' }
    })

    /* 设施标定：室内设施改为落在对应室外入口，避免超长引线；同类点位自动错位。 */
    const markerRadius = compact ? 9 : 11
    const occupied: { x: number; y: number }[] = []
    const offsets = [[0, 0], [-18, -5], [18, -5], [0, -20], [-20, 13], [20, 13], [0, 23], [-30, 0], [30, 0]]
    const markers = facilities.map((facility) => {
      const building = BUILDING_BY_NAME[facility.building]
      const inside = Boolean(building &&
        facility.x >= building.x - 2 && facility.x <= building.x + building.w + 2 &&
        facility.y >= building.y - 2 && facility.y <= building.y + building.h + 2)
      const accessNode = facilityRouteAccess[facility.id]?.nodeId
      const anchorNode = inside && accessNode ? routeNodesById.get(accessNode) : undefined
      const anchor = anchorNode ?? { x: facility.x, y: facility.y }
      const base = ground(anchor.x, anchor.y, 0.65)
      const projectedHead = ground(anchor.x, anchor.y, 9)
      const offset = offsets.find(([dx, dy]) => {
        const x = projectedHead.x + dx
        const y = projectedHead.y + dy
        if (x < 13 || x > W - 13 || y < 14 || y > H - 14) return false
        const overlapsLabel = buildings.some(({ label, name, major }) =>
          (major || !compact) && Math.abs(x - label.x) < name.length * 5 + markerRadius &&
          Math.abs(y - label.y) < markerRadius + 5)
        return !overlapsLabel && occupied.every((other) =>
          Math.hypot(x - other.x, y - other.y) >= markerRadius * 2 + 1)
      }) ?? offsets[0]
      const head = { x: projectedHead.x + offset[0], y: projectedHead.y + offset[1] }
      occupied.push(head)
      return {
        facility,
        meta: CATEGORY_MAP[facility.category],
        indoor: inside && Boolean(anchorNode),
        pole: { x1: base.x, y1: base.y, x2: head.x, y2: head.y },
        head,
      }
    })

    return {
      project, ground, poly, plate, skirt, lawns, plazaPoints, trees, buildings, gates, courts,
      courtyards, entryPlazas, gardenBeds, retainingWalls, skybridges, liftTowers, markers,
      roofRect: (building: BuildingShape, x: number, y: number, w: number, h: number) => {
        const item = buildings.find((candidate) => candidate.building.id === building.id)!
        return poly(rectPoints(x, y, w, h, item.baseZ + item.height + 1.4))
      },
    }
  }, [cam, size, facilities, compact, W, H])

  const rOuter = compact ? 9 : 11
  const rBody = rOuter - 2.4
  const glyph = (rBody * 2) / 24

  const layered = useMemo(() => {
    const items: { key: string; ry: number; node: React.ReactNode }[] = []
    scene.buildings.forEach((item) => {
      items.push({
        key: item.key,
        ry: item.ry,
        node: (
          <g key={item.key} data-building={item.key}>
            {item.foundation.map((points, index) => (
              <polygon
                key={`foundation-${index}`}
                points={points}
                fill={index % 2 === 0 ? '#b8b1a0' : '#aca595'}
                stroke="#8c8475"
                strokeWidth="0.5"
              />
            ))}
            {item.walls.map((wall) => (
              <g key={wall.key}>
                <polygon
                  points={wall.points}
                  fill={wall.shade === 'front' ? item.tone.front : item.tone.side}
                  stroke={item.tone.line}
                  strokeWidth="0.8"
                  strokeLinejoin="round"
                />
                {wall.glass.map((glass, index) => (
                  <polygon key={`glass-${index}`} points={glass} fill="rgba(91, 113, 111, 0.16)" />
                ))}
                <polygon
                  points={wall.parapet}
                  fill={wall.shade === 'front' ? item.tone.front : item.tone.side}
                  stroke={item.tone.line}
                  strokeWidth="0.55"
                />
                {wall.lines.map((line, index) => (
                  <line
                    key={index}
                    x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2}
                    stroke={item.tone.line}
                    strokeWidth={line.width}
                    strokeOpacity={line.opacity}
                  />
                ))}
              </g>
            ))}
            <polygon points={item.roof} fill={item.tone.roof} stroke={item.tone.line} strokeWidth="1.5" strokeLinejoin="round" />
            <polygon points={item.roofInset} fill="rgba(255,255,255,0.26)" stroke="rgba(31,48,40,0.18)" strokeWidth="0.7" />
            <BuildingRoofDetail item={item} scene={scene} compact={compact} />
            {item.entrances.map((entrance) => (
              <g key={entrance.node.id} className="entrance-canopy">
                <polyline
                  points={entrance.approach.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')}
                  fill="none" stroke="#e9e4d6" strokeWidth="4" strokeLinecap="round"
                />
                <polygon points={entrance.roof} fill="#d9d4c4" stroke="#9d9787" strokeWidth="0.75" />
              </g>
            ))}
            {(item.major || !compact) && (
              <g>
                <rect
                  x={item.label.x - item.name.length * 6.3 - 9}
                  y={item.label.y - 13}
                  width={item.name.length * 12.6 + 18}
                  height="21"
                  rx="6"
                  className="m3-label-bg"
                />
                <text
                  className={`m3-label${item.major ? ' m3-label--major' : ''}${compact ? ' m3-label--sm' : ''}`}
                  x={item.label.x}
                  y={item.label.y + 1.5}
                  textAnchor="middle"
                >
                  {item.name}
                </text>
              </g>
            )}
          </g>
        ),
      })
    })
    scene.trees.forEach((tree) => {
      items.push({
        key: tree.key,
        ry: tree.ry,
        node: (
          <g key={tree.key}>
            <ellipse cx={tree.shadow.cx} cy={tree.shadow.cy} rx={tree.shadow.rx} ry={tree.shadow.ry} fill="rgba(24,45,34,0.13)" />
            <line x1={tree.trunk.x1} y1={tree.trunk.y1} x2={tree.trunk.x2} y2={tree.trunk.y2} stroke="#8f9f83" strokeWidth="1.7" strokeLinecap="round" />
            <circle cx={tree.crown.cx} cy={tree.crown.cy} r={tree.crown.r} fill={tree.tone === 'deep' ? '#839b74' : '#9db58a'} />
            <circle cx={tree.crown.cx - tree.crown.r * 0.22} cy={tree.crown.cy - tree.crown.r * 0.25} r={tree.crown.r * 0.56} fill={tree.tone === 'deep' ? '#93aa84' : '#b0c49b'} opacity="0.8" />
          </g>
        ),
      })
    })
    scene.liftTowers.forEach((tower) => {
      items.push({
        key: tower.key,
        ry: tower.ry,
        node: (
          <g key={tower.key} className="lift-tower-3d">
            <polygon points={tower.roof} />
            {[0, 1, 2, 3].map((index) => {
              const next = (index + 1) % 4
              return (
                <polygon
                  key={index}
                  points={scene.poly([tower.bottom[index], tower.bottom[next], tower.top[next], tower.top[index]])}
                  fill="rgba(180, 207, 205, 0.82)"
                  stroke="#7f9b99"
                  strokeWidth="0.8"
                />
              )
            })}
            <line x1={tower.top[0].x} y1={tower.top[0].y} x2={tower.top[2].x} y2={tower.top[2].y} stroke="#6f8a88" strokeWidth="0.8" />
          </g>
        ),
      })
    })
    scene.skybridges.forEach((bridge) => {
      items.push({
        key: bridge.key,
        ry: bridge.ry,
        node: (
          <g key={bridge.key} className="skybridge-3d">
            <polygon className="deck" points={bridge.deck} />
            <polygon className="glass" points={bridge.glass} />
            <polygon className="glass" points={bridge.glass2} />
          </g>
        ),
      })
    })
    scene.gates.forEach((gate) => {
      items.push({
        key: gate.key,
        ry: gate.ry,
        node: (
          <g key={gate.key} className="campus-gate-3d">
            <line x1={gate.base1.x} y1={gate.base1.y} x2={gate.top1.x} y2={gate.top1.y} stroke="#8c7253" strokeWidth="5" strokeLinecap="round" />
            <line x1={gate.base2.x} y1={gate.base2.y} x2={gate.top2.x} y2={gate.top2.y} stroke="#8c7253" strokeWidth="5" strokeLinecap="round" />
            <line x1={gate.top1.x} y1={gate.top1.y} x2={gate.top2.x} y2={gate.top2.y} stroke="#a98b66" strokeWidth="4" strokeLinecap="round" />
            <text
              x={(gate.top1.x + gate.top2.x) / 2}
              y={(gate.top1.y + gate.top2.y) / 2 - 7}
              textAnchor="middle"
              className="m3-gate-label"
            >{gate.gate.name}</text>
          </g>
        ),
      })
    })
    return items.sort((a, b) => a.ry - b.ry)
  }, [scene, compact])

  return (
    <div className="m3-wrap">
      <svg className="m3-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" data-mode={mode}>
        <defs>
          <linearGradient id="m3-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#dfe9e6" />
            <stop offset="0.55" stopColor="#e9eeea" />
            <stop offset="1" stopColor="#f0f0e9" />
          </linearGradient>
          <radialGradient id="m3-vignette" cx="50%" cy="46%" r="70%">
            <stop offset="0.55" stopColor="rgba(255,255,255,0)" />
            <stop offset="1" stopColor="rgba(38,66,58,0.12)" />
          </radialGradient>
        </defs>
        <rect width={W} height={H} fill="url(#m3-sky)" />
        <rect width={W} height={H} fill="url(#m3-vignette)" />
        <polygon points={scene.poly(scene.plate)} fill="#95a68f" />
        {scene.skirt.map((points, index) => (
          <polygon key={index} points={points} fill={index % 3 === 0 ? '#a8b7a0' : '#9cae96'} />
        ))}
        <TerrainGround3D project={scene.project} />

        {scene.lawns.map((lawn) => (
          <polygon key={lawn.key} points={lawn.points} fill={lawn.alt ? '#dce8cf' : '#e3ecda'} opacity="0.22" />
        ))}
        {scene.courtyards.map((courtyard) => (
          <g key={courtyard.key} className="courtyard-3d" data-paving={courtyard.paving}>
            <polygon points={courtyard.points} fill={courtyard.paving === 'garden' ? '#c3d3b2' : '#e2ddcf'} stroke="#aeb6a2" strokeWidth="0.8" />
          </g>
        ))}
        {scene.entryPlazas.map((plaza) => (
          <g key={plaza.key} className="entry-plaza-3d">
            <polygon points={plaza.points} fill="#e7e6da" stroke="#c8cabb" strokeWidth="0.9" />
            <polygon points={plaza.inner} fill="none" stroke="#d4d5c6" strokeWidth="0.8" strokeDasharray="4 5" />
          </g>
        ))}
        {scene.gardenBeds.map((bed) => (
          <polygon key={bed.key} points={bed.points} fill={bed.tone === 'deep' ? '#b3c79f' : '#c2d3b0'} stroke="#9eb18c" strokeWidth="0.8" />
        ))}
        {scene.courts.map((court) => (
          <g key={court.key}>
            <polygon
              points={court.points}
              fill={court.type === 'water' ? '#b8d6da' : court.type === 'track' ? '#c7b79e' : '#d7e1ce'}
              stroke={court.type === 'water' ? '#94bdc3' : court.type === 'track' ? '#a99375' : '#c1cdb8'}
              strokeWidth="1.3"
            />
            {court.type === 'court' && (
              <line
                x1={court.x + court.w / 2} y1={court.y + 8}
                x2={court.x + court.w / 2} y2={court.y + court.h - 8}
                stroke="#b8c7ac" strokeWidth="1.2"
              />
            )}
            {court.type === 'track' && court.inner && (
              <polygon points={court.inner} fill="#9cba91" stroke="#b7c7aa" strokeWidth="0.8" />
            )}
            {court.type === 'water' && (
              <path
                d={`M${court.x + 12} ${court.y + 22}q18 -8 36 0t36 0`}
                fill="none" stroke="#93b9bf" strokeWidth="1.1" opacity="0.7"
              />
            )}
          </g>
        ))}
        <polygon points={scene.poly(scene.plazaPoints)} fill="#eceee5" stroke="#c7d2c3" strokeWidth="1.3" />
        <polygon
          points={scene.poly(scene.plazaPoints.map((point) => ({ x: point.x, y: point.y })))}
          fill="none" stroke="#d2d9cc" strokeWidth="1" strokeDasharray="4 6"
          transform="translate(0 0)"
        />

        {scene.retainingWalls.map((wall) => (
          <g key={wall.key} className="retaining-wall-3d">
            <polygon points={wall.points} fill="#bfb298" />
            {wall.courses.map((course, index) => (
              <line key={index} x1={course.x1} y1={course.y1} x2={course.x2} y2={course.y2} stroke="#978b75" strokeWidth="0.6" opacity="0.8" />
            ))}
            <polyline points={wall.cap} fill="none" stroke="#807a6c" strokeWidth="1.3" />
          </g>
        ))}
        <TerrainContours3D project={scene.project} />
        <CampusRoadLayer project={scene.project} mode={mode} reachability={reachability} focusedEdgeId={focusedEdgeId} slopeLimit={slopeLimit} />

        {scene.buildings.map((item) => (
          <polygon key={`shadow-${item.key}`} points={item.shadowPts} fill="rgba(24,44,34,0.17)" stroke="none" transform="translate(10 8)" />
        ))}
        {routeDisplay && <RouteOverlay display={routeDisplay} project={scene.project} flat layer="surface" />}

        {layered.map((item) => item.node)}

        {(mode === 'slope' || mode === 'facilities') && <TerrainZoneLabels3D project={scene.project} />}

        {scene.markers.map(({ facility, meta, pole, head, indoor }) => {
          const isActive = facility.id === activeId
          const isHover = facility.id === hovered
          const showLabel = isActive || isHover
          const labelText = facility.name
          const labelW = labelText.length * 11.4 + 18
          const muted = mode === 'access' || mode === 'slope'
            ? true
            : Boolean(routeDisplay?.selected && facility.status === 'open' && !routeDisplay.relevantFacilities.includes(facility.id))
          return (
            <g
              key={facility.id}
              className="marker m3-marker"
              data-no-drag="true"
              data-indoor={indoor || undefined}
              data-cat={facility.category}
              data-status={facility.status}
              data-active={isActive}
              data-muted={muted || undefined}
              role="button"
              tabIndex={routeTargetsActive ? 0 : -1}
              data-route-muted={Boolean(routeDisplay?.selected && facility.status === 'open' && !routeDisplay.relevantFacilities.includes(facility.id))}
              aria-label={`${facility.name}，${meta.label}，${facility.building}${facility.floor}，点击查看详情`}
              onClick={() => {
                onSelect(facility.id)
                onOpenDetail(facility.id)
              }}
              onMouseEnter={() => onHover(facility.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(facility.id)}
              onBlur={() => onHover(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  onSelect(facility.id)
                  onOpenDetail(facility.id)
                }
              }}
            >
              <line x1={pole.x1} y1={pole.y1} x2={pole.x2} y2={pole.y2} stroke="var(--cat)" strokeWidth="1.5" strokeOpacity="0.48" strokeLinecap="round" />
              <ellipse cx={pole.x1} cy={pole.y1} rx={rBody * 0.5} ry={rBody * 0.24} fill="var(--cat)" fillOpacity="0.3" />
              <g transform={`translate(${head.x.toFixed(1)} ${head.y.toFixed(1)})`}>
                <circle className="marker__halo" r={rOuter + 8} cx="0" cy="0" />
                <circle className="marker__ring" r={rOuter + 4} cx="0" cy="0" />
                <circle className="marker__outer" r={rOuter} cx="0" cy="0" />
                <circle className="marker__body" r={rBody} cx="0" cy="0" />
                <g
                  transform={`translate(${-rBody} ${-rBody}) scale(${glyph})`}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  dangerouslySetInnerHTML={{ __html: ICON_PATHS[meta.icon] ?? '' }}
                />
                {facility.status !== 'open' && (
                  <circle
                    r={compact ? 3 : 4}
                    cx={rOuter - 4}
                    cy={-rOuter + 4}
                    fill={facility.status === 'closed' ? '#8d9691' : '#b57312'}
                    stroke="#fff"
                    strokeWidth="1.4"
                  />
                )}
                {showLabel && (
                  <g transform={`translate(${-labelW / 2} ${-rOuter - 28})`}>
                    <rect className="marker__label-bg" width={labelW} height="22" rx="7" />
                    <text className="marker__label-text" x="9" y="15">{labelText}</text>
                  </g>
                )}
              </g>
            </g>
          )
        })}

        {routeDisplay && <RouteOverlay display={routeDisplay} project={scene.project} flat layer="signs" />}
        {routePicking && (
          <RouteMapTargets
            picking={routePicking}
            project={scene.project}
            active={routeTargetsActive}
          />
        )}
        {mode === 'access' && (
          <ReachabilityOverlay
            analysis={reachability}
            project={scene.project}
            compact={compact}
            showReachableLabels={false}
          />
        )}
        <text x={W - 18} y={H - 16} textAnchor="end" className="m3-terrain-note">
          地形高度 ×{TERRAIN_VISUAL_SCALE.toFixed(1)} 示意 · 非真实测绘
        </text>
      </svg>
    </div>
  )
}

function BuildingRoofDetail({
  item,
  scene,
  compact,
}: {
  item: {
    building: BuildingShape
    roofPolyPoints: ScenePoint[]
    baseZ: number
    height: number
  }
  scene: { roofRect: (building: BuildingShape, x: number, y: number, w: number, h: number) => string }
  compact: boolean
}) {
  const { building } = item
  if (compact) return null
  if (building.kind === 'library') {
    return (
      <g>
        <polygon points={scene.roofRect(building, building.x + 28, building.y + 18, building.w - 56, building.h * 0.3)} fill="#a6bd96" opacity="0.78" />
        <polygon points={scene.roofRect(building, building.x + 78, building.y + 34, 46, 18)} fill="#9db8c1" opacity="0.82" />
        <line x1={item.roofPolyPoints[0].x + 18} y1={item.roofPolyPoints[0].y + 16} x2={item.roofPolyPoints[0].x + 18} y2={item.roofPolyPoints[0].y + 28} stroke="#73946f" strokeWidth="1.1" />
      </g>
    )
  }
  if (building.kind === 'lab') {
    return (
      <g>
        <polygon points={scene.roofRect(building, building.x + 26, building.y + 24, 58, 24)} fill="#8fa7ae" opacity="0.78" />
        <polygon points={scene.roofRect(building, building.x + 102, building.y + 70, 60, 22)} fill="#8fa7ae" opacity="0.56" />
        <line x1={item.roofPolyPoints[0].x + 36} y1={item.roofPolyPoints[0].y + 22} x2={item.roofPolyPoints[0].x + 36} y2={item.roofPolyPoints[0].y + 46} stroke="#6e8b92" strokeWidth="1" />
      </g>
    )
  }
  if (building.kind === 'gym') {
    return (
      <g>
        <ellipse
          cx={item.roofPolyPoints[0].x + 80}
          cy={item.roofPolyPoints[0].y + 72}
          rx="46"
          ry="23"
          fill="none"
          stroke="#9caf9f"
          strokeWidth="1.1"
          opacity="0.72"
        />
        <line x1={item.roofPolyPoints[0].x + 28} y1={item.roofPolyPoints[0].y + 80} x2={item.roofPolyPoints[0].x + 132} y2={item.roofPolyPoints[0].y + 80} stroke="#9caf9f" strokeWidth="1" opacity="0.55" />
      </g>
    )
  }
  if (building.kind === 'canteen') {
    return (
      <g>
        <polygon points={scene.roofRect(building, building.x + 34, building.y + 24, 42, 26)} fill="#c5d5cb" opacity="0.82" />
        <polygon points={scene.roofRect(building, building.x + 92, building.y + 24, 42, 26)} fill="#c5d5cb" opacity="0.82" />
      </g>
    )
  }
  if (building.kind === 'dorm') {
    return (
      <g>
        <polygon points={scene.roofRect(building, building.x + 26, building.y + 16, building.w - 52, 12)} fill="#8ca0ad" opacity="0.55" />
        <polygon points={scene.roofRect(building, building.x + building.w - 44, building.y + 24, 22, 16)} fill="#c2cdc2" stroke="#9faf9f" strokeWidth="0.7" />
      </g>
    )
  }
  if (building.kind === 'admin' || building.kind === 'studio') {
    return (
      <g>
        <polygon points={scene.roofRect(building, building.x + 24, building.y + 20, building.w - 48, building.h * 0.2)} fill="#9eb59b" opacity="0.55" />
        <polygon points={scene.roofRect(building, building.x + 18, building.y + building.h - 36, 20, 14)} fill="#c2cdc2" stroke="#9faf9f" strokeWidth="0.7" />
      </g>
    )
  }
  return null
}