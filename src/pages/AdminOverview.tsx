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
      <section className="ops-summary" aria-label="校园运行概况">
        <div>
          <p>设施开放情况</p>
          <strong>{statusData[0].value} <small>/ {publicFacilities.length} 个公开设施正常开放</small></strong>
          <div className="capacity">{statusData.map(item=><span key={item.label} style={{flex:item.value,background:item.color}}/>)}</div>
          <Link to="/admin/facilities">维护中 {statusData[1].value} · 已关闭 {statusData[2].value} · 台账共 {facilities.length} 个 →</Link>
        </div>
        <nav aria-label="快捷任务">
          {[
            {to:'/admin/feedback?pending=1', label:'待处理反馈', count:stats.pending.length, icon:'inbox'},
            {to:'/admin/feedback?review=1', label:'待审核纠错', count:pendingVerificationCount, icon:'shield'},
            {to:'/admin/announcements', label:'当前生效公告', count:activeAnnouncements.length, icon:'bell'},
          ].map(task=><Link key={task.to} to={task.to}>
            <Icon name={task.icon} size={20}/><span>{task.label}</span><strong>{task.count}</strong><Icon name="arrowRight" size={16}/>
          </Link>)}
        </nav>
      </section>

      <div className="admin-grid">
        <section className="card card--pad admin-span-2">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="inbox" size={15} /> 待办反馈
              <span className="panel-title__hint">共 {stats.pending.length + stats.processing.length} 条待跟进</span>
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
                          onClick={async () => {
                            const result = await acceptFeedback(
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
                        <Link to={`/admin/feedback?id=${encodeURIComponent(item.id)}`} className="btn btn--sm btn--primary">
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
              centerValue={!publicFacilities.length ? '—' : `${Math.round(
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
                    <p>{{active:'当前生效',scheduled:'预约生效',draft:'草稿',expired:'已过期',ended:'已结束'}[state]} · {announcement.title}</p>
                    <span className="t-num">
                      {announcement.startsAt.replace('T', ' ')} ·{' '}
                      {announcement.affectedFacilityIds.length +
                        (announcement.edgeEffects ?? []).length}{' '}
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
              按更新时间排序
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
                        ? '待核验'
                        : facility.verificationStatus === 'verified'
                          ? '已核验'
                          : facility.verificationStatus === 'stale'
                            ? '信息待更新'
                            : '未核验'}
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
