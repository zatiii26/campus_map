import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Cmd, NoticeInput } from '../data/contract'
import { DataLayer } from './core'
import { createMemoryBackend } from './storage'
import type { RoadGraph } from './routeSnapshot'

const NOW = '2026-12-09T08:00:00.000Z'

const graph: RoadGraph = {
  nodes: [
    { id: 'n1', x: 0, y: 0, elevation: 0 },
    { id: 'n2', x: 10, y: 0, elevation: 0 },
  ],
  edges: [
    {
      id: 'library-ramp',
      name: '图书馆坡道',
      from: 'n1',
      to: 'n2',
      centerline: [],
      meters: 50,
      slopePercent: 2,
      averageSlopePercent: 2,
      fromElevation: 0,
      toElevation: 0,
      kind: 'walkway',
      wheelchair: true,
      width: 2,
      surface: 'paved',
      main: false,
      accessible: true,
    },
  ],
}

let seq = 0
const cmd = (layer: DataLayer): Cmd => ({ requestId: `CMD-${++seq}`, expectedRevision: layer.revision })

async function adminLayer() {
  const layer = new DataLayer({ backend: createMemoryBackend(), now: () => NOW, graph })
  await layer.switchDemoUser('admin-wang', cmd(layer))
  return layer
}

const notice = (over: Partial<NoticeInput> = {}): NoticeInput =>
  ({
    kind: 'notice_only',
    facilityEffects: [],
    edgeEffects: [],
    title: '测试公告',
    content: '测试内容',
    affectedFacilityIds: [],
    reason: '测试原因',
    detourInfo: '无需绕行',
    startsAt: '2026-12-10T00:00:00.000Z',
    endsAt: '2026-12-15T00:00:00.000Z',
    status: 'draft',
    ...over,
  }) as NoticeInput

const restriction = (over: Partial<NoticeInput> = {}): NoticeInput =>
  notice({
    kind: 'access_restriction',
    edgeEffects: [{ edgeId: 'library-ramp', status: 'maintenance' }],
    status: 'active',
    ...over,
  } as Partial<NoticeInput>)

describe('公告写入', () => {
  it('普通用户不能发布公告', async () => {
    const layer = new DataLayer({ backend: createMemoryBackend(), now: () => NOW, graph })
    const r = await layer.createAnnouncement(notice(), cmd(layer))
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'FORBIDDEN')
  })

  it('创建草稿成功，默认 targetReview=verified', async () => {
    const layer = await adminLayer()
    const r = await layer.createAnnouncement(notice(), cmd(layer))
    assert.equal(r.ok, true)
    if (r.ok) {
      assert.equal(r.value.status, 'draft')
      assert.equal(r.value.targetReview, 'verified')
      assert.equal(r.value.createdBy, 'admin-wang')
      assert.equal(r.value.endedAt, null)
    }
  })

  it('通行限制公告必须至少有一个受影响对象', async () => {
    const layer = await adminLayer()
    const r = await layer.createAnnouncement(
      notice({ kind: 'access_restriction', edgeEffects: [], facilityEffects: [] }),
      cmd(layer),
    )
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'INVALID')
  })

  it('通知类公告不能携带通行限制', async () => {
    const layer = await adminLayer()
    // 故意绕过类型：模拟非 TS 调用或 JSON 注入
    const bad = {
      ...notice(),
      kind: 'notice_only',
      edgeEffects: [{ edgeId: 'library-ramp', status: 'closed' }],
    } as unknown as NoticeInput
    const r = await layer.createAnnouncement(bad, cmd(layer))
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'INVALID')
  })

  it('结束时间必须晚于开始时间', async () => {
    const layer = await adminLayer()
    const r = await layer.createAnnouncement(
      notice({ startsAt: '2026-12-15T00:00:00.000Z', endsAt: '2026-12-10T00:00:00.000Z' }),
      cmd(layer),
    )
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.field, 'endsAt')
  })

  it('接入路网后，不存在的边被拒绝', async () => {
    const layer = await adminLayer()
    const r = await layer.createAnnouncement(
      restriction({ edgeEffects: [{ edgeId: 'no-such-edge', status: 'closed' }] }),
      cmd(layer),
    )
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'UNKNOWN_EDGE')
  })

  it('同一道路时间重叠的公告按来源保留', async () => {
    const layer = await adminLayer()
    const first = await layer.createAnnouncement(restriction(), cmd(layer))
    assert.equal(first.ok, true)

    const second = await layer.createAnnouncement(
      restriction({ title: '冲突公告', startsAt: '2026-12-12T00:00:00.000Z', endsAt: '2026-12-20T00:00:00.000Z' }),
      cmd(layer),
    )
    assert.equal(second.ok, true)
    if (first.ok && second.ok) assert.notEqual(first.value.id, second.value.id)
  })

  it('时间不重叠的同一道路可以共存', async () => {
    const layer = await adminLayer()
    await layer.createAnnouncement(restriction(), cmd(layer))
    const second = await layer.createAnnouncement(
      restriction({ title: '后续施工', startsAt: '2026-12-20T00:00:00.000Z', endsAt: '2026-12-25T00:00:00.000Z' }),
      cmd(layer),
    )
    assert.equal(second.ok, true)
  })
})

