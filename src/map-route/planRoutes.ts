import type { RoadGraph, RouteEdge } from './campusRoadGraph.ts'
import { buildRouteProfile, type RouteElevationProfile } from './elevationProfile.ts'

export interface RoutePreferences {
  avoidStairs: boolean
  wheelchairOnly: boolean
  maxSlopePercent: number | null
  /** 用户可接受的最小有效净通行宽度，0 表示不限制。 */
  minWidthMeters: number
  allowElevator: boolean
  preferElevator: boolean
  preferPaved: boolean
}

export const defaultPreferences: RoutePreferences = {
  avoidStairs: true,
  wheelchairOnly: true,
  maxSlopePercent: null,
  minWidthMeters: 1.2,
  allowElevator: true,
  preferElevator: false,
  preferPaved: true,
}

export type RoutePresetKey = 'wheelchair' | 'injury' | 'stroller' | 'walk'

export interface RoutePreset {
  key: RoutePresetKey
  label: string
  short: string
  desc: string
  preferences: RoutePreferences
}

export const routePresets: readonly RoutePreset[] = [
  {
    key: 'wheelchair', label: '轮椅通行', short: '轮椅',
    desc: '避开台阶与过陡坡段，优先使用已建模的无障碍入口。',
    preferences: { ...defaultPreferences, wheelchairOnly: true, avoidStairs: true, maxSlopePercent: 6, minWidthMeters: 1.2, preferElevator: false },
  },
  {
    key: 'injury', label: '临时腿部受伤', short: '伤后出行',
    desc: '可以短距离步行，但尽量避免台阶和连续爬坡。',
    preferences: { ...defaultPreferences, wheelchairOnly: false, avoidStairs: true, maxSlopePercent: 5, minWidthMeters: 1.0, preferElevator: true },
  },
  {
    key: 'stroller', label: '推婴儿车', short: '婴儿车',
    desc: '需要连续平整路面与较缓坡度，允许使用升降梯。',
    preferences: { ...defaultPreferences, wheelchairOnly: true, avoidStairs: true, maxSlopePercent: 5, minWidthMeters: 1.2, preferElevator: false },
  },
  {
    key: 'walk', label: '普通步行', short: '步行',
    desc: '距离优先，允许台阶；仍会避开已封闭路段。',
    preferences: { ...defaultPreferences, wheelchairOnly: false, avoidStairs: false, maxSlopePercent: null, minWidthMeters: 0, preferElevator: false },
  },
]

export type Strategy = 'balanced' | 'distance' | 'gentle' | 'elevator' | 'alternate'

export interface RouteCandidate {
  id: string
  nodeIds: string[]
  edgeIds: string[]
  meters: number
  maxSlopePercent: number
  ascentMeters: number
  descentMeters: number
  highPoint: number
  lowPoint: number
  steepestEdgeId?: string
  stairs: number
  elevators: number
  minWidthMeters: number
  wheelchair: boolean
  strategies: Strategy[]
  profile: RouteElevationProfile
}

export interface EdgeExclusion {
  edge: RouteEdge
  kind: 'closure' | 'facility' | 'preference'
  reason: string
}

export type PlanResult = (
  | { status: 'invalid-endpoints' | 'no-route' }
  | { status: 'ok'; candidates: RouteCandidate[] }
) & { exclusions: EdgeExclusion[]; referenceBlockers: EdgeExclusion[] }

interface Arc {
  to: string
  edge: RouteEdge
}

type Weight = (edge: RouteEdge, from: string) => number

const uphillEffort = (edge: RouteEdge, from: string) => edge.kind === 'walkway'
  ? Math.max(0, (edge.toElevation - edge.fromElevation) * (from === edge.from ? 1 : -1))
  : 0

