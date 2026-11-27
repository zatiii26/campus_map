import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { BarList, Donut, Legend } from '../components/Charts'
import { Icon } from '../components/Icon'
import {
  CatTag,
  EmptyState,
  FeedbackStatusBadge,
  FeedbackTypeBadge,
  Sparkline,
} from '../components/ui'
import { CATEGORIES, FEEDBACK_STATUS_META, STATUS_META } from '../data/types'
import { useApp } from '../store/AppStore'

export function AdminOverview() {
  const { facilities, feedbacks, setFeedbackStatus, toast } = useApp()

  const stats = useMemo(() => {
    const pending = feedbacks.filter((f) => f.status === 'pending')
    const processing = feedbacks.filter((f) => f.status === 'processing')
    const resolved = feedbacks.filter((f) => f.status === 'resolved')
    const abnormal = facilities.filter((f) => f.status !== 'open')
    return { pending, processing, resolved, abnormal }
  }, [facilities, feedbacks])

  const catData = CATEGORIES.map((cat) => ({
    label: cat.short,
    value: facilities.filter((f) => f.category === cat.key).length,
    color: `var(--cat-${cat.key})`,
  }))

  const statusData = [
    { label: '正常开放', value: facilities.filter((f) => f.status === 'open').length, color: 'var(--ok)' },
    {
      label: '维护中',
      value: facilities.filter((f) => f.status === 'maintenance').length,
      color: 'var(--warn)',
    },
    {
      label: '暂停使用',
      value: facilities.filter((f) => f.status === 'closed').length,
      color: 'var(--danger)',
    },
  ]

  const todo = feedbacks.filter((f) => f.status !== 'resolved').slice(0, 5)

  return (
    <>
      <div className="stat-grid">
        <div className="stat">
          <span className="stat__label">
            <Icon name="building" size={15} /> 设施点位
          </span>
          <p className="stat__value">
            {facilities.length}
            <small>个</small>
          </p>
          <p className="stat__foot">覆盖 12 栋建筑 · 本周新增 1 个</p>
          <Sparkline values={[9, 11, 12, 13, 14, 14, facilities.length]} />
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="alert" size={15} /> 待受理反馈
          </span>
          <p className="stat__value" style={{ color: 'var(--warn)' }}>
            {stats.pending.length}
            <small>条</small>
          </p>
          <p className="stat__foot">最久已等待 3 天，建议今日处理</p>
          <Sparkline values={[1, 2, 1, 3, 2, 3, stats.pending.length]} color="var(--warn)" />
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="check" size={15} /> 已解决
          </span>
          <p className="stat__value" style={{ color: 'var(--ok)' }}>
            {stats.resolved.length}
            <small>条</small>
          </p>
          <p className="stat__foot">解决率 71% · 平均 2.4 天</p>
          <Sparkline values={[1, 1, 2, 3, 3, 4, stats.resolved.length]} color="var(--ok)" />
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="alert" size={15} /> 异常设施
          </span>
          <p className="stat__value" style={{ color: 'var(--danger)' }}>
            {stats.abnormal.length}
            <small>个</small>
          </p>
          <p className="stat__foot">1 个维护中，1 个暂停使用</p>
          <Sparkline values={[0, 1, 0, 1, 2, 1, stats.abnormal.length]} color="var(--danger)" />
        </div>
      </div>

      <div className="admin-grid">
        <section className="card card--pad admin-span-2">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="inbox" size={15} /> 待办反馈
              <span className="panel-title__hint">{feedbackCountLabel(todo.length)}</span>
            </h2>
            <Link to="/admin/feedback" className="link-arrow">
              全部反馈
              <Icon name="arrowRight" size={13} />
            </Link>
          </div>

          {todo.length === 0 ? (
            <EmptyState icon="check" title="反馈都处理完了" desc="当前没有待处理的反馈，可以安排设施巡查。" />
          ) : (
            <ul className="todo-list">
              {todo.map((item) => {
                const fac = facilities.find((f) => f.id === item.facilityId)
                return (
                  <li key={item.id} className="todo-item">
                    <div className="todo-item__main">
                      <div className="todo-item__title-row">
                        <FeedbackTypeBadge type={item.type} />
                        <span className="todo-item__title">{item.title}</span>
                      </div>
                      <p className="todo-item__meta">
                        {fac ? `${fac.building} · ${fac.name}` : item.facilityId}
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
                            setFeedbackStatus(item.id, 'processing')
                            toast('已受理，状态更新为处理中')
                          }}
                        >
                          受理
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn--sm btn--primary"
                        onClick={() => {
                          setFeedbackStatus(item.id, 'resolved')
                          toast('已标记为已解决')
                        }}
                      >
                        标记解决
                      </button>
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
              <Icon name="chart" size={15} /> 设施状态
            </h2>
          </div>
          <div className="donut-wrap">
            <Donut
              segments={statusData}
              centerValue={`${Math.round(
                (statusData[0].value / Math.max(1, facilities.length)) * 100,
              )}%`}
              centerLabel="可用率"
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

        <section className="card card--pad admin-span-2">
          <div className="panel-head">
            <h2 className="panel-title">
              <Icon name="clock" size={15} /> 最近更新
            </h2>
            <span className="t-muted" style={{ fontSize: 'var(--fs-12)' }}>
              按更新时间倒序
            </span>
          </div>
          <ul className="update-list">
            {[...facilities]
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
              .slice(0, 5)
              .map((f) => (
                <li key={f.id}>
                  <span className="update-list__dot" />
                  <div className="update-list__body">
                    <p className="update-list__title">
                      {f.name}
                      <CatTag category={f.category} short />
                    </p>
                    <p className="update-list__meta">
                      <span className="t-num">{f.updatedAt}</span>
                      <span className="dot" />
                      {STATUS_META[f.status].label}
                      <span className="dot" />
                      {f.feedbackCount} 条反馈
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

function feedbackCountLabel(n: number) {
  return n === 0 ? '全部完成' : `共 ${n} 条待跟进`
}
