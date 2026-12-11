import type { RoadGraph, RouteEdge } from './campusRoadGraph.ts'
import { routeNodesById } from './campusRoadGraph.ts'
import { edgeBlockReason, type RoutePreferences } from './planRoutes.ts'

export type ReachabilityStatus = 'reachable' | 'conditional' | 'unreachable' | 'unknown'

export interface BuildingEntranceTarget {
  id: string
  name: string
  /** 未建模入口使用 null，统计中单独计入「未知」 */
  nodeId: string | null
  area: string
  note?: string
}

/**
 * 建筑室外入口分析目标。入口可达只代表可以从室外接近该建筑，
 * 不代表建筑内部、楼层或具体房间完全无障碍。
 */
export const buildingEntranceTargets: readonly BuildingEntranceTarget[] = [
  { id: 'lib', name: '图书馆', nodeId: 'library', area: '南侧平台' },
  { id: 't1', name: '第一教学楼', nodeId: 'teaching1', area: '南门' },
  { id: 't2', name: '第二教学楼', nodeId: 'teaching2', area: '南门' },
  { id: 'lab', name: '实验中心', nodeId: 'lab-door', area: '南门' },
  { id: 'act', name: '大学生活动中心', nodeId: 'act', area: '北门' },
  { id: 'canteen', name: '学生食堂', nodeId: 'canteen', area: '西门' },
  { id: 'gym', name: '体育馆', nodeId: 'gym', area: '南门' },
  { id: 'clinic', name: '校医院', nodeId: 'clinic', area: '门诊入口' },
  { id: 'd1', name: '1 号宿舍楼', nodeId: 'dorm-1', area: '门厅' },
  { id: 'd2', name: '2 号宿舍楼', nodeId: 'dorm-2', area: '门厅' },
  { id: 'd3', name: '3 号宿舍楼', nodeId: 'dorm-3', area: '门厅' },
  { id: 'admin', name: '行政服务楼', nodeId: 'admin', area: '南门' },
  {
    id: 'studio', name: '创新工坊', nodeId: null, area: '入口未建模',
    note: '当前数据未建立可靠室外入口映射，不计入可达或不可达。',
  },
]

export interface BuildingReachability extends BuildingEntranceTarget {
  status: ReachabilityStatus
  distance: number | null
  reason: string
  baselineStatus: ReachabilityStatus
  changed: boolean
}

export interface ReachabilityAnalysis {
  originId: string
  originName: string
  statuses: BuildingReachability[]
  nodeDistances: Map<string, number>
  reachableEdgeIds: Set<string>
  unreachableEdgeIds: Set<string>
  restrictedEdgeIds: Set<string>
  affected: BuildingReachability[]
  keyLimitationEdgeIds: Set<string>
  stats: {
    total: number
    mapped: number
    reachable: number
    conditional: number
    unreachable: number
    unknown: number
    ratio: number
  }
  baseline: {
    reachable: number
    conditional: number
    unreachable: number
    unknown: number
  }
}

interface PathCost {
  costs: Map<string, number>
  previous: Map<string, { node: string; edge: string }>
}

function dijkstra(
  graph: RoadGraph,
  origin: string,
  preferences: RoutePreferences,
  closedEdgeIds: ReadonlySet<string>,
): PathCost {
  const arcs = new Map(graph.nodes.map(({ id }) => [id, [] as { to: string; edge: RouteEdge }[]]))
  for (const edge of graph.edges) {
    if (edgeBlockReason(edge, preferences, closedEdgeIds)) continue
    arcs.get(edge.from)!.push({ to: edge.to, edge })
    arcs.get(edge.to)!.push({ to: edge.from, edge })
  }
  const costs = new Map([[origin, 0]])
  const previous = new Map<string, { node: string; edge: string }>()
  const frontier = new Set([origin])
  while (frontier.size) {
    const current = [...frontier].reduce((best, node) => costs.get(node)! < costs.get(best)! ? node : best)
    frontier.delete(current)
    for (const arc of arcs.get(current) ?? []) {
      const cost = costs.get(current)! + arc.edge.meters
      if (cost < (costs.get(arc.to) ?? Infinity)) {
        costs.set(arc.to, cost)
        previous.set(arc.to, { node: current, edge: arc.edge.id })
        frontier.add(arc.to)
      }
    }
  }
  return { costs, previous }
}

function traceEdges(previous: Map<string, { node: string; edge: string }>, node: string) {
  const edges: string[] = []
  let current = node
  const guard = new Set<string>()
  while (previous.has(current) && !guard.has(current)) {
    guard.add(current)
    const step = previous.get(current)!
    edges.push(step.edge)
    current = step.node
  }
  return edges
}

const relaxedPreferences: RoutePreferences = {
  wheelchairOnly: false,
  avoidStairs: false,
  maxSlopePercent: null,
  minWidthMeters: 0,
  allowElevator: true,
  preferElevator: false,
  preferPaved: false,
}

