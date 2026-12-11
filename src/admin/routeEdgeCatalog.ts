import { campusRoadGraph } from '../map-route/campusRoadGraph.ts'
export const routeEdgeCatalog = {version:'V3.3.2', edges:campusRoadGraph.edges}
export const edgeNames = new Map(routeEdgeCatalog.edges.map(e => [e.id,e.name]))
