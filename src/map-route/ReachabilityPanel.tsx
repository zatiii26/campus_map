import { useMemo } from 'react'
import { Icon } from '../components/Icon'
import { routeDestinations, routeNodesById } from './campusRoadGraph'
import type { RoutePreferences } from './planRoutes'
import { routePresets } from './planRoutes'
import { REACHABILITY_STATUS_META } from './ReachabilityOverlay'
import type { ReachabilityAnalysis, BuildingReachability, ReachabilityStatus } from './reachability'
import { SLOPE_LIMITS } from './terrainData'

const STATUS_ORDER: ReachabilityStatus[] = ['unreachable', 'conditional', 'reachable', 'unknown']

export function ReachabilityPanel({
  analysis,
  originId,
  preferences,
  maxDistance,
  activePreset,
  onOriginChange,
  onPreferenceChange,
  onPreset,
  onMaxDistanceChange,
  onFocus,
  onOpenRoute,
}: {
  analysis: ReachabilityAnalysis
  originId: string
  preferences: RoutePreferences
  maxDistance: number | null
  activePreset: string | null
  onOriginChange: (id: string) => void
  onPreferenceChange: <K extends keyof RoutePreferences>(key: K, value: RoutePreferences[K]) => void
  onPreset: (key: 'wheelchair' | 'injury' | 'stroller' | 'walk') => void
  onMaxDistanceChange: (value: number | null) => void
  onFocus: (target: BuildingReachability) => void
  onOpenRoute: () => void
}) {
  const grouped = useMemo(() => {
    const map: Record<ReachabilityStatus, BuildingReachability[]> = {
      reachable: [], conditional: [], unreachable: [], unknown: [],
    }
    for (const item of analysis.statuses) map[item.status].push(item)
    return map
  }, [analysis.statuses])
  const stats = analysis.stats
  const changeCount = analysis.affected.length
  const donut = useMemo(() => {
    const circumference = 2 * Math.PI * 36
    let offset = 0
    return STATUS_ORDER.map((status) => {
      const value = grouped[status].length
      const fraction = stats.total ? value / stats.total : 0
      const item = { status, length: fraction * circumference, offset }
      offset += fraction * circumference
      return item
    })
  }, [grouped, stats.total])

  return (
    <section className="analysis-panel reachability-panel" aria-labelledby="reachability-panel-title">
      <header className="analysis-panel__head">
        <div>
          <span className="analysis-eyebrow">ACCESSIBILITY REACH</span>
          <h2 id="reachability-panel-title" tabIndex={-1}>校园通达性分析</h2>
          <p>从选定位置出发，在当前通行条件下有哪些建筑入口可以到达。</p>
        </div>
        <span className="analysis-panel__badge"><Icon name="map" size={13} /> 单源分析</span>
      </header>

      <div className="analysis-panel__body">
        <section className="analysis-card reach-controls">
          <label className="reach-origin">
            <span>分析起点</span>
            <select className="select" value={originId} onChange={(event) => onOriginChange(event.target.value)}>
              {routeDestinations.map((node) => <option key={node.id} value={node.id}>{node.label}</option>)}
            </select>
          </label>

          <div className="reach-presets" role="group" aria-label="通行预设">
            {routePresets.map((preset) => (
              <button
                key={preset.key}
                type="button"
                className="chip"
                aria-pressed={activePreset === preset.key}
                title={preset.desc}
                onClick={() => onPreset(preset.key)}
              >
                {preset.short}
              </button>
            ))}
          </div>

          <div className="reach-conditions">
            <label>
              <input type="checkbox" checked={preferences.wheelchairOnly}
                onChange={(event) => onPreferenceChange('wheelchairOnly', event.target.checked)} />
              轮椅通行
            </label>
            <label>
              <input type="checkbox" checked={preferences.avoidStairs || preferences.wheelchairOnly}
                disabled={preferences.wheelchairOnly}
                onChange={(event) => onPreferenceChange('avoidStairs', event.target.checked)} />
              避开台阶
            </label>
            <label>
              <input type="checkbox" checked={preferences.allowElevator}
                onChange={(event) => onPreferenceChange('allowElevator', event.target.checked)} />
              允许升降梯
            </label>
            <label className="reach-slope">
              最大坡度
              <select
                className="select"
                value={preferences.maxSlopePercent ?? ''}
                onChange={(event) => onPreferenceChange('maxSlopePercent', event.target.value === '' ? null : Number(event.target.value))}
              >
                <option value="">不限</option>
                {SLOPE_LIMITS.map((value) => <option key={value} value={value}>{value}%</option>)}
              </select>
            </label>
            <label className="reach-slope">
              距离上限
              <select
                className="select"
                value={maxDistance ?? ''}
                onChange={(event) => onMaxDistanceChange(event.target.value === '' ? null : Number(event.target.value))}
              >
                <option value="">不限</option>
                {[300, 500, 800, 1200].map((value) => <option key={value} value={value}>{value} m</option>)}
              </select>
            </label>
          </div>
        </section>

        <section className="analysis-card reach-summary">
          <div className="reach-donut">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <circle cx="50" cy="50" r="36" className="reach-donut__track" />
              {donut.map((item) => (
                <circle
                  key={item.status}
                  cx="50" cy="50" r="36"
                  className="reach-donut__slice"
                  stroke={REACHABILITY_STATUS_META[item.status].color}
                  strokeDasharray={`${item.length} ${2 * Math.PI * 36 - item.length}`}
                  strokeDashoffset={-item.offset}
                />
              ))}
            </svg>
            <div className="reach-donut__label">
              <strong>{stats.ratio}%</strong>
              <span>已映射入口可达</span>
            </div>
          </div>
          <div className="reach-summary__main">
            <div className="reach-summary__line">
              <strong>{stats.reachable}</strong>
              <span>可达入口</span>
              <strong>{stats.unreachable}</strong>
              <span>不可达</span>
            </div>
            <div className="reach-stat-grid">
              {STATUS_ORDER.map((status) => (
                <button
                  key={status}
                  type="button"
                  className="reach-stat"
                  data-status={status}
                  onClick={() => {
                    const first = grouped[status][0]
                    if (first) onFocus(first)
                  }}
                >
                  <i style={{ background: REACHABILITY_STATUS_META[status].color }} />
                  <span>{REACHABILITY_STATUS_META[status].label}</span>
                  <strong>{grouped[status].length}</strong>
                </button>
              ))}
            </div>
            <p className="reach-summary__denominator">
              统计分母为 {stats.mapped} 个已映射入口；{stats.unknown} 个入口未建模，单独计入未知，不等同于不可达。
            </p>
          </div>
        </section>

        {changeCount > 0 && (
          <section className="analysis-card reach-change">
            <div className="analysis-card__title">
              <div>
                <span className="analysis-kicker">动态变化</span>
                <h3>{changeCount} 个建筑入口受影响</h3>
              </div>
              <span className="reach-change__delta">正常状态 → 当前状态</span>
            </div>
            <div className="reach-change__bars">
              <div>
                <span>正常可达</span>
                <strong>{analysis.baseline.reachable}</strong>
              </div>
              <Icon name="arrowRight" size={15} />
              <div>
                <span>当前可达</span>
                <strong>{analysis.stats.reachable}</strong>
              </div>
              <div className="reach-change__loss">
                <span>减少</span>
                <strong>{Math.max(0, analysis.baseline.reachable - analysis.stats.reachable)}</strong>
              </div>
            </div>
            <ul className="reach-change__list">
              {analysis.affected.map((item) => (
                <li key={item.id}>
                  <span data-status={item.status}>{REACHABILITY_STATUS_META[item.status].label}</span>
                  <strong>{item.name}</strong>
                  <small>{item.reason}</small>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="analysis-card reach-list">
          <div className="analysis-card__title">
            <div>
              <span className="analysis-kicker">入口明细</span>
              <h3>按状态查看建筑入口</h3>
            </div>
            <span className="analysis-card__hint">点击定位地图</span>
          </div>
          {STATUS_ORDER.map((status) => grouped[status].length > 0 && (
            <div key={status} className="reach-group" data-status={status}>
              <div className="reach-group__head">
                <span className="reach-group__dot" style={{ background: REACHABILITY_STATUS_META[status].color }} />
                <strong>{REACHABILITY_STATUS_META[status].label}</strong>
                <span>{grouped[status].length}</span>
              </div>
              <ul>
                {grouped[status].map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => onFocus(item)} disabled={!item.nodeId}>
                      <span className="reach-item__name">{item.name}</span>
                      <span className="reach-item__area">{item.area}</span>
                      <span className="reach-item__distance">{item.distance !== null ? `${Math.round(item.distance)} m` : '—'}</span>
                      <Icon name="arrowRight" size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section className="analysis-card reach-obstacles">
          <div className="analysis-card__title">
            <div>
              <span className="analysis-kicker">主要通行障碍</span>
              <h3>哪些限制正在改变结果</h3>
            </div>
            <button type="button" className="btn btn--sm btn--outline" onClick={onOpenRoute}>返回路线规划</button>
          </div>
          <ul>
            {preferences.wheelchairOnly && <li><Icon name="accessibility" size={14} /> 仅统计轮椅可通行路段，排除了台阶与过窄通道。</li>}
            {preferences.avoidStairs && <li><Icon name="warning" size={14} /> 台阶被排除，部分短距离捷径不可用。</li>}
            {!preferences.allowElevator && <li><Icon name="elevator" size={14} /> 升降梯被禁用，图书馆平台仅能依赖坡道或缓坡步道。</li>}
            {preferences.maxSlopePercent !== null && <li><Icon name="ramp" size={14} /> 坡度上限 {preferences.maxSlopePercent}%，超过阈值的坡段不参与计算。</li>}
            {maxDistance !== null && <li><Icon name="locate" size={14} /> 距离上限 {maxDistance} m，部分入口被标记为条件可达。</li>}
            {analysis.affected.length === 0 && <li><Icon name="check" size={14} /> 当前没有新增的不可达入口；可打开校园通行动态进行对比。</li>}
          </ul>
          <p className="analysis-disclaimer">通达性只分析室外入口，不包含建筑内部电梯、楼层与房间通行结论。</p>
        </section>
      </div>
    </section>
  )
}
