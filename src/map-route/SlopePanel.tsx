import { useMemo } from 'react'
import { Icon } from '../components/Icon'
import { campusRoadSurfaces } from './roadGeometry'
import type { RouteCandidate } from './planRoutes'
import { SLOPE_BANDS, SLOPE_LIMITS, slopeBand, TERRAIN_DISCLAIMER } from './terrainData'

export function SlopePanel({
  selectedRoute,
  onFocusEdge,
  onOpenRoute,
  maxSlope,
  onMaxSlopeChange,
}: {
  selectedRoute?: RouteCandidate
  onFocusEdge: (edgeId: string) => void
  onOpenRoute: () => void
  maxSlope: number | null
  onMaxSlopeChange: (value: number | null) => void
}) {
  const roadStats = useMemo(() => {
    const roads = campusRoadSurfaces.filter(({ kind }) => kind === 'walkway')
    const counts = SLOPE_BANDS.map((band) => ({
      ...band,
      count: roads.filter(({ slopePercent }) => slopeBand(slopePercent).id === band.id).length,
    }))
    const keyRoads = [...roads]
      .filter(({ slopePercent, kind }) => kind === 'walkway' && slopePercent >= 2)
      .sort((a, b) => b.slopePercent - a.slopePercent)
      .slice(0, 8)
    return { roads, counts, keyRoads }
  }, [])

  const routeSteep = selectedRoute
    ? campusRoadSurfaces.filter(({ id, kind, slopePercent }) =>
      kind === 'walkway' && selectedRoute.edgeIds.includes(id) && slopePercent >= 4.5)
    : []

  return (
    <section className="analysis-panel slope-panel" aria-labelledby="slope-panel-title">
      <header className="analysis-panel__head">
        <div>
          <span className="analysis-eyebrow">TERRAIN ANALYTICS</span>
          <h2 id="slope-panel-title" tabIndex={-1}>坡度专题分析</h2>
          <p>把路网高程、坡度和通行限制叠加到同一张地图。</p>
        </div>
        <span className="analysis-panel__badge"><Icon name="locate" size={13} /> 模拟高程</span>
      </header>

      <div className="analysis-panel__body">
        <section className="analysis-card slope-summary">
          <div className="slope-summary__head">
            <div>
              <span className="analysis-kicker">路网坡度构成</span>
              <strong>{roadStats.roads.length} 段步行路段</strong>
            </div>
            <span className="slope-summary__unit">按路段最大坡度分级</span>
          </div>
          <div className="slope-stack" aria-hidden="true">
            {roadStats.counts.map((band) => (
              <span
                key={band.id}
                style={{ flex: band.count, background: band.color }}
                title={`${band.label} ${band.count} 段`}
              />
            ))}
          </div>
          <ul className="slope-band-legend">
            {roadStats.counts.map((band) => (
              <li key={band.id}>
                <i style={{ background: band.color }} />
                <span>{band.label}<small>{band.description}</small></span>
                <strong>{band.count}</strong>
              </li>
            ))}
          </ul>
        </section>

        <section className="analysis-card slope-filter">
          <div className="analysis-card__title">
            <div>
              <span className="analysis-kicker">坡度上限</span>
              <h3>用你的通行条件筛选路网</h3>
            </div>
            <span className="slope-filter__value">{maxSlope === null ? '不限' : `≤ ${maxSlope}%`}</span>
          </div>
          <input
            type="range"
            min="0"
            max={SLOPE_LIMITS.length - 1}
            step="1"
            value={maxSlope === null ? SLOPE_LIMITS.length - 1 : Math.max(0, SLOPE_LIMITS.indexOf(maxSlope as typeof SLOPE_LIMITS[number]))}
            onChange={(event) => {
              const index = Number(event.target.value)
              onMaxSlopeChange(index >= SLOPE_LIMITS.length - 1 ? null : SLOPE_LIMITS[index])
            }}
            aria-label="最大允许坡度"
          />
          <div className="slope-filter__ticks">
            {SLOPE_LIMITS.map((value) => <span key={value}>{value}%</span>)}
            <span>不限</span>
          </div>
          <p>阈值会同步影响路线规划与通达性分析。地图上超过阈值的坡段以警示色显示。</p>
        </section>

        <section className="analysis-card slope-keyroads">
          <div className="analysis-card__title">
            <div>
              <span className="analysis-kicker">关键坡段</span>
              <h3>优先检查这些位置</h3>
            </div>
            <span className="analysis-card__hint">点击定位地图</span>
          </div>
          <ul>
            {roadStats.keyRoads.map((road) => {
              const band = slopeBand(road.slopePercent)
              return (
                <li key={road.id}>
                  <button type="button" onClick={() => onFocusEdge(road.id)}>
                    <span className="slope-road__band" style={{ background: band.color }} />
                    <span className="slope-road__main">
                      <strong>{road.name}</strong>
                      <small>{road.kind === 'stairs' ? '台阶' : road.accessible ? '无障碍接驳段' : '普通步道'} · {road.points.length > 2 ? '含折点' : '直线段'}</small>
                    </span>
                    <span className="slope-road__grade" style={{ color: band.color }}>{road.slopePercent.toFixed(1)}%</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>

        {selectedRoute && (
          <section className="analysis-card slope-route">
            <div className="analysis-card__title">
              <div>
                <span className="analysis-kicker">当前推荐路线</span>
                <h3>{selectedRoute.meters} m · 最大坡度 {selectedRoute.maxSlopePercent.toFixed(1)}%</h3>
              </div>
              <button type="button" className="btn btn--sm btn--outline" onClick={onOpenRoute}>返回路线</button>
            </div>
            <div className="slope-route__stats">
              <span>累计爬升 <strong>{selectedRoute.ascentMeters.toFixed(1)} m</strong></span>
              <span>累计下降 <strong>{selectedRoute.descentMeters.toFixed(1)} m</strong></span>
              <span>较陡路段 <strong>{routeSteep.length}</strong></span>
            </div>
            <p>地图高亮为当前推荐路线。坡度专题适用于答辩演示中的「近路与缓坡比较」。</p>
          </section>
        )}

        <p className="analysis-disclaimer"><Icon name="info" size={13} /> {TERRAIN_DISCLAIMER} 坡度分级不是普遍安全标准。</p>
      </div>
    </section>
  )
}
