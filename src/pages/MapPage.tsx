import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MapCanvas, type MapFocusRequest } from '../components/MapCanvas'
import { filterFacilities } from '../components/filterFacilities'
import { FacilityDrawer } from '../components/FacilityDrawer'
import { Icon } from '../components/Icon'
import { EmptyState, SkeletonLine, StatusBadge } from '../components/ui'
import { CATEGORIES, type Category, type FacilityStatus } from '../data/types'
import { useApp } from '../store/AppStore'
import { RoutePlanner } from '../map-route/RoutePlanner'
import { CampusTraffic } from '../map-route/CampusTraffic'
import { useRoutePlanner } from '../map-route/useRoutePlanner'
import { defaultPreferences } from '../map-route/planRoutes'
import type { MapRouteDisplay } from '../map-route/RouteOverlay'
import { facilityRouteAccess, type Endpoint } from '../map-route/routeAccess'
import { campusRoadGraph, routeEdgesById, routeNodesById } from '../map-route/campusRoadGraph'
import { edgeGeometry, routeGeometry } from '../map-route/roadGeometry'
import type { MapAnalysisMode } from '../map-route/CampusRoadLayer'
import { ReachabilityPanel } from '../map-route/ReachabilityPanel'
import { SlopePanel } from '../map-route/SlopePanel'
import { analyzeReachability, type BuildingReachability } from '../map-route/reachability'
import { SLOPE_BANDS } from '../map-route/terrainData'
import { REACHABILITY_STATUS_META } from '../map-route/ReachabilityOverlay'
import '../map-route/v4.css'
import '../map-route/v5.css'
import '../map-route/discovery.css'

const CAMPUSES = ['云谷校区', '南山校区（规划中）', '老校区（未纳入）']
const FOCUS_POINTS: Record<string, { x: number; y: number }> = {
  library: { x: 305, y: 257 },
  ramp: { x: 322, y: 316 },
  plaza: { x: 558, y: 445 },
  gym: { x: 760, y: 400 },
  sports: { x: 800, y: 380 },
  south: { x: 585, y: 704 },
  t1: { x: 430, y: 135 },
  t2: { x: 625, y: 127 },
  lab: { x: 900, y: 140 },
  dorm: { x: 300, y: 600 },
  canteen: { x: 430, y: 355 },
  activity: { x: 170, y: 355 },
  clinic: { x: 995, y: 362 },
  admin: { x: 780, y: 608 },
}
const MODES: { key: MapAnalysisMode; label: string; short: string; desc: string; icon: string }[] = [
  { key: 'facilities', label: '设施浏览', short: '设施', desc: '查看设施点位与开放状态', icon: 'map' },
  { key: 'route', label: '路线规划', short: '路线', desc: '比较多约束无障碍路线', icon: 'locate' },
  { key: 'slope', label: '坡度分析', short: '坡度', desc: '阅读地形高差与关键坡段', icon: 'chart' },
  { key: 'access', label: '通达性分析', short: '通达性', desc: '判断当前条件下可达入口', icon: 'layers' },
]

type SortKey = 'default' | 'feedback' | 'updated'

