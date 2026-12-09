/**
 * 路线快照服务（契约 §4）。
 *
 * 设计要点：
 *   - 路网由外部注入（A 的 campusRoadGraph），数据层不关心它怎么构造；
 *   - 一次规划消费一份快照：status / blockedEdgeIds / impacts / unknownAttributeEdgeIds 全部冻结；
 *   - 叠加规则：closed > maintenance > open；设施影响沿显式依赖表传播，不按"邻近"扩大封路；
 *   - 只有 targetReview=verified 且生效中的 access_restriction 才贡献影响；
 *   - 未知属性边单独记录，不判为"可通行"，也不计入封路。
 */

import type {
  Announcement,
  EdgeEffect,
  FacilityEffect,
  FacilityRecord,
  ID,
  ISO,
  Impact,
  Operation,
  RouteEdge,
  RouteNode,
  RouteSnapshot,
} from '../data/contract'

export interface RoadGraph {
  nodes: readonly RouteNode[]
  edges: readonly RouteEdge[]
}

/** 设施 → 道路的显式依赖。没有列出的设施只影响自身，不封路。 */
export interface FacilityAccess {
  facilityId: ID
  edgeIds?: readonly ID[]
  nodeIds?: readonly ID[]
}

/**
 * 首版依赖表，来源为契约 §4「现有接入表」。
 * A 可用自己的 facilityRouteAccess 覆盖。
 */
export const DEFAULT_FACILITY_ACCESS: readonly FacilityAccess[] = [
  { facilityId: 'F-101', edgeIds: ['library-ramp'] },
  { facilityId: 'F-108', edgeIds: ['canteen-entry'] },
  { facilityId: 'F-112', edgeIds: ['activity-entry'] },
  { facilityId: 'F-113', edgeIds: ['dorm-entry-1'] },
  { facilityId: 'F-115', edgeIds: ['clinic-entry'] },
  { facilityId: 'F-116', edgeIds: ['gate-entry'] },
  { facilityId: 'F-104', nodeIds: ['teaching1'] },
]

export interface SnapshotInput {
  graph: RoadGraph
  access: readonly FacilityAccess[]
  announcements: readonly Announcement[]
  facilities: readonly FacilityRecord[]
  at: ISO
  revision: number
}

const RANK: Record<Operation, number> = { open: 0, maintenance: 1, closed: 2 }

function worse(a: Operation, b: Operation): Operation {
  return RANK[b] > RANK[a] ? b : a
}

/** 生效区间 [startsAt, endsAt)，且必须是 active + verified + access_restriction。 */
export function contributes(a: Announcement, at: ISO): boolean {
  if (a.status !== 'active') return false
  if (a.targetReview !== 'verified') return false
  if (a.kind !== 'access_restriction') return false
  const t = Date.parse(at)
  if (Number.isNaN(t)) return false
  const start = Date.parse(a.startsAt)
  const end = Date.parse(a.endsAt)
  if (Number.isNaN(start) || Number.isNaN(end)) return false
  return start <= t && t < end
}

/** 快照的下一个变化时刻：所有 active 公告的起点/终点中，晚于 at 的最小值。 */
export function nextBoundaryOf(announcements: readonly Announcement[], at: ISO): ISO | null {
  const t = Date.parse(at)
  if (Number.isNaN(t)) return null
  let best: number | null = null
  for (const a of announcements) {
    if (a.status === 'ended') continue
    for (const boundary of [Date.parse(a.startsAt), Date.parse(a.endsAt)]) {
      if (Number.isNaN(boundary)) continue
      if (boundary > t && (best === null || boundary < best)) best = boundary
    }
  }
  return best === null ? null : new Date(best).toISOString()
}

export interface FacilityEffective {
  status: Operation
  impacts: readonly Impact[]
}

/** 设施有效状态：基础状态 + 生效公告中的设施影响。归档等同不可用。 */
export function effectiveFacilityStates(
  facilities: readonly FacilityRecord[],
  announcements: readonly Announcement[],
  at: ISO,
): Map<ID, FacilityEffective> {
  const out = new Map<ID, FacilityEffective>()
  for (const f of facilities) {
    const impacts: Impact[] = []
    let status: Operation = f.archivedAt ? 'closed' : f.operationalStatus
    for (const a of announcements) {
      if (!contributes(a, at)) continue
      for (const effect of a.facilityEffects) {
        if (effect.facilityId !== f.id) continue
        impacts.push(facilityImpact(a, effect))
        status = worse(status, effect.status)
      }
    }
    out.set(f.id, { status, impacts })
  }
  return out
}

function facilityImpact(a: Announcement, effect: FacilityEffect): Impact {
  return {
    source: 'announcement',
    sourceId: a.id,
    via: 'facility',
    status: effect.status,
    facilityId: effect.facilityId,
    title: a.title,
    reason: a.reason,
    detourInfo: a.detourInfo,
    edgeIds: [],
    nodeIds: [],
  }
}

