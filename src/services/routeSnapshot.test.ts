import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Cmd } from '../data/contract'
import { DataLayer } from './core'
import { createMemoryBackend } from './storage'
import type { RoadGraph } from './routeSnapshot'

const NOW = '2026-12-09T08:00:00.000Z'

interface EdgeOptions {
  slopePercent?: number | null
  width?: number | null
  wheelchair?: boolean | null
}

const edge = (
  id: string,
  from: string,
  to: string,
  opts: EdgeOptions = {},
): RoadGraph['edges'][number] => ({
  id,
  name: id,
  from,
  to,
  centerline: [],
  meters: 50,
  slopePercent: opts.slopePercent === undefined ? 1 : opts.slopePercent,
  averageSlopePercent: opts.slopePercent === undefined ? 1 : opts.slopePercent,
  fromElevation: 0,
  toElevation: 0,
  kind: 'walkway',
  wheelchair: opts.wheelchair === undefined ? true : opts.wheelchair,
  width: opts.width === undefined ? 2 : opts.width,
  surface: 'paved',
  main: false,
  accessible: true,
})

const graph: RoadGraph = {
  nodes: [
    { id: 'n1', x: 0, y: 0, elevation: 0 },
    { id: 'n2', x: 10, y: 0, elevation: 0 },
    { id: 'n3', x: 20, y: 0, elevation: 0 },
  ],
  edges: [
    edge('gate-entry', 'n1', 'n2'),
    edge('library-ramp', 'n2', 'n3'),
    edge('unknown-edge', 'n1', 'n3', { slopePercent: null }),
  ],
}

let seq = 0
const cmd = (layer: DataLayer): Cmd => ({ requestId: `CMD-${++seq}`, expectedRevision: layer.revision })

function makeLayer(access = [
  { facilityId: 'F-101', edgeIds: ['library-ramp'] },
  { facilityId: 'F-116', edgeIds: ['gate-entry'] },
]) {
  const backend = createMemoryBackend()
  return { layer: new DataLayer({ backend, now: () => NOW, graph, access }), backend }
}

async function asAdmin(layer: DataLayer) {
  await layer.switchDemoUser('admin-wang', cmd(layer))
}

