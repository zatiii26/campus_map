import test from 'node:test'
import assert from 'node:assert/strict'
import { MeshBasicMaterial } from 'three'
import { campusRoadGraph } from '../src/map-route/campusRoadGraph.ts'
import { edgeGeometry } from '../src/map-route/roadGeometry.ts'
import { closestPointOnPolygon, pointInPolygon } from '../src/map-route/campusShapes.ts'
import { CAMPUS_BOUNDS, ELEVATION_SCALE, PROTOTYPE_BUILDINGS, WORLD_SCALE, groundHeight, groundedPlanPoints } from '../src/map-webgl/sceneData.ts'
import { offsetWorldPoints, ribbonGeometry } from '../src/map-webgl/geometry.ts'
import { createDisplayRoutes } from '../src/map-webgl/routes.ts'

const plan = (x, z) => ({ x: x / WORLD_SCALE + CAMPUS_BOUNDS.maxX / 2, y: z / WORLD_SCALE + CAMPUS_BOUNDS.maxY / 2 })
test('every modelled road uses the terrain surface across its ribbon and in reverse', () => {
  assert.equal(ELEVATION_SCALE, WORLD_SCALE)
  for (const edge of campusRoadGraph.edges) {
    const points = edgeGeometry(edge)
    const world = groundedPlanPoints(points, 0.88)
    const reverse = groundedPlanPoints([...points].reverse(), 0.88).reverse()
    assert.equal(world.length, reverse.length)
    for (let i = 0; i < world.length; i++) {
      assert.ok(Math.abs(world[i].y - reverse[i].y) < 1e-8, edge.id)
      const q = plan(world[i].x, world[i].z)
      for (const { footprint } of PROTOTYPE_BUILDINGS) {
        if (!pointInPolygon(q, footprint)) continue
        const near = closestPointOnPolygon(q, footprint)
        assert.ok(Math.hypot(q.x - near.x, q.y - near.y) <= 1, edge.id)
      }
    }
    const geometry = ribbonGeometry(world, 0.9, 0.04, true)
    const vertices = geometry.getAttribute('position')
    for (let i = 0; i < vertices.count; i += 4) {
      for (const side of [i, i + 1]) {
        const q = plan(vertices.getX(side), vertices.getZ(side))
        const gap = vertices.getY(side) - groundHeight(q.x, q.y) * ELEVATION_SCALE
        assert.ok(Math.abs(gap - 0.88 * ELEVATION_SCALE) < 1e-5, edge.id)
      }
    }
    geometry.dispose()
  }
})

test('graded road shoulders meet the rendered surface on both sides at every relief', () => {
  try {
    const points = edgeGeometry(campusRoadGraph.edges.find(edge => edge.id === 'library-ramp'))
    for (const factor of reliefOptions) {
      setRenderRelief(factor)
      const road = groundedPlanPoints(points, 0.88)
      const geometry = ribbonGeometry(road, 0.9, 0.045, true, 0, 0.09)
      const vertices = geometry.getAttribute('position')
      for (let i = 0; i < vertices.count; i += 4) {
        for (const j of [i + 2, i + 3]) {
          const q = plan(vertices.getX(j), vertices.getZ(j))
          assert.ok(Math.abs(vertices.getY(j) + 0.003 - groundHeight(q.x, q.y) * ELEVATION_SCALE) < 1e-5)
        }
      }
      geometry.dispose()
    }
  } finally {
    setRenderRelief(1)
  }
})

