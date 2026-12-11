import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildSeedData, initialEnvelope } from '../data/seeds'
import { isoToShanghaiText, legacyTimeToIso } from '../data/legacy'
import {
  appendReceipt,
  createMemoryBackend,
  findReceipt,
  fingerprint,
  load,
  save,
  STORAGE_KEY,
  withWriteLock,
} from './storage'

const NOW = '2026-12-09T08:00:00.000Z'

describe('时间解析', () => {
  it('无时区旧数据按 Asia/Shanghai 解释', () => {
    assert.equal(legacyTimeToIso('2026-11-24 16:42'), '2026-11-24T08:42:00.000Z')
    assert.equal(legacyTimeToIso('2026-11-18'), '2026-11-17T16:00:00.000Z')
    assert.equal(legacyTimeToIso('2026-11-24T08:42:00.000Z'), '2026-11-24T08:42:00.000Z')
    assert.equal(legacyTimeToIso('乱码'), null)
  })

  it('界面按上海时区展示', () => {
    assert.equal(isoToShanghaiText('2026-11-24T08:42:00.000Z'), '2026-11-24 16:42')
    assert.equal(isoToShanghaiText(null), '未知')
  })
})

describe('持久化', () => {
  it('空库 → 写种子 → 读回一致', () => {
    const backend = createMemoryBackend()
    assert.equal(load(backend, NOW).status, 'empty')

    const env = initialEnvelope(NOW)
    assert.equal(save(backend, env).ok, true)

    const loaded = load(backend, NOW)
    assert.equal(loaded.status, 'ok')
    if (loaded.status === 'ok') {
      assert.equal(loaded.envelope.facilities.length, 16)
      assert.equal(loaded.envelope.revision, env.revision)
    }
  })

  it('配额失败返回 STORAGE，且不留下半成品', () => {
    const backend = createMemoryBackend()
    const env = initialEnvelope(NOW)
    save(backend, env)

    const quota = new Error('quota')
    quota.name = 'QuotaExceededError'
    backend.failNextWrite(quota)

    const bad = save(backend, { ...env, revision: 99 })
    assert.equal(bad.ok, false)
    if (!bad.ok) {
      assert.equal(bad.code, 'STORAGE')
      assert.equal(bad.retryable, true)
    }

    const after = load(backend, NOW)
    assert.equal(after.status, 'ok')
    if (after.status === 'ok') assert.equal(after.envelope.revision, env.revision)
  })

  it('损坏 JSON 进入 corrupt，原串不被覆盖', () => {
    const backend = createMemoryBackend({ [STORAGE_KEY]: '{坏掉的' })
    const out = load(backend, NOW)
    assert.equal(out.status, 'corrupt')
    assert.equal(backend.getItem(STORAGE_KEY), '{坏掉的')
  })

  it('更高版本进入 future，拒绝降级写入', () => {
    const backend = createMemoryBackend({
      [STORAGE_KEY]: JSON.stringify({ schemaVersion: 9, revision: 1 }),
    })
    const out = load(backend, NOW)
    assert.equal(out.status, 'future')
    if (out.status === 'future') assert.equal(out.version, 9)
  })
})

describe('迁移', () => {
  it('v1 → v3：数量、作者归属与事件投影正确', () => {
    const seed = buildSeedData(NOW)
    const v1 = {
      role: 'user',
      textScale: 'lg',
      facilities: seed.facilities.map((f) => ({ ...f, status: f.operationalStatus })),
      feedbacks: [
        {
          id: 'FB-2026-0118',
          facilityId: 'F-116',
          type: 'blocked',
          title: '南门通道封闭',
          content: '推轮椅过不去',
          contact: 'linzhiyuan@stu.example.edu',
          createdAt: '2026-11-24 16:42',
          status: 'processing',
          author: '林知远',
          replies: [{ by: '保卫处 · 值班室', at: '2026-11-25 09:10', content: '已确认施工' }],
        },
      ],
    }
    const backend = createMemoryBackend({ 'campus-access-map:v1': JSON.stringify(v1) })
    const out = load(backend, NOW)
    assert.equal(out.status, 'migrated')
    if (out.status !== 'migrated') return

    assert.equal(out.receipt.source, 'v1')
    assert.equal(out.envelope.session.textScale, 'lg')
    const fb = out.envelope.feedbacks[0]
    assert.equal(fb.authorId, 'user-lin')
    assert.equal(fb.createdAt, '2026-11-24T08:42:00.000Z')
    assert.equal(fb.events.length, 2)
    assert.equal(fb.events[1].actorId, 'legacy:保卫处 · 值班室')
    assert.equal(out.envelope.migrations[0].status, 'applied')
  })

  it('旧公告目标不可核对时整条待核、零影响', () => {
    const v2 = {
      facilities: [],
      feedbacks: [],
      announcements: [
        {
          id: 'AN-2026-001',
          title: '南门改造',
          content: '改造',
          affectedEdgeIds: ['E-SOUTH-ENTRY'],
          affectedFacilityIds: ['F-116'],
          reason: '施工',
          detourInfo: '绕行',
          startsAt: '2026-11-24 08:00',
          endsAt: '2026-12-06 20:00',
          status: 'active',
        },
      ],
    }
    const backend = createMemoryBackend({ 'campus-access-map:v2': JSON.stringify(v2) })
    const out = load(backend, NOW)
    assert.equal(out.status, 'migrated')
    if (out.status !== 'migrated') return

    const an = out.envelope.announcements[0]
    assert.equal(an.targetReview, 'needs_review')
    assert.equal(an.kind, 'notice_only')
    assert.equal(an.edgeEffects.length, 0)
    assert.equal(an.facilityEffects.length, 0)
  })

  it('v2 优先于 v1 读取', () => {
    const backend = createMemoryBackend({
      'campus-access-map:v1': JSON.stringify({ facilities: [], feedbacks: [] }),
      'campus-access-map:v2': JSON.stringify({ facilities: [], feedbacks: [] }),
    })
    const out = load(backend, NOW)
    assert.equal(out.status, 'migrated')
    if (out.status === 'migrated') assert.equal(out.receipt.source, 'v2')
  })
})

