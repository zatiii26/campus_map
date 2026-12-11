import test from 'node:test'
import assert from 'node:assert/strict'
import { DataLayer } from '../test-dist/services/core.js'
import { createMemoryBackend } from '../test-dist/services/storage.js'
import { campusRoadGraph as graph } from '../src/map-route/campusRoadGraph.ts'
import { facilityRouteAccess } from '../src/map-route/routeAccess.ts'
import { routePresets, planRoutes } from '../src/map-route/planRoutes.ts'
import { routeEdgeCatalog } from '../src/admin/routeEdgeCatalog.ts'

const now = () => '2026-12-10T04:00:00Z'
const access = Object.entries(facilityRouteAccess).map(([facilityId, a]) => ({
  facilityId, nodeIds:a.affectedNodeIds, edgeIds:a.affectedEdgeIds,
}))
function setup() {
  const backend = createMemoryBackend()
  const layer = new DataLayer({ backend, graph, access, now })
  let seq = 0
  const cmd = () => ({requestId:String(++seq),expectedRevision:layer.revision})
  assert.ok(layer.switchDemoUser('admin-wang',cmd()).ok)
  const submit = (edgeId,status='closed') => {
    const r=layer.createAnnouncement({
      kind:'access_restriction',status:'active',title:'通道维护',content:'联调测试',
      affectedFacilityIds:[],edgeEffects:[{edgeId,status}],facilityEffects:[],
      startsAt:'2026-12-10T03:55:00Z',endsAt:'2026-12-10T04:10:00Z',
      reason:'定期维护',detourInfo:'请改道',
    },cmd())
    assert.ok(r.ok)
    return r.value.id
  }
  const snapshot=()=>{
    const r=layer.getRouteSnapshot()
    assert.ok(r.ok)
    assert.equal(r.value.revision,layer.revision)
    assert.equal(r.value.at,now())
    return r.value
  }
  return {layer,cmd,submit,snapshot}
}

test('C 发布公告 → D 快照 → A 南门到图书馆候选集合可逆',()=>{
  const {layer,cmd,submit,snapshot}=setup()
  assert.equal(graph.nodes.length,74)
  assert.equal(routeEdgeCatalog.edges,graph.edges)
  assert.equal(graph.edges.length,101)
  assert.equal(snapshot().unknownAttributeEdgeIds.size,0)
  const plan=()=>planRoutes(graph,'south-out','library',
    routePresets.find(p=>p.key==='wheelchair').preferences,snapshot().blockedEdgeIds,{includeBackup:true})
  const before=plan()
  assert.equal(before.status,'ok')
  assert.ok(before.candidates[0].edgeIds.includes('library-gentle'))
  const a=submit('library-gentle','maintenance')
  const b=submit('library-gentle')
  assert.equal(snapshot().edgeImpacts.get('library-gentle').length,2)
  assert.ok(layer.endAnnouncement(b,cmd()).ok)
  const changed=plan()
  assert.ok(changed.candidates.every(r=>!r.edgeIds.includes('library-gentle') && r.edgeIds.includes('library-lift')))
  const c=submit('library-lift')
  assert.equal(plan().status,'no-route')
  assert.ok(layer.endAnnouncement(a,cmd()).ok)
  assert.equal(plan().status,'ok')
  assert.ok(layer.endAnnouncement(c,cmd()).ok)
  assert.deepEqual(plan(),before)
})

test('节点与道路公告叠加保留来源，解除公告不能重新开放停用入口',()=>{
  const {layer,cmd,submit,snapshot}=setup()
  const related=graph.edges.filter(e=>e.from==='teaching1'||e.to==='teaching1')
  assert.ok(related.length)
  const blocked=submit(related[0].id)
  assert.ok(layer.updateFacility('F-104',{operationalStatus:'closed',statusReason:'入口维护'},cmd()).ok)
  const s=snapshot()
  assert.ok(s.unavailableNodeIds.has('teaching1') && s.unavailableFacilityIds.has('F-104'))
  assert.equal(s.edgeImpacts.get(related[0].id).length,2)
  assert.ok(layer.endAnnouncement(blocked,cmd()).ok)
  assert.ok(related.every(e=>snapshot().blockedEdgeIds.has(e.id)))
})

import { ANNOUNCEMENTS } from './fixtures/legacy-announcements.ts'
import { load, LEGACY_KEYS } from '../test-dist/services/storage.js'
test('C 原始 E-* 历史公告整体待核，不把附近设施误作限行',()=>{
  const backend=createMemoryBackend({[LEGACY_KEYS[0]]:JSON.stringify({
    facilities:[],feedbacks:[],announcements:ANNOUNCEMENTS,
  })})
  const r=load(backend,now(),new Set(graph.edges.map(e=>e.id)))
  assert.equal(r.status,'migrated')
  assert.equal(r.envelope.announcements.length,ANNOUNCEMENTS.length)
  assert.ok(r.envelope.announcements.every(a=>a.targetReview==='needs_review' &&
    a.edgeEffects.length===0 && a.facilityEffects.length===0))
})
