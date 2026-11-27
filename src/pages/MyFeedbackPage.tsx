import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import {
  CatTag,
  EmptyState,
  FeedbackStatusBadge,
  FeedbackTypeBadge,
  StatusBadge,
} from '../components/ui'
import { FEEDBACK_STATUS_META, type FeedbackStatus } from '../data/types'
import { useApp } from '../store/AppStore'

const TABS: Array<{ key: 'all' | FeedbackStatus; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'pending', label: '待受理' },
  { key: 'processing', label: '处理中' },
  { key: 'resolved', label: '已解决' },
]

export function MyFeedbackPage() {
  const { feedbacks, facilities } = useApp()
  const [tab, setTab] = useState<'all' | FeedbackStatus>('all')

  const counts = useMemo(() => {
    const base = { all: feedbacks.length, pending: 0, processing: 0, resolved: 0 }
    feedbacks.forEach((f) => {
      base[f.status] += 1
    })
    return base
  }, [feedbacks])

  const list = feedbacks.filter((f) => tab === 'all' || f.status === tab)

  return (
    <div className="page">
      <div className="page__head">
        <div>
          <p className="t-eyebrow">My feedback</p>
          <h1 className="page__title">我的反馈</h1>
          <p className="page__sub">跟踪每一条反馈的受理进度、处理部门与回访结论。</p>
        </div>
        <div className="page__actions">
          <Link to="/feedback" className="btn btn--primary">
            <Icon name="plus" size={15} />
            新建反馈
          </Link>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat">
          <span className="stat__label">
            <Icon name="inbox" size={15} /> 累计提交
          </span>
          <p className="stat__value">
            {counts.all}
            <small>条</small>
          </p>
          <p className="stat__foot">
            涉及 {new Set(feedbacks.map((f) => f.facilityId)).size} 个设施点位
          </p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="clock" size={15} /> 待受理
          </span>
          <p className="stat__value" style={{ color: 'var(--warn)' }}>
            {counts.pending}
            <small>条</small>
          </p>
          <p className="stat__foot">承诺 1 个工作日内受理</p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="refresh" size={15} /> 处理中
          </span>
          <p className="stat__value" style={{ color: 'var(--info)' }}>
            {counts.processing}
            <small>条</small>
          </p>
          <p className="stat__foot">平均处理时长 2.4 天</p>
        </div>
        <div className="stat">
          <span className="stat__label">
            <Icon name="check" size={15} /> 已解决
          </span>
          <p className="stat__value" style={{ color: 'var(--ok)' }}>
            {counts.resolved}
            <small>条</small>
          </p>
          <p className="stat__foot">解决率 {Math.round((counts.resolved / Math.max(1, counts.all)) * 100)}%</p>
        </div>
      </div>

      <div className="toolbar-row">
        <div className="segmented" role="tablist" aria-label="按状态筛选">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              className="segmented__item"
              data-active={tab === item.key}
              onClick={() => setTab(item.key)}
            >
              {item.label}
              <span className="segmented__count t-num">{counts[item.key]}</span>
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="inbox"
            title="这里还没有反馈"
            desc="发现设施损坏、通道被占用或信息有误时，可以提交反馈，我们会跟进处理。"
            action={
              <Link to="/feedback" className="btn btn--primary btn--sm">
                提交第一条反馈
              </Link>
            }
          />
        </div>
      ) : (
        <div className="feedback-list">
          {list.map((item) => {
            const fac = facilities.find((f) => f.id === item.facilityId)
            return (
              <article className="fb-card" key={item.id}>
                <div className="fb-card__head">
                  <div className="fb-card__title-row">
                    <FeedbackTypeBadge type={item.type} />
                    <h2 className="fb-card__title">{item.title}</h2>
                  </div>
                  <FeedbackStatusBadge status={item.status} />
                </div>

                <p className="fb-card__content">{item.content}</p>

                <div className="fb-card__meta">
                  <span className="t-num">{item.id}</span>
                  <span className="dot" />
                  <span className="t-num">{item.createdAt}</span>
                  <span className="dot" />
                  <span>{item.author}</span>
                  {fac && (
                    <>
                      <span className="dot" />
                      <span className="fb-card__loc">
                        <Icon name="pin" size={12} />
                        {fac.building} · {fac.name}
                      </span>
                    </>
                  )}
                </div>

                {fac && (
                  <div className="fb-card__facility">
                    <CatTag category={fac.category} short />
                    <span className="t-muted">{fac.floor}</span>
                    <span className="spacer" />
                    <StatusBadge status={fac.status} />
                  </div>
                )}

                <ol className="timeline">
                  <li className="timeline__item timeline__item--start">
                    <span className="timeline__dot" />
                    <div>
                      <p className="timeline__title">已提交</p>
                      <p className="timeline__meta t-num">{item.createdAt} · {item.author}</p>
                    </div>
                  </li>
                  {item.replies.map((reply) => (
                    <li className="timeline__item" key={`${reply.at}-${reply.by}`}>
                      <span className="timeline__dot timeline__dot--reply" />
                      <div>
                        <p className="timeline__title">
                          {reply.by}
                          <span className="badge badge--neutral" style={{ marginInlineStart: 8 }}>
                            官方回复
                          </span>
                        </p>
                        <p className="timeline__body">{reply.content}</p>
                        <p className="timeline__meta t-num">{reply.at}</p>
                      </div>
                    </li>
                  ))}
                  {item.status !== 'resolved' && (
                    <li className="timeline__item timeline__item--pending">
                      <span className="timeline__dot timeline__dot--pending" />
                      <div>
                        <p className="timeline__title">{FEEDBACK_STATUS_META[item.status].label}</p>
                        <p className="timeline__meta">{FEEDBACK_STATUS_META[item.status].desc}</p>
                      </div>
                    </li>
                  )}
                </ol>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