/** 返回一条路段不能通行的原因；null 表示当前硬约束允许通行。 */
export function edgeBlockReason(
  edge: RouteEdge,
  preferences: RoutePreferences,
  closedEdgeIds: ReadonlySet<string>,
): string | null {
  if (closedEdgeIds.has(edge.id)) return '当前处于关闭或维护状态'
  if (edge.kind === 'stairs' && (preferences.avoidStairs || preferences.wheelchairOnly)) return '包含台阶'
  if (preferences.wheelchairOnly && !edge.wheelchair) return '轮椅不可通行'
  if (!preferences.allowElevator && edge.kind === 'elevator') return '当前条件不使用升降梯'
  if (preferences.minWidthMeters > 0 && edge.width < preferences.minWidthMeters) {
    return `有效净宽 ${edge.width.toFixed(1)} m 小于 ${preferences.minWidthMeters.toFixed(1)} m`
  }
  if (edge.kind === 'walkway' && preferences.maxSlopePercent !== null && edge.slopePercent > preferences.maxSlopePercent) {
    return `坡度 ${edge.slopePercent.toFixed(1)}% 超过上限 ${preferences.maxSlopePercent}%`
  }
  return null
}

function shortestPath(
  network: ReadonlyMap<string, Arc[]>,
  origin: string,
  destination: string,
  weight: Weight,
  omittedEdgeId?: string,
) {
  const frontier = new Set([origin])
  const costs = new Map([[origin, 0]])
  const previous = new Map<string, { node: string; edge: RouteEdge }>()

  while (frontier.size > 0) {
    // 校园演示图规模小，线性取最小值即可。成本相同保留先发现的路径。
    const current = [...frontier].reduce((best, node) =>
      costs.get(node)! < costs.get(best)! ? node : best,
    )
    if (current === destination) {
      const nodeIds = [destination]
      const edges: RouteEdge[] = []
      for (let step = previous.get(destination); step; step = previous.get(step.node)) {
        nodeIds.push(step.node)
        edges.push(step.edge)
      }
      return { nodeIds: nodeIds.reverse(), edges: edges.reverse(), cost: costs.get(current)! }
    }

    frontier.delete(current)
    for (const arc of network.get(current) ?? []) {
      if (arc.edge.id === omittedEdgeId) continue
      const cost = costs.get(current)! + weight(arc.edge, current)
      if (cost < (costs.get(arc.to) ?? Infinity)) {
        costs.set(arc.to, cost)
        previous.set(arc.to, { node: current, edge: arc.edge })
        frontier.add(arc.to)
      }
    }
  }
}