describe('公告状态机', () => {
  it('草稿可以发布，已发布不能退回草稿', async () => {
    const layer = await adminLayer()
    const created = await layer.createAnnouncement(notice(), cmd(layer))
    if (!created.ok) throw new Error('创建失败')

    const published = await layer.updateAnnouncement(
      created.value.id,
      { ...notice(), status: 'active' },
      cmd(layer),
    )
    assert.equal(published.ok, true)
    if (published.ok) assert.equal(published.value.status, 'active')

    const back = await layer.updateAnnouncement(
      created.value.id,
      { ...notice(), status: 'draft' },
      cmd(layer),
    )
    assert.equal(back.ok, false)
    if (!back.ok) assert.equal(back.code, 'TRANSITION')
  })

  it('只有已发布公告可以结束，草稿不能直接结束', async () => {
    const layer = await adminLayer()
    const created = await layer.createAnnouncement(notice(), cmd(layer))
    if (!created.ok) throw new Error('创建失败')
    const r = await layer.endAnnouncement(created.value.id, cmd(layer))
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'TRANSITION')
  })

  it('结束公告记录结束时间与操作者，且此后不可再改', async () => {
    const layer = await adminLayer()
    const created = await layer.createAnnouncement(restriction(), cmd(layer))
    if (!created.ok) throw new Error('创建失败')

    const ended = await layer.endAnnouncement(created.value.id, cmd(layer))
    assert.equal(ended.ok, true)
    if (ended.ok) {
      assert.equal(ended.value.status, 'ended')
      assert.equal(ended.value.endedAt, NOW)
      assert.equal(ended.value.endedBy, 'admin-wang')
    }

    const update = await layer.updateAnnouncement(
      created.value.id,
      restriction({ title: '改个标题' }),
      cmd(layer),
    )
    assert.equal(update.ok, false)
    if (!update.ok) assert.equal(update.code, 'TRANSITION')
  })

  it('结束的公告不再出现在用户端活动列表，也不再封路', async () => {
    const layer = await adminLayer()
    // 让公告在 NOW 当刻已经生效
    const created = await layer.createAnnouncement(
      restriction({ startsAt: '2026-12-08T00:00:00.000Z' }),
      cmd(layer),
    )
    if (!created.ok) throw new Error('创建失败')

    const before = layer.getBlockedEdgeIds()
    if (!before.ok) throw new Error('快照失败')
    assert.equal(before.value.has('library-ramp'), true)

    await layer.endAnnouncement(created.value.id, cmd(layer))
    const after = layer.getBlockedEdgeIds()
    if (!after.ok) throw new Error('快照失败')
    assert.equal(after.value.has('library-ramp'), false)
  })
})
