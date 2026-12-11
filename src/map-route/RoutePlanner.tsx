import { useEffect, useMemo, useState } from 'react'
import type { Facility } from '../data/types'
import { Icon } from '../components/Icon'
import { campusRoadGraph, routeDestinations, routeEdgesById, routeNodesById } from './campusRoadGraph'
import type { RouteCandidate } from './planRoutes'
import { planRoutes, routePresets } from './planRoutes'
import { facilityRouteAccess, type Endpoint } from './routeAccess'
import { strategyLabels, type useRoutePlanner } from './useRoutePlanner'
import { navigationSteps, type NavigationStep } from './elevationProfile'
import { ElevationChart, type ElevationSeries } from './ElevationChart'
import { RoutePreview } from './RoutePreview'
import { SLOPE_LIMITS } from './terrainData'

const WIDTH_LIMITS = [1.0, 1.2, 1.5, 1.8, 2.0]
import './routePlanner.css'

type Planner = ReturnType<typeof useRoutePlanner>
const endpointLabels = { origin: '起点', destination: '终点' } as const

function routeReason(route: RouteCandidate, preferred?: string) {
  const strategy = preferred && route.strategies.find((key) => key === preferred) || route.strategies[0]
  if (strategy === 'distance') return '在当前通行约束下，行进距离最短。'
  if (strategy === 'gentle') return '对较陡路段、上坡和台阶加重计分，通行成本最低。'
  if (strategy === 'elevator' && route.elevators > 0) return '优先使用可用的升降梯，同时兼顾距离、坡度和台阶限制。'
  if (strategy === 'elevator') return '考虑升降梯偏好后，这条路线的综合成本最低。'
  if (strategy === 'alternate') return '各策略首选一致。这是按首选权重找到的成本最低的其他走法。'
  return '综合距离、坡度、上坡、净宽和通行设施后的成本最低。'
}

function middleOfStep(step: NavigationStep) {
  const points = step.points
  const lengths = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y))
  let remaining = lengths.reduce((sum, length) => sum + length, 0) / 2
  for (let index = 1; index < points.length; index++) {
    const length = lengths[index - 1]
    if (remaining <= length) {
      const ratio = length ? remaining / length : 0
      return {
        x: points[index - 1].x + (points[index].x - points[index - 1].x) * ratio,
        y: points[index - 1].y + (points[index].y - points[index - 1].y) * ratio,
      }
    }
    remaining -= length
  }
  return points[points.length - 1]
}