export function planRoutes(
  graph: RoadGraph,
  origin: string,
  destination: string,
  preferences: RoutePreferences,
  closedEdgeIds: ReadonlySet<string>,
  options: {
    unavailableFacilities?: ReadonlyMap<string, string>
    includeBackup?: boolean
  } = {},
): PlanResult {
  const exclusions = graph.edges.flatMap<EdgeExclusion>((edge) => {
    const facility = options.unavailableFacilities?.get(edge.id)
    if (closedEdgeIds.has(edge.id)) return [{ edge, kind: 'closure', reason: '道路关闭或维护' }]
    if (facility) return [{ edge, kind: 'facility', reason: `必要设施停用：${facility}` }]
    const reason = edgeBlockReason(edge, preferences, closedEdgeIds)
    return reason ? [{ edge, kind: 'preference', reason }] : []
  })
  const referenceBlockers: EdgeExclusion[] = []
  const diagnostics = { exclusions, referenceBlockers }

  const blockedIds = new Set(exclusions.map(({ edge }) => edge.id))
  function buildNetwork(exclude: ReadonlySet<string>) {
    const network = new Map(graph.nodes.map(({ id }) => [id, [] as Arc[]]))
    for (const edge of graph.edges) {
      if (exclude.has(edge.id)) continue
      network.get(edge.from)!.push({ to: edge.to, edge })
      network.get(edge.to)!.push({ to: edge.from, edge })
    }
    return network
  }
  const network = buildNetwork(blockedIds)
  if (origin === destination || !network.has(origin) || !network.has(destination)) {
    return { status: 'invalid-endpoints', ...diagnostics }
  }

  const distance: Weight = (edge) => edge.meters
  const slopeCost = (edge: RouteEdge, threshold: number, multiplier: number) =>
    edge.kind === 'walkway' ? edge.meters * Math.max(0, edge.slopePercent - threshold) * multiplier : 0

  const balanced: Weight = (edge, from) =>
    edge.meters +
    8 * uphillEffort(edge, from) +
    slopeCost(edge, 2, 0.08) +
    (edge.kind === 'stairs' ? 70 : 0) +
    (edge.kind === 'elevator' ? 120 : 0) +
    (edge.kind === 'walkway' ? edge.meters * Math.max(0, 2 - edge.width) * 0.4 : 0) +
    (preferences.preferPaved && edge.surface === 'boardwalk' ? edge.meters * 0.04 : 0)

  const elevator: Weight = (edge, from) => edge.kind === 'elevator'
    ? balanced(edge, from) - 100 : balanced(edge, from)

  const strategies: { key: Strategy; weight: Weight }[] = [
    { key: preferences.preferElevator ? 'elevator' : 'balanced', weight: preferences.preferElevator ? elevator : balanced },
    { key: 'distance', weight: distance },
    { key: 'gentle', weight: (edge, from) => edge.meters + 30 * uphillEffort(edge, from) +
      (edge.kind === 'stairs' ? 140 : 0) +
      slopeCost(edge, 1.5, 0.8) },
  ]

  const primary = shortestPath(network, origin, destination, strategies[0].weight)
  if (!primary) {
    const reference = shortestPath(buildNetwork(new Set()), origin, destination, distance)
    if (reference) {
      const byId = new Map(exclusions.map((item) => [item.edge.id, item]))
      for (const edge of reference.edges) {
        const blocked = byId.get(edge.id)
        if (blocked) referenceBlockers.push(blocked)
      }
    }
    return { status: 'no-route', ...diagnostics }
  }

  const edgesById = new Map(graph.edges.map((edge) => [edge.id, edge]))
  const candidates = new Map<string, RouteCandidate>()
  function addCandidate(path: NonNullable<ReturnType<typeof shortestPath>>, key: Strategy) {
    const edgeIds = path.edges.map((edge) => edge.id)
    const id = JSON.stringify(edgeIds)
    const existing = candidates.get(id)
    if (existing) {
      if (!existing.strategies.includes(key)) existing.strategies.push(key)
      return
    }

    const profile = buildRouteProfile(path.nodeIds, edgeIds, edgesById)
    const meters = path.edges.reduce((total, edge) => total + edge.meters, 0)
    candidates.set(id, {
      id,
      nodeIds: path.nodeIds,
      edgeIds,
      meters,
      maxSlopePercent: profile.maxSlopePercent,
      ascentMeters: profile.ascentMeters,
      descentMeters: profile.descentMeters,
      highPoint: profile.highPoint,
      lowPoint: profile.lowPoint,
      steepestEdgeId: profile.steepestEdgeId,
      stairs: path.edges.filter((edge) => edge.kind === 'stairs').length,
      elevators: path.edges.filter((edge) => edge.kind === 'elevator').length,
      minWidthMeters: Math.min(...path.edges.map((edge) => edge.width)),
      wheelchair: path.edges.every((edge) => edge.wheelchair && edge.kind !== 'stairs'),
      strategies: [key],
      profile: { ...profile, totalMeters: meters },
    })
  }
  addCandidate(primary, strategies[0].key)
  for (const { key, weight } of strategies.slice(1)) {
    addCandidate(shortestPath(network, origin, destination, weight)!, key)
  }
  if (options.includeBackup && candidates.size === 1) {
    // 任何不同的无环路线都至少绕开首选路线的一条边。
    let backup: ReturnType<typeof shortestPath>
    for (const edge of primary.edges) {
      const path = shortestPath(network, origin, destination, strategies[0].weight, edge.id)
      if (path && (!backup || path.cost < backup.cost)) backup = path
    }
    if (backup) addCandidate(backup, 'alternate')
  }
  return { status: 'ok', candidates: [...candidates.values()], ...diagnostics }
}

export function routeStrategyLabel(key: Strategy) {
  return key === 'balanced' ? '综合推荐'
    : key === 'distance' ? '距离优先'
      : key === 'gentle' ? '缓坡优先'
        : key === 'elevator' ? '升降梯优先'
          : '可行备选'
}
