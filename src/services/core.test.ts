import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Cmd, Correction, FacilityEdit, FeedbackInput } from '../data/contract'
import { DataLayer } from './core'
import { createMemoryBackend, STORAGE_KEY, type MemoryBackend } from './storage'

const NOW = '2026-12-09T08:00:00.000Z'

function makeLayer(backend: MemoryBackend = createMemoryBackend()) {
  return { layer: new DataLayer({ backend, now: () => NOW }), backend }
}

let seq = 0
const cmd = (layer: DataLayer): Cmd => ({
  requestId: `CMD-${++seq}`,
  expectedRevision: layer.revision,
})

const facilityInput = (): FacilityEdit => ({
  name: '测试坡道',
  category: 'ramp',
  building: '测试楼',
  floor: '1F',
  x: 100,
  y: 100,
  operationalStatus: 'open',
  statusReason: null,
  expectedReopenAt: null,
  accessibility: { slopePercent: null, clearWidthMeters: null, hasSteps: null, hasElevator: null },
  hours: '全天',
  features: [],
  description: '测试用设施',
  note: '',
})

const feedbackInput = (): FeedbackInput => ({
  facilityId: 'F-101',
  type: 'damage',
  title: '坡道扶手松动需要维修',
  content: '靠近入口的一段扶手有明显晃动，推轮椅经过时不太安全。',
  contact: 'sample@example.invalid',
})

const correctionInput = (): Correction => ({
  facilityId: 'F-105',
  title: '呼叫按钮无反应',
  content: '按了三次紧急呼叫按钮，服务台应答灯都不亮，需要检修。',
  contact: 'sample@example.invalid',
})

describe('初始化与权限', () => {
  it('默认 16 条公开设施，revision 0，非只读', () => {
    const { layer } = makeLayer()
    assert.equal(layer.revision, 0)
    assert.equal(layer.isReadOnly(), false)
    const list = layer.listFacilities()
    assert.equal(list.ok, true)
    if (list.ok) assert.equal(list.value.length, 16)
  })

  it('普通用户不能新增设施、不能列管理数据', async () => {
    const { layer } = makeLayer()
    const created = await layer.createFacility(facilityInput(), cmd(layer))
    assert.equal(created.ok, false)
    if (!created.ok) assert.equal(created.code, 'FORBIDDEN')

    assert.equal(layer.listAdminFacilities().ok, false)
    assert.equal(layer.listAnnouncementsForAdmin().ok, false)
  })

  it('身份切换仅接受注册表内的用户', async () => {
    const { layer } = makeLayer()
    const r = await layer.switchDemoUser('admin-wang', cmd(layer))
    assert.equal(r.ok, true)
    if (r.ok) assert.equal(r.value.role, 'admin')
    assert.equal(layer.revision, 1)
  })
})

describe('设施', () => {
  it('管理员新增：系统字段由数据层决定', async () => {
    const { layer } = makeLayer()
    await layer.switchDemoUser('admin-wang', cmd(layer))
    const r = await layer.createFacility(facilityInput(), cmd(layer))
    assert.equal(r.ok, true)
    if (!r.ok) return
    assert.equal(r.value.id, 'F-117')
    assert.equal(r.value.baseVerificationStatus, 'unverified')
    assert.equal(r.value.views, 0)
    assert.equal(r.value.rating, 0)
    assert.equal(r.value.feedbackCount, 0)
  })

  it('维护/关闭必须填写原因', async () => {
    const { layer } = makeLayer()
    await layer.switchDemoUser('admin-wang', cmd(layer))
    const r = await layer.createFacility(
      { ...facilityInput(), operationalStatus: 'maintenance' },
      cmd(layer),
    )
    assert.equal(r.ok, false)
    if (!r.ok) {
      assert.equal(r.code, 'INVALID')
      assert.equal(r.field, 'statusReason')
    }
  })

  it('坐标越界拒绝', async () => {
    const { layer } = makeLayer()
    await layer.switchDemoUser('admin-wang', cmd(layer))
    const r = await layer.updateFacility('F-101', { x: 2000 }, cmd(layer))
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.field, 'x')
  })

  it('归档：公开列表隐藏、详情 ARCHIVED、管理端仍可见', async () => {
    const { layer } = makeLayer()
    await layer.switchDemoUser('admin-wang', cmd(layer))
    const r = await layer.archiveFacility('F-102', cmd(layer))
    assert.equal(r.ok, true)

    const pub = layer.listFacilities()
    if (pub.ok) assert.equal(pub.value.length, 15)
    const detail = layer.getFacility('F-102')
    assert.equal(detail.ok, false)
    if (!detail.ok) assert.equal(detail.code, 'ARCHIVED')

    const admin = layer.listAdminFacilities()
    if (admin.ok) {
      assert.equal(admin.value.length, 16)
      assert.ok(admin.value.find((f) => f.id === 'F-102')?.archivedAt)
    }
  })
})

