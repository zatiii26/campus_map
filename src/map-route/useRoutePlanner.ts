import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Facility } from '../data/types'
import { campusRoadGraph, routeDestinations } from './campusRoadGraph'
import {
  defaultPreferences, planRoutes, routePresets,
  type RouteCandidate, type RoutePresetKey, type RoutePreferences,
} from './planRoutes'
import { facilityRouteAccess, getBlockedRouteEdges, getRouteImpacts, type Endpoint, type RouteImpact } from './routeAccess'

export const strategyLabels = {
  balanced: '综合推荐',
  distance: '距离优先',
  gentle: '缓坡优先',
  elevator: '升降梯优先',
  alternate: '可行备选',
}

type Strategy = 'balanced' | 'distance' | 'gentle'
type Location = { nodeId: string; facilityId?: string }
type Endpoints = Record<Endpoint, Location | null>
const initialEndpoints: Endpoints = { origin: { nodeId: 'south-out' }, destination: { nodeId: 'library' } }
const noCandidates: RouteCandidate[] = []

function detectPreset(preferences: RoutePreferences): RoutePresetKey | null {
  const preset = routePresets.find((item) => {
    const candidate = item.preferences
    return candidate.avoidStairs === preferences.avoidStairs &&
      candidate.wheelchairOnly === preferences.wheelchairOnly &&
      candidate.maxSlopePercent === preferences.maxSlopePercent &&
      candidate.minWidthMeters === preferences.minWidthMeters &&
      candidate.preferPaved === preferences.preferPaved &&
      candidate.allowElevator === preferences.allowElevator &&
      candidate.preferElevator === preferences.preferElevator
  })
  return preset?.key ?? null
}