function MapPageStandard() {
  const { publicFacilities: facilities, feedbacks, booted, role, snapshot, activeAnnouncements } = useApp()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialDemoIds = useMemo(
    () => (searchParams.get('demo') ?? '').split(',').filter(Boolean),
    // 只把进入页面时的演示参数作为初始状态，后续交互由 planner 管理
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const initialPreferences = useMemo(() => {
    const slopeParam = searchParams.get('maxSlope')
    const slope = slopeParam?.trim() ? Number(slopeParam) : NaN
    return Number.isFinite(slope) && slope >= 0 ? { ...defaultPreferences, maxSlopePercent: slope } : defaultPreferences
  }, [])
  const planner = useRoutePlanner(snapshot, facilities, initialDemoIds, searchParams.get('maintenance') === '1', initialPreferences)
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState(false)
  const [cats, setCats] = useState<Category[]>([])
  const [status, setStatus] = useState<'all' | FacilityStatus>('all')
  const [sort, setSort] = useState<SortKey>('default')
  const [campus, setCampus] = useState(CAMPUSES[0])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [detailId, setDetailId] = useState<string | null>(null)
  const [mapMode, setMapMode] = useState<MapAnalysisMode>(() => {
    const value = searchParams.get('mode')
    return value === 'route' || value === 'slope' || value === 'access' ? value : 'facilities'
  })
  const [focusRequest, setFocusRequest] = useState<MapFocusRequest | null>(null)
  const [focusedEdgeId, setFocusedEdgeId] = useState<string | null>(null)
  const [reachabilityOrigin, setReachabilityOrigin] = useState(() => searchParams.get('accessOrigin') ?? 'south-out')
  const [reachabilityMaxDistance, setReachabilityMaxDistance] = useState<number | null>(null)
  const focusNonce = useRef(0)
  const focusApplied = useRef(false)
  const closeDetail = useCallback(() => setDetailId(null), [])
  const routeOpen = campus === CAMPUSES[0] && mapMode === 'route'
  const { useFacility } = planner

  const reachability = useMemo(() => {
    if (!booted || campus !== CAMPUSES[0]) return undefined
    return analyzeReachability(
      campusRoadGraph,
      reachabilityOrigin,
      planner.preferences,
      planner.unavailableEdgeIds,
      reachabilityMaxDistance,
    )
  }, [booted, campus, reachabilityOrigin, planner.preferences, planner.unavailableEdgeIds, reachabilityMaxDistance])

  const focusMap = useCallback((x: number, y: number, edgeId: string | null = null) => {
    focusNonce.current += 1
    setFocusedEdgeId(edgeId)
    setFocusRequest({ x, y, zoom: 1.4, nonce: focusNonce.current })
  }, [])

  const clearFocus = useCallback(() => setFocusedEdgeId(null), [])

  useEffect(() => {
    if (!booted || focusApplied.current) return
    const key = searchParams.get('focus')
    const facility = facilities.find(item => item.id === searchParams.get('facility'))
    const point = facility ?? (key ? FOCUS_POINTS[key] : undefined)
    if (!point) return
    focusApplied.current = true
    if (facility) {
      setActiveId(facility.id)
      if (searchParams.get('detail') === '1') setDetailId(facility.id)
    }
    focusMap(point.x, point.y)
  }, [booted, searchParams, focusMap, facilities])

  function updateModeParam(next: MapAnalysisMode) {
    const params = new URLSearchParams(searchParams)
    if (next === 'facilities') params.delete('mode')
    else params.set('mode', next)
    setSearchParams(params, { replace: true })
  }

  function changeMode(next: MapAnalysisMode) {
    if (campus !== CAMPUSES[0] && next !== 'facilities') return
    setMapMode(next)
    clearFocus()
    planner.setPicking(null)
    if (next !== 'route') planner.setOpen(false)
    updateModeParam(next)
  }

  function focusHeading(id: string, block: ScrollLogicalPosition = 'nearest') {
    requestAnimationFrame(() => {
      const target = document.getElementById(id)
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: window.innerWidth <= 1024 ? block : 'nearest' })
    })
  }

  useEffect(() => {
    const endpoint = searchParams.get('routeEndpoint')
    const facilityId = searchParams.get('routeFacility')
    if (!booted || !facilityId || (endpoint !== 'origin' && endpoint !== 'destination')) return
    if (useFacility(endpoint, facilityId)) {
      setCampus(CAMPUSES[0])
      setMapMode('route')
      updateModeParam('route')
      focusHeading('route-planner-title', 'start')
    }
    const next = new URLSearchParams(searchParams)
    next.set('mode', 'route')
    next.delete('routeEndpoint')
    next.delete('routeFacility')
    setSearchParams(next, { replace: true })
  }, [booted, searchParams, setSearchParams, useFacility])

  function startFromFacility(endpoint: Endpoint, facilityId: string) {
    if (planner.useFacility(endpoint, facilityId)) {
      setCampus(CAMPUSES[0])
      setMapMode('route')
      updateModeParam('route')
      closeDetail()
      focusHeading('route-planner-title', 'start')
    }
  }

  function focusBuilding(target: BuildingReachability) {
    if (!target.nodeId) return
    const node = routeNodesById.get(target.nodeId)
    if (!node) return
    focusMap(node.x, node.y)
  }

  function focusEdge(edgeId: string) {
    const edge = routeEdgesById.get(edgeId)
    if (!edge) return
    const points = edgeGeometry(edge)
    const middle = points[Math.floor(points.length / 2)]
    setMapMode('slope')
    updateModeParam('slope')
    focusMap(middle.x, middle.y, edgeId)
  }

  const routeDisplay: MapRouteDisplay | undefined = useMemo(() => {
    if (campus !== CAMPUSES[0]) return undefined
    const routeVisible = mapMode === 'route' || mapMode === 'slope'
    if (!routeVisible && !planner.blockedEdges.length) return undefined
    const active = routeVisible ? planner.selected : undefined
    const points = ({ nodeIds, edgeIds }: { nodeIds: string[]; edgeIds: string[] }) => routeGeometry(nodeIds, edgeIds)
    const relevantFacilities = active ? facilities.flatMap(({ id }) => {
      const access = facilityRouteAccess[id]
      const endpoint = planner.endpoints.origin?.facilityId === id || planner.endpoints.destination?.facilityId === id
      return endpoint || access?.affectedEdgeIds?.some((edgeId) => active.edgeIds.includes(edgeId)) ||
        access?.affectedNodeIds?.some((nodeId) => active.nodeIds.includes(nodeId)) ? [id] : []
    }) : []
    const focusedEdge = focusedEdgeId ? routeEdgesById.get(focusedEdgeId) : undefined
    return {
      endpoints: routeVisible ? (['origin', 'destination'] as const).flatMap((kind) => {
        const node = routeNodesById.get(planner.endpoints[kind]?.nodeId ?? '')
        return node ? [{ kind, point: node }] : []
      }) : [],
      restricted: mapMode === 'route' ? planner.result.exclusions
        .filter(({ kind }) => kind === 'preference')
        .map(({ edge, reason }) => ({ id: edge.id, points: edgeGeometry(edge), label: `${edge.name} · ${reason}` })) : [],
      selected: active ? points(active) : undefined,
      previous: routeVisible && planner.previousRoute ? points(planner.previousRoute) : undefined,
      alternatives: mapMode === 'route' ? planner.candidates.filter(({ id }) => id !== planner.selected?.id).map(points) : [],
      closed: planner.blockedEdges.map((edge) => {
        const impacts = planner.edgeImpacts.get(edge.id) ?? []
        return {
          id: edge.id, points: edgeGeometry(edge),
          status: impacts.some(({ status }) => status === 'closed') ? 'closed' as const : 'maintenance' as const,
          facility: !planner.closedEdgeIds.has(edge.id),
        }
      }),
      relevantFacilities,
      focused: focusedEdge ? { id: focusedEdge.id, points: edgeGeometry(focusedEdge), label: focusedEdge.name } : undefined,
      state: !routeVisible ? 'browse' as const : active ? (planner.previousRoute ? 'rerouted' as const : 'guidance' as const)
        : !planner.origin || !planner.destination || planner.origin === planner.destination ? 'planning' as const : 'unavailable' as const,
    }
  }, [campus, facilities, planner.candidates, planner.blockedEdges, planner.selected, planner.edgeImpacts, planner.closedEdgeIds, planner.result.exclusions,
    planner.origin, planner.destination, planner.endpoints, planner.previousRoute, mapMode, focusedEdgeId])

  const displayFacilities = useMemo(() => {
    const simulated = planner.impacts.find((impact) => impact.simulated && impact.facilityId)
    return simulated
      ? facilities.map((facility) => facility.id === simulated.facilityId
        ? { ...facility, status: simulated.status, note: `演示事件 · ${simulated.alternative}` }
        : facility)
      : facilities
  }, [facilities, planner.impacts])

  const filtered = useMemo(() => {
    let list = filterFacilities(displayFacilities, query, cats, status)
    if (sort === 'feedback') list = [...list].sort((a, b) => b.feedbackCount - a.feedbackCount)
    if (sort === 'updated') list = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    return list
  }, [displayFacilities, query, cats, status, sort])

  const counts = useMemo(() => {
    const map: Record<string, number> = {}
    facilities.forEach((f) => { map[f.category] = (map[f.category] ?? 0) + 1 })
    return map
  }, [facilities])

  const detail = displayFacilities.find((f) => f.id === detailId) ?? null
  const activeMode = MODES.find((mode) => mode.key === mapMode) ?? MODES[0]
  function openResult(id: string) {
    const facility = filtered.find(item => item.id === id)
    if (!facility) return
    setSuggestions(false)
    setActiveId(id)
    setDetailId(id)
    focusMap(facility.x, facility.y)
  }

  const toggleCat = (key: Category) => {
    setCats((prev) => (prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]))
  }

  return (
    <div className={`page page--wide map-page map-page--${mapMode}`}>
      <header className="map-hero">
        <div className="map-hero__copy">
          <h1 className="page__title">云谷校区无障碍地图</h1>
          <p className="page__sub">青松大学 · 校园设施与无障碍出行</p>
        </div>
        {mapMode === 'facilities' && <div className="discovery-search"
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setSuggestions(false) }}
          onKeyDown={event => { if (event.key === 'Escape') { event.currentTarget.querySelector('input')?.focus(); setSuggestions(false) } }}>
          <div className="search">
            <Icon name="search" size={18} />
            <input type="search" className="input" aria-label="搜索设施" placeholder="搜索设施名称、编号或楼栋" value={query}
              onFocus={() => setSuggestions(true)}
              onChange={event => {setQuery(event.target.value); setSuggestions(true)}}
              onKeyDown={event => {if (event.key === 'ArrowDown' && filtered.length && suggestions && query.trim()) {
                event.preventDefault(); document.querySelector<HTMLButtonElement>('.discovery-suggestions button')?.focus()
              }}} />
            {query && <button type="button" className="discovery-clear" aria-label="清空搜索" onClick={() => setQuery('')}><Icon name="close" size={16}/></button>}
          </div>
          {suggestions && query.trim() && <div className="discovery-suggestions" aria-label="设施搜索结果">
            {filtered.length === 0 ? <p role="status">没有匹配设施，请更换关键词或清除筛选。</p> :
              filtered.slice(0,5).map(f => <button type="button" key={f.id} onClick={() => openResult(f.id)}>
                <strong>{f.name}</strong><small>{CATEGORIES.find(c => c.key === f.category)?.short} · {f.building} · {f.id}</small>
              </button>)}
          </div>}
        </div>}
        {role === 'admin' && <Link className="btn" to="/admin/facilities">设施管理</Link>}
      </header>

      {activeAnnouncements.length > 0 && <details className="rc-notices">
        <summary>当前通行公告（{activeAnnouncements.length}） · {activeAnnouncements[0].title}</summary>
        {activeAnnouncements.map(a => <article key={a.id}><strong>{a.title} · {a.targetReview === 'needs_review' ? '影响范围待核实，不参与限行' : a.kind==='notice_only' ? '普通通知' : '通行限制'}</strong>
          <p>{a.content} · {a.reason} · {a.detourInfo} · 至 {a.endsAt}</p></article>)}
      </details>}
      <div className="discovery-tools">
      <nav className="map-mode-rail" aria-label="地图分析模式">
        {MODES.map((mode) => (
          <button
            key={mode.key}
            type="button"
            className="map-mode-tab"
            aria-pressed={mapMode === mode.key}
            disabled={campus !== CAMPUSES[0] && mode.key !== 'facilities'}
            onClick={() => { changeMode(mode.key); if (mode.key === 'route') planner.setOpen(true) }}
          >
            <span className="map-mode-tab__icon"><Icon name={mode.icon} size={17} /></span>
            <span><strong>{mode.label}</strong><small>{mode.desc}</small></span>
          </button>
        ))}

      </nav>

      {booted && campus === CAMPUSES[0] && <CampusTraffic planner={planner} facilities={facilities} />}
      </div>

      {!booted ? (
        <div className="workspace">
          <div className="card skeleton-panel" />
          <div className="card card--pad stack" style={{ gap: 14 }}>
            <SkeletonLine width="68%" height={14} />
            <SkeletonLine width="100%" height={34} />
            <SkeletonLine width="100%" height={64} />
            <SkeletonLine width="100%" height={64} />
            <SkeletonLine width="100%" height={64} />
          </div>
        </div>
      ) : (
        <div className={`workspace workspace--map workspace--${mapMode}`}>
          <div className="workspace__main">
            <MapCanvas
              facilities={filtered}
              activeId={activeId}
              onSelect={setActiveId}
              onOpenDetail={(id) => {
                if (planner.picking && planner.useFacility(planner.picking, id)) {
                  setMapMode('route')
                  updateModeParam('route')
                  focusHeading('route-planner-title', 'start')
                  return
                }
                setDetailId(id)
              }}
              campus={campus}
              campuses={CAMPUSES}
              onCampusChange={(value) => {
                setCampus(value)
                planner.setPicking(null)
                if (value !== CAMPUSES[0]) changeMode('facilities')
              }}
              mode={mapMode}
              routeDisplay={routeDisplay}
              routePicking={routeOpen && planner.picking ? {
                endpoint: planner.picking,
                onPick: (id) => { planner.pickNode(id); focusHeading('route-planner-title', 'start') },
                onCancel: () => { planner.setPicking(null); focusHeading('route-planner-title', 'start') },
              } : undefined}
              reachability={mapMode === 'access' ? reachability : undefined}
              focusedEdgeId={focusedEdgeId}
              focusRequest={focusRequest}
              slopeLimit={planner.preferences.maxSlopePercent}
            />
            {mapMode === 'route' && <button type="button" className="btn btn--outline route-map-details"
              onClick={() => focusHeading('route-planner-title', 'start')}>查看导航详情 <Icon name="arrowRight" size={14} /></button>}
            <div className="map-statusbar">
              <span className="map-statusbar__mode"><Icon name="layers" size={13} /> {activeMode.label}</span>
              <details className="discovery-legend"><summary>地图图例</summary><div className="map-statusbar__legend">
                {mapMode === 'facilities' && (
                  <>
                    {CATEGORIES.map((cat) => (
                      <span className="map-statusbar__legend-item" key={cat.key}>
                        <i style={{ background: `var(--cat-${cat.key})` }} />{cat.short}
                      </span>
                    ))}
                    <span className="map-statusbar__legend-divider" />
                    <span className="map-statusbar__legend-item"><i style={{ background: 'var(--warn)' }} />维护中</span>
                    <span className="map-statusbar__legend-item"><i style={{ background: 'var(--ink-4)' }} />已关闭</span>
                  </>
                )}
                {mapMode === 'slope' && SLOPE_BANDS.map((band) => (
                  <span className="map-statusbar__legend-item" key={band.id}>
                    <i style={{ background: band.color }} />{band.label}
                  </span>
                ))}
                {mapMode === 'access' && (['reachable', 'conditional', 'unreachable', 'unknown'] as const).map((status) => (
                  <span className="map-statusbar__legend-item" key={status}>
                    <i style={{ background: REACHABILITY_STATUS_META[status].color }} />{REACHABILITY_STATUS_META[status].label}
                  </span>
                ))}
                {mapMode === 'route' && routeDisplay && routeDisplay.state !== 'browse' && (
                  <>
                    {routeDisplay.selected && <span className="map-statusbar__legend-item" data-line="selected"><i />当前路线</span>}
                    {routeDisplay.previous && <span className="map-statusbar__legend-item" data-line="previous"><i />原路线</span>}
                    {routeDisplay.alternatives.length > 0 && <span className="map-statusbar__legend-item" data-line="alternate"><i />备选路线</span>}
                    {Boolean(routeDisplay.restricted?.length) && <span className="map-statusbar__legend-item" data-line="restricted"><i />条件限制</span>}
                    {routeDisplay.closed.some(({ status, facility }) => status === 'closed' && !facility) && <span className="map-statusbar__legend-item" data-line="closed"><i />关闭</span>}
                    {routeDisplay.closed.some(({ status, facility }) => status === 'maintenance' && !facility) && <span className="map-statusbar__legend-item" data-line="maintenance"><i />维护</span>}
                    {routeDisplay.closed.some(({ facility }) => facility) && <span className="map-statusbar__legend-item" data-line="facility"><i />设施停用</span>}
                  </>
                )}
              </div>
              </details>
              <span className="map-statusbar__spacer" />
              <span className="map-statusbar__scale" aria-label="比例尺约 100 米">
                <i className="map-statusbar__scale-bar" />约 100 m
              </span>
              <button type="button" className="map-statusbar__link" onClick={() => changeMode('slope')}>查看坡度图层 <Icon name="arrowRight" size={12} /></button>
            </div>
          </div>

          <aside className={`workspace__aside${mapMode !== 'facilities' ? ' workspace__aside--analysis' : ''}`}>
            {mapMode === 'route' ? (
              <RoutePlanner
                planner={planner}
                facilities={facilities}
                onClose={() => { changeMode('facilities'); planner.setPicking(null); focusHeading('campus-map-stage') }}
                onPick={(endpoint) => { planner.setPicking(endpoint); focusHeading('campus-map-stage', 'center') }}
                onShowMap={() => focusHeading('campus-map-stage', 'center')}
                onFocusPoint={(x, y, edgeId) => focusMap(x, y, edgeId ?? null)}
                onClearFocus={clearFocus}
              />
            ) : mapMode === 'slope' ? (
              <SlopePanel
                selectedRoute={planner.selected}
                onFocusEdge={focusEdge}
                onOpenRoute={() => changeMode('route')}
                maxSlope={planner.preferences.maxSlopePercent}
                onMaxSlopeChange={(value) => planner.updatePreference('maxSlopePercent', value)}
              />
            ) : mapMode === 'access' ? (
              <ReachabilityPanel
                analysis={reachability!}
                originId={reachabilityOrigin}
                preferences={planner.preferences}
                maxDistance={reachabilityMaxDistance}
                activePreset={planner.activePreset}
                onOriginChange={(id) => { setReachabilityOrigin(id); clearFocus() }}
                onPreferenceChange={planner.updatePreference}
                onPreset={planner.applyPreset}
                onMaxDistanceChange={setReachabilityMaxDistance}
                onFocus={(target) => { focusBuilding(target); setMapMode('access'); updateModeParam('access') }}
                onOpenRoute={() => changeMode('route')}
              />
            ) : (
              <div className="sidebar">
                <div className="sidebar__head">
                  <div className="discovery-heading"><h2>设施查询</h2><Link to="/facilities" className="link-arrow">设施清单 <Icon name="arrowRight" size={14}/></Link></div>
                  <details className="discovery-filters"><summary>类别与开放状态 <small>{cats.length || status !== 'all' ? '已筛选' : '全部'}</small></summary>
                  <div className="sidebar__filters" role="group" aria-label="按类别筛选">
                    <button type="button" className="chip" aria-pressed={cats.length === 0} onClick={() => setCats([])}>
                      全部<span className="chip__count">{facilities.length}</span>
                    </button>
                    {CATEGORIES.map((cat) => (
                      <button key={cat.key} type="button" className="chip" data-cat={cat.key}
                        aria-pressed={cats.includes(cat.key)} onClick={() => toggleCat(cat.key)}>
                        <Icon name={cat.icon} size={14} strokeWidth={1.9} />
                        {cat.short}<span className="chip__count">{counts[cat.key] ?? 0}</span>
                      </button>
                    ))}
                  </div>
                  <div className="choice-row" role="radiogroup" aria-label="按开放状态筛选">
                    {(['all', 'open', 'maintenance', 'closed'] as const).map((key) => (
                      <button key={key} type="button" role="radio" aria-checked={status === key} className="choice choice--sm" onClick={() => setStatus(key)}>
                        <span className="choice__mark" />{key === 'all' ? '全部状态' : key === 'open' ? '正常开放' : key === 'maintenance' ? '维护中' : '已关闭'}
                      </button>
                    ))}
                  </div>
                  </details>
                  <div className="sidebar__count">
                    <span role="status">找到 <strong className="t-num">{filtered.length}</strong> 个设施</span>
                    {(query || cats.length > 0 || status !== 'all') && <button className="link-arrow" onClick={() => {setQuery(''); setCats([]); setStatus('all')}}>清除筛选</button>}
                    <select className="select sort-select" value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="排序方式">
                      <option value="default">默认排序</option>
                      <option value="feedback">反馈最多</option>
                      <option value="updated">最近更新</option>
                    </select>
                  </div>
                </div>

                <div className="sidebar__list">
                  {filtered.length === 0 ? (
                    <EmptyState icon="search" title="没有匹配的设施" desc="试试更换类别、清除搜索关键词，或查看全部点位。"
                      action={<button type="button" className="btn btn--sm" onClick={() => { setQuery(''); setCats([]); setStatus('all') }}>清除筛选条件</button>} />
                  ) : filtered.map((f) => (
                    <button key={f.id} type="button" className="fac-item" data-cat={f.category} data-active={activeId === f.id}
                      onClick={() => openResult(f.id)}>
                      <span className="fac-item__icon">
                        <Icon name={CATEGORIES.find((c) => c.key === f.category)!.icon} size={18} strokeWidth={1.8} />
                      </span>
                      <span className="fac-item__main">
                        <span className="fac-item__title truncate">{f.name}</span>
                        <span className="fac-item__meta">{f.building}<span className="dot" />{f.floor}</span>
                      </span>
                      <StatusBadge status={f.status} />
                    </button>
                  ))}
                </div>

              </div>
            )}
          </aside>
        </div>
      )}

      <FacilityDrawer facility={detail} feedbacks={feedbacks} onClose={closeDetail} onPlanRoute={startFromFacility} />
    </div>
  )
}


export function MapPage() {
  return <MapPageStandard />
}
