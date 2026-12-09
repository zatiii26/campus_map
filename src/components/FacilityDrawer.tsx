import { Link } from 'react-router-dom'
import type { Facility, Feedback } from '../data/types'
import { FEEDBACK_STATUS_META, STATUS_META } from '../data/types'
import { Drawer } from './Drawer'
import { FacilityVisual } from './FacilityVisual'
import { Icon } from './Icon'
import { CatTag, FeedbackStatusBadge, StatusBadge } from './ui'
import { FacilityVerification } from './FacilityVerification'

interface Props {
  facility: Facility | null
  feedbacks: Feedback[]
  onClose: () => void
}

export function FacilityDrawer({ facility, feedbacks, onClose }: Props) {
  const open = Boolean(facility)
  const related = facility ? feedbacks.filter((f) => f.facilityId === facility.id) : []
  const status = facility ? STATUS_META[facility.status] : null
  const verificationMeta = facility
    ? {
        verified: { label: '信息已核验', tone: 'ok' },
        pending: { label: '信息待审核', tone: 'info' },
        stale: { label: '核验信息已过期', tone: 'warn' },
        unverified: { label: '尚未核验', tone: 'neutral' },
      }[facility.verificationStatus ?? 'unverified']
    : null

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
              {facility.building} · {facility.floor}
            </p>
          </div>

          <div className="drawer__body">
            <FacilityVisual
              category={facility.category}
              name={facility.name}
              meta={`${facility.building} · ${facility.floor}`}
            />

            <div className="kv-grid">
              <div className="kv">
                <span className="kv__k">
                  <Icon name="clock" size={13} /> 开放时间
                </span>
                <span className="kv__v">{facility.hours}</span>
              </div>
              <div className="kv">
                <span className="kv__k">
                  <Icon name="refresh" size={13} /> 最近更新
                </span>
                <span className="kv__v t-num">{facility.updatedAt}</span>
              </div>
              <div className="kv">
                <span className="kv__k">
                  <Icon name="eye" size={13} /> 浏览
                </span>
                <span className="kv__v t-num">{facility.views.toLocaleString('zh-CN')} 次</span>
              </div>
              <div className="kv">
                <span className="kv__k">
                  <Icon name="star" size={13} /> 评分
                </span>
                <span className="kv__v t-num">{facility.rating.toFixed(1)} / 5.0</span>
              </div>
              <div className="kv">
                <span className="kv__k">
                  <Icon name="shield" size={13} /> 信息核验
                </span>
                <span className={`badge badge--${verificationMeta?.tone}`}>
                  <span className="badge__dot" />
                  {verificationMeta?.label}
                </span>
              </div>
              <div className="kv">
                <span className="kv__k">
                  <Icon name="clock" size={13} /> 最近核验
                </span>
                <span className="kv__v t-num">{facility.lastVerifiedAt ?? '暂无记录'}</span>
              </div>
            </div>

            <section className="drawer__section">
              <h3 className="drawer__h3">设施亮点</h3>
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
            </section>

            <section className="drawer__section">
              <h3 className="drawer__h3">使用说明</h3>
              <p className="drawer__text">{facility.description}</p>
            </section>

            <div className={`callout callout--${status?.tone === 'ok' ? 'info' : 'warn'}`}>
              <Icon name={facility.status === 'open' ? 'info' : 'alert'} size={15} />
              <div>
                <strong>{status?.label}</strong>
                <p>
                  {facility.note}
                  {facility.statusReason && facility.statusReason !== facility.note
                    ? ` ${facility.statusReason}`
                    : ''}
                  {facility.expectedReopenAt
                    ? ` 预计 ${facility.expectedReopenAt.replace('T', ' ')} 恢复。`
                    : ''}
                </p>
              </div>

              <FacilityVerification facility={facility} />
            </div>

            <section className="drawer__section">
              <h3 className="drawer__h3">
                相关反馈
                <span className="drawer__h3-count">{related.length}</span>
              </h3>
              {related.length === 0 ? (
                <p className="drawer__text t-muted">暂无人反馈问题。如发现设施异常，欢迎第一个告诉管理员。</p>
              ) : (
                <ul className="fb-mini">
                  {related.slice(0, 3).map((item) => (
                    <li key={item.id}>
                      <div className="fb-mini__top">
                        <span className="fb-mini__title">{item.title}</span>
                        <FeedbackStatusBadge status={item.status} />
                      </div>
                      <p className="fb-mini__meta t-num">
                        {item.id} · {item.createdAt} · {FEEDBACK_STATUS_META[item.status].desc}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="drawer__foot">
            <Link
              to={`/feedback?facility=${facility.id}`}
              className="btn btn--primary btn--lg btn--block"
              onClick={onClose}
            >
              <Icon name="message" size={16} />
              反馈这个问题
            </Link>
            <Link to="/facilities" className="btn btn--outline btn--lg" onClick={onClose}>
              全部设施
            </Link>
          </div>
        </>
      )}
    </Drawer>
  )
}
