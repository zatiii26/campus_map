import type { Facility } from '../data/types'
import { Icon } from '../components/Icon'
import { demoRoadClosures, maintenanceDemoFacility } from './routeAccess'
import type { useRoutePlanner } from './useRoutePlanner'

export function CampusTraffic({ planner, facilities }: { planner: ReturnType<typeof useRoutePlanner>; facilities: readonly Facility[] }) {
  const roadCount = planner.impacts.filter(({ facilityOutage }) => !facilityOutage).length
  const facilityCount = planner.impacts.length - roadCount
  const availableForDemo = facilities.some(({ id, status }) => id === maintenanceDemoFacility && status === 'open')
  const activeCount = planner.impacts.filter(({ simulated }) => simulated).length

  return (
    <details className="campus-traffic">
      <summary>
        <span className="campus-traffic__icon"><Icon name="bell" size={16} /></span>
        <strong>校园通行动态</strong>
        <span>{roadCount} 项道路受限 · {facilityCount} 处设施受限</span>
        {activeCount > 0 && <span className="traffic-count">{activeCount} 项演示</span>}
        <span className="route-tag">演示数据</span>
      </summary>
      <div className="campus-traffic__body">
        <ul aria-label="当前通行动态">
          {planner.impacts.map((impact) => (
            <li key={impact.id} data-status={impact.status}>
              <span className="campus-traffic__status">{impact.status === 'closed' ? '暂停使用' : '维护中'}</span>
              <div>
                <strong>{impact.title}</strong>
                <p>{impact.area} · {impact.alternative}</p>
              </div>
            </li>
          ))}
          {planner.impacts.length === 0 && <li className="campus-traffic__empty">暂无通行变更。下方可开启即时演示事件。</li>}
        </ul>
        <div className="campus-traffic__demo" aria-label="答辩演示事件">
          <span className="campus-traffic__demo-label"><Icon name="sparkle" size={13} /> 答辩演示</span>
          {demoRoadClosures.map((closure) => {
            const active = planner.demoIds.includes(closure.id)
            return (
              <button
                key={closure.id}
                type="button"
                className="traffic-toggle"
                aria-pressed={active}
                onClick={() => planner.toggleDemo(closure.id)}
              >
                <span className="traffic-toggle__dot" data-tone={closure.status} />
                {active ? `恢复${closure.title}` : `关闭${closure.title}`}
              </button>
            )
          })}
          <button
            type="button"
            className="traffic-toggle"
            aria-pressed={planner.demoMaintenance}
            disabled={!availableForDemo && !planner.demoMaintenance}
            onClick={() => planner.setDemoMaintenance(!planner.demoMaintenance)}
          >
            <span className="traffic-toggle__dot" data-tone="maintenance" />
            {planner.demoMaintenance ? '结束图书馆坡道维护' : '模拟图书馆坡道维护'}
          </button>
        </div>
      </div>
    </details>
  )
}