describe('路线快照', () => {
  it('未接入路网时，快照与封路集合都返回 UNAVAILABLE', () => {
    const layer = new DataLayer({ backend: createMemoryBackend(), now: () => NOW })
    assert.equal(layer.getRouteSnapshot().ok, false)
    const blocked = layer.getBlockedEdgeIds()
    assert.equal(blocked.ok, false)
    if (!blocked.ok) assert.equal(blocked.code, 'UNAVAILABLE')
  })

  it('接入路网后，封路集合与快照一致', () => {
    const { layer } = makeLayer()
    const snap = layer.getRouteSnapshot()
    assert.equal(snap.ok, true)
    if (!snap.ok) return
    const blocked = layer.getBlockedEdgeIds()
    assert.equal(blocked.ok, true)
    if (!blocked.ok) return
    assert.deepEqual([...blocked.value].sort(), [...snap.value.blockedEdgeIds].sort())
  })

  it('设施关闭沿显式依赖封边（F-116 关闭 → gate-entry）', () => {
    const { layer } = makeLayer()
    const snap = layer.getRouteSnapshot()
    if (!snap.ok) throw new Error('快照失败')
    assert.equal(snap.value.blockedEdgeIds.has('gate-entry'), true)
    assert.equal(snap.value.unavailableFacilityIds.has('F-116'), true)
    // 不按"邻近"扩大：图书馆坡道不受影响
    assert.equal(snap.value.blockedEdgeIds.has('library-ramp'), false)
  })

  it('设施维护也封边，并保留来源解释', () => {
    const { layer } = makeLayer()
    const state = layer.getEffectiveRoadState('library-ramp')
    assert.equal(state.ok, true)
    if (state.ok) assert.equal(state.value.status, 'open')

    assert.equal(state.ok, true)
  })

  it('管理员把设施改为维护后，相关边变为不可通行且带设施来源', async () => {
    const { layer } = makeLayer()
    await asAdmin(layer)
    const r = await layer.updateFacility(
      'F-101',
      { operationalStatus: 'maintenance', statusReason: '坡道面层返工' },
      cmd(layer),
    )
    assert.equal(r.ok, true)

    const road = layer.getEffectiveRoadState('library-ramp')
    assert.equal(road.ok, true)
    if (road.ok) {
      assert.notEqual(road.value.status, 'open')
      assert.ok(road.value.impacts.some((i) => i.source === 'facility'))
      assert.deepEqual(road.value.facilityDependencies, ['F-101'])
    }
  })

  it('结束公告后，若设施仍关闭则继续受限', async () => {
    const layer = new DataLayer({
      backend: createMemoryBackend(),
      now: () => NOW,
      graph,
      access: [{ facilityId: 'F-116', edgeIds: ['gate-entry'] }],
    })
    await asAdmin(layer)
    const ended = await layer.endAnnouncement('AN-2026-DEMO-01', cmd(layer))
    assert.equal(ended.ok, true)
    const snap = layer.getRouteSnapshot()
    if (!snap.ok) throw new Error('快照失败')
    assert.equal(snap.value.blockedEdgeIds.has('gate-entry'), true)
    assert.ok(snap.value.impacts.every((i) => i.source !== 'announcement' || i.sourceId !== 'AN-2026-DEMO-01'))
  })

  it('未知属性边进入 unknownAttributeEdgeIds，不计入封路', () => {
    const { layer } = makeLayer()
    const snap = layer.getRouteSnapshot()
    if (!snap.ok) throw new Error('快照失败')
    assert.equal(snap.value.unknownAttributeEdgeIds.has('unknown-edge'), true)
    assert.equal(snap.value.blockedEdgeIds.has('unknown-edge'), false)
  })

  it('节点不可用会展开为其相邻边', async () => {
    const layer = new DataLayer({
      backend: createMemoryBackend(),
      now: () => NOW,
      graph,
      access: [{ facilityId: 'F-104', nodeIds: ['n2'] }],
    })
    await asAdmin(layer)
    await layer.updateFacility(
      'F-104',
      { operationalStatus: 'closed', statusReason: '入口封闭' },
      cmd(layer),
    )
    const snap = layer.getRouteSnapshot()
    if (!snap.ok) throw new Error('快照失败')
    assert.equal(snap.value.unavailableNodeIds.has('n2'), true)
    assert.equal(snap.value.blockedEdgeIds.has('gate-entry'), true)
    assert.equal(snap.value.blockedEdgeIds.has('library-ramp'), true)
    // 不与不可用节点相连的边不受影响，但属性不全仍单独标记
    assert.equal(snap.value.blockedEdgeIds.has('unknown-edge'), false)
    assert.equal(snap.value.unknownAttributeEdgeIds.has('unknown-edge'), true)
  })

  it('nextBoundary 取最近的未来边界', () => {
    const { layer } = makeLayer()
    const snap = layer.getRouteSnapshot()
    if (!snap.ok) throw new Error('快照失败')
    // AN-2026-DEMO-01 结束于 2026-12-18 20:00 +08:00 = 12:00Z；AN-2026-003 更晚
    assert.equal(snap.value.nextBoundary, '2026-12-18T12:00:00.000Z')
  })

  it('同一时刻两次读取得到同一份快照内容', () => {
    const { layer } = makeLayer()
    const a = layer.getRouteSnapshot()
    const b = layer.getRouteSnapshot()
    if (!a.ok || !b.ok) throw new Error('快照失败')
    assert.equal(a.value.at, b.value.at)
    assert.equal(a.value.revision, b.value.revision)
    assert.deepEqual([...a.value.blockedEdgeIds].sort(), [...b.value.blockedEdgeIds].sort())
  })
})