function runAnalysis(
  graph: RoadGraph,
  originId: string,
  preferences: RoutePreferences,
  closedEdgeIds: ReadonlySet<string>,
  maxDistance: number | null,
): {
  costs: Map<string, number>
  previous: Map<string, { node: string; edge: string }>
  statuses: Map<string, { status: ReachabilityStatus; distance: number | null; reason: string }>
  reachableEdgeIds: Set<string>
  unreachableEdgeIds: Set<string>
} {
  const result = dijkstra(graph, originId, preferences, closedEdgeIds)
  const costs = result.costs
  const relaxed = dijkstra(graph, originId, relaxedPreferences, closedEdgeIds)
  const relaxedCosts = relaxed.costs

  const statuses = new Map<string, { status: ReachabilityStatus; distance: number | null; reason: string }>()
  for (const target of buildingEntranceTargets) {
    if (!target.nodeId) {
      statuses.set(target.id, { status: 'unknown', distance: null, reason: target.note ?? '入口未建模' })
      continue
    }
    const distance = costs.get(target.nodeId)
    if (distance !== undefined && (maxDistance === null || distance <= maxDistance)) {
      statuses.set(target.id, { status: 'reachable', distance, reason: `可经室外路网到达 · ${Math.round(distance)} m` })
      continue
    }
    if (distance !== undefined && maxDistance !== null && distance > maxDistance) {
      statuses.set(target.id, {
        status: 'conditional',
        distance,
        reason: `路网可达，但距离 ${Math.round(distance)} m 超过当前上限`,
      })
      continue
    }
    const alternative = relaxedCosts.get(target.nodeId)
    if (alternative !== undefined) {
      statuses.set(target.id, {
        status: 'conditional',
        distance: alternative,
        reason: '当前硬约束下不可达；放宽台阶、坡度或轮椅条件后可达',
      })
    } else {
      statuses.set(target.id, {
        status: 'unreachable',
        distance: null,
        reason: '当前封闭路段或硬约束切断了路网连接',
      })
    }
  }

  const reachableNodes = new Set([...costs.entries()]
    .filter(([, distance]) => maxDistance === null || distance <= maxDistance)
    .map(([id]) => id))
  const reachableEdgeIds = new Set<string>()
  const unreachableEdgeIds = new Set<string>()
  for (const edge of graph.edges) {
    if (closedEdgeIds.has(edge.id)) continue
    if (edgeBlockReason(edge, preferences, closedEdgeIds)) {
      unreachableEdgeIds.add(edge.id)
      continue
    }
    if (reachableNodes.has(edge.from) && reachableNodes.has(edge.to)) reachableEdgeIds.add(edge.id)
    else unreachableEdgeIds.add(edge.id)
  }
  return { costs, previous: result.previous, statuses, reachableEdgeIds, unreachableEdgeIds }
}

export function analyzeReachability(
  graph: RoadGraph,
  originId: string,
  preferences: RoutePreferences,
  closedEdgeIds: ReadonlySet<string>,
  maxDistance: number | null = null,
): ReachabilityAnalysis {
  const current = runAnalysis(graph, originId, preferences, closedEdgeIds, maxDistance)
  const baseline = runAnalysis(graph, originId, preferences, new Set(), maxDistance)
  const originName = routeNodesById.get(originId)?.label ?? routeNodesById.get(originId)?.name ?? originId

  const statuses: BuildingReachability[] = buildingEntranceTargets.map((target) => {
    const result = current.statuses.get(target.id)!
    const prior = baseline.statuses.get(target.id)!
    return {
      ...target,
      status: result.status,
      distance: result.distance,
      reason: result.reason,
      baselineStatus: prior.status,
      changed: result.status !== prior.status,
    }
  })

  const affected = statuses.filter((item) => item.changed)
  let keyLimitationEdgeIds = new Set<string>()
  if (affected.length) {
    for (const item of affected) {
      if (item.nodeId) {
        for (const edge of traceEdges(baseline.previous, item.nodeId)) keyLimitationEdgeIds.add(edge)
      }
    }
    keyLimitationEdgeIds = new Set([...keyLimitationEdgeIds].filter((id) => closedEdgeIds.has(id) ||
      graph.edges.some((edge) => edge.id === id && edgeBlockReason(edge, preferences, closedEdgeIds))))
  }

  const count = (status: ReachabilityStatus) => statuses.filter((item) => item.status === status).length
  const mapped = statuses.filter((item) => item.nodeId).length
  const reachable = count('reachable')
  return {
    originId,
    originName,
    statuses,
    nodeDistances: current.costs,
    reachableEdgeIds: current.reachableEdgeIds,
    unreachableEdgeIds: current.unreachableEdgeIds,
    restrictedEdgeIds: new Set([...closedEdgeIds]),
    affected,
    keyLimitationEdgeIds,
    stats: {
      total: statuses.length,
      mapped,
      reachable,
      conditional: count('conditional'),
      unreachable: count('unreachable'),
      unknown: count('unknown'),
      ratio: mapped ? Math.round(reachable / mapped * 100) : 0,
    },
    baseline: {
      reachable: statuses.filter((item) => item.baselineStatus === 'reachable').length,
      conditional: statuses.filter((item) => item.baselineStatus === 'conditional').length,
      unreachable: statuses.filter((item) => item.baselineStatus === 'unreachable').length,
      unknown: statuses.filter((item) => item.baselineStatus === 'unknown').length,
    },
  }
}
