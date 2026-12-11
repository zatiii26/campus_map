import assert from 'node:assert/strict'
import test from 'node:test'
import { filterFacilities } from '../src/components/filterFacilities.ts'
import { FACILITIES } from '../src/data/facilities.ts'

test('map and directory search can combine floor or identifier with category and current status', () => {
  const ids = (term, cats, status) => filterFacilities(FACILITIES, term, cats, status).map(f => f.id)
  assert.deepEqual(ids('南侧主入口', ['ramp'], 'open'), ['F-101'])
  assert.deepEqual(ids(' f-101 ', [], 'all'), ['F-101'])
  assert.deepEqual(ids('f-101', ['toilet'], 'all'), [])
  assert.deepEqual(ids('f-101', [], 'closed'), [])
  assert.ok(ids('双侧连续扶手', [], 'all').includes('F-101'))
})
