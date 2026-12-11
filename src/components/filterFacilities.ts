import type { Category, Facility, FacilityStatus } from '../data/types'

export function filterFacilities(facilities: readonly Facility[], query: string, categories: readonly Category[], status: FacilityStatus | 'all') {
  const term = query.trim().toLowerCase()
  return facilities.filter(facility =>
    (!categories.length || categories.includes(facility.category)) &&
    (status === 'all' || facility.status === status) &&
    (!term || [facility.id, facility.name, facility.building, facility.floor, ...facility.features]
      .some(value => value.toLowerCase().includes(term))))
}
