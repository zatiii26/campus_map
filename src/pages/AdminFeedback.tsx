import { useMemo, useState } from 'react'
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

export function AdminFeedback() {
  const {
    feedbacks,
    facilities,
    setFeedbackStatus,
    replyFeedback,
    removeFeedback,
    toast,
  } = useApp()
  const [tab, setTab] = useState<'all' | FeedbackStatus>('all')
  const [query, setQuery] = useState('')
  const [replyFor, setReplyFor] = useState<string | null>(null)
  const [replyText, setReplyText] = useState('')

  const counts = useMemo(() => {
    const base = { all: feedbacks.length, pending: 0, processing: 0, resolved: 0 }
    feedbacks.forEach((f) => {
      base[f.status] += 1
    })
    return base
  }, [feedbacks])

  const list = feedbacks.filter((item) => {
    const okTab = tab === 'all' || item.status === tab
    const q = query.trim().toLowerCase()
    const fac = facilities.find((f) => f.id === item.facilityId)
    const okQuery =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.content.toLowerCase().includes(q) ||
      (fac?.name ?? '').toLowerCase().includes(q) ||
      item.id.toLowerCase().includes(q)
    return okTab && okQuery
  })

  const sendReply = (id: string) => {
    if (replyText.trim().length < 4) {
      toast('回复内容太短，请至少写 4 个字', 'err')
      return
    }
    replyFeedback(id, replyText.trim())
    setReplyText('')
    setReplyFor(null)
    toast('回复已发送，状态更新为处理中')
  }

  return (
    <>
      <div className="toolbar-row">
        <div className="search" style={{ maxWidth: 340, flex: 1 }}>
          <Icon name="search" size={15} />
          <input
            className="input"
            type="search"
            placeholder="搜索反馈标题、内容、设施或单号"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="搜索反馈"
          />
        </div>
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
        <span className="spacer" />
        <span className="t-muted" style={{ fontSize: 'var(--fs-12)' }}>
          共 {list.length} 条
        </span>
      </div>

      {list.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="check"
            title="没有需要处理的反馈"
            desc="当前筛选条件下没有记录。可以切换到其他状态查看历史反馈。"
            action={
              <button type="button" className="btn btn--sm" onClick={() => setTab('all')}>
                查看全部
              </button>
            }
          />
        </div>
      ) : (
        <div className="admin-feedback-list">
          {list.map((item) => {
            const fac = facilities.find((f) => f.id === item.facilityId)
            return (
              <article className="card card--pad admin-fb" key={item.id}>
                <div className="admin-fb__head">
                  <FeedbackTypeBadge type={item.type} />
                  <h2 className="admin-fb__title">{item.title}</h2>
                  <span className="spacer" />
                  <FeedbackStatusBadge status={item.status} />
                </div>

                <p className="admin-fb__content">{item.content}</p>

                <div className="admin-fb__meta">
                  <span className="t-num">{item.id}</span>
                  <span className="dot" />
                  <span className="t-num">{item.createdAt}</span>
                  <span className="dot" />
                  {item.author}
                  <span className="dot" />
                  <Icon name="mail" size={12} />
                  {item.contact || '未留联系方式'}
                </div>

                {fac && (
                  <div className="admin-fb__facility">
                    <CatTag category={fac.category} short />
                    <span>
                      {fac.building} · {fac.floor}
                    </span>
                    <span className="spacer" />
                    <StatusBadge status={fac.status} />
                  </div>
                )}

                {item.replies.length > 0 && (
                  <ul className="admin-fb__replies">
                    {item.replies.map((reply) => (
                      <li key={`${reply.at}-${reply.by}`}>
                        <span className="admin-fb__reply-author">
                          <Icon name="reply" size={12} />
                          {reply.by}
                        </span>
                        <p>{reply.content}</p>
                        <span className="t-num admin-fb__reply-time">{reply.at}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {replyFor === item.id && (
                  <div className="admin-fb__reply-form">
                    <label className="sr-only" htmlFor={`reply-${item.id}`}>
                      回复内容
                    </label>
                    <textarea
                      id={`reply-${item.id}`}
                      className="textarea"
                      style={{ minHeight: 84 }}
                      value={replyText}
                      placeholder="写明处理措施、预计完成时间或替代路线"
                      onChange={(event) => setReplyText(event.target.value)}
                    />
                    <div className="admin-fb__reply-actions">
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => sendReply(item.id)}
                      >
                        <Icon name="send" size={13} />
                        发送回复
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm btn--ghost"
                        onClick={() => {
                          setReplyFor(null)
                          setReplyText('')
                        }}
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}

                <div className="admin-fb__actions">
                  {item.status === 'pending' && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => {
                        setFeedbackStatus(item.id, 'processing')
                        toast('已受理该反馈')
                      }}
                    >
                      <Icon name="check" size={13} />
                      受理
                    </button>
                  )}
                  {item.status !== 'resolved' && (
                    <button
                      type="button"
                      className="btn btn--sm"
                      onClick={() => {
                        setFeedbackStatus(item.id, 'resolved')
                        toast('已标记为已解决')
                      }}
                    >
                      <Icon name="check" size={13} />
                      标记已解决
                    </button>
                  )}
                  {item.status === 'resolved' && (
                    <button
                      type="button"
                      className="btn btn--sm btn--ghost"
                      onClick={() => {
                        setFeedbackStatus(item.id, 'processing')
                        toast('已重新打开，状态回到处理中')
                      }}
                    >
                      <Icon name="refresh" size={13} />
                      重新打开
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--sm btn--ghost"
                    onClick={() => {
                      setReplyFor(item.id)
                      setReplyText('')
                    }}
                  >
                    <Icon name="reply" size={13} />
                    回复
                  </button>
                  <span className="spacer" />
                  <button
                    type="button"
                    className="btn btn--sm btn--danger"
                    onClick={() => {
                      removeFeedback(item.id)
                      toast('反馈已删除')
                    }}
                  >
                    <Icon name="trash" size={13} />
                    删除
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </>
  )
}