describe('幂等与并发', () => {
  it('同 requestId 同内容回放，不重复写入', async () => {
    const { layer } = makeLayer()
    await layer.switchDemoUser('admin-wang', cmd(layer))
    const c: Cmd = { requestId: 'CMD-REPLAY', expectedRevision: layer.revision }
    const first = await layer.createFacility(facilityInput(), c)
    const revAfterFirst = layer.revision
    const second = await layer.createFacility(facilityInput(), c)

    assert.equal(first.ok, true)
    assert.equal(second.ok, true)
    if (first.ok && second.ok) assert.equal(second.value.id, first.value.id)
    assert.equal(layer.revision, revAfterFirst)
    const admin = layer.listAdminFacilities()
    if (admin.ok) assert.equal(admin.value.length, 17)
  })

  it('同 requestId 不同内容报 CONFLICT', async () => {
    const { layer } = makeLayer()
    await layer.switchDemoUser('admin-wang', cmd(layer))
    const c: Cmd = { requestId: 'CMD-SAME', expectedRevision: layer.revision }
    await layer.createFacility(facilityInput(), c)
    const r = await layer.createFacility({ ...facilityInput(), name: '另一个设施' }, c)
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'CONFLICT')
  })

  it('expectedRevision 过期报 CONFLICT', async () => {
    const { layer } = makeLayer()
    await layer.switchDemoUser('admin-wang', cmd(layer))
    const stale = layer.revision
    await layer.createFacility(facilityInput(), cmd(layer))
    const r = await layer.createFacility(facilityInput(), {
      requestId: 'CMD-STALE',
      expectedRevision: stale,
    })
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'CONFLICT')
  })
})

describe('反馈', () => {
  it('作者隔离：普通用户只见本人，管理员个人页也只见本人', async () => {
    const { layer } = makeLayer()
    const created = await layer.createFeedback(feedbackInput(), cmd(layer))
    assert.equal(created.ok, true)
    if (created.ok) assert.equal(created.value.authorId, 'user-lin')

    await layer.switchDemoUser('user-zhou', cmd(layer))
    const zhou = layer.listMyFeedback()
    if (zhou.ok) {
      assert.equal(zhou.value.length, 2)
      assert.ok(zhou.value.every((f) => f.authorId === 'user-zhou'))
    }

    await layer.switchDemoUser('admin-wang', cmd(layer))
    const adminMine = layer.listMyFeedback()
    if (adminMine.ok) assert.equal(adminMine.value.length, 0)
    const all = layer.listAdminFeedback()
    if (all.ok) assert.ok(all.value.length >= 10)
  })

  it('info 类型不能经普通提交创建', async () => {
    const { layer } = makeLayer()
    const r = await layer.createFeedback(
      { ...feedbackInput(), type: 'info' } as unknown as FeedbackInput,
      cmd(layer),
    )
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'INVALID')
  })

  it('标题过短被拦截', async () => {
    const { layer } = makeLayer()
    const r = await layer.createFeedback(
      { ...feedbackInput(), title: '坏了', content: '不行' },
      cmd(layer),
    )
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.field, 'title')
  })

  it('已归档设施不能提交反馈', async () => {
    const { layer } = makeLayer()
    await layer.switchDemoUser('admin-wang', cmd(layer))
    await layer.archiveFacility('F-102', cmd(layer))
    const r = await layer.createFeedback({ ...feedbackInput(), facilityId: 'F-102' }, cmd(layer))
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'ARCHIVED')
  })

  it('状态机：不能跳过受理直接解决', async () => {
    const { layer } = makeLayer()
    const created = await layer.createFeedback(feedbackInput(), cmd(layer))
    if (!created.ok) throw new Error('创建失败')
    await layer.switchDemoUser('admin-wang', cmd(layer))
    const r = await layer.updateFeedbackStatus(created.value.id, 'resolved', '已经修好了', cmd(layer))
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'TRANSITION')
  })

  it('状态机：解决必须带 4 字以上结论', async () => {
    const { layer } = makeLayer()
    const created = await layer.createFeedback(feedbackInput(), cmd(layer))
    if (!created.ok) throw new Error('创建失败')
    await layer.switchDemoUser('admin-wang', cmd(layer))
    await layer.updateFeedbackStatus(created.value.id, 'processing', '受理', cmd(layer))
    const r = await layer.updateFeedbackStatus(created.value.id, 'resolved', '好了', cmd(layer))
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'INVALID')
  })

  it('状态机：受理 → 解决 → 重开，事件顺序正确', async () => {
    const { layer } = makeLayer()
    const created = await layer.createFeedback(feedbackInput(), cmd(layer))
    if (!created.ok) throw new Error('创建失败')
    await layer.switchDemoUser('admin-wang', cmd(layer))
    await layer.updateFeedbackStatus(created.value.id, 'processing', '已受理', cmd(layer))
    await layer.updateFeedbackStatus(created.value.id, 'resolved', '已更换防滑条并复查', cmd(layer))
    const reopened = await layer.updateFeedbackStatus(created.value.id, 'processing', '', cmd(layer))
    assert.equal(reopened.ok, true)
    if (reopened.ok) {
      assert.deepEqual(
        reopened.value.events.map((e) => e.type),
        ['submitted', 'accepted', 'resolved', 'reopened'],
      )
    }
  })
})

