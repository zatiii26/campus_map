import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildSeedData, initialEnvelope } from './seeds'

const NOW = '2026-12-09T08:00:00.000Z'

describe('种子数据', () => {
  it('数量：16 设施 / 9 反馈 / 3 核验 / 4 公告', () => {
    const seed = buildSeedData(NOW)
    assert.equal(seed.facilities.length, 16)
    assert.equal(seed.feedbacks.length, 9)
    assert.equal(seed.verifications.length, 3)
    assert.equal(seed.announcements.length, 4)
  })

  it('通行属性一律 null，不臆造坡度与净宽', () => {
    for (const f of buildSeedData(NOW).facilities) {
      assert.equal(f.accessibility.slopePercent, null, f.id)
      assert.equal(f.accessibility.clearWidthMeters, null, f.id)
      assert.equal(f.accessibility.hasSteps, null, f.id)
      assert.equal(f.accessibility.hasElevator, null, f.id)
    }
  })

  it('维护/关闭设施必须有原因', () => {
    for (const f of buildSeedData(NOW).facilities) {
      if (f.operationalStatus !== 'open') assert.ok(f.statusReason, f.id)
    }
  })

  it('每条反馈都有 authorId 与 submitted 事件', () => {
    for (const fb of buildSeedData(NOW).feedbacks) {
      assert.ok(fb.authorId, fb.id)
      assert.equal(fb.events[0].type, 'submitted', fb.id)
      assert.ok(fb.facilitySnapshot, fb.id)
    }
  })

  it('历史作者映射为不可登录的 actor', () => {
    const byAuthor = new Map(buildSeedData(NOW).feedbacks.map((f) => [f.authorName, f.authorId]))
    assert.equal(byAuthor.get('林知远'), 'user-lin')
    assert.equal(byAuthor.get('周与安'), 'user-zhou')
    assert.equal(byAuthor.get('陈以宁'), 'user-chen')
    assert.equal(byAuthor.get('王奕'), 'user-wang')
  })

  it('F-101 已核验；存在一条待审记录', () => {
    const seed = buildSeedData(NOW)
    const f101 = seed.facilities.find((f) => f.id === 'F-101')
    assert.equal(f101?.baseVerificationStatus, 'verified')
    assert.ok(f101?.lastVerifiedAt)
    assert.equal(seed.verifications.filter((v) => v.status === 'pending').length, 1)
  })

  it('initialEnvelope 带种子版本与迁移回执', () => {
    const env = initialEnvelope(NOW)
    assert.equal(env.revision, 0)
    assert.equal(env.migrations.length, 1)
    assert.equal(env.migrations[0].source, 'seed')
    assert.equal(env.facilities.length, 16)
  })
})