function edgeImpact(a: Announcement, effect: EdgeEffect): Impact {
  return {
    source: 'announcement',
    sourceId: a.id,
    via: 'road',
    status: effect.status,
    title: a.title,
    reason: a.reason,
    detourInfo: a.detourInfo,
    edgeIds: [effect.edgeId],
    nodeIds: [],
  }
}

function propagationImpact(
  facility: FacilityRecord,
  state: FacilityEffective,
): Impact {
  return {
    source: 'facility',
    sourceId: facility.id,
    via: 'facility',
    status: state.status === 'open' ? 'closed' : state.status,
    facilityId: facility.id,
    title: `${facility.name}不可用`,
    reason: state.impacts[0]?.reason ?? facility.statusReason ?? '设施当前不可用',
    detourInfo: state.impacts[0]?.detourInfo ?? '',
    edgeIds: [],
    nodeIds: [],
  }
}

export function buildRouteSnapshot(input: SnapshotInput): RouteSnapshot {
  const { graph, access, announcements, facilities, at, revision } = input

  const edgeImpacts = new Map<ID, Impact[]>()
  const edgeStatus = new Map<ID, Operation>()
  const addEdgeImpact = (edgeId: ID, impact: Impact, status: Operation) => {
    const list = edgeImpacts.get(edgeId) ?? []
    list.push(impact)
    edgeImpacts.set(edgeId, list)
    edgeStatus.set(edgeId, worse(edgeStatus.get(edgeId) ?? 'open', status))
  }

  // 1. 公告对道路的直接影响
  for (const a of announcements) {
    if (!contributes(a, at)) continue
    for (const effect of a.edgeEffects) {
      addEdgeImpact(effect.edgeId, edgeImpact(a, effect), effect.status)
    }
  }

  // 2. 设施影响沿显式依赖传播
  const states = effectiveFacilityStates(facilities, announcements, at)
  const unavailableFacilityIds = new Set<ID>()
  const unavailableNodeIds = new Set<ID>()
  const impacts: Impact[] = []

  for (const f of facilities) {
    const state = states.get(f.id)
    if (!state) continue
    impacts.push(...state.impacts)
    if (state.status === 'open') continue

    unavailableFacilityIds.add(f.id)
    const deps = access.find((x) => x.facilityId === f.id)
    if (!deps) continue

    const impact = propagationImpact(f, state)
    for (const edgeId of deps.edgeIds ?? []) {
      addEdgeImpact(edgeId, { ...impact, edgeIds: [edgeId] }, state.status)
    }
    for (const nodeId of deps.nodeIds ?? []) {
      unavailableNodeIds.add(nodeId)
    }
  }

  // 3. 不可用节点 → 相邻边全部受限
  const blockedEdgeIds = new Set<ID>()
  for (const edge of graph.edges) {
    const touchesNode =
      unavailableNodeIds.has(edge.from) || unavailableNodeIds.has(edge.to)
    const status = touchesNode ? 'closed' : (edgeStatus.get(edge.id) ?? 'open')
    if (touchesNode && !edgeImpacts.has(edge.id)) {
      edgeImpacts.set(edge.id, [
        {
          source: 'facility',
          sourceId: 'node',
          via: 'facility',
          status: 'closed',
          title: '端点不可用',
          reason: '该道路的端点设施当前不可用',
          detourInfo: '',
          edgeIds: [edge.id],
          nodeIds: [edge.from, edge.to].filter((n) => unavailableNodeIds.has(n)),
        },
      ])
    }
    if (status !== 'open') blockedEdgeIds.add(edge.id)
  }

  // 4. 属性不全的边：不判为可通行，也不计入封路
  const unknownAttributeEdgeIds = new Set<ID>()
  for (const edge of graph.edges) {
    const incomplete =
      edge.wheelchair === null ||
      edge.width === null ||
      edge.slopePercent === null ||
      edge.averageSlopePercent === null
    if (incomplete) unknownAttributeEdgeIds.add(edge.id)
  }

  return {
    revision,
    at,
    nextBoundary: nextBoundaryOf(announcements, at),
    graph: { nodes: graph.nodes, edges: graph.edges },
    blockedEdgeIds,
    unavailableFacilityIds,
    unavailableNodeIds,
    edgeImpacts,
    impacts,
    unknownAttributeEdgeIds,
  }
}

/** 单条道路的有效状态与全部来源。 */
export function effectiveEdge(snapshot: RouteSnapshot, edgeId: ID): {
  edge: RouteEdge | null
  status: Operation
  impacts: readonly Impact[]
} {
  const edge = snapshot.graph.edges.find((e) => e.id === edgeId) ?? null
  const edgeImpactsList = snapshot.edgeImpacts.get(edgeId) ?? []
  const status: Operation = snapshot.blockedEdgeIds.has(edgeId)
    ? edgeImpactsList.some((i) => i.status === 'closed')
      ? 'closed'
      : 'maintenance'
    : 'open'
  return { edge, status, impacts: edgeImpactsList }
}