describe('核验', () => {
  it('提交后设施投影为 pending，并生成关联反馈', async () => {
    const { layer } = makeLayer()
    const r = await layer.submitVerification(correctionInput(), cmd(layer))
    assert.equal(r.ok, true)
    if (!r.ok) return
    assert.equal(r.value.status, 'pending')

    const mine = layer.listMyFeedback()
    if (mine.ok) {
      const fb = mine.value.find((f) => f.id === r.value.feedbackId)
      assert.ok(fb)
      assert.equal(fb?.type, 'info')
      assert.deepEqual(fb?.events.map((e) => e.type), ['submitted', 'verification_requested'])
    }

    const f105 = layer.getFacility('F-105')
    if (f105.ok) assert.equal(f105.value.verificationStatus, 'pending')
  })

  it('审核通过：写入属性与核验时间，并结束关联反馈', async () => {
    const { layer } = makeLayer()
    const submitted = await layer.submitVerification(correctionInput(), cmd(layer))
    if (!submitted.ok) throw new Error('提交失败')
    await layer.switchDemoUser('admin-wang', cmd(layer))

    const r = await layer.reviewVerification(
      submitted.value.id,
      'approved',
      '现场确认已更换模块',
      { description: '呼叫模块已更换，现场测试正常' },
      cmd(layer),
    )
    assert.equal(r.ok, true)
    if (r.ok) {
      assert.equal(r.value.status, 'reviewed')
      assert.equal(r.value.reviewedBy, 'admin-wang')
    }

    const f = layer.getAdminFacility('F-105')
    if (f.ok) {
      assert.equal(f.value.baseVerificationStatus, 'verified')
      assert.equal(f.value.lastVerifiedAt, NOW)
      assert.equal(f.value.description, '呼叫模块已更换，现场测试正常')
    }

    const fb = layer.state.feedbacks.find((x) => x.id === submitted.value.feedbackId)
    assert.equal(fb?.status, 'resolved')
    assert.ok(fb?.events.some((e) => e.type === 'verification_approved'))
  })

  it('同一设施仍有其他待审记录时，投影保持 pending', async () => {
    const { layer } = makeLayer()
    const submitted = await layer.submitVerification(correctionInput(), cmd(layer))
    if (!submitted.ok) throw new Error('提交失败')
    await layer.switchDemoUser('admin-wang', cmd(layer))
    await layer.reviewVerification(submitted.value.id, 'approved', '复核通过', null, cmd(layer))

    const f = layer.getAdminFacility('F-105')
    if (f.ok) {
      // 种子里 F-105 另有一条待审记录（VF-2026-0002），故投影仍为 pending
      assert.equal(f.value.baseVerificationStatus, 'verified')
      assert.equal(f.value.verificationStatus, 'pending')
    }
  })

  it('重复终审返回 TRANSITION', async () => {
    const { layer } = makeLayer()
    const submitted = await layer.submitVerification(correctionInput(), cmd(layer))
    if (!submitted.ok) throw new Error('提交失败')
    await layer.switchDemoUser('admin-wang', cmd(layer))
    await layer.reviewVerification(submitted.value.id, 'approved', '复核通过', null, cmd(layer))
    const again = await layer.reviewVerification(
      submitted.value.id,
      'rejected',
      '再次驳回',
      null,
      cmd(layer),
    )
    assert.equal(again.ok, false)
    if (!again.ok) assert.equal(again.code, 'TRANSITION')
  })

  it('驳回：必须写说明且不得同时改属性', async () => {
    const { layer } = makeLayer()
    const submitted = await layer.submitVerification(correctionInput(), cmd(layer))
    if (!submitted.ok) throw new Error('提交失败')
    await layer.switchDemoUser('admin-wang', cmd(layer))

    const noComment = await layer.reviewVerification(
      submitted.value.id,
      'rejected',
      '不行',
      null,
      cmd(layer),
    )
    assert.equal(noComment.ok, false)
    if (!noComment.ok) assert.equal(noComment.field, 'comment')

    const withPatch = await layer.reviewVerification(
      submitted.value.id,
      'rejected',
      '现场仍在施工',
      { description: 'x' },
      cmd(layer),
    )
    assert.equal(withPatch.ok, false)
  })

  for (const result of ['approved', 'rejected'] as const) {
    it(`核验 ${result} 仅向本人展示公开结果，后台仍保留原审核依据`, async () => {
      const { layer } = makeLayer()
      const submitted = await layer.submitVerification(correctionInput(), cmd(layer))
      if (!submitted.ok) throw new Error('提交失败')
      await layer.switchDemoUser('admin-wang', cmd(layer))
      const note = '内部现场复核记录'
      assert.ok(layer.reviewVerification(submitted.value.id, result, note, null, cmd(layer)).ok)
      await layer.switchDemoUser('user-lin', cmd(layer))
      const mine = layer.listMyFeedback()
      if (!mine.ok) throw new Error('读取失败')
      const feedback = mine.value.find(f => f.id === submitted.value.feedbackId)
      assert.ok(feedback?.events.some(e=>e.type === 'verification_'+result))
      assert.ok(!JSON.stringify(feedback).includes(note))
      await layer.switchDemoUser('admin-wang', cmd(layer))
      const all = layer.listAdminFeedback()
      assert.ok(all.ok && JSON.stringify(all.value).includes(note))
    })
  }

  it('驳回：基础状态与核验时间不变，但反馈被结束', async () => {
    const { layer } = makeLayer()
    const before = layer.getFacility('F-105')
    const submitted = await layer.submitVerification(correctionInput(), cmd(layer))
    if (!submitted.ok) throw new Error('提交失败')
    await layer.switchDemoUser('admin-wang', cmd(layer))
    await layer.reviewVerification(submitted.value.id, 'rejected', '现场未能复现', null, cmd(layer))

    const after = layer.getFacility('F-105')
    if (before.ok && after.ok) assert.equal(after.value.lastVerifiedAt, before.value.lastVerifiedAt)

    const fb = layer.state.feedbacks.find((x) => x.id === submitted.value.feedbackId)
    assert.equal(fb?.status, 'resolved')
  })
})