export function useRoutePlanner(
  snapshot: import('../data/contract').RouteSnapshot,
  facilities: readonly Facility[],
  initialDemoIds: readonly string[] = [],
  initialDemoMaintenance = false,
  initialPreferences: RoutePreferences = defaultPreferences,
) {
  const [open, setOpen] = useState(false)
  const [endpoints, setEndpoints] = useState(initialEndpoints)
  const [picking, setPicking] = useState<Endpoint | null>(null)
  const [preferences, setPreferences] = useState<RoutePreferences>(initialPreferences)
  const [strategy, setStrategy] = useState<Strategy>('balanced')
  const [demoIds, setDemoIds] = useState<string[]>([...initialDemoIds])
  const [demoMaintenance, setDemoMaintenance] = useState(initialDemoMaintenance)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [previousRoute, setPreviousRoute] = useState<RouteCandidate | null>(null)
  const impacts = useMemo<RouteImpact[]>(() => [
    ...snapshot.impacts.map(i => ({
      id: [i.source, i.sourceId, i.facilityId, ...i.edgeIds].join(':'),
      title: i.title + ' · ' + i.reason, area: i.edgeIds.map(id=>campusRoadGraph.edges.find(e=>e.id===id)?.name).join('、') || '设施状态',
      alternative: i.detourInfo, facilityId:i.facilityId, facilityOutage:i.via === 'facility',
      status:i.status, nodeIds:i.nodeIds, edgeIds:i.edgeIds,
    })),
    ...getRouteImpacts(facilities, demoIds, demoMaintenance).filter(i=>i.simulated),
  ], [snapshot, facilities, demoIds, demoMaintenance])
  const graph = useMemo(()=>({...campusRoadGraph, edges:campusRoadGraph.edges.filter(e=>!snapshot.unknownAttributeEdgeIds.has(e.id))}),[snapshot])
  const restrictions = useMemo(() => impacts.filter((impact) => impact.nodeIds.length || impact.edgeIds.length), [impacts])
  const blockedEdges = useMemo(() => getBlockedRouteEdges(campusRoadGraph, restrictions), [restrictions])
  const edgeImpacts = useMemo(() => {
    const byEdge = new Map<string, RouteImpact[]>()
    for (const impact of restrictions) {
      for (const edge of getBlockedRouteEdges(campusRoadGraph, [impact])) {
        byEdge.set(edge.id, [...byEdge.get(edge.id) ?? [], impact])
      }
    }
    return byEdge
  }, [restrictions])
  const unavailableEdgeIds = useMemo(() => new Set([...snapshot.blockedEdgeIds,...snapshot.unknownAttributeEdgeIds,...blockedEdges.map(({ id }) => id)]), [snapshot,blockedEdges])
  const { closedEdgeIds, unavailableFacilities } = useMemo(() => {
    const closedEdgeIds = new Set([...snapshot.blockedEdgeIds].filter(id=>!snapshot.edgeImpacts.has(id)))
    const unavailableFacilities = new Map<string, string>()
    for (const [id, impacts] of edgeImpacts) {
      if (impacts.some((impact) => !impact.facilityOutage)) closedEdgeIds.add(id)
      const facilities = impacts.filter((impact) => impact.facilityOutage)
      if (facilities.length) unavailableFacilities.set(id, facilities.map(({ title }) => title).join('、'))
    }
    return { closedEdgeIds, unavailableFacilities }
  }, [edgeImpacts,snapshot])
  const origin = endpoints.origin?.nodeId ?? ''
  const destination = endpoints.destination?.nodeId ?? ''
  const result = useMemo(() =>
    planRoutes(graph, origin, destination, preferences, closedEdgeIds, {
      unavailableFacilities, includeBackup: true,
    }),
  [graph, origin, destination, preferences, closedEdgeIds, unavailableFacilities])
  // 仅当未核道路可能连接这两个端点时提示数据不足。此探测不产生候选路线。
  const uncertain = useMemo(() => {
    if (!snapshot.unknownAttributeEdgeIds.size || result.status !== 'no-route') return false
    const excluded = new Set([...result.exclusions.map(e=>e.edge.id), ...unavailableEdgeIds].filter(id=>
      !snapshot.unknownAttributeEdgeIds.has(id) || snapshot.blockedEdgeIds.has(id) || edgeImpacts.has(id)))
    const reached = new Set([origin])
    for (const id of reached) for (const e of campusRoadGraph.edges) {
      if (excluded.has(e.id)) continue
      if (e.from===id) reached.add(e.to)
      if (e.to===id) reached.add(e.from)
    }
    return reached.has(destination)
  },[snapshot, result, origin, destination, unavailableEdgeIds,edgeImpacts])
  const outcome = snapshot.unavailableNodeIds.has(origin) || snapshot.unavailableNodeIds.has(destination)
    ? 'endpoint-unavailable' : uncertain
      ? 'data-insufficient' : result.status
  const candidates = result.status === 'ok' ? result.candidates : noCandidates
  const preferred = strategy === 'balanced' && preferences.preferElevator ? 'elevator' : strategy
  const recommended = candidates.find((route) => route.strategies.includes(preferred))
  const selected = candidates.find((route) => route.id === selectedId) ?? recommended
  const previous = useRef({ result, selected, origin, destination })
  const activePreset = detectPreset(preferences)

  useEffect(() => {
    const last = previous.current
    if (last.result !== result && last.origin === origin && last.destination === destination) {
      const hit = result.exclusions.filter(({ edge }) => last.selected?.edgeIds.includes(edge.id))
      const recovered = last.result.exclusions.filter(({ edge }) => selected?.edgeIds.includes(edge.id))
      setPreviousRoute(null)
      if (last.selected && hit.length) {
        setPreviousRoute(last.selected)
        const reason = hit.map(({ edge, reason }) => `${edge.name}（${edgeImpacts.get(edge.id)?.map(i=>i.title).join("、") || reason}）`).join('、')
        setMessage(uncertain ? '道路属性待核实，无法确认是否可达。' : selected
          ? `原路线经过${reason}，已改道（${last.selected.meters} m → ${selected.meters} m）。`
          : `原路线经过${reason}，当前条件下没有可行路线。`)
      } else if (recovered.length) {
        setMessage(`${recovered.map(({ edge }) => edge.name).join('、')}在当前条件下可通行，路线已更新。`)
      } else if (selected && last.selected?.id !== selected.id) {
        setMessage('规划条件已更新，首选路线发生变化。')
      } else {
        setMessage('')
      }
      if (last.selected && candidates.every(({ id }) => id !== last.selected?.id)) setSelectedId(null)
    }
    previous.current = { result, selected, origin, destination }
  }, [result, selected, origin, destination, candidates])

  const setEndpoint = useCallback((endpoint: Endpoint, location: Location | null) => {
    if (location && snapshot.unavailableNodeIds.has(location.nodeId)) { setMessage('该入口暂不可用'); return }
    const other = endpoint === 'origin' ? 'destination' : 'origin'
    setEndpoints((current) => ({
      ...current,
      [endpoint]: location,
      [other]: location && current[other]?.nodeId === location.nodeId ? null : current[other],
    }))
    setSelectedId(null)
    setMessage('')
    setPreviousRoute(null)
  }, [snapshot])

  const useFacility = useCallback((endpoint: Endpoint, facilityId: string) => {
    const access = facilityRouteAccess[facilityId]
    if (!access || snapshot.unavailableNodeIds.has(access.nodeId) || !facilities.some(({ id }) => id === facilityId)) return false
    const other = endpoint === 'origin' ? 'destination' : 'origin'
    setEndpoints((current) => ({
      ...current,
      [endpoint]: { nodeId: access.nodeId, facilityId },
      [other]: current[other]?.nodeId === access.nodeId ? null : current[other],
    }))
    setSelectedId(null)
    setMessage('')
    setPreviousRoute(null)
    setPicking(null)
    setOpen(true)
    return true
  }, [facilities,snapshot])

  function swapEndpoints() {
    setEndpoints(({ origin, destination }) => ({ origin: destination, destination: origin }))
    setPicking(null)
    setSelectedId(null)
    setMessage('')
    setPreviousRoute(null)
  }

  function updatePreference<K extends keyof RoutePreferences>(key: K, value: RoutePreferences[K]) {
    setPreferences((current) => {
      const next = { ...current, [key]: value }
      if (key === 'wheelchairOnly' && value === true) next.avoidStairs = true
      if (key === 'allowElevator' && value === false) next.preferElevator = false
      if (key === 'preferElevator' && value === true) next.allowElevator = true
      return next
    })
    setSelectedId(null)
    setMessage('')
    setPreviousRoute(null)
  }

  function applyPreset(key: RoutePresetKey) {
    const preset = routePresets.find((item) => item.key === key)
    if (!preset) return
    setPreferences({ ...preset.preferences })
    setStrategy(key === 'walk' ? 'distance' : 'balanced')
    setSelectedId(null)
    setMessage('')
    setPreviousRoute(null)
  }

  return {
    graph, snapshot, outcome, open, setOpen, endpoints, origin, destination, picking, preferences, strategy, candidates, selected,
    recommended, impacts, restrictions, blockedEdges, closedEdgeIds, demoIds, demoMaintenance, message, previousRoute,
    result, edgeImpacts, unavailableFacilities, unavailableEdgeIds, activePreset, setEndpoint, useFacility, swapEndpoints, updatePreference,
    applyPreset, setPicking, setSelectedId, setDemoMaintenance,
    toggleDemo(id: string) {
      setDemoIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id])
    },
    chooseStrategy(value: Strategy) { setStrategy(value); setSelectedId(null); setMessage(''); setPreviousRoute(null) },
    pickNode(nodeId: string) {
      if (!picking || !routeDestinations.some(({ id }) => id === nodeId)) return
      setEndpoint(picking, { nodeId })
      setPicking(null)
    },
    clearEndpoints() {
      setEndpoints({ origin: null, destination: null })
      setPicking(null)
      setSelectedId(null)
      setMessage('')
      setPreviousRoute(null)
    },
  }
}
