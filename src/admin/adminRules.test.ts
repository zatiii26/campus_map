import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canTransitionFeedback,
  detectAnnouncementConflict,
  effectiveAnnouncementState,
  effectiveRoadStatus,
  nextBoundary,
  needsReview,
  validateAnnouncement,
  validateFacility,
} from './adminRules.ts'
import type { Announcement, Feedback } from '../data/types.ts'

const baseAnnouncement: Announcement = {
  id: 'AN-001',
  title: '南门通道施工',
  content: '南门无障碍通道临时关闭。',
  affectedFacilityIds: ['F-116'],
  affectedEdgeIds: [], kind:'access_restriction', targetReview:'verified', edgeEffects:[{edgeId:'gate-entry',status:'closed'}],
  reason: '闸机改造',
  detourInfo: '改走西南侧人行门',
  startsAt: '2026-12-04T08:00',
  endsAt: '2026-12-06T20:00',
  status: 'active',
  createdAt: '2026-12-03T10:00',
  updatedAt: '2026-12-03T10:00',
}

test('facility validation rejects coordinates outside the campus viewBox', () => {
  const result = validateFacility({
    id: 'F-999',
    name: '越界设施',
    category: 'ramp',
    building: '图书馆',
    floor: '1F',
    x: 1200,
    y: 300,
    status: 'open',
  })

  assert.equal(result.ok, false)
  assert.match(result.errors.x, /0–1120/)
})

test('feedback state machine only permits documented transitions', () => {
  assert.equal(canTransitionFeedback('pending', 'processing'), true)
  assert.equal(canTransitionFeedback('processing', 'resolved', '已修复并复查'), true)
  assert.equal(canTransitionFeedback('resolved', 'processing'), true)
  assert.equal(canTransitionFeedback('pending', 'resolved'), false)
  assert.equal(canTransitionFeedback('processing', 'pending'), false)
})

test('announcement validation requires affected targets and an ordered time range', () => {
  const result = validateAnnouncement({
    ...baseAnnouncement,
    affectedFacilityIds: [], edgeEffects:[],
    affectedEdgeIds: [],
    startsAt: '2026-12-06T20:00',
    endsAt: '2026-12-04T08:00',
  })

  assert.equal(result.ok, false)
  assert.ok(result.errors.targets)
  assert.ok(result.errors.timeRange)
})

test('overlapping effective announcements can identify the same facility', () => {
  const candidate: Announcement = {
    ...baseAnnouncement,
    id: 'AN-002',
    affectedEdgeIds: [],
    startsAt: '2026-12-05T08:00',
    endsAt: '2026-12-07T20:00',
  }

  const conflict = detectAnnouncementConflict(candidate, [baseAnnouncement])

  assert.equal(conflict?.conflictingAnnouncementId, 'AN-001')
  assert.equal(conflict?.sharedTargetId, 'F-116')
})

test('announcement effective state follows current time and manual ending', () => {
  assert.equal(
    effectiveAnnouncementState({ ...baseAnnouncement, status: 'draft' }, new Date('2026-12-03T12:00')),
    'draft',
  )
  assert.equal(
    effectiveAnnouncementState({ ...baseAnnouncement, status: 'active' }, new Date('2026-12-03T12:00')),
    'scheduled',
  )
  assert.equal(
    effectiveAnnouncementState(baseAnnouncement, new Date('2026-12-05T12:00')),
    'active',
  )
  assert.equal(
    effectiveAnnouncementState(baseAnnouncement, new Date('2026-12-08T12:00')),
    'expired',
  )
  assert.equal(
    effectiveAnnouncementState({ ...baseAnnouncement, status: 'ended' }, new Date('2026-12-05T12:00')),
    'ended',
  )
})

test('active announcements close affected road edges only during their effective window', () => {
  assert.equal(
    effectiveRoadStatus('gate-entry', [baseAnnouncement], new Date('2026-12-05T12:00')),
    'closed',
  )
  assert.equal(
    effectiveRoadStatus('gate-entry', [baseAnnouncement], new Date('2026-12-07T12:00')),
    'open',
  )
  assert.equal(
    effectiveRoadStatus(
      'gate-entry',
      [{ ...baseAnnouncement, status: 'ended' }],
      new Date('2026-12-05T12:00'),
    ),
    'open',
  )
})

test('resolved feedback requires a non-empty handling conclusion', () => {
  const feedback = {
    id: 'FB-001',
    status: 'processing',
  } satisfies Partial<Feedback>

  assert.equal(canTransitionFeedback(feedback.status, 'resolved', ''), false)
  assert.equal(canTransitionFeedback(feedback.status, 'resolved', '已修复并复查'), true)
})

test('legacy mixed targets cannot restrict even a verified edge', () => {
  const mixed = {...baseAnnouncement, affectedEdgeIds:['E-SOUTH-ENTRY']}
  assert.equal(needsReview(mixed),true)
  assert.equal(validateAnnouncement(mixed).ok,false)
  assert.equal(effectiveRoadStatus('gate-entry',[mixed],new Date(baseAnnouncement.startsAt)),'open')
})

test('notice-only, overlapping maintenance and half-open scheduling', () => {
  const notice:Announcement = {...baseAnnouncement,kind:'notice_only',edgeEffects:[]}
  const maintenance:Announcement = {...baseAnnouncement,id:'maintenance',edgeEffects:[{edgeId:'gate-entry',status:'maintenance'}]}
  const start = Date.parse(notice.startsAt)
  const end = Date.parse(notice.endsAt)
  assert.equal(nextBoundary([notice],start-1),start)
  assert.equal(nextBoundary([notice],start),end)
  assert.equal(nextBoundary([notice],end),null)
  assert.equal(effectiveRoadStatus('gate-entry',[notice],new Date(start)),'open')
  assert.equal(effectiveRoadStatus('gate-entry',[maintenance,baseAnnouncement],new Date(start)),'closed')
  assert.equal(effectiveRoadStatus('gate-entry',[maintenance,{...baseAnnouncement,status:'ended'}],new Date(start)),'maintenance')
  assert.equal(effectiveRoadStatus('gate-entry',[maintenance],new Date(end)),'open')
})
