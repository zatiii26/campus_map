import { FacilityVerification } from './FacilityVerification'
import { FacilityQr } from './FacilityQr'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Facility, Feedback } from '../data/types'
import { STATUS_META } from '../data/types'
import { Drawer } from './Drawer'
import { FacilityVisual } from './FacilityVisual'
import { Icon } from './Icon'
import { CatTag, StatusBadge } from './ui'
import { facilityRouteAccess, routeLink, type Endpoint } from '../map-route/routeAccess'
import { routeNodesById } from '../map-route/campusRoadGraph'

interface Props {
  facility: Facility | null
  feedbacks: Feedback[]
  onClose: () => void
  renderVerification?: (facilityId: string) => ReactNode
  showMapLink?: boolean
  onPlanRoute?: (endpoint: Endpoint, facilityId: string) => void
}

export function FacilityDrawer({ facility, onClose, onPlanRoute, showMapLink, renderVerification }: Props) {
  const open = Boolean(facility)
  const status = facility ? STATUS_META[facility.status] : null
  const access = facility && facilityRouteAccess[facility.id]

  return (
    <Drawer open={open} onClose={onClose} labelledBy="facility-detail-title">
      {facility && (
        <>
          <div className="drawer__head">
            <div className="drawer__head-row">
              <CatTag category={facility.category} />
              <StatusBadge status={facility.status} />
              <span className="spacer" />
              <button
                type="button"
                className="btn btn--icon btn--sm btn--ghost"
                onClick={onClose}
                aria-label="关闭详情"
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            <h2 id="facility-detail-title" className="drawer__title">
              {facility.name}
            </h2>
            <p className="drawer__sub">
              <Icon name="pin" size={13} />
              {facility.id} · {facility.building} · {facility.floor}
            </p>
          </div>

          <div className="drawer__body">
            <section className="drawer__section" aria-label="路线规划">
              <h3 className="drawer__h3">路线规划</h3>
              {access ? (
                <>
                  <p className="drawer__text">
                    {access.access === 'nearby'
                      ? `可规划至室外接驳点「${routeNodesById.get(access.nodeId)?.label}」。进入建筑后的通行条件请现场确认。`
                      : `地图接驳点为「${routeNodesById.get(access.nodeId)?.label}」。`}
                  </p>
                  <div className="facility-route-actions">
                    {(['origin', 'destination'] as const).map((endpoint) => {
                      const label = endpoint === 'origin' ? '从这里出发' : '到这里去'
                      const className = `btn btn--${endpoint === 'origin' ? 'outline' : 'primary'}`
                      return onPlanRoute
                        ? <button key={endpoint} type="button" className={className} onClick={() => onPlanRoute(endpoint, facility.id)}>{label}</button>
                        : <Link key={endpoint} className={className} to={routeLink(endpoint, facility.id)} onClick={onClose}>{label}</Link>
                    })}
                  </div>
                </>
              ) : <p className="drawer__text">这个设施尚未连接到校园演示路网。你可以在地图中改选已标记的通行地点。</p>}
            </section>
            <section className="drawer__section discovery-facts">
              <h3 className="drawer__h3">设施状态与资料</h3>
              <dl><dt>运行状态</dt><dd><StatusBadge status={facility.status}/></dd>
                <dt>信息核验</dt><dd>{renderVerification?.(facility.id) ?? ({verified:'已核验',pending:'待核验',unverified:'未核验',stale:'信息待更新'}[facility.verificationStatus ?? 'unverified'])}</dd>
                <dt>开放时间</dt><dd>{facility.hours}</dd>
                <dt>资料更新</dt><dd>{facility.updatedAt}</dd>
                <dt>最近核验</dt><dd>{facility.lastVerifiedAt ?? '暂无核实数据'}</dd>
                {facility.statusReason && <><dt>限制原因</dt><dd>{facility.statusReason}</dd></>}
                {facility.expectedReopenAt && <><dt>预计恢复</dt><dd>{facility.expectedReopenAt}</dd></>}</dl>
            </section>
            <section className="drawer__section">
              <h3 className="drawer__h3">无障碍特征</h3>
              <ul className="feature-list">
                {facility.features.map((f) => (
                  <li key={f}>
                    <span className="feature-list__mark">
                      <Icon name="check" size={11} strokeWidth={2.6} />
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
              <p className="drawer__text">坡度 {facility.accessibility?.slopePercent == null ? '未知' : facility.accessibility.slopePercent+'%'} · 净宽 {facility.accessibility?.clearWidthMeters == null ? '未知' : facility.accessibility.clearWidthMeters+' m'}</p>
            </section>

            <section className="drawer__section">
              <h3 className="drawer__h3">使用说明</h3>
              <p className="drawer__text">{facility.description}</p>
            </section>

            <div className={`callout callout--${status?.tone === 'ok' ? 'info' : 'warn'}`}>
              <Icon name={facility.status === 'open' ? 'info' : 'alert'} size={15} />
              <div>
                <strong>{status?.label}</strong>
                <p>{facility.note}</p>
              </div>
            </div>

            <FacilityVerification key={facility.id} facility={facility} />
            {facility.verificationHistory?.map(v => <p key={v.id}>{v.createdAt} · {v.summary}</p>)}
            <details className="discovery-visual"><summary>设施反馈二维码</summary><FacilityQr facility={facility}/></details>
            <details className="discovery-visual"><summary>设施示意图</summary>
              <FacilityVisual category={facility.category} name={facility.name} meta={facility.building} />
            </details>
          </div>

          <div className="drawer__foot">
            <Link
              to={`/feedback?facility=${facility.id}`}
              className="btn btn--primary btn--lg btn--block"
              onClick={onClose}
            >
              <Icon name="message" size={16} />
              提交设施反馈
            </Link>
            <Link to={showMapLink ? `/?facility=${encodeURIComponent(facility.id)}` : "/facilities"} className="btn btn--outline btn--lg" onClick={onClose}>
              {showMapLink ? "在地图上定位" : "全部设施"}
            </Link>
          </div>
        </>
      )}
    </Drawer>
  )
}