describe('命令回执与互斥', () => {
  it('同输入指纹稳定，可用于幂等回放', () => {
    assert.equal(fingerprint({ title: 'x', page: 1 }), fingerprint({ page: 1, title: 'x' }))
    assert.notEqual(fingerprint({ title: 'x', page: 1 }), fingerprint({ title: 'x', page: 2 }))
  })

  it('按 requestId + actor 命中回执', () => {
    const env = initialEnvelope(NOW)
    const withReceipt = appendReceipt(env, {
      requestId: 'CMD-1',
      actorId: 'user-lin',
      fingerprint: 'abc',
      resultId: 'FB-1',
      at: NOW,
    })
    assert.equal(findReceipt(withReceipt, 'CMD-1', 'user-lin')?.resultId, 'FB-1')
    assert.equal(findReceipt(withReceipt, 'CMD-2', 'user-lin'), undefined)
    assert.equal(findReceipt(withReceipt, 'CMD-1', 'user-zhou'), undefined)
  })

  it('回执最多保留 200 条', () => {
    let env = initialEnvelope(NOW)
    for (let i = 0; i < 250; i += 1) {
      env = appendReceipt(env, {
        requestId: `CMD-${i}`,
        actorId: 'user-lin',
        fingerprint: 'f',
        resultId: null,
        at: NOW,
      })
    }
    assert.equal(env.receipts.length, 200)
  })

  it('写入按顺序执行', async () => {
    const order: number[] = []
    await withWriteLock(async () => {
      order.push(1)
    })
    await withWriteLock(async () => {
      order.push(2)
    })
    assert.deepEqual(order, [1, 2])
  })
})

describe('RC1 历史数据保护',()=>{
  it('双键迁移幂等，保留旧原文与显式纠错',()=>{
    const f=buildSeedData(NOW).facilities[0]
    const v2=JSON.stringify({facilities:[{...f,status:'open',verificationHistory:[{
      id:'V-a',actorId:'user-lin',type:'user_correction',decision:'confirmed',createdAt:NOW,summary:'待核'
    }]}],feedbacks:[],demoUserId:'zhou-yuan'})
    const v1=JSON.stringify({facilities:[],feedbacks:[]})
    const db=createMemoryBackend({'campus-access-map:v1':v1,'campus-access-map:v2':v2})
    const plan=load(db,NOW)
    assert.ok(plan.status==='migrated')
    assert.equal(plan.envelope.session.userId,'user-zhou')
    assert.equal(plan.envelope.verifications[0].status,'pending')
    assert.equal(plan.envelope.evidence?.length,2)
    for(const receipt of plan.envelope.migrations) {
      assert.ok(receipt.audit)
      assert.equal(Object.keys(receipt.audit).length,6)
      for(const r of Object.values(receipt.audit)) assert.equal(r.source,r.applied+r.pending+r.conflict+r.duplicate)
    }
    assert.ok(save(db,plan.envelope).ok)
    assert.equal(load(db,NOW).status,'ok')
    assert.equal(db.getItem('campus-access-map:v2'),v2)
  })
  it('身份伪造、坏外键、坏旧键不会进入可写状态',()=>{
    const e=initialEnvelope(NOW)
    for (const bad of [{...e,session:{userId:'legacy-office'}},{...e,facilities:[]}])
      assert.equal(load(createMemoryBackend({[STORAGE_KEY]:JSON.stringify(bad)})).status,'corrupt')
    assert.equal(load(createMemoryBackend({'campus-access-map:v1':'{'})).status,'corrupt')
  })
})

it('显式作者与已知姓名冲突时不归入任一演示用户',()=>{
  const db=createMemoryBackend({'campus-access-map:v2':JSON.stringify({facilities:[],feedbacks:[{
    id:'FB-test',facilityId:'F-999',author:'周与安',authorId:'user-lin',type:'blocked',
    title:'历史记录',content:'旧版反馈',contact:'',createdAt:NOW,status:'pending',replies:[],
  }]})})
  const plan=load(db,NOW)
  assert.ok(plan.status==='migrated')
  assert.match(plan.envelope.feedbacks[0].authorId,/^legacy:/)
  assert.equal(plan.envelope.feedbacks[0].facilitySnapshot,null)
  assert.equal(plan.receipt.audit?.feedbacks.pending,1)
})