function RouteCard({
  route,
  planner,
  facilities,
  shortest,
  gentlest,
}: {
  route: RouteCandidate
  planner: Planner
  facilities: readonly Facility[]
  shortest: boolean
  gentlest: boolean
}) {
  const active = route.id === planner.selected?.id
  const recommended = route.id === planner.recommended?.id
  const mainStrategy = recommended
    ? route.strategies.find((key) => key === planner.strategy || (planner.strategy === 'balanced' && key === 'elevator'))
    : route.strategies[0]
  const title = strategyLabels[mainStrategy ?? route.strategies[0]]
  const recommendedRoute = planner.recommended
  const deltaMeters = recommendedRoute && recommendedRoute.id !== route.id ? route.meters - recommendedRoute.meters : null
  const deltaSlope = recommendedRoute && recommendedRoute.id !== route.id ? route.maxSlopePercent - recommendedRoute.maxSlopePercent : null

  const keyFacilities = [
    ...facilities.filter(({ id }) => facilityRouteAccess[id]?.affectedEdgeIds?.some((edgeId) => route.edgeIds.includes(edgeId)) ||
      facilityRouteAccess[id]?.affectedNodeIds?.some((nodeId) => route.nodeIds.includes(nodeId)))
      .map(({ name }) => name),
    ...route.edgeIds.flatMap((id) => {
      const edge = routeEdgesById.get(id)
      return edge?.kind === 'elevator' ? [edge.name] : []
    }),
  ]
  return (
    <article className="route-card" data-selected={active}>
      <label className="route-card__select">
        <input type="radio" name="campus-route" checked={active} onChange={() => planner.setSelectedId(route.id)} />
        <span className="route-card__identity">
          <span>
            <strong>{title}</strong>
            <span className="route-tag">{recommended ? '推荐' : '备选'}</span>
            {shortest && <span className="route-tag route-tag--soft">最短</span>}
            {gentlest && <span className="route-tag route-tag--soft">最缓</span>}
          </span>
          <small>{route.strategies.filter((key) => strategyLabels[key] !== title).map((key) => strategyLabels[key]).join(' · ')}</small>
        </span>
        <span className="route-card__distance"><strong>{route.meters}</strong> 米</span>
      </label>


      {deltaMeters !== null && deltaSlope !== null && (
        <div className="route-card__delta">
          相比推荐：距离 <strong>{deltaMeters > 0 ? '+' : ''}{deltaMeters} m</strong> ·
          最大路段坡度 <strong>{deltaSlope > 0 ? '+' : ''}{deltaSlope.toFixed(1)} 个百分点</strong>
        </div>
      )}
      <ul className="route-card__facts">
        <li>最大路段坡度 <strong>{route.maxSlopePercent.toFixed(1)}%</strong></li>

        <li>{route.stairs > 0 ? `台阶 ${route.stairs} 段` : '无台阶'}</li>
        <li>最窄净宽 <strong>{route.minWidthMeters.toFixed(1)} m</strong></li>
        <li>{route.elevators > 0 ? '使用升降梯' : '无需升降梯'}</li>
      </ul>
      <span className="route-card__condition">
        <Icon name="check" size={13} />可通行 · {route.wheelchair ? '路段标记允许轮椅' : '含轮椅不可通行路段'} · 步行约 {route.profile.walkingMinutes} 分钟
      </span>
      <p>{routeReason(route, mainStrategy)}</p>
      <details className="route-card__details">
        <summary>路线详情与关键设施</summary>
        <dl>
          <dt>主要节点</dt><dd>{route.nodeIds.flatMap((id) => routeNodesById.get(id)?.label ?? routeNodesById.get(id)?.name ?? []).join(' → ')}</dd>
          <dt>关键设施</dt><dd>{keyFacilities.length ? keyFacilities.join('、') : '沿校园步道通行'}</dd>
          <dt>高程范围</dt><dd>爬升 {route.ascentMeters.toFixed(1)} m · {route.lowPoint.toFixed(1)} m – {route.highPoint.toFixed(1)} m · 下降 {route.descentMeters.toFixed(1)} m</dd>
          <dt>通行条件</dt><dd>{route.stairs ? '路线包含台阶。' : '全程无台阶。'}{route.elevators ? '需使用演示路网中的平台升降梯。' : '无需使用升降梯。'}</dd>
          <dt>路线变化</dt><dd>{active && planner.message ? planner.message : planner.restrictions.length
            ? '计算时已排除校园通行动态中受限的路段。'
            : '当前路网没有已知的通行变更。'}</dd>
        </dl>
        <ol aria-label="经过路段">{route.edgeIds.map((id) => <li key={id}>{routeEdgesById.get(id)?.name}</li>)}</ol>
      </details>
    </article>
  )
}

