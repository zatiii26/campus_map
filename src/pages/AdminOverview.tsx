import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { BarList, Donut, Legend } from '../components/Charts'
import { Icon } from '../components/Icon'
import {
  CatTag,
  EmptyState,
  FeedbackStatusBadge,
  FeedbackTypeBadge,
} from '../components/ui'
import { CATEGORIES, STATUS_META } from '../data/types'
import { effectiveAnnouncementState } from '../admin/adminRules'
import { useApp } from '../store/AppStore'

export function AdminOverview() {
  const {
    facilities,
    publicFacilities,
    feedbacks,
    announcements,
    activeAnnouncements,
    pendingVerificationCount,
    acceptFeedback,
    toast,
  } = useApp()

  const stats = useMemo(() => {
    const pending = feedbacks.filter((feedback) => feedback.status === 'pending')
    const processing = feedbacks.filter((feedback) => feedback.status === 'processing')
    const resolved = feedbacks.filter((feedback) => feedback.status === 'resolved')
    return { pending, processing, resolved }
  }, [feedbacks])

  const catData = CATEGORIES.map((category) => ({
    label: category.short,
    value: publicFacilities.filter((facility) => facility.category === category.key).length,
    color: `var(--cat-${category.key})`,
  }))

  const statusData = (['open', 'maintenance', 'closed'] as const).map((status) => ({
    label: STATUS_META[status].label,
    value: publicFacilities.filter((facility) => facility.status === status).length,
    color:
      status === 'open'
        ? 'var(--ok)'
        : status === 'maintenance'
          ? 'var(--warn)'
          : 'var(--danger)',
  }))

  const todo = feedbacks.filter((feedback) => feedback.status !== 'resolved').slice(0, 5)
  const upcomingAnnouncements = announcements
    .map((announcement) => ({
      announcement,
      state: effectiveAnnouncementState(announcement, new Date()),
    }))
    .filter((item) => item.state === 'active' || item.state === 'scheduled' || item.state === 'draft')
    .sort((left, right) => left.announcement.startsAt.localeCompare(right.announcement.startsAt))
    .slice(0, 4)

  return (
    <>
      <div className="stat-grid">
        <div className="stat">
          <span className="stat__label">
            <Icon name="building" size={15} /> 公开设施
          </span>
          <p className="stat__value">
            {publicFacilities.length}
            <small>个</small>
          </p>
          <p className="stat__foot">
            台账共 {facilities.length} 个，其中已归档{' '}
            {facilities.filter((facility) => facility.archivedAt).length} 个
          </p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="alert" size={15} /> 待受理反馈
          </span>
          <p className="stat__value" style={{ color: 'var(--warn)' }}>
            {stats.pending.length}
            <small>条</small>
          </p>
          <p className="stat__foot">
            处理中 {stats.processing.length} 条 · 已解决 {stats.resolved.length} 条
          </p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="shield" size={15} /> 待审核核验
          </span>
          <p className="stat__value" style={{ color: 'var(--info)' }}>
            {pendingVerificationCount}
            <small>个</small>
          </p>
          <p className="stat__foot">运行状态与核验状态分别计算</p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="bell" size={15} /> 生效公告
          </span>
          <p className="stat__value" style={{ color: 'var(--brand)' }}>
            {activeAnnouncements.length}
            <small>条</small>
          </p>
          <p className="stat__foot">
            关联 {new Set(activeAnnouncements.flatMap((item) => item.affectedEdgeIds)).size} 条道路边
          </p>
        </div>
      </div>

      <div className="admin-grid">
        <section className="card card--pad admin-span-2">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="inbox" size={15} /> 待办反馈
              <span className="panel-title__hint">共 {todo.length} 条待跟进</span>
            </h2>
            <Link to="/admin/feedback" className="link-arrow">
              全部反馈
              <Icon name="arrowRight" size={13} />
            </Link>
          </div>

          {todo.length === 0 ? (
            <EmptyState icon="check" title="反馈都处理完了" desc="当前没有待处理反馈，可以安排设施巡查。" />
          ) : (
            <ul className="todo-list">
              {todo.map((item) => {
                const facility = facilities.find((entry) => entry.id === item.facilityId)
                return (
                  <li key={item.id} className="todo-item">
                    <div className="todo-item__main">
                      <div className="todo-item__title-row">
                        <FeedbackTypeBadge type={item.type} />
                        <span className="todo-item__title">{item.title}</span>
                      </div>
                      <p className="todo-item__meta">
                        {facility
                          ? `${facility.building} · ${facility.name}`
                          : item.facilitySnapshot?.name ?? item.facilityId}
                        <span className="dot" />
                        <span className="t-num">{item.createdAt}</span>
                        <span className="dot" />
                        {item.author}
                      </p>
                    </div>
                    <div className="todo-item__actions">
                      <FeedbackStatusBadge status={item.status} />
                      {item.status === 'pending' && (
                        <button
                          type="button"
                          className="btn btn--sm"
                          onClick={() => {
                            const result = acceptFeedback(
                              item.id,
                              '管理员已于运营概览受理，等待现场核查与处理结论。',
                            )
                            if (!result.ok) toast(result.error, 'err')
                            else toast('已受理，处理事件已写入时间线')
                          }}
                        >
                          受理
                        </button>
                      )}
                      {item.status === 'processing' && (
                        <Link to="/admin/feedback" className="btn btn--sm btn--primary">
                          处理
                        </Link>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="card card--pad">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="chart" size={15} /> 设施运行状态
            </h2>
          </div>
          <div className="donut-wrap">
            <Donut
              segments={statusData}
              centerValue={`${Math.round(
                (statusData[0].value / Math.max(1, publicFacilities.length)) * 100,
              )}%`}
              centerLabel="当前开放"
            />
            <Legend items={statusData} />
          </div>
        </section>

        <section className="card card--pad">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="layers" size={15} /> 类别分布
            </h2>
            <Link to="/admin/stats" className="link-arrow">
              详细统计
              <Icon name="arrowRight" size={13} />
            </Link>
          </div>
          <BarList items={catData} unit=" 个" />
        </section>

        <section className="card card--pad">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="bell" size={15} /> 公告与通行变化
            </h2>
            <Link to="/admin/announcements" className="link-arrow">
              管理公告
              <Icon name="arrowRight" size={13} />
            </Link>
          </div>
          {upcomingAnnouncements.length === 0 ? (
            <EmptyState icon="bell" title="暂无待处理公告" desc="当前没有草稿、待生效或生效中的公告。" />
          ) : (
            <ul className="overview-announcement-list">
              {upcomingAnnouncements.map(({ announcement, state }) => (
                <li key={announcement.id}>
                  <span
                    className={`admin-state-dot admin-state-dot--${state}`}
                    aria-hidden="true"
                  />
                  <div>
                    <p>{announcement.title}</p>
                    <span className="t-num">
                      {announcement.startsAt.replace('T', ' ')} ·{' '}
                      {announcement.affectedFacilityIds.length +
                        announcement.affectedEdgeIds.length}{' '}
                      个对象
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card card--pad admin-span-2">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="clock" size={15} /> 最近更新的公开设施
            </h2>
            <span className="t-muted" style={{ fontSize: 'var(--fs-12)' }}>
              统计与列表来自同一 Store 数据
            </span>
          </div>
          <ul className="update-list">
            {[...publicFacilities]
              .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
              .slice(0, 5)
              .map((facility) => (
                <li key={facility.id}>
                  <span className="update-list__dot" />
                  <div className="update-list__body">
                    <p className="update-list__title">
                      {facility.name}
                      <CatTag category={facility.category} short />
                    </p>
                    <p className="update-list__meta">
                      <span className="t-num">{facility.updatedAt}</span>
                      <span className="dot" />
                      {STATUS_META[facility.status].label}
                      <span className="dot" />
                      {facility.verificationStatus === 'pending'
                        ? '信息待审核'
                        : facility.verificationStatus === 'verified'
                          ? '信息已核验'
                          : facility.verificationStatus === 'stale'
                            ? '核验信息已过期'
                            : '尚未核验'}
                    </p>
                  </div>
                </li>
              ))}
          </ul>
        </section>
      </div>
    </>
  )
}
