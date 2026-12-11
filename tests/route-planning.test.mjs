import assert from 'node:assert/strict'
import test from 'node:test'
import { campusRoadGraph as campus } from '../src/map-route/campusRoadGraph.ts'
import { defaultPreferences, planRoutes } from '../src/map-route/planRoutes.ts'
import { getBlockedRouteEdges, getRouteImpacts } from '../src/map-route/routeAccess.ts'

const wheelchair = { ...defaultPreferences, maxSlopePercent: 6 }
const walk = { ...defaultPreferences, wheelchairOnly: false, avoidStairs: false, minWidthMeters: 0 }

function route(result, strategy = 'balanced') {
  assert.equal(result.status, 'ok')
  const excludedIds = new Set(result.exclusions.map(({ edge }) => edge.id))
  for (const candidate of result.candidates) {
    assert.ok(candidate.edgeIds.every((id) => !excludedIds.has(id)))
  }
  const chosen = result.candidates.find(({ strategies }) => strategies.includes(strategy))
  assert.ok(chosen, `missing ${strategy} candidate`)
  return chosen
}

test('campus plaza closure changes the same trip and reopening restores it', () => {
  const impacts = getRouteImpacts([], ['demo:plaza'], false)
  const closed = new Set(getBlockedRouteEdges(campus, impacts).map(({ id }) => id))
  const plan = (blocked = new Set()) => planRoutes(campus, 'south-out', 'teaching1', wheelchair, blocked)
  const baseline = route(plan())
  assert.ok(baseline.edgeIds.includes('plaza-ramp'))
  const reroute = route(plan(closed))
  assert.notDeepEqual(reroute.edgeIds, baseline.edgeIds)
  assert.ok(plan(closed).exclusions.some(({ edge, kind }) => edge.id === 'plaza-ramp' && kind === 'closure'))
  assert.deepEqual(route(plan()).edgeIds, baseline.edgeIds)
})

test('campus dorm wheelchair route excludes the shortcuts even when stairs are allowed', () => {
  const plan = (prefs) => planRoutes(campus, 'dorm-2', 'canteen', prefs, new Set())
  const walking = route(plan(walk), 'distance')
  assert.ok(walking.edgeIds.includes('dorm-2-stairs'))
  const rolling = route(plan({ ...walk, wheelchairOnly: true }), 'distance')
  assert.ok(rolling.meters > walking.meters)
  assert.equal(rolling.stairs, 0)
  assert.ok(rolling.wheelchair)
})

test('campus sports narrow road is shortest only when net width permits it', () => {
  const plan = (prefs, closed = new Set()) => planRoutes(campus, 'gym', 'clinic', prefs, closed)
  assert.ok(route(plan(walk), 'distance').edgeIds.includes('east-walk-2'))
  const wide = route(plan(wheelchair), 'distance')
  assert.ok(wide.edgeIds.includes('sports-wide-bypass'))
  assert.deepEqual(route(plan(wheelchair, new Set(['east-walk-2'])), 'distance').edgeIds, wide.edgeIds)
})

test('campus simulated grade limit changes the library route', () => {
  const plan = (maxSlopePercent) => planRoutes(campus, 'south-out', 'library', {
    ...wheelchair, allowElevator: false, maxSlopePercent,
  }, new Set())
  assert.ok(route(plan(8.5)).edgeIds.includes('library-ramp'))
  const limited = plan(4)
  assert.ok(route(limited).edgeIds.includes('library-gentle'))
  assert.ok(route(limited).maxSlopePercent <= 4)
  assert.match(limited.exclusions.find(({ edge }) => edge.id === 'library-ramp').reason, /7\.6%/)
})