export function RoutePlanner({
  planner,
  facilities,
  onClose,
  onPick,
  onShowMap,
  onFocusPoint,
  onClearFocus,
}: {
  planner: Planner
  facilities: readonly Facility[]
  onClose: () => void
  onPick: (endpoint: Endpoint) => void
  onShowMap: () => void
  onFocusPoint: (x: number, y: number, edgeId?: string) => void
  onClearFocus: () => void
}) {
  const { candidates, selected, preferences, result, message } = planner
  const stoppedEndpoint = (['origin', 'destination'] as const).find(endpoint => {
    const id = planner.endpoints[endpoint]?.nodeId
    return id && planner.impacts.some(impact => impact.nodeIds.includes(id))
  })
  const missingEndpointData = [planner.origin, planner.destination].some(id => id && !routeNodesById.has(id))
  const stoppedLabel = stoppedEndpoint ? endpointLabels[stoppedEndpoint] + '暂不可用' : ''

  const [placeSearch, setPlaceSearch] = useState('')
  const matchingPlaces = routeDestinations.filter(node => node.label.includes(placeSearch.trim()))
  const slopeLimits = [...new Set<number>([...SLOPE_LIMITS, 6, ...(preferences.maxSlopePercent === null ? [] : [preferences.maxSlopePercent])])].sort((a, b) => a - b)
  const destinationNode = planner.destination ? routeNodesById.get(planner.destination) : undefined
  const siblingEntries = destinationNode?.buildingId
    ? routeDestinations.filter((node) => node.buildingId === destinationNode.buildingId)
    : []
  const entryOptions = destinationNode && siblingEntries.length > 1 ? siblingEntries : []
  const recommendedEntry = useMemo(() => {
    if (!planner.origin || entryOptions.length < 2) return null
    const evaluated = entryOptions.map((entry) => {
      const result = planRoutes(planner.graph, planner.origin, entry.id, preferences, planner.closedEdgeIds, { unavailableFacilities: planner.unavailableFacilities })
      return { entry, route: result.status === 'ok' ? result.candidates.find((route) => route.strategies.includes('distance')) : null }
    }).filter((item) => item.route)
    if (evaluated.length < 1) return null
    return evaluated.sort((a, b) => a.route!.meters - b.route!.meters || a.route!.maxSlopePercent - b.route!.maxSlopePercent)[0].entry
  }, [planner.graph, planner.origin, planner.closedEdgeIds, planner.unavailableFacilities, preferences, entryOptions])
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const selectedId = selected?.id
  const steps = useMemo(() => selected ? navigationSteps(selected.nodeIds, selected.edgeIds) : [], [selected])
  const shortest = candidates.length > 1 ? Math.min(...candidates.map(({ meters }) => meters)) : undefined
  const gentlest = candidates.length > 1 ? Math.min(...candidates.map(({ maxSlopePercent }) => maxSlopePercent)) : undefined
  useEffect(() => {
    setPreviewIndex(null)
    onClearFocus()
  }, [selectedId, onClearFocus])

  const series: ElevationSeries[] = candidates.map((route) => ({
    id: route.id,
    label: strategyLabels[route.strategies[0]],
    profile: route.profile,
    active: route.id === selected?.id,
  }))

  const selectStep = (index: number) => {
    setPreviewIndex(index)
    const step = steps[index]
    if (!step) return
    const point = middleOfStep(step)
    onFocusPoint(point.x, point.y, step.edgeId)
  }

  return (
    <section id="route-planner" className="route-planner" aria-labelledby="route-planner-title">
      <header className="route-planner__head">
        <div>
          <h2 id="route-planner-title" tabIndex={-1}>无障碍导航</h2>
          <p>云谷校区 · 室外演示路网 · {routeDestinations.length} 个可选地点</p>
        </div>
        <button type="button" className="btn btn--icon btn--ghost" aria-label="关闭路线规划，返回设施列表" onClick={onClose}><Icon name="close" size={18} /></button>
      </header>
      <div className="route-planner__body">
        <div className="route-endpoints">
          {(['origin', 'destination'] as const).map((endpoint) => {
            const location = planner.endpoints[endpoint]
            const facility = facilities.find(({ id }) => id === location?.facilityId)
            const nearby = facility && facilityRouteAccess[facility.id]?.access === 'nearby'
            return (
              <div key={endpoint} className="route-endpoint">
                <label>
                  <span className="route-endpoint__label" data-endpoint={endpoint}>{endpointLabels[endpoint]}</span>
                  <select className="select" value={location?.nodeId ?? ''} onChange={(event) => {
                    planner.setPicking(null)
                    planner.setEndpoint(endpoint, event.target.value ? { nodeId: event.target.value } : null)
                  }}>
                    <option value="">选择{endpointLabels[endpoint]}</option>
                    {routeDestinations.map(({ id, label }) => <option key={id} disabled={planner.snapshot.unavailableNodeIds.has(id)} value={id}>{label}</option>)}
                  </select>
                </label>
                <button type="button" className="btn btn--outline btn--sm" onClick={() => onPick(endpoint)} aria-pressed={planner.picking === endpoint} aria-label={`从地图选${endpointLabels[endpoint]}`}>地图选</button>
                {facility && <p className="route-endpoint__note">{facility.name}{nearby ? ' · 路线仅连接室外入口' : ''}</p>}
              </div>
            )
          })}
          <details className="discovery-place-search">
            <summary>按名称查找地点</summary>
            <input type="search" className="input" aria-label="搜索路线地点" placeholder="例如：图书馆、宿舍" value={placeSearch} onChange={e => setPlaceSearch(e.target.value)} />
            {placeSearch.trim() && <ul>{matchingPlaces.length ? matchingPlaces.map(node =>
              <li key={node.id}><strong>{node.label}</strong><span>{(['origin','destination'] as const).map(endpoint =>
                <button type="button" className="btn btn--sm" key={endpoint} onClick={e => {
                  planner.setPicking(null)
                  planner.setEndpoint(endpoint, {nodeId:node.id})
                  setPlaceSearch('')
                  const detail = e.currentTarget.closest('details')
                  if (detail) { detail.open = false; detail.querySelector('summary')?.focus() }
                }}>{endpointLabels[endpoint]}</button>)}</span></li>) : <li>没有匹配的路线地点</li>}</ul>}
          </details>
          <div className="route-endpoints__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={planner.swapEndpoints} disabled={!planner.origin && !planner.destination}>交换起终点</button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={planner.clearEndpoints} disabled={!planner.origin && !planner.destination}>清空</button>
          </div>
        </div>

        {entryOptions.length > 1 && (
          <div className="route-entry-advice">
            <div className="route-entry-advice__head">
              <strong>同建筑入口比较</strong>
              <span>{entryOptions.length} 个已建模入口</span>
            </div>
            <div className="route-entry-advice__options">
              {entryOptions.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="route-entry-advice__option"
                  data-active={entry.id === destinationNode?.id || undefined}
                  data-recommended={entry.id === recommendedEntry?.id || undefined}
                  onClick={() => planner.setEndpoint('destination', { nodeId: entry.id })}
                >
                  {entry.label}
                  {entry.id === recommendedEntry?.id && <small>可行距离最短</small>}
                </button>
              ))}
            </div>
            <p>推荐仅比较已建模的室外入口；不表示从该入口可以到达建筑内部所有房间。</p>
          </div>
        )}

        <div className="route-presets" role="group" aria-label="出行预设">
          {routePresets.map((preset) => (
            <button
              key={preset.key}
              type="button"
              className="route-preset"
              aria-pressed={planner.activePreset === preset.key}
              onClick={() => planner.applyPreset(preset.key)}
            >
              <span>{preset.label}</span>
            </button>
          ))}
        </div>

        <details className="route-preferences">
          <summary>
            通行约束
            <small>
              {preferences.wheelchairOnly ? '轮椅' : '非轮椅'} · {preferences.avoidStairs || preferences.wheelchairOnly ? '避开台阶' : '台阶不限'} ·
              坡度 {preferences.maxSlopePercent === null ? '不限' : `≤ ${preferences.maxSlopePercent}%`} ·
              净宽 {preferences.minWidthMeters > 0 ? `≥ ${preferences.minWidthMeters} m` : '不限'}
              {preferences.allowElevator ? '' : ' · 禁用升降梯'}
            </small>
          </summary>
          <fieldset>
            <legend>硬约束与偏好</legend>
            <label><input type="checkbox" checked={preferences.wheelchairOnly} onChange={(event) => planner.updatePreference('wheelchairOnly', event.target.checked)} />仅轮椅可通行路段</label>
            <label><input type="checkbox" checked={preferences.avoidStairs || preferences.wheelchairOnly} disabled={preferences.wheelchairOnly} onChange={(event) => planner.updatePreference('avoidStairs', event.target.checked)} />排除台阶</label>
            <label><input type="checkbox" checked={preferences.allowElevator} onChange={(event) => planner.updatePreference('allowElevator', event.target.checked)} />允许使用升降梯</label>
            <label><input type="checkbox" checked={preferences.preferElevator} disabled={!preferences.allowElevator} onChange={(event) => planner.updatePreference('preferElevator', event.target.checked)} />综合推荐优先经过升降梯</label>
            <label><input type="checkbox" checked={preferences.preferPaved} onChange={(event) => planner.updatePreference('preferPaved', event.target.checked)} />综合推荐少走木栈道</label>
            <label className="route-preferences__slope">坡度上限
              <select className="select" value={preferences.maxSlopePercent ?? ''} onChange={(event) => planner.updatePreference('maxSlopePercent', event.target.value === '' ? null : Number(event.target.value))}>
                <option value="">不限</option>
                {slopeLimits.map((grade) => <option key={grade} value={grade}>{grade}%</option>)}
              </select>
            </label>
            <label className="route-preferences__width">最小有效净宽
              <select className="select" value={preferences.minWidthMeters} onChange={(event) => planner.updatePreference('minWidthMeters', Number(event.target.value))}>
                <option value={0}>不限</option>
                {WIDTH_LIMITS.map((width) => <option key={width} value={width}>{width.toFixed(1)} m</option>)}
              </select>
            </label>
          </fieldset>
          <p className="route-preferences__note">坡度按模拟高程估算，净宽为演示数据。路线仅比较已建模的室外通道。</p>
        </details>

        <div className="route-results" data-outcome={planner.outcome} data-edges={selected?.edgeIds.join(",")} data-candidates={JSON.stringify(candidates.map(c=>c.edgeIds))}>
          <div className="route-results__head">
            <div>
              <h3>路线比较</h3>
              <p className="route-results__count" role="status">
                {!planner.origin || !planner.destination ? '请选择起点和终点。'
                  : planner.origin === planner.destination ? '请选择不同的起点和终点。'
                  : stoppedEndpoint ? stoppedLabel
                  : missingEndpointData || planner.outcome === 'data-insufficient' ? '地点数据不足，暂时无法确认是否可达。'
                  : selected ? `${candidates.length} 条可行路线 · 地图高亮 ${selected.meters} 米路线`
                  : '当前通行条件下没有可行路线。'}
              </p>
            </div>
            <button type="button" className="link-arrow route-results__map-link" onClick={onShowMap}>返回地图</button>
          </div>

          {result.exclusions.length > 0 && (
            <details className="route-filter-note route-exclusions">
              <summary>当前条件排除的路段（全校区 {result.exclusions.length} 段）</summary>
              <ul>{result.exclusions.map(({ edge, kind, reason }) => (
                <li key={edge.id}>{edge.name} · {kind === 'closure'
                  ? planner.edgeImpacts.get(edge.id)?.map(({ title, status }) => `${title}（${status === 'closed' ? '关闭' : '维护'}）`).join('、') ?? reason
                  : reason}</li>
              ))}</ul>
            </details>
          )}
          {candidates.length === 1 && selected && (
            <div className="route-single-note" role="note">
              <Icon name="info" size={13} />
              <span>各策略一致，当前路网与约束下没有其他可行走法。</span>
            </div>
          )}
          {message && <p className="route-change" role="status"><Icon name="info" size={15} />{message}</p>}

          {stoppedEndpoint && <div className="route-empty-state" role="status">
            <strong>{stoppedLabel}，请选择其他入口</strong>
            {planner.impacts.filter(impact => impact.nodeIds.includes(planner.endpoints[stoppedEndpoint]!.nodeId)).map(impact =>
              <p key={impact.id}>{impact.title} · {impact.area}。{impact.alternative}</p>)}
          </div>}
          {planner.snapshot.unknownAttributeEdgeIds.size > 0 && <p>以下道路属性待核实，暂未参与计算，不能据此判定封闭。{[...planner.snapshot.unknownAttributeEdgeIds].join('、')}</p>}
          {planner.outcome === 'no-route' && !stoppedEndpoint && (
            <div className="route-empty-state">
              <Icon name="warning" size={20} />
              <strong>没有满足当前硬约束的路线</strong>
              {result.referenceBlockers.length ? (
                <>
                  <p>路网原始最短走法经过以下受限路段，当前也没有可行绕行。</p>
                  <ul>{result.referenceBlockers.map(({ edge, reason }) => (
                    <li key={edge.id}>{edge.name} · {reason}</li>
                  ))}</ul>
                </>
              ) : <p>已建模路网没有连接这两个通行点。</p>}
            </div>
          )}

          {selected && (
            <>
              <div role="group" aria-label="推荐策略" className="route-strategies">
                {(['balanced', 'gentle', 'distance'] as const).map((strategy) => (
                  <button key={strategy} type="button" className="chip" aria-pressed={planner.strategy === strategy} onClick={() => planner.chooseStrategy(strategy)}>{strategyLabels[strategy]}</button>
                ))}
              </div>

              <fieldset className="route-candidates">
                <legend className="sr-only">比较并选择候选路线</legend>
                {[...candidates].sort((a, b) => Number(b.id === planner.recommended?.id) - Number(a.id === planner.recommended?.id))
                  .map((route) => (
                    <RouteCard
                      key={route.id}
                      route={route}
                      planner={planner}
                      facilities={facilities}
                      shortest={route.meters === shortest}
                      gentlest={route.maxSlopePercent === gentlest}
                    />
                  ))}
              </fieldset>

              <details className="discovery-route-detail"><summary>路线高程与分段导航</summary>
              <ElevationChart
                series={series}
                focusedEdgeId={previewIndex === null ? null : steps[previewIndex]?.edgeId}
                onFocus={(point, edgeId) => {
                  onFocusPoint(point.x, point.y, edgeId)
                  const index = steps.findIndex((step) => step.edgeId === edgeId)
                  if (index >= 0) setPreviewIndex(index)
                }}
              />

              <RoutePreview
                steps={steps}
                activeIndex={previewIndex}
                onSelect={selectStep}
                onExit={() => { setPreviewIndex(null); onClearFocus() }}
              />
              </details>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