test('3D displays supplied route geometry, restrictions and endpoints, including an unreachable trip', () => {
  const points = edgeGeometry(campusRoadGraph.edges[0])
  const materials = Object.fromEntries(['routeInk','routeSelected','routeMaintenance','routeEnd','routeAlternative','metal','routeClosed','routeFacility','routeLimited'].map(key => [key,new MeshBasicMaterial()]))
  const display = {
    selected: points, alternatives: [points], restricted: [{ id: 'width', points }],
    closed: [{ id: 'lift', points, status: 'maintenance', facility: true }],
    endpoints: [{ kind: 'origin', point: points[0] }, { kind: 'destination', point: points.at(-1) }],
  }
  const scene = createDisplayRoutes(display, materials)
  assert.equal(scene.getObjectByName('limited-width').material, materials.routeLimited)
  assert.equal(scene.getObjectByName('restriction-lift').children[0].material, materials.routeFacility)
  const selected = scene.getObjectByName('selected-route')
  assert.equal(selected.material, materials.routeInk)
  assert.equal(selected.geometry.getAttribute('laneSide').count, selected.geometry.getAttribute('position').count)
  assert.deepEqual(Array.from(selected.geometry.getAttribute('laneSide').array.slice(0, 4)), [1, -1, 1, -1])
  assert.equal(scene.getObjectByName('alternative-0').material, materials.routeAlternative)
  const unavailable = createDisplayRoutes({ ...display, selected: undefined, alternatives: [] }, materials)
  assert.equal(unavailable.getObjectByName('selected-route'), undefined)
  assert.ok(unavailable.getObjectByName('origin'))
  assert.ok(unavailable.getObjectByName('destination'))
})
import { setRenderRelief } from '../src/map-webgl/sceneData.ts'
import { defaultRelief, parseRelief, reliefOptions } from '../src/map-webgl/relief.ts'
import { defaultPreferences, planRoutes } from '../src/map-route/planRoutes.ts'

test('the four visual presets use display mode for the initial view', () => {
  assert.deepEqual(reliefOptions, [1, 2.5, 4, 5])
  assert.equal(defaultRelief, 4)
  assert.equal(parseRelief(null), 4)
  assert.equal(parseRelief('invalid'), 4)
  for (const factor of reliefOptions) assert.equal(parseRelief(String(factor)), factor)
})

test('visual relief scales only terrain, preserving road clearance, building height and route decisions', () => {
  const points = edgeGeometry(campusRoadGraph.edges.find(edge => edge.id === 'library-ramp'))
  const plan = () => planRoutes(campusRoadGraph, 'south-out', 'library', defaultPreferences, new Set())
  const baseline = plan()
  const buildings = PROTOTYPE_BUILDINGS.map(building => ({
    building,
    roofHeight: building.heightWorld,
    floorOffset: building.baseY - building.baseMeters * WORLD_SCALE,
  }))
  try {
    for (const factor of reliefOptions) {
      setRenderRelief(factor)
      const road = groundedPlanPoints(points, 0.88)
      const route = groundedPlanPoints(points, 1.55)
      for (let i = 0; i < road.length; i++) {
        const q = planPoint(road[i])
        const ground = groundHeight(q.x, q.y) * WORLD_SCALE * factor
        assert.ok(Math.abs(road[i].y - ground - 0.88 * WORLD_SCALE) < 1e-8)
        assert.ok(Math.abs(route[i].y - road[i].y - 0.67 * WORLD_SCALE) < 1e-8)
      }
      for (const offset of [-0.55, 0.55]) {
        for (const point of offsetWorldPoints(road, offset)) {
          const q = planPoint(point)
          const expected = groundHeight(q.x, q.y) * WORLD_SCALE * factor + 0.88 * WORLD_SCALE
          assert.ok(Math.abs(point.y - expected) < 1e-8)
        }
      }
      for (const { building, roofHeight, floorOffset } of buildings) {
        assert.equal(building.heightWorld, roofHeight)
        assert.ok(Math.abs(building.baseY - building.baseMeters * WORLD_SCALE * factor - floorOffset) < 1e-8)
        const boundary = [...building.footprint, building.footprint[0]]
        for (const point of groundedPlanPoints(boundary, 0)) {
          assert.ok(point.y >= building.foundationMin * ELEVATION_SCALE - 1e-8)
          assert.ok(point.y <= building.baseY + 1e-8)
        }
      }
      assert.deepEqual(plan(), baseline)
    }
  } finally {
    setRenderRelief(1)
  }
})

function planPoint(p) { return plan(p.x, p.z) }