describe('写入失败与只读', () => {
  it('配额失败返回 STORAGE，状态与 revision 不变', async () => {
    const { layer, backend } = makeLayer()
    const before = layer.listMyFeedback()
    const rev = layer.revision

    const quota = new Error('quota')
    quota.name = 'QuotaExceededError'
    backend.failNextWrite(quota)

    const r = await layer.createFeedback(feedbackInput(), cmd(layer))
    assert.equal(r.ok, false)
    if (!r.ok) {
      assert.equal(r.code, 'STORAGE')
      assert.equal(r.retryable, true)
    }
    assert.equal(layer.revision, rev)
    const after = layer.listMyFeedback()
    if (before.ok && after.ok) assert.equal(after.value.length, before.value.length)
  })

  it('失败后用同一 requestId 重试可成功', async () => {
    const { layer, backend } = makeLayer()
    const quota = new Error('quota')
    quota.name = 'QuotaExceededError'
    backend.failNextWrite(quota)

    const c: Cmd = { requestId: 'CMD-RETRY', expectedRevision: layer.revision }
    const failed = await layer.createFeedback(feedbackInput(), c)
    assert.equal(failed.ok, false)
    const retried = await layer.createFeedback(feedbackInput(), c)
    assert.equal(retried.ok, true)
  })

  it('损坏数据进入只读模式并拒绝写入', async () => {
    const backend = createMemoryBackend({ [STORAGE_KEY]: '{坏' })
    const layer = new DataLayer({ backend, now: () => NOW })
    assert.equal(layer.isReadOnly(), true)
    const r = await layer.createFeedback(feedbackInput(), {
      requestId: 'CMD-RO',
      expectedRevision: 0,
    })
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.code, 'CORRUPT')
  })
})