test('campus platform lift outage reroutes, compound restrictions yield no route, restoration works', () => {
  const impacts = getRouteImpacts([], ['demo:lift'], false)
  assert.equal(impacts[0].facilityOutage, true)
  const offline = new Map(impacts[0].edgeIds.map((id) => [id, impacts[0].title]))
  const plan = (unavailableFacilities, closed = new Set()) =>
    planRoutes(campus, 'south-out', 'library', { ...wheelchair, preferElevator: true }, closed, { unavailableFacilities })
  const baseline = route(plan(new Map()), 'elevator')
  assert.ok(baseline.edgeIds.includes('library-lift'))
  assert.ok(route(plan(offline), 'elevator').edgeIds.includes('library-gentle'))
  assert.ok(plan(offline).exclusions.some(({ kind, edge }) => kind === 'facility' && edge.id === 'library-lift'))
  const unreachable = plan(offline, new Set(['library-gentle']))
  assert.equal(unreachable.status, 'no-route')
  assert.ok(unreachable.referenceBlockers.length)
  assert.equal('candidates' in unreachable, false)
  assert.deepEqual(route(plan(new Map()), 'elevator').edgeIds, baseline.edgeIds)
})

test('campus indoor lab lift outage leaves outdoor links available', () => {
  const impacts = getRouteImpacts([{ id: 'F-107', name: '实验中心无障碍电梯', building: '实验中心', status: 'maintenance' }], [], false)
  assert.equal(impacts.length, 1)
  assert.deepEqual(getBlockedRouteEdges(campus, impacts), [])
})

test('campus converged strategies can still offer a distinct feasible route', () => {
  const result = planRoutes(campus, 'south-out', 'teaching1', wheelchair, new Set(), { includeBackup: true })
  const main = route(result)
  assert.deepEqual(main.strategies, ['balanced', 'distance', 'gentle'])
  assert.notDeepEqual(route(result, 'alternate').edgeIds, main.edgeIds)
})

// Isolated synthetic graph. The explicit wheelchair flag on a step-free edge
// distinguishes it from the campus dataset, where all wheelchair:false edges are stairs.
const point = (id, x, elevation) => ({ id, x, y: 0, elevation })
const entry = point('start', 0, 0)
const destination = point('end', 20, 1.2)
const synthetic = {
  nodes: [entry, destination],
  edges: [
    { id: 'restricted', meters: 20, slopePercent: 6, wheelchair: false },
    { id: 'ramp', meters: 25, slopePercent: 4.8, wheelchair: true },
    { id: 'gentle', meters: 40, slopePercent: 3, wheelchair: true },
  ].map((edge) => ({
    from: entry.id, to: destination.id, name: edge.id, centerline: [entry, destination],
    fromElevation: entry.elevation, toElevation: destination.elevation,
    kind: 'walkway', width: 2, surface: 'paved', ...edge,
  })),
}

test('fixture wheelchair flag independently blocks a step-free path', () => {
  const plan = (prefs) => planRoutes(synthetic, 'start', 'end', prefs, new Set())
  assert.deepEqual(route(plan(walk), 'distance').edgeIds, ['restricted'])
  const result = plan(wheelchair)
  assert.deepEqual(route(result, 'distance').edgeIds, ['ramp'])
  assert.equal(result.exclusions[0].reason, '轮椅不可通行')
})

test('fixture strategies trade distance for grade and use the input graph for metrics', () => {
  const result = planRoutes(synthetic, 'start', 'end', wheelchair, new Set())
  const short = route(result, 'distance')
  const gentle = route(result, 'gentle')
  assert.deepEqual(short.edgeIds, ['ramp'])
  assert.deepEqual(gentle.edgeIds, ['gentle'])
  assert.ok(short.meters < gentle.meters)
  assert.ok(short.maxSlopePercent > gentle.maxSlopePercent)
  assert.equal(short.profile.points.at(-1).distance, short.meters)
  assert.equal(short.ascentMeters, 1.2)
  const reverse = route(planRoutes(synthetic, 'end', 'start', wheelchair, new Set()), 'distance')
  assert.equal(reverse.ascentMeters, 0)
  assert.equal(reverse.descentMeters, 1.2)
})