describe('公告生效', () => {
  it('notice_only 不改变设施运行状态', () => {
    const { layer } = makeLayer()
    const r = layer.getEffectiveFacilityState('F-101')
    if (r.ok) {
      assert.equal(r.value.status, 'open')
      assert.equal(r.value.impacts.length, 0)
    }
  })

  it('只封边的公告不改变设施运行状态', () => {
    const { layer } = makeLayer()
    const r = layer.getEffectiveFacilityState('F-116')
    if (r.ok) {
      assert.equal(r.value.status, 'closed')
      assert.equal(r.value.impacts.length, 0)
    }
  })

  it('半开区间：起点当刻生效，结束当刻失效', () => {
    const { layer } = makeLayer()
    const at = (iso: string) => {
      const r = layer.listActiveAnnouncements(iso)
      return r.ok ? r.value.map((a) => a.id) : []
    }
    assert.deepEqual(at('2026-11-01T00:00:00.000Z'), [])
    assert.equal(at('2026-11-30T23:59:59.999Z').includes('AN-2026-003'), false)
    assert.equal(at('2026-12-01T00:00:00.000Z').includes('AN-2026-003'), true)
    assert.equal(at('2026-12-18T11:59:59.999Z').includes('AN-2026-DEMO-01'), true)
    assert.equal(at('2026-12-18T12:00:00.000Z').includes('AN-2026-DEMO-01'), false)
  })
})

describe('RC1 跨模块事务', () => {
  it('普通身份不能审核，管理员审核写入失败无半条结果，重试和多待审交错',()=>{
    const {layer,backend}=makeLayer()
    const a=layer.submitVerification(feedbackInput(),cmd(layer))
    const b=layer.submitVerification(feedbackInput(),cmd(layer))
    assert.ok(a.ok && b.ok)
    const unauthorized=layer.reviewVerification(a.value.id,'approved','审核通过',null,cmd(layer))
    assert.ok(!unauthorized.ok && unauthorized.code==='FORBIDDEN')
    layer.switchDemoUser('admin-wang',cmd(layer))
    const before=JSON.stringify(layer.state)
    const c=cmd(layer)
    backend.failNextWrite(new Error('test'))
    assert.equal(layer.reviewVerification(a.value.id,'approved','审核通过',null,c).ok,false)
    assert.equal(JSON.stringify(layer.state),before)
    assert.ok(layer.reviewVerification(a.value.id,'approved','审核通过',null,c).ok)
    const mid=layer.getFacility('F-101')
    assert.ok(mid.ok && mid.value.verificationStatus==='pending')
    assert.ok(layer.reviewVerification(b.value.id,'rejected','现场未发现异常',null,cmd(layer)).ok)
    const final=layer.getFacility('F-101')
    assert.ok(final.ok && final.value.verificationStatus==='verified')
    assert.equal(final.value.lastVerifiedAt,mid.value.lastVerifiedAt)
    assert.ok(!JSON.stringify(final.value).includes('现场未发现异常'))
  })
  it('另一个标签页提交成功后，旧版本不能覆盖',()=>{
    const {layer,backend}=makeLayer()
    const stale=makeLayer(backend).layer
    assert.ok(layer.createFeedback(feedbackInput(),cmd(layer)).ok)
    const r=stale.createFeedback(feedbackInput(),cmd(stale))
    assert.ok(!r.ok && r.code==='CONFLICT')
    assert.equal(makeLayer(backend).layer.revision,1)
  })
})
